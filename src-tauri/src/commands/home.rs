//! The Home of the open world: its layout (ADR 0023) and the lists of its
//! blocks.

use sqlx::SqlitePool;
use tauri::State;

use crate::domain::documents::{self, ListedDocument};
use crate::domain::quill::{self, RecentChapter};
use crate::domain::ui_state::{self, HomeLayout, HomeSort};
use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Pool of the open world, taken without holding the lock.
async fn pool(state: &AppState, command: &str) -> AppResult<SqlitePool> {
    state
        .world
        .lock()
        .await
        .as_ref()
        .map(|world| world.pool.clone())
        .ok_or_else(|| AppError::NoWorldOpen(command.into()))
}

/// The open world's Home layout; `None`: the default one.
#[tauri::command]
#[specta::specta]
pub async fn get_home_layout(state: State<'_, AppState>) -> AppResult<Option<HomeLayout>> {
    ui_state::home_layout(&pool(&state, "get_home_layout").await?).await
}

/// Saves the open world's Home layout (bounded) and returns it as saved;
/// `None` goes back to the default layout.
#[tauri::command]
#[specta::specta]
pub async fn set_home_layout(
    state: State<'_, AppState>,
    layout: Option<HomeLayout>,
) -> AppResult<Option<HomeLayout>> {
    ui_state::set_home_layout(&pool(&state, "set_home_layout").await?, layout).await
}

/// Chapters of every story for the « Derniers chapitres » block (#647), in
/// the given order, at most `limit`.
#[tauri::command]
#[specta::specta]
pub async fn recent_chapters(
    state: State<'_, AppState>,
    sort: HomeSort,
    limit: u32,
) -> AppResult<Vec<RecentChapter>> {
    quill::recent_chapters(&pool(&state, "recent_chapters").await?, sort, limit).await
}

/// Live documents for the « Documents récents » block (#649), in the given
/// order, at most `limit`.
#[tauri::command]
#[specta::specta]
pub async fn home_documents(
    state: State<'_, AppState>,
    sort: HomeSort,
    limit: u32,
) -> AppResult<Vec<ListedDocument>> {
    documents::listed(&pool(&state, "home_documents").await?, sort, limit).await
}
