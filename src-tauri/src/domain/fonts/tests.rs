//! World fonts tests, on the OFL fonts of the repository (`src-tauri/fonts/`)
//! and a real world in a temp folder.

use std::path::PathBuf;

use super::*;
use crate::db;
use crate::domain::maps::{self, MapText, TextStyle};
use crate::domain::media::{self, ImportedAsset};
use crate::domain::quill::{self, ReaderSettings};
use crate::domain::wiki;
use crate::world::{self, OpenWorld};

const MONO: &[u8] = include_bytes!("../../../fonts/SpaceMono-Regular.ttf");
const MONO_BOLD: &[u8] = include_bytes!("../../../fonts/SpaceMono-Bold.ttf");
const MONO_ITALIC: &[u8] = include_bytes!("../../../fonts/SpaceMono-Italic.ttf");
const CINZEL: &[u8] = include_bytes!("../../../fonts/Cinzel.ttf");

/// Offset of the table `tag` in the font `data`.
fn table(data: &[u8], tag: &[u8; 4]) -> usize {
    let count = u16::from_be_bytes([data[4], data[5]]) as usize;
    (0..count)
        .map(|index| &data[12 + index * 16..28 + index * 16])
        .find(|record| &record[..4] == tag)
        .map(|record| u32::from_be_bytes(record[8..12].try_into().unwrap()) as usize)
        .unwrap()
}

/// `MONO` with other embedding rights (`OS/2.fsType`).
fn with_fs_type(value: u16) -> Vec<u8> {
    let mut data = MONO.to_vec();
    let at = table(&data, b"OS/2") + 8;
    data[at..at + 2].copy_from_slice(&value.to_be_bytes());
    data
}

/// `MONO` whose names say `to` instead of `from` (same length), in UTF-16.
fn renamed(from: &str, to: &str) -> Vec<u8> {
    let utf16 = |text: &str| -> Vec<u8> {
        text.encode_utf16()
            .flat_map(|unit| unit.to_be_bytes())
            .collect()
    };
    let (from, to) = (utf16(from), utf16(to));
    assert_eq!(from.len(), to.len());
    let mut data = MONO.to_vec();
    let mut at = table(&data, b"name");
    let mut count = 0;
    while at + from.len() <= data.len() {
        if data[at..at + from.len()] == from {
            data[at..at + to.len()].copy_from_slice(&to);
            count += 1;
        }
        at += 1;
    }
    assert!(count > 0);
    data
}

struct Fixture {
    dir: tempfile::TempDir,
    world: OpenWorld,
    cache: FontCache,
}

impl Fixture {
    async fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let world = world::create(&dir.path().join("W"), "W", &db::MIGRATOR)
            .await
            .unwrap();
        Self {
            dir,
            world,
            cache: FontCache::default(),
        }
    }

    fn source(&self, name: &str, data: &[u8]) -> PathBuf {
        let path = self.dir.path().join(name);
        std::fs::write(&path, data).unwrap();
        path
    }

    async fn import(&self, name: &str, data: &[u8]) -> AppResult<ImportedAsset> {
        let source = self.source(name, data);
        let imported = media::import(&self.world.pool, &self.world.assets_dir(), &source).await?;
        // Two imports never share their date.
        tokio::time::sleep(std::time::Duration::from_millis(5)).await;
        Ok(imported)
    }

    async fn list(&self) -> Vec<WorldFont> {
        list(&self.world.pool, &self.world.assets_dir(), &self.cache)
            .await
            .unwrap()
    }

    async fn check(&self, chosen: &str, saved: Option<&str>) -> AppResult<()> {
        check_choice(
            &self.world.pool,
            &self.world.assets_dir(),
            &self.cache,
            chosen,
            saved,
        )
        .await
    }
}

#[test]
fn a_reference_is_a_key_or_a_prefixed_family() {
    for key in ["cinzel", "ebGaramond", "source-serif", "alegreya-sans"] {
        assert_eq!(FontRef::parse(key), Some(FontRef::Shipped(key)));
    }
    assert_eq!(
        FontRef::parse("world:Écriture & Co, n° 2"),
        Some(FontRef::World("Écriture & Co, n° 2"))
    );
    assert_eq!(
        FontRef::parse("system:Segoe UI"),
        Some(FontRef::System("Segoe UI"))
    );
    assert_eq!(
        FontRef::parse(&world_ref(&"é".repeat(MAX_FAMILY_LEN))),
        Some(FontRef::World("é".repeat(MAX_FAMILY_LEN).as_str()))
    );
    for bad in [
        "".to_owned(),
        "a b".into(),
        "x".repeat(MAX_KEY_LEN + 1),
        "world:".into(),
        "system:".into(),
        "world: Padded".into(),
        "system:Padded ".into(),
        "world:a\nb".into(),
        "library:Lora".into(),
        world_ref(&"é".repeat(MAX_FAMILY_LEN + 1)),
    ] {
        assert_eq!(FontRef::parse(&bad), None, "{bad:?}");
    }
}

#[test]
fn a_font_file_says_its_family_style_rights_and_licence() {
    let face = read_face(MONO).unwrap();
    assert_eq!(face.family, "Space Mono");
    assert_eq!(face.style_name, "Regular");
    assert_eq!(face.style, FontStyle::Normal);
    assert_eq!((face.weight_min, face.weight_max), (400, 400));
    assert_eq!(face.embedding, FontEmbedding::Installable);
    assert!(face.subsetting);
    assert!(face.copyright.unwrap().contains("Space Mono"));
    assert!(face.licence.unwrap().contains("SIL Open Font License"));
    assert!(face.licence_url.unwrap().starts_with("http"));

    let bold = read_face(MONO_BOLD).unwrap();
    assert_eq!(bold.family, "Space Mono");
    assert_eq!((bold.weight_min, bold.weight_max), (700, 700));
    assert_eq!(read_face(MONO_ITALIC).unwrap().style, FontStyle::Italic);

    // A variable font covers a range of weights.
    let cinzel = read_face(CINZEL).unwrap();
    assert_eq!(cinzel.family, "Cinzel");
    assert_eq!((cinzel.weight_min, cinzel.weight_max), (400, 900));
}

#[test]
fn the_embedding_rights_come_from_fs_type() {
    for (fs_type, embedding, subsetting) in [
        (0, FontEmbedding::Installable, true),
        (8, FontEmbedding::Editable, true),
        (4, FontEmbedding::PreviewAndPrint, true),
        (2, FontEmbedding::Restricted, true),
        (0x100, FontEmbedding::Installable, false),
        (0x104, FontEmbedding::PreviewAndPrint, false),
        // Bitmaps only, and contradictory rights: none.
        (0x200, FontEmbedding::Restricted, true),
        (0x0C, FontEmbedding::Restricted, true),
    ] {
        let face = read_face(&with_fs_type(fs_type)).unwrap();
        assert_eq!(face.embedding, embedding, "{fs_type:#x}");
        assert_eq!(face.subsetting, subsetting, "{fs_type:#x}");
    }
}

#[test]
fn the_names_of_a_file_are_cleaned() {
    let face = read_face(&renamed("Space Mono", "Space\u{7}Mono")).unwrap();
    assert_eq!(face.family, "Space Mono");
    let face = read_face(&renamed("Space Mono", " \nce Mon\0 ")).unwrap();
    assert_eq!(face.family, "ce Mon");
    assert!(FontRef::parse(&world_ref(&face.family)).is_some());
}

#[test]
fn other_formats_are_refused_by_their_content() {
    for (start, rest) in [(b"wOFF", MONO), (b"wOF2", MONO), (b"ttcf", MONO)] {
        let mut data = start.to_vec();
        data.extend_from_slice(&rest[4..]);
        assert!(
            matches!(read_face(&data), Err(AppError::FontFormatUnsupported(_))),
            "{start:?}"
        );
    }
}

/// A truncated or damaged file is refused or read in part, never a panic.
#[test]
fn a_damaged_file_never_panics() {
    for font in [MONO, CINZEL] {
        for len in (0..2_000).chain((2_000..font.len()).step_by(499)) {
            let _ = read_face(&font[..len]);
        }
        for len in [0, 1, 3, 4, 11, 12, 100] {
            assert!(
                matches!(read_face(&font[..len]), Err(AppError::FontUnreadable(_))),
                "{len} bytes"
            );
        }
    }
    // A simple generator (the same bytes on each run).
    let mut seed = 0x2545_F491_u32;
    let mut random = move || {
        seed ^= seed << 13;
        seed ^= seed >> 17;
        seed ^= seed << 5;
        seed
    };
    for _ in 0..300 {
        let garbage: Vec<u8> = (0..random() % 4_000).map(|_| random() as u8).collect();
        assert!(read_face(&garbage).is_err());
        // A real header, then damage in the directory and the tables.
        let mut damaged = CINZEL.to_vec();
        for _ in 0..40 {
            let at = random() as usize;
            let at = if at.is_multiple_of(2) {
                4 + at % 400
            } else {
                at % damaged.len()
            };
            damaged[at] = random() as u8;
        }
        let _ = read_face(&damaged);
    }
}

#[tokio::test]
async fn an_import_refuses_what_is_not_a_readable_ttf_or_otf() {
    let fx = Fixture::new().await;

    for name in ["a.woff", "a.woff2", "a.ttc", "a.otc"] {
        assert!(
            matches!(
                fx.import(name, MONO).await,
                Err(AppError::FontFormatUnsupported(_))
            ),
            "{name}"
        );
    }
    for data in [&b""[..], b"not a font", &MONO[..60]] {
        assert!(matches!(
            fx.import("broken.ttf", data).await,
            Err(AppError::FontUnreadable(_))
        ));
    }
    let mut woff = b"wOF2".to_vec();
    woff.extend_from_slice(&MONO[4..]);
    assert!(matches!(
        fx.import("renamed.ttf", &woff).await,
        Err(AppError::FontFormatUnsupported(_))
    ));

    let large = fx.source("large.ttf", MONO);
    File::options()
        .write(true)
        .open(&large)
        .unwrap()
        .set_len(MAX_FONT_BYTES + 1)
        .unwrap();
    assert!(matches!(check_file(&large), Err(AppError::FontTooLarge(_))));
    assert!(matches!(
        media::import(&fx.world.pool, &fx.world.assets_dir(), &large).await,
        Err(AppError::FontTooLarge(_))
    ));

    // Nothing of them stays in the world.
    assert_eq!(std::fs::read_dir(fx.world.assets_dir()).unwrap().count(), 0);
    assert!(fx.list().await.is_empty());
    // Pasted content goes the same way.
    assert!(matches!(
        media::import_bytes(
            &fx.world.pool,
            &fx.world.assets_dir(),
            "x.ttf",
            b"no".to_vec()
        )
        .await,
        Err(AppError::FontUnreadable(_))
    ));
    // `check_file` takes fonts only; the media library still takes any file.
    let text = fx.source("notes.txt", b"hello");
    assert!(matches!(
        check_file(&text),
        Err(AppError::FontFormatUnsupported(_))
    ));
    assert!(fx.import("notes.txt", b"hello").await.is_ok());
}

#[tokio::test]
async fn the_files_of_a_family_are_one_font() {
    let fx = Fixture::new().await;
    let bold = fx.import("bold.ttf", MONO_BOLD).await.unwrap();
    fx.import("italic.TTF", MONO_ITALIC).await.unwrap();
    fx.import("regular.ttf", MONO).await.unwrap();
    fx.import("cinzel.ttf", CINZEL).await.unwrap();
    fx.import("notes.txt", b"hello").await.unwrap();
    assert_eq!(bold.asset.mime, "font/ttf");
    assert_eq!(bold.asset.kind, media::AssetKind::Other);

    let fonts = fx.list().await;

    let families: Vec<_> = fonts.iter().map(|font| font.family.as_str()).collect();
    assert_eq!(families, ["Cinzel", "Space Mono"]);
    let styles: Vec<_> = fonts[1]
        .files
        .iter()
        .map(|file| (file.style, file.weight_min, file.replaced))
        .collect();
    assert_eq!(
        styles,
        [
            (FontStyle::Normal, 400, false),
            (FontStyle::Normal, 700, false),
            (FontStyle::Italic, 400, false),
        ]
    );
    assert_eq!(fonts[1].embedding, FontEmbedding::Installable);
}

#[tokio::test]
async fn the_most_recent_file_of_a_style_is_the_one_used() {
    let fx = Fixture::new().await;
    let old = fx
        .import("old.ttf", &with_fs_type(2))
        .await
        .unwrap()
        .asset
        .id;
    assert_eq!(fx.list().await[0].embedding, FontEmbedding::Restricted);
    let new = fx
        .import("new.ttf", &with_fs_type(4))
        .await
        .unwrap()
        .asset
        .id;
    fx.import("bold.ttf", MONO_BOLD).await.unwrap();

    let fonts = fx.list().await;

    assert_eq!(fonts.len(), 1);
    // The least permissive of the files used: not the replaced one's.
    assert_eq!(fonts[0].embedding, FontEmbedding::PreviewAndPrint);
    let replaced: Vec<_> = fonts[0]
        .files
        .iter()
        .filter(|file| file.replaced)
        .map(|file| file.asset_id.as_str())
        .collect();
    assert_eq!(replaced, [old.as_str()]);
    assert_eq!(family_using(&fonts, &new), Some("Space Mono"));
    assert_eq!(family_using(&fonts, &old), None);
}

#[tokio::test]
async fn an_unreadable_file_already_in_the_world_is_left_out() {
    let fx = Fixture::new().await;
    fx.import("cinzel.ttf", CINZEL).await.unwrap();
    // Put there by an app before this check, or by hand.
    let id = format!("{}.ttf", "a".repeat(64));
    std::fs::write(fx.world.assets_dir().join(&id), b"broken").unwrap();
    media::sync(&fx.world.pool, &fx.world.assets_dir())
        .await
        .unwrap();

    let families = |fonts: Vec<WorldFont>| -> Vec<String> {
        fonts.into_iter().map(|font| font.family).collect()
    };
    assert_eq!(families(fx.list().await), ["Cinzel"]);

    // A file deleted by hand too.
    let gone = fx.import("mono.ttf", MONO).await.unwrap().asset.id;
    std::fs::remove_file(fx.world.assets_dir().join(&gone)).unwrap();
    assert_eq!(families(fx.list().await), ["Cinzel"]);
}

#[tokio::test]
async fn a_world_font_must_be_there_when_it_is_picked() {
    let fx = Fixture::new().await;
    fx.import("cinzel.ttf", CINZEL).await.unwrap();

    assert!(fx.check("world:Cinzel", None).await.is_ok());
    assert!(fx.check("lora", Some("garamond")).await.is_ok());
    // A PC font may be missing on this PC: the place says so.
    assert!(fx.check("system:Nowhere", None).await.is_ok());
    for bad in ["world:Gone", "world:cinzel", "world:", "a b"] {
        assert!(
            matches!(
                fx.check(bad, Some("cinzel")).await,
                Err(AppError::InvalidInput(_))
            ),
            "{bad}"
        );
    }
    // Saved, then its files deleted: the other settings can still change.
    assert!(fx.check("world:Gone", Some("world:Gone")).await.is_ok());
}

#[tokio::test]
async fn the_uses_of_a_font_are_known() {
    let fx = Fixture::new().await;
    let pool = &fx.world.pool;
    let background = fx.import("map.png", &png()).await.unwrap().asset.id;
    assert!(usages(pool, "Cinzel").await.unwrap().is_empty());

    let mut settings = wiki::settings(pool).await.unwrap();
    settings.theme.body_font = Some("world:Cinzel".into());
    wiki::save_settings(pool, &settings).await.unwrap();

    let new = quill::NewStory {
        title: "Le Nord".into(),
        book_style: quill::BookStyle::default(),
        cover: quill::Cover::default(),
        chapter_title: "Chapitre 1".into(),
        draft_name: "Brouillon 1".into(),
    };
    let story = quill::create(pool, &new).await.unwrap().story;
    let reader = ReaderSettings {
        font: "world:Cinzel".into(),
        ..ReaderSettings::default()
    };
    quill::save_reader_settings(pool, &story.id, &reader)
        .await
        .unwrap();
    assert_eq!(
        quill::reader_settings(pool, &story.id).await.unwrap().font,
        "world:Cinzel"
    );

    let map = maps::create(pool, "Carte", &background, "Calque")
        .await
        .unwrap();
    let mut content = map.content.clone();
    let text = |id: &str, font: &str| MapText {
        id: id.into(),
        layer_id: content.layers[0].id.clone(),
        x: 0.5,
        y: 0.5,
        text: "Nord".into(),
        style: TextStyle {
            font: font.into(),
            size: 24.0,
            spacing: 0.0,
            arc: 0.0,
            scale_with_zoom: true,
        },
    };
    let texts = vec![text("a", "world:Cinzel"), text("b", "serif")];
    content.texts = texts;
    maps::save(pool, &map.id, &content).await.unwrap();

    assert_eq!(
        usages(pool, "Cinzel").await.unwrap(),
        [
            AssetUsage::WikiFont,
            AssetUsage::StoryFont {
                story_id: story.id,
                story_title: "Le Nord".into()
            },
            AssetUsage::MapFont {
                map_id: map.id.clone(),
                map_title: "Carte".into(),
                in_trash: false
            },
        ]
    );
    // A PC font of the same name is another font.
    assert!(usages(pool, "serif").await.unwrap().is_empty());

    // A map is saved whole: a deleted font does not block it, a bad one does.
    content.texts[0].style.font = "world:Gone".into();
    maps::save(pool, &map.id, &content).await.unwrap();
    content.texts[0].style.font = "world:a\nb".into();
    assert!(matches!(
        maps::save(pool, &map.id, &content).await,
        Err(AppError::InvalidInput(_))
    ));
}

/// A 2×2 PNG.
fn png() -> Vec<u8> {
    let mut data = std::io::Cursor::new(Vec::new());
    image::RgbImage::new(2, 2)
        .write_to(&mut data, image::ImageFormat::Png)
        .unwrap();
    data.into_inner()
}
