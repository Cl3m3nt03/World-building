//! The document tabs of a world (ADR 0021), saved in `world.db` under the
//! `document_tabs` key of `ui_state` (ADR 0005). Read tolerantly: a missing
//! or unreadable state is « no tab », never an error; a tab that cannot be
//! read, a duplicate, or one whose document is unknown or in the trash is
//! left out, the others stay. Written within bounds.
//!
//! Step 1 of the ADR writes `tabs` and `active`. `panes` (step 2, the
//! side-by-side layout) is already read and bounded, but no step-1 front
//! writes it.

use std::collections::HashSet;

use serde::{Deserialize, Serialize};
use specta::Type;
use sqlx::SqlitePool;
use uuid::Uuid;

use crate::db::documents as document_queries;
use crate::db::ui_state as queries;
use crate::error::{AppError, AppResult};

#[cfg(test)]
mod tests;

const KEY: &str = "document_tabs";
/// Most tabs open at once (ADR 0021, Clément's decision 8).
pub const MAX_TABS: usize = 20;
/// Most panes side by side (ADR 0021, step 2).
pub const MAX_PANES: usize = 3;

/// A tab: one document, or none (an empty tab, opened with « + »).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DocumentTab {
    /// A UUID, made by the front.
    pub id: String,
    /// The id of its document; `None`: an empty tab, which shows World's home.
    pub document: Option<String>,
}

/// A pane of the side-by-side layout (step 2): the tab it shows and its
/// width, in percent of the document area.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TabPane {
    pub tab: String,
    pub size: f64,
}

/// The tabs of a world, in the order of the strip.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DocumentTabs {
    pub tabs: Vec<DocumentTab>,
    /// The active tab's id; `None` when World's home is shown.
    pub active: Option<String>,
    /// The panes, from left to right (step 2). Absent or empty: no side by side.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[specta(optional)]
    pub panes: Vec<TabPane>,
}

/// The state as read, before each tab and pane is checked on its own.
#[derive(Deserialize)]
struct RawDocumentTabs {
    #[serde(default)]
    tabs: Vec<serde_json::Value>,
    #[serde(default)]
    active: Option<serde_json::Value>,
    #[serde(default)]
    panes: Vec<serde_json::Value>,
}

fn is_uuid(id: &str) -> bool {
    Uuid::parse_str(id).is_ok()
}

/// Whether `id` names a document of the world outside the trash.
async fn is_live(pool: &SqlitePool, id: &str) -> AppResult<bool> {
    Ok(document_queries::get(pool, id)
        .await?
        .is_some_and(|row| row.trashed_at.is_none()))
}

/// The tabs within their bounds: valid and unique ids, one tab per document,
/// live documents only, 20 tabs at most; `active` one of them or `None`;
/// panes on known tabs, each tab once, three at most, sizes brought back to
/// 100 in all, and none at all under two.
async fn bound(pool: &SqlitePool, state: DocumentTabs) -> AppResult<DocumentTabs> {
    let mut ids = HashSet::new();
    let mut documents = HashSet::new();
    let mut tabs = Vec::new();
    for tab in state.tabs {
        if tabs.len() == MAX_TABS {
            break;
        }
        if !is_uuid(&tab.id) || ids.contains(&tab.id) {
            continue;
        }
        if let Some(document) = &tab.document {
            if documents.contains(document) || !is_live(pool, document).await? {
                continue;
            }
            documents.insert(document.clone());
        }
        ids.insert(tab.id.clone());
        tabs.push(tab);
    }
    let active = state.active.filter(|id| ids.contains(id));

    let mut shown = HashSet::new();
    let mut panes: Vec<TabPane> = state
        .panes
        .into_iter()
        .filter(|pane| ids.contains(&pane.tab) && shown.insert(pane.tab.clone()))
        .take(MAX_PANES)
        .collect();
    if panes.len() < 2 {
        panes.clear();
    } else {
        for pane in &mut panes {
            pane.size = if pane.size.is_finite() {
                pane.size.clamp(0.0, 100.0)
            } else {
                0.0
            };
        }
        let total: f64 = panes.iter().map(|pane| pane.size).sum();
        let count = panes.len() as f64;
        for pane in &mut panes {
            pane.size = if total > 0.0 {
                pane.size * 100.0 / total
            } else {
                100.0 / count
            };
        }
    }
    Ok(DocumentTabs {
        tabs,
        active,
        panes,
    })
}

/// Reads one item of the saved state, leaving out what cannot be read (a
/// field from a newer app, a wrong type).
fn read_item<T: serde::de::DeserializeOwned>(value: serde_json::Value, what: &str) -> Option<T> {
    serde_json::from_value(value)
        .inspect_err(|error| tracing::warn!(%error, "unreadable {what}, left out"))
        .ok()
}

/// The world's tabs as saved and still valid; « no tab » when nothing is
/// saved or the state cannot be read.
pub async fn document_tabs(pool: &SqlitePool) -> AppResult<DocumentTabs> {
    let Some(json) = queries::get(pool, KEY).await? else {
        return Ok(DocumentTabs::default());
    };
    let raw: RawDocumentTabs = match serde_json::from_str(&json) {
        Ok(raw) => raw,
        Err(error) => {
            tracing::warn!(%error, "unreadable document tabs, opening none");
            return Ok(DocumentTabs::default());
        }
    };
    let state = DocumentTabs {
        tabs: raw
            .tabs
            .into_iter()
            .filter_map(|tab| read_item(tab, "document tab"))
            .collect(),
        active: raw
            .active
            .and_then(|active| read_item(active, "active tab")),
        panes: raw
            .panes
            .into_iter()
            .filter_map(|pane| read_item(pane, "tab pane"))
            .collect(),
    };
    bound(pool, state).await
}

/// Saves the world's tabs, bounded, and returns them as saved.
pub async fn set_document_tabs(pool: &SqlitePool, state: DocumentTabs) -> AppResult<DocumentTabs> {
    let state = bound(pool, state).await?;
    let json =
        serde_json::to_string(&state).map_err(|error| AppError::Internal(error.to_string()))?;
    queries::set(pool, KEY, &json).await?;
    Ok(state)
}
