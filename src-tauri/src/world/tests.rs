//! World folder tests, each in its own temporary directory.
//!
//! Migration tests use fixture migrators (`tests/fixtures/migrations_v*`), so
//! they do not depend on the real schema. Queries on those fixture tables use
//! the unchecked `sqlx::query`: the macros only know the real schema.

use sqlx::migrate::Migrator;

use super::theme::{HeadingFont, Material, Ornament, Scheme};
use super::*;
use crate::error::AppError;

static V1: Migrator = sqlx::migrate!("./tests/fixtures/migrations_v1");
static V2: Migrator = sqlx::migrate!("./tests/fixtures/migrations_v2");

fn temp_root() -> (tempfile::TempDir, PathBuf) {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().join("MyWorld");
    (dir, root)
}

async fn note_count(pool: &SqlitePool) -> i64 {
    sqlx::query_scalar("SELECT COUNT(*) FROM notes")
        .fetch_one(pool)
        .await
        .unwrap()
}

// --- Creation ---------------------------------------------------------------

#[tokio::test]
async fn create_lays_out_the_world_folder() {
    let (_dir, root) = temp_root();

    let world = create(&root, "  Eldefleur  ", &db::MIGRATOR).await.unwrap();

    assert!(root.join(WORLD_FILE).is_file());
    assert!(root.join(DB_FILE).is_file());
    assert!(root.join(ASSETS_DIR).is_dir());

    let file = read_world_file(&root).unwrap();
    assert_eq!(file.format, FORMAT);
    assert_eq!(file.name, "Eldefleur");
    assert_eq!(file.schema_version, db::latest_version(&db::MIGRATOR));
    assert_eq!(file.created_at, file.last_opened_at);
    assert_eq!(world.file, file);

    let info = world.info();
    assert_eq!(info.id, file.id.to_string());
    assert_eq!(info.path, root.display().to_string());
    world.close().await;
}

#[tokio::test]
async fn create_records_the_genre() {
    let (_dir, root) = temp_root();
    let world = create_with(
        &root,
        "Nébuleuse",
        Genre::ScienceFiction,
        &[],
        WorldTheme::Default,
        None,
        &V1,
    )
    .await
    .unwrap();
    world.close().await;

    let reopened = open(&root, &V1).await.unwrap();
    assert_eq!(reopened.info().genre, Genre::ScienceFiction);
    reopened.close().await;
}

#[tokio::test]
async fn create_keeps_the_id_chosen_by_the_interface() {
    let (_dir, root) = temp_root();
    let id = Uuid::parse_str("5f0c4ba6-1f55-4c0e-9d6c-3f1a2a8e6c11").unwrap();
    let world = create_with(
        &root,
        "Brume",
        Genre::Fantasy,
        &[],
        WorldTheme::Default,
        Some(id),
        &V1,
    )
    .await
    .unwrap();
    world.close().await;

    let reopened = open(&root, &V1).await.unwrap();
    assert_eq!(reopened.info().id, id.to_string());
    reopened.close().await;
}

#[tokio::test]
async fn create_enables_wal_and_foreign_keys() {
    let (_dir, root) = temp_root();
    let world = create(&root, "W", &db::MIGRATOR).await.unwrap();

    let journal: String = sqlx::query_scalar("PRAGMA journal_mode")
        .fetch_one(&world.pool)
        .await
        .unwrap();
    let foreign_keys: i64 = sqlx::query_scalar("PRAGMA foreign_keys")
        .fetch_one(&world.pool)
        .await
        .unwrap();
    assert_eq!(journal, "wal");
    assert_eq!(foreign_keys, 1);
    world.close().await;
}

#[tokio::test]
async fn create_accepts_an_existing_empty_folder() {
    let (_dir, root) = temp_root();
    std::fs::create_dir_all(&root).unwrap();

    let world = create(&root, "W", &db::MIGRATOR).await.unwrap();
    world.close().await;
    assert!(root.join(WORLD_FILE).is_file());
}

#[tokio::test]
async fn create_refuses_a_non_empty_folder_and_leaves_it_untouched() {
    let (_dir, root) = temp_root();
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("notes.txt"), "mine").unwrap();

    let error = create(&root, "W", &db::MIGRATOR).await.unwrap_err();

    assert!(
        matches!(error, AppError::WorldAlreadyExists(_)),
        "{error:?}"
    );
    assert_eq!(std::fs::read_dir(&root).unwrap().count(), 1);
}

#[tokio::test]
async fn create_refuses_an_empty_name() {
    let (_dir, root) = temp_root();
    let error = create(&root, "   ", &db::MIGRATOR).await.unwrap_err();
    assert!(matches!(error, AppError::InvalidInput(_)), "{error:?}");
    assert!(!root.exists());
}

#[tokio::test]
async fn create_refuses_a_relative_path() {
    let error = create(Path::new("relative/world"), "W", &db::MIGRATOR)
        .await
        .unwrap_err();
    assert!(matches!(error, AppError::InvalidInput(_)), "{error:?}");
}

#[test]
fn folder_name_is_safe_on_windows() {
    assert_eq!(folder_name("  Eldefleur  ").unwrap(), "Eldefleur");
    assert_eq!(folder_name("Terres: du *Nord*?").unwrap(), "Terres du Nord");
    assert_eq!(folder_name("a/b\\c").unwrap(), "abc");
    assert_eq!(
        folder_name("Royaume   des  Brumes").unwrap(),
        "Royaume des Brumes"
    );
    assert_eq!(folder_name("Fin...").unwrap(), "Fin");
    assert_eq!(folder_name("Épopée d'Æther").unwrap(), "Épopée d'Æther");
    assert_eq!(folder_name("con").unwrap(), "con_");
    assert_eq!(folder_name("COM1").unwrap(), "COM1_");
    assert_eq!(folder_name("Nul.txt").unwrap(), "Nul.txt_");
    assert_eq!(folder_name("Console").unwrap(), "Console");
    assert_eq!(folder_name(&"x".repeat(300)).unwrap().len(), 100);
    for bad in ["", "   ", "???", "...", "<>|"] {
        assert!(
            matches!(folder_name(bad), Err(AppError::InvalidInput(_))),
            "{bad:?}"
        );
    }
}

// --- Reopening --------------------------------------------------------------

#[tokio::test]
async fn reopen_keeps_identity_and_data() {
    let (_dir, root) = temp_root();
    let created = create(&root, "Eldefleur", &V1).await.unwrap();
    sqlx::query("INSERT INTO notes (body) VALUES ('hello')")
        .execute(&created.pool)
        .await
        .unwrap();
    let id = created.file.id;
    let created_at = created.file.created_at;
    created.close().await;

    let reopened = open(&root, &V1).await.unwrap();

    assert_eq!(reopened.file.id, id);
    assert_eq!(reopened.file.name, "Eldefleur");
    assert_eq!(reopened.file.created_at, created_at);
    assert!(reopened.file.last_opened_at >= created_at);
    assert_eq!(note_count(&reopened.pool).await, 1);
    assert!(
        !backup_path(&root, 1).exists(),
        "no migration, so no backup"
    );
    reopened.close().await;
}

#[tokio::test]
async fn reopen_tolerates_a_utf8_bom_in_world_json() {
    let (_dir, root) = temp_root();
    create(&root, "W", &V1).await.unwrap().close().await;
    let json = std::fs::read_to_string(root.join(WORLD_FILE)).unwrap();
    std::fs::write(root.join(WORLD_FILE), format!("\u{feff}{json}")).unwrap();

    open(&root, &V1).await.unwrap().close().await;
}

#[tokio::test]
async fn reopen_recreates_a_missing_assets_folder() {
    let (_dir, root) = temp_root();
    create(&root, "W", &V1).await.unwrap().close().await;
    std::fs::remove_dir(root.join(ASSETS_DIR)).unwrap();

    open(&root, &V1).await.unwrap().close().await;
    assert!(root.join(ASSETS_DIR).is_dir());
}

// --- Metadata ---------------------------------------------------------------

#[tokio::test]
async fn a_world_from_0_1_0_opens_with_default_metadata() {
    let (_dir, root) = temp_root();
    create(&root, "Ancien", &V1).await.unwrap().close().await;
    // world.json as written by 0.1.0: no genre, description or main image.
    let json = r#"{
  "format": "builderz-world",
  "id": "5f0c4ba6-1f55-4c0e-9d6c-3f1a2a8e6c11",
  "name": "Ancien",
  "schemaVersion": 1,
  "createdAt": "2026-09-26T10:00:00Z",
  "updatedAt": "2026-09-26T10:00:00Z",
  "lastOpenedAt": "2026-09-26T10:00:00Z"
}"#;
    std::fs::write(root.join(WORLD_FILE), json).unwrap();

    let world = open(&root, &V1).await.unwrap();

    assert_eq!(world.file.genre, Genre::Other);
    assert_eq!(world.file.description, "");
    assert_eq!(world.file.main_image, None);
    world.close().await;
}

#[tokio::test]
async fn metadata_updates_survive_a_reopening() {
    let (_dir, root) = temp_root();
    let mut world = create(&root, "Eldefleur", &V1).await.unwrap();
    std::fs::write(
        world.assets_dir().join(format!("{}.png", "a".repeat(64))),
        "png",
    )
    .unwrap();

    world
        .update(WorldPatch {
            name: Some("  Terres du Nord ".into()),
            genre: Some(Genre::ScienceFiction),
            description: Some("Une planète gelée.".into()),
            ..WorldPatch::default()
        })
        .unwrap();
    world
        .set_main_image(Some(format!("{}.png", "a".repeat(64))))
        .unwrap();
    // A partial patch leaves the other fields alone.
    world
        .update(WorldPatch {
            genre: Some(Genre::Fantasy),
            ..WorldPatch::default()
        })
        .unwrap();
    world.close().await;

    let reopened = open(&root, &V1).await.unwrap();
    let info = reopened.info();
    assert_eq!(info.name, "Terres du Nord");
    assert_eq!(info.genre, Genre::Fantasy);
    assert_eq!(info.description, "Une planète gelée.");
    assert_eq!(info.main_image, Some(format!("{}.png", "a".repeat(64))));
    reopened.close().await;
}

#[tokio::test]
async fn invalid_metadata_is_refused_and_nothing_changes() {
    let (_dir, root) = temp_root();
    let mut world = create(&root, "Eldefleur", &V1).await.unwrap();
    let before = std::fs::read(root.join(WORLD_FILE)).unwrap();

    let empty = world.update(WorldPatch {
        name: Some("   ".into()),
        ..WorldPatch::default()
    });
    let too_long = world.update(WorldPatch {
        description: Some("x".repeat(MAX_DESCRIPTION_LEN + 1)),
        ..WorldPatch::default()
    });
    let missing = world.set_main_image(Some(format!("{}.png", "b".repeat(64))));
    let outside = world.set_main_image(Some("../world.db".into()));

    for result in [empty, too_long, missing, outside] {
        assert!(
            matches!(result, Err(AppError::InvalidInput(_))),
            "{result:?}"
        );
    }
    assert_eq!(world.file.name, "Eldefleur");
    assert_eq!(std::fs::read(root.join(WORLD_FILE)).unwrap(), before);
    world.close().await;
}

#[tokio::test]
async fn the_main_image_can_be_cleared() {
    let (_dir, root) = temp_root();
    let mut world = create(&root, "W", &V1).await.unwrap();
    let id = format!("{}.png", "c".repeat(64));
    std::fs::write(world.assets_dir().join(&id), "png").unwrap();

    world.set_main_image(Some(id)).unwrap();
    world.set_main_image(None).unwrap();

    assert_eq!(world.info().main_image, None);
    let json = std::fs::read_to_string(root.join(WORLD_FILE)).unwrap();
    assert!(!json.contains("mainImage"));
    world.close().await;
}

#[tokio::test]
async fn the_main_image_focus_is_kept_in_world_json_until_the_image_changes() {
    use crate::domain::focus::{CENTRE, ImageFocus};

    let (_dir, root) = temp_root();
    let mut world = create(&root, "W", &V1).await.unwrap();
    let id = format!("{}.png", "d".repeat(64));
    std::fs::write(world.assets_dir().join(&id), "png").unwrap();
    world.set_main_image(Some(id.clone())).unwrap();
    assert_eq!(world.info().main_image_focus, CENTRE);
    // The centre is not written: a world without focal point is unchanged.
    let json = std::fs::read_to_string(root.join(WORLD_FILE)).unwrap();
    assert!(!json.contains("mainImageFocus"));

    let sky = ImageFocus { x: 40, y: 10 };
    world.set_main_image_focus(sky).unwrap();
    assert!(
        world
            .set_main_image_focus(ImageFocus { x: 101, y: 10 })
            .is_err()
    );
    world.set_main_image(Some(id.clone())).unwrap();
    world.close().await;

    let mut reopened = open(&root, &V1).await.unwrap();
    assert_eq!(reopened.info().main_image_focus, sky);
    let json = std::fs::read_to_string(root.join(WORLD_FILE)).unwrap();
    assert!(json.contains(r#""mainImageFocus": {"#), "{json}");
    reopened.set_main_image(None).unwrap();
    assert_eq!(reopened.info().main_image_focus, CENTRE);
    reopened.close().await;

    // Written by hand or by another version: unreadable is the centre.
    let json = std::fs::read_to_string(root.join(WORLD_FILE)).unwrap();
    let mut value: serde_json::Value = serde_json::from_str(&json).unwrap();
    value["mainImageFocus"] = serde_json::json!({ "x": "left" });
    std::fs::write(root.join(WORLD_FILE), value.to_string()).unwrap();
    let reopened = open(&root, &V1).await.unwrap();
    assert_eq!(reopened.info().main_image_focus, CENTRE);
    reopened.close().await;
}

// --- Migration --------------------------------------------------------------

#[tokio::test]
async fn open_migrates_an_older_world_after_a_backup() {
    let (_dir, root) = temp_root();
    let v1 = create(&root, "W", &V1).await.unwrap();
    sqlx::query("INSERT INTO notes (body) VALUES ('before')")
        .execute(&v1.pool)
        .await
        .unwrap();
    v1.close().await;

    let v2 = open(&root, &V2).await.unwrap();

    // Migrated: new column and table, data kept, world.json updated.
    assert_eq!(v2.file.schema_version, 2);
    assert_eq!(read_world_file(&root).unwrap().schema_version, 2);
    assert_eq!(note_count(&v2.pool).await, 1);
    sqlx::query("INSERT INTO tags (label) VALUES ('x')")
        .execute(&v2.pool)
        .await
        .unwrap();
    let pinned: i64 = sqlx::query_scalar("SELECT pinned FROM notes")
        .fetch_one(&v2.pool)
        .await
        .unwrap();
    assert_eq!(pinned, 0);
    v2.close().await;

    // Backup: a v1 database with the data, without the v2 changes.
    let backup = backup_path(&root, 1);
    assert!(backup.is_file());
    let backup_pool = db::connect(&backup, false).await.unwrap();
    assert_eq!(note_count(&backup_pool).await, 1);
    assert_eq!(db::applied_version(&backup_pool).await.unwrap(), Some(1));
    let tags: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'tags'",
    )
    .fetch_one(&backup_pool)
    .await
    .unwrap();
    assert_eq!(tags, 0);
    backup_pool.close().await;
}

// --- Version refusal --------------------------------------------------------

#[tokio::test]
async fn open_refuses_a_newer_world_without_touching_it() {
    let (_dir, root) = temp_root();
    create(&root, "W", &V2).await.unwrap().close().await;
    let json_before = std::fs::read(root.join(WORLD_FILE)).unwrap();
    let db_before = std::fs::read(root.join(DB_FILE)).unwrap();

    let error = open(&root, &V1).await.unwrap_err();

    assert!(matches!(error, AppError::WorldTooNew(_)), "{error:?}");
    assert_eq!(std::fs::read(root.join(WORLD_FILE)).unwrap(), json_before);
    assert_eq!(std::fs::read(root.join(DB_FILE)).unwrap(), db_before);
    assert!(!backup_path(&root, 2).exists());
}

#[tokio::test]
async fn open_refuses_a_database_newer_than_its_world_json() {
    let (_dir, root) = temp_root();
    create(&root, "W", &V2).await.unwrap().close().await;
    // world.json claims v1, but the database was migrated to v2.
    let mut file = read_world_file(&root).unwrap();
    file.schema_version = 1;
    write_world_file(&root, &file).unwrap();

    let error = open(&root, &V1).await.unwrap_err();
    assert!(matches!(error, AppError::WorldTooNew(_)), "{error:?}");
}

// --- Corrupted folders ------------------------------------------------------

#[tokio::test]
async fn open_refuses_a_folder_without_world_json() {
    let (_dir, root) = temp_root();
    std::fs::create_dir_all(&root).unwrap();

    let error = open(&root, &db::MIGRATOR).await.unwrap_err();
    assert!(matches!(error, AppError::WorldInvalid(_)), "{error:?}");
}

#[tokio::test]
async fn open_refuses_an_unparsable_world_json() {
    let (_dir, root) = temp_root();
    create(&root, "W", &db::MIGRATOR)
        .await
        .unwrap()
        .close()
        .await;
    std::fs::write(root.join(WORLD_FILE), "{ truncated").unwrap();

    let error = open(&root, &db::MIGRATOR).await.unwrap_err();
    assert!(matches!(error, AppError::WorldInvalid(_)), "{error:?}");
}

#[tokio::test]
async fn open_refuses_a_foreign_json_file() {
    let (_dir, root) = temp_root();
    create(&root, "W", &db::MIGRATOR)
        .await
        .unwrap()
        .close()
        .await;
    let json = std::fs::read_to_string(root.join(WORLD_FILE)).unwrap();
    std::fs::write(
        root.join(WORLD_FILE),
        json.replace(FORMAT, "something-else"),
    )
    .unwrap();

    let error = open(&root, &db::MIGRATOR).await.unwrap_err();
    assert!(matches!(error, AppError::WorldInvalid(_)), "{error:?}");
}

#[tokio::test]
async fn open_refuses_a_missing_database() {
    let (_dir, root) = temp_root();
    create(&root, "W", &db::MIGRATOR)
        .await
        .unwrap()
        .close()
        .await;
    std::fs::remove_file(root.join(DB_FILE)).unwrap();

    let error = open(&root, &db::MIGRATOR).await.unwrap_err();
    assert!(matches!(error, AppError::WorldInvalid(_)), "{error:?}");
    assert!(
        !root.join(DB_FILE).exists(),
        "must not create an empty database"
    );
}

#[tokio::test]
async fn open_refuses_a_database_that_is_not_sqlite() {
    let (_dir, root) = temp_root();
    create(&root, "W", &db::MIGRATOR)
        .await
        .unwrap()
        .close()
        .await;
    for suffix in ["", "-wal", "-shm"] {
        let _ = std::fs::remove_file(root.join(format!("{DB_FILE}{suffix}")));
    }
    std::fs::write(root.join(DB_FILE), vec![0x42_u8; 8192]).unwrap();

    let error = open(&root, &db::MIGRATOR).await.unwrap_err();
    assert!(matches!(error, AppError::WorldInvalid(_)), "{error:?}");
}

// --- Open world swapping ----------------------------------------------------

#[tokio::test]
async fn activating_a_world_closes_the_previous_one_and_records_it() {
    use crate::commands::world::{activate, close};
    use crate::settings::AppSettings;
    use crate::state::AppState;

    let config = tempfile::tempdir().unwrap();
    let state = AppState::new(config.path().to_path_buf(), AppSettings::default());
    let (_a_dir, a_root) = temp_root();
    let (_b_dir, b_root) = temp_root();

    let a = create(&a_root, "A", &db::MIGRATOR).await.unwrap();
    let a_pool = a.pool.clone();
    activate(&state, a).await;
    let b = create(&b_root, "B", &db::MIGRATOR).await.unwrap();
    let b_pool = b.pool.clone();
    let info = activate(&state, b).await;

    assert!(a_pool.is_closed(), "previous world must be closed");
    assert_eq!(
        state.world.lock().await.as_ref().map(OpenWorld::info),
        Some(info)
    );

    let recent = crate::settings::load(config.path()).recent_worlds;
    assert_eq!(
        recent.iter().map(|w| w.name.as_str()).collect::<Vec<_>>(),
        ["B", "A"]
    );

    close(&state).await;
    assert!(b_pool.is_closed());
    assert!(state.world.lock().await.is_none());
}

// --- Deletion ---------------------------------------------------------------

fn remove_dir(root: &Path) -> AppResult<()> {
    std::fs::remove_dir_all(root).map_err(AppError::from)
}

#[tokio::test]
async fn remove_folder_deletes_the_world_folder() {
    let (_dir, root) = temp_root();
    let world = create(&root, "Eldefleur", &V1).await.unwrap();
    let id = world.file.id;
    world.close().await;

    remove_folder(&root, id, remove_dir).unwrap();

    assert!(!root.exists());
}

#[tokio::test]
async fn remove_folder_refuses_another_world() {
    let (_dir, root) = temp_root();
    let world = create(&root, "Eldefleur", &V1).await.unwrap();
    world.close().await;

    let error = remove_folder(&root, Uuid::new_v4(), remove_dir).unwrap_err();

    assert!(matches!(error, AppError::WrongWorld(_)), "{error:?}");
    assert!(root.join(WORLD_FILE).is_file());
}

#[test]
fn remove_folder_refuses_a_folder_without_a_world() {
    let (_dir, root) = temp_root();
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("notes.txt"), "keep me").unwrap();

    let error = remove_folder(&root, Uuid::new_v4(), remove_dir).unwrap_err();

    assert!(matches!(error, AppError::WorldInvalid(_)), "{error:?}");
    assert!(root.join("notes.txt").is_file());
}

// --- Theme ------------------------------------------------------------------

fn custom_theme(background: Option<String>) -> WorldTheme {
    WorldTheme::Custom {
        background,
        accent: "#5FCDC0".into(),
        accent_light: None,
        material: Material::default(),
        ornament: Ornament::default(),
        heading_font: HeadingFont::default(),
        scheme: Scheme::default(),
    }
}

fn rich_theme() -> WorldTheme {
    WorldTheme::Custom {
        background: None,
        accent: "#4fd6f0".into(),
        accent_light: None,
        material: Material::ColdGlass,
        ornament: Ornament::Marks,
        heading_font: HeadingFont::parse("oxanium").unwrap(),
        scheme: Scheme::Dark,
    }
}

/// The `theme` field of the `world.json` in `root`, as written.
fn written_theme(root: &Path) -> Option<serde_json::Value> {
    let json = std::fs::read_to_string(root.join(WORLD_FILE)).unwrap();
    let file: serde_json::Value = serde_json::from_str(&json).unwrap();
    file.get("theme").cloned()
}

#[tokio::test]
async fn a_theme_survives_a_reopening() {
    let (_dir, root) = temp_root();
    let mut world = create(&root, "W", &V1).await.unwrap();
    let id = format!("{}.png", "d".repeat(64));
    std::fs::write(world.assets_dir().join(&id), "png").unwrap();

    world.set_theme(custom_theme(Some(id.clone()))).unwrap();
    world.close().await;

    let reopened = open(&root, &V1).await.unwrap();
    assert_eq!(
        reopened.info().theme,
        custom_theme(Some(id)).validated().unwrap()
    );
    reopened.close().await;
}

#[tokio::test]
async fn a_rich_theme_survives_a_reopening() {
    let (_dir, root) = temp_root();
    let mut world = create(&root, "W", &V1).await.unwrap();
    world.set_theme(rich_theme()).unwrap();
    world.close().await;

    let reopened = open(&root, &V1).await.unwrap();

    assert_eq!(reopened.info().theme, rich_theme());
    assert_eq!(
        written_theme(&root).unwrap(),
        serde_json::json!({
            "kind": "custom", "background": null, "accent": "#4fd6f0",
            "material": "coldGlass", "ornament": "marks",
            "headingFont": "oxanium", "scheme": "dark",
        })
    );
    reopened.close().await;
}

#[tokio::test]
async fn a_world_of_1_7_keeps_its_theme_byte_for_byte() {
    for theme in [
        None,
        Some(r#"{ "kind": "preset", "id": "forest" }"#),
        Some(r##"{ "kind": "custom", "background": null, "accent": "#5fcdc0" }"##),
    ] {
        let (_dir, root) = temp_root();
        let world = create(&root, "W", &V1).await.unwrap();
        world.close().await;
        let json = std::fs::read_to_string(root.join(WORLD_FILE)).unwrap();
        let json = match theme {
            Some(theme) => json.replacen('{', &format!(r#"{{ "theme": {theme},"#), 1),
            None => json,
        };
        std::fs::write(root.join(WORLD_FILE), json).unwrap();
        let before = written_theme(&root);

        // Opening rewrites world.json (last opened date); a patch too.
        let mut reopened = open(&root, &V1).await.unwrap();
        reopened
            .update(WorldPatch {
                description: Some("Brumes".into()),
                ..WorldPatch::default()
            })
            .unwrap();
        reopened.close().await;

        let after = written_theme(&root);
        assert_eq!(after, before, "{theme:?}");
        let written = std::fs::read_to_string(root.join(WORLD_FILE)).unwrap();
        for field in ["material", "ornament", "headingFont", "scheme"] {
            assert!(!written.contains(field), "{field} written: {written}");
        }
    }
}

#[tokio::test]
async fn what_a_newer_app_wrote_survives_opening_and_saving() {
    let (_dir, root) = temp_root();
    let world = create(&root, "W", &V1).await.unwrap();
    world.close().await;
    let json = std::fs::read_to_string(root.join(WORLD_FILE)).unwrap();
    let theme = r##"{ "kind": "custom", "background": null, "accent": "#4fd6f0", "material": "marble", "grain": 0.4 }"##;
    let json = json.replacen(
        '{',
        &format!(
            r#"{{ "theme": {theme}, "soundscape": {{ "track": "rain" }}, "wikiTheme": "atlas","#
        ),
        1,
    );
    std::fs::write(root.join(WORLD_FILE), json).unwrap();
    let kept = |root: &Path| {
        let file: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(root.join(WORLD_FILE)).unwrap()).unwrap();
        (
            file["soundscape"].clone(),
            file["wikiTheme"].clone(),
            file["theme"]["material"].clone(),
            file["theme"]["grain"].clone(),
            file["theme"]["accent"].clone(),
        )
    };

    // Opening rewrites world.json (last opened date), then a patch and a
    // theme change of the same kind.
    let mut world = open(&root, &V1).await.unwrap();
    assert_eq!(
        kept(&root),
        (
            serde_json::json!({ "track": "rain" }),
            serde_json::json!("atlas"),
            serde_json::json!("marble"),
            serde_json::json!(0.4),
            serde_json::json!("#4fd6f0"),
        )
    );
    world
        .update(WorldPatch {
            description: Some("Brumes".into()),
            ..WorldPatch::default()
        })
        .unwrap();
    world.set_theme(custom_theme(None)).unwrap();
    world.close().await;

    let reopened = open(&root, &V1).await.unwrap();
    assert_eq!(
        reopened.info().theme,
        custom_theme(None).validated().unwrap()
    );
    reopened.close().await;
    assert_eq!(
        kept(&root),
        (
            serde_json::json!({ "track": "rain" }),
            serde_json::json!("atlas"),
            serde_json::json!("marble"),
            serde_json::json!(0.4),
            serde_json::json!("#5fcdc0"),
        )
    );
}

#[tokio::test]
async fn an_unknown_material_keeps_the_rest_of_the_theme() {
    let (_dir, root) = temp_root();
    let world = create(&root, "W", &V1).await.unwrap();
    world.close().await;
    let json = std::fs::read_to_string(root.join(WORLD_FILE)).unwrap();
    let theme = r##"{ "kind": "custom", "background": null, "accent": "#4fd6f0", "material": "marble", "scheme": "dark" }"##;
    std::fs::write(
        root.join(WORLD_FILE),
        json.replacen('{', &format!(r#"{{ "theme": {theme},"#), 1),
    )
    .unwrap();

    let reopened = open(&root, &V1).await.unwrap();

    assert_eq!(
        reopened.info().theme,
        WorldTheme::Custom {
            background: None,
            accent: "#4fd6f0".into(),
            accent_light: None,
            material: Material::Vellum,
            ornament: Ornament::None,
            heading_font: HeadingFont::parse("alegreya").unwrap(),
            scheme: Scheme::Dark,
        }
    );
    reopened.close().await;
}

#[tokio::test]
async fn a_world_is_created_with_its_theme() {
    let (_dir, root) = temp_root();
    let world = create_with(&root, "W", Genre::Fantasy, &[], rich_theme(), None, &V1)
        .await
        .unwrap();
    assert_eq!(world.info().theme, rich_theme());
    world.close().await;
    assert_eq!(read_world_file(&root).unwrap().theme.theme, rich_theme());

    let (_dir, root) = temp_root();
    let world = create_with(
        &root,
        "W",
        Genre::Fantasy,
        &[],
        WorldTheme::Default,
        None,
        &V1,
    )
    .await
    .unwrap();
    world.close().await;
    assert_eq!(
        read_world_file(&root).unwrap().theme.theme,
        WorldTheme::Default
    );
    assert_eq!(written_theme(&root), None);
}

#[tokio::test]
async fn a_world_is_not_created_with_a_bad_theme() {
    for theme in [
        WorldTheme::Preset { id: "../x".into() },
        custom_theme(Some(format!("{}.png", "e".repeat(64)))),
        WorldTheme::Custom {
            background: None,
            accent: "blue".into(),
            accent_light: None,
            material: Material::Stone,
            ornament: Ornament::Edge,
            heading_font: HeadingFont::parse("cinzel").unwrap(),
            scheme: Scheme::Light,
        },
    ] {
        let (_dir, root) = temp_root();
        let result = create_with(&root, "W", Genre::Fantasy, &[], theme, None, &V1).await;
        assert!(
            matches!(result, Err(AppError::InvalidInput(_))),
            "{result:?}"
        );
        assert!(!root.exists());
    }
}

#[tokio::test]
async fn a_theme_with_a_missing_background_is_refused() {
    let (_dir, root) = temp_root();
    let mut world = create(&root, "W", &V1).await.unwrap();
    let before = std::fs::read(root.join(WORLD_FILE)).unwrap();

    let missing = world.set_theme(custom_theme(Some(format!("{}.png", "e".repeat(64)))));
    let outside = world.set_theme(custom_theme(Some("../world.db".into())));

    for result in [missing, outside] {
        assert!(
            matches!(result, Err(AppError::InvalidInput(_))),
            "{result:?}"
        );
    }
    assert_eq!(std::fs::read(root.join(WORLD_FILE)).unwrap(), before);
    world.close().await;
}

#[tokio::test]
async fn the_default_theme_is_not_written() {
    let (_dir, root) = temp_root();
    let mut world = create(&root, "W", &V1).await.unwrap();

    world
        .set_theme(WorldTheme::Preset { id: "dawn".into() })
        .unwrap();
    world.set_theme(WorldTheme::Default).unwrap();

    let json = std::fs::read_to_string(root.join(WORLD_FILE)).unwrap();
    assert!(!json.contains("theme"), "{json}");
    world.close().await;
}

#[tokio::test]
async fn an_unreadable_theme_opens_as_the_default_one() {
    let (_dir, root) = temp_root();
    let world = create(&root, "W", &V1).await.unwrap();
    world.close().await;
    let json = std::fs::read_to_string(root.join(WORLD_FILE)).unwrap();
    let json = json.replacen('{', r#"{ "theme": { "kind": "hologram" },"#, 1);
    std::fs::write(root.join(WORLD_FILE), json).unwrap();

    let reopened = open(&root, &V1).await.unwrap();

    assert_eq!(reopened.info().theme, WorldTheme::Default);
    reopened.close().await;
}

#[tokio::test]
async fn a_deleted_asset_is_forgotten_as_main_image_and_background() {
    let (_dir, root) = temp_root();
    let mut world = create(&root, "W", &V1).await.unwrap();
    let id = format!("{}.png", "f".repeat(64));
    std::fs::write(world.assets_dir().join(&id), "png").unwrap();
    world.set_main_image(Some(id.clone())).unwrap();
    world.set_theme(custom_theme(Some(id.clone()))).unwrap();

    assert!(world.forget_asset(&id).unwrap());

    let info = world.info();
    assert_eq!(info.main_image, None);
    assert_eq!(info.theme, custom_theme(None).validated().unwrap());
    assert!(!world.forget_asset(&id).unwrap());
    world.close().await;
}

// --- Preferences ------------------------------------------------------------

#[tokio::test]
async fn preferences_survive_a_reopening_and_defaults_are_not_written() {
    let (_dir, root) = temp_root();
    let mut world = create(&root, "W", &V1).await.unwrap();
    assert_eq!(world.info().preferences, WorldPreferences::default());
    let json = std::fs::read_to_string(root.join(WORLD_FILE)).unwrap();
    assert!(!json.contains("preferences"), "{json}");

    let off = WorldPreferences {
        auto_mention_links: false,
        ..WorldPreferences::default()
    };
    world.set_preferences(off).unwrap();
    world.close().await;

    let reopened = open(&root, &V1).await.unwrap();
    assert_eq!(reopened.info().preferences, off);
    reopened.close().await;
}

#[tokio::test]
async fn duplicate_copies_the_world_under_a_new_id_and_leaves_the_original() {
    let (_dir, root) = temp_root();
    let world = create(&root, "Brume", &db::MIGRATOR).await.unwrap();
    std::fs::write(root.join(ASSETS_DIR).join("carte.png"), b"png").unwrap();
    sqlx::query("INSERT INTO meta (key, value) VALUES ('probe', 'kept')")
        .execute(&world.pool)
        .await
        .unwrap();
    let original = world.info();

    // While the world is open: VACUUM INTO reads it consistently.
    let (copy_root, copy) = duplicate(&root).await.unwrap();
    world.close().await;
    assert_eq!(copy.name, "Brume (copie)");
    assert_ne!(copy.id.to_string(), original.id);
    assert_eq!(copy_root.file_name().unwrap(), "Brume (copie)");

    let reopened = open(&copy_root, &db::MIGRATOR).await.unwrap();
    assert_eq!(reopened.info().id, copy.id.to_string());
    let probe: String = sqlx::query_scalar("SELECT value FROM meta WHERE key = 'probe'")
        .fetch_one(&reopened.pool)
        .await
        .unwrap();
    assert_eq!(probe, "kept");
    assert!(copy_root.join(ASSETS_DIR).join("carte.png").exists());
    reopened.close().await;
    assert_eq!(read_world_file(&root).unwrap().id.to_string(), original.id);

    // A second copy takes the next free name.
    let (second, file) = duplicate(&root).await.unwrap();
    assert_eq!(file.name, "Brume (copie 2)");
    assert!(second.exists());
}

#[tokio::test]
async fn a_failed_duplicate_leaves_nothing_behind() {
    let (_dir, root) = temp_root();
    let world = create(&root, "Brume", &db::MIGRATOR).await.unwrap();
    world.close().await;
    // No database to copy: the copy fails and its folder is removed.
    std::fs::remove_file(root.join(DB_FILE)).unwrap();
    assert!(duplicate(&root).await.is_err());
    assert!(!root.parent().unwrap().join("Brume (copie)").exists());
}

#[tokio::test]
async fn tones_are_kept_with_the_world_and_changed_by_a_patch() {
    use super::tones::Tone;
    let (_dir, root) = temp_root();
    let mut world = create_with(
        &root,
        "Brume",
        Genre::Fantasy,
        &[Tone::Grimdark, Tone::Grimdark, Tone::Mythology],
        WorldTheme::Default,
        None,
        &V1,
    )
    .await
    .unwrap();
    assert_eq!(world.info().tones, [Tone::Grimdark, Tone::Mythology]);
    world
        .update(WorldPatch {
            tones: Some(vec![Tone::Cozy]),
            ..WorldPatch::default()
        })
        .unwrap();
    world.close().await;
    assert_eq!(read_world_file(&root).unwrap().tones, [Tone::Cozy]);
}

#[test]
fn a_world_without_tones_writes_none() {
    // A V1 world.json has no `tones`: it reads as none and is written without them.
    let file: WorldFile = serde_json::from_str(
        r#"{ "format": "builderz-world", "id": "5f0c4ba6-1f55-4c0e-9d6c-3f1a2a8e6c11", "name": "W",
             "schemaVersion": 1, "createdAt": "2026-09-20T10:00:00Z", "updatedAt": "2026-09-20T10:00:00Z",
             "lastOpenedAt": "2026-09-20T10:00:00Z" }"#,
    )
    .unwrap();
    assert!(file.tones.is_empty());
    assert!(!serde_json::to_string(&file).unwrap().contains("tones"));
}

#[tokio::test]
async fn the_week_and_unknown_calendar_keys_survive_reopening_and_saving() {
    let (_dir, root) = temp_root();
    let world = create(&root, "W", &V1).await.unwrap();
    world.close().await;
    let json = std::fs::read_to_string(root.join(WORLD_FILE)).unwrap();
    let calendar = r#"{ "eras": [], "months": [{ "name": "Brume", "days": 36 }],
        "week": { "days": ["Lunaire", "", "Forgeron"], "dayZero": 2 }, "leapYears": 4 }"#;
    std::fs::write(
        root.join(WORLD_FILE),
        json.replacen('{', &format!(r#"{{ "calendar": {calendar},"#), 1),
    )
    .unwrap();

    let mut reopened = open(&root, &V1).await.unwrap();
    let week = reopened.info().calendar.week.unwrap();
    assert_eq!(week.days, ["Lunaire", "", "Forgeron"]);
    assert_eq!(week.day_zero, 2);
    // Saving the calendar from the front (eras, months, week) keeps the rest.
    let mut changed = reopened.info().calendar;
    changed.week = None;
    reopened.set_calendar(changed).unwrap();
    reopened.close().await;

    let written: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(root.join(WORLD_FILE)).unwrap()).unwrap();
    assert!(written["calendar"].get("week").is_none());
    assert_eq!(written["calendar"]["leapYears"], serde_json::json!(4));
    assert_eq!(
        written["calendar"]["months"][0]["days"],
        serde_json::json!(36)
    );
}
