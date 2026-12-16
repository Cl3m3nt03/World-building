use sqlx::SqlitePool;
use tauri::State;

use crate::domain::document_tabs::{self, DocumentTabs};
use crate::domain::documents::{self, Document, DocumentFilter, RecentDocument, TrashedDocument};
use crate::domain::search::{self, SearchHit};
use crate::domain::tree::TrashUndo;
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

/// Documents of the open world, live or in the trash, by title.
#[tauri::command]
#[specta::specta]
pub async fn list_documents(
    state: State<'_, AppState>,
    filter: DocumentFilter,
) -> AppResult<Vec<Document>> {
    documents::list(&pool(&state, "list_documents").await?, &filter).await
}

/// Records that a document was opened (recent documents on Home).
#[tauri::command]
#[specta::specta]
pub async fn mark_document_opened(state: State<'_, AppState>, id: String) -> AppResult<()> {
    documents::mark_opened(&pool(&state, "mark_document_opened").await?, &id).await
}

/// Documents opened most recently, not in the trash (at most `limit`).
#[tauri::command]
#[specta::specta]
pub async fn recent_documents(
    state: State<'_, AppState>,
    limit: u32,
) -> AppResult<Vec<RecentDocument>> {
    documents::recent(&pool(&state, "recent_documents").await?, limit).await
}

#[tauri::command]
#[specta::specta]
pub async fn rename_document(
    state: State<'_, AppState>,
    id: String,
    title: String,
) -> AppResult<Document> {
    documents::rename(&pool(&state, "rename_document").await?, &id, &title).await
}

/// Puts a document in the world's trash, from where it can be restored.
/// Gives what `undo_trash_document` needs to put it back exactly.
#[tauri::command]
#[specta::specta]
pub async fn trash_document(state: State<'_, AppState>, id: String) -> AppResult<TrashedDocument> {
    documents::trash_with_undo(&pool(&state, "trash_document").await?, &id).await
}

/// Undoes `trash_document`: the document goes back to its place and
/// position, with its children under it again.
#[tauri::command]
#[specta::specta]
pub async fn undo_trash_document(
    state: State<'_, AppState>,
    id: String,
    undo: TrashUndo,
) -> AppResult<Document> {
    documents::undo_trash(&pool(&state, "undo_trash_document").await?, &id, &undo).await
}

#[tauri::command]
#[specta::specta]
pub async fn restore_document(state: State<'_, AppState>, id: String) -> AppResult<Document> {
    documents::restore(&pool(&state, "restore_document").await?, &id).await
}

/// Deletes a document of the trash for good.
#[tauri::command]
#[specta::specta]
pub async fn delete_document(state: State<'_, AppState>, id: String) -> AppResult<()> {
    documents::delete_forever(&pool(&state, "delete_document").await?, &id).await
}

/// Deletes everything in the trash for good. Returns how many documents.
#[tauri::command]
#[specta::specta]
pub async fn empty_trash(state: State<'_, AppState>) -> AppResult<u32> {
    let count = documents::empty_trash(&pool(&state, "empty_trash").await?).await?;
    Ok(u32::try_from(count).unwrap_or(u32::MAX))
}

/// Live documents matching what was typed: by name or alias first, then by
/// content with an excerpt.
#[tauri::command]
#[specta::specta]
pub async fn search_documents(
    state: State<'_, AppState>,
    query: String,
) -> AppResult<Vec<SearchHit>> {
    search::search(&pool(&state, "search_documents").await?, &query).await
}

/// The open world in three figures (words, documents, connections), for its Home.
#[tauri::command]
#[specta::specta]
pub async fn world_stats(state: State<'_, AppState>) -> AppResult<documents::WorldStats> {
    documents::stats(&pool(&state, "world_stats").await?).await
}

/// The open world's document tabs (ADR 0021), without the documents that
/// no longer exist or are in the trash.
#[tauri::command]
#[specta::specta]
pub async fn document_tabs(state: State<'_, AppState>) -> AppResult<DocumentTabs> {
    document_tabs::document_tabs(&pool(&state, "document_tabs").await?).await
}

/// Saves the open world's document tabs (bounded) and returns them as saved.
#[tauri::command]
#[specta::specta]
pub async fn set_document_tabs(
    state: State<'_, AppState>,
    tabs: DocumentTabs,
) -> AppResult<DocumentTabs> {
    document_tabs::set_document_tabs(&pool(&state, "set_document_tabs").await?, tabs).await
}
