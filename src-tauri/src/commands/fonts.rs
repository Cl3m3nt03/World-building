//! The fonts of the open world (ADR 0020).

use std::path::Path;

use tauri::State;

use crate::commands::assets::{ImportTarget, open_world};
use crate::domain::fonts::{self, ImportedFont, WorldFont};
use crate::domain::media;
use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// The fonts of the open world, by family name.
#[tauri::command]
#[specta::specta]
pub async fn list_world_fonts(state: State<'_, AppState>) -> AppResult<Vec<WorldFont>> {
    let (pool, assets_dir) = open_world(&state, "list_world_fonts").await?;
    fonts::list(&pool, &assets_dir, &state.fonts).await
}

/// Copies the `.ttf` or `.otf` file at `path` into the open world.
#[tauri::command]
#[specta::specta]
pub async fn import_world_font(
    state: State<'_, AppState>,
    path: String,
) -> AppResult<ImportedFont> {
    let target = ImportTarget::of_open_world(&state, "import_world_font").await?;
    target.check_room()?;
    let source = path.clone();
    // Read first: a file that is not a font is refused here, whatever its name.
    let face = tokio::task::spawn_blocking(move || fonts::check_file(Path::new(&source)))
        .await
        .map_err(|error| AppError::Internal(format!("font task failed: {error}")))??;
    let imported = media::import(&target.pool, &target.assets_dir, Path::new(&path)).await?;
    let imported = target.keep_within_limit(imported).await?;
    Ok(ImportedFont {
        asset: imported.asset,
        family: face.family,
        created: imported.created,
    })
}
