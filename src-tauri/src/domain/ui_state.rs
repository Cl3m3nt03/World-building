//! Interface state of a world (ADR 0005), saved in `world.db`: the
//! sidebar's and the layout of its Home (ADR 0023). Read tolerantly: a
//! missing or unreadable state is the default one, never an error.

use serde::{Deserialize, Serialize};
use specta::Type;
use sqlx::SqlitePool;

use crate::db::ui_state as queries;
use crate::domain::documents::DocumentKind;
use crate::error::AppResult;

#[cfg(test)]
mod tests;

const SIDEBAR_KEY: &str = "sidebar";
/// Bounds of the sidebar width, in pixels (as the front's `SIDEBAR_WIDTH`).
pub const SIDEBAR_MIN_WIDTH: u32 = 200;
pub const SIDEBAR_MAX_WIDTH: u32 = 480;
/// Most open folders and parents remembered; most card types in a filter.
const MAX_EXPANDED: usize = 10_000;
const MAX_TYPE_FILTERS: usize = 500;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum SortBy {
    #[default]
    Manual,
    Name,
    Created,
}

/// Filters and sort of the sidebar (step 3.8).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", default)]
pub struct SidebarView {
    pub kinds: Vec<DocumentKind>,
    pub type_ids: Vec<String>,
    pub sort: SortBy,
    pub reversed: bool,
    /// Only the documents visible in the wiki (M8).
    pub wiki_only: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", default)]
pub struct SidebarState {
    /// In pixels; `None`: the default width.
    pub width: Option<u32>,
    pub collapsed: bool,
    /// Keys of the open folders and parents (`f:<id>`, `d:<id>`).
    pub expanded: Vec<String>,
    pub view: SidebarView,
}

/// The sidebar's state as saved, or the default one.
pub async fn sidebar(pool: &SqlitePool) -> AppResult<SidebarState> {
    let Some(json) = queries::get(pool, SIDEBAR_KEY).await? else {
        return Ok(SidebarState::default());
    };
    Ok(serde_json::from_str(&json).unwrap_or_else(|error| {
        tracing::warn!(%error, "unreadable sidebar state, using the default one");
        SidebarState::default()
    }))
}

/// Saves the sidebar's state, bounded (width, list lengths).
pub async fn set_sidebar(pool: &SqlitePool, state: SidebarState) -> AppResult<SidebarState> {
    let mut state = state;
    state.width = state
        .width
        .map(|width| width.clamp(SIDEBAR_MIN_WIDTH, SIDEBAR_MAX_WIDTH));
    state.expanded.dedup();
    state.expanded.truncate(MAX_EXPANDED);
    state.view.type_ids.truncate(MAX_TYPE_FILTERS);
    state.view.kinds.dedup();
    let json = serde_json::to_string(&state)
        .map_err(|error| crate::error::AppError::Internal(error.to_string()))?;
    queries::set(pool, SIDEBAR_KEY, &json).await?;
    Ok(state)
}

const HOME_KEY: &str = "home";
/// A Home line is cut in twelfths; a block takes a quarter of it at least.
pub const HOME_COLUMNS: u8 = 12;
pub const HOME_MIN_SPAN: u8 = 3;
/// Most blocks on one line, and most lines, of the Home.
pub const HOME_LINE_BLOCKS: usize = 3;
const HOME_MAX_LINES: usize = 40;
/// Longest block id kept.
const HOME_ID_MAX: usize = 64;

/// What a block of the Home shows (docs/features/00-interface.md).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum HomeBlockKind {
    Graph,
    Recent,
    Manage,
    /// The chapters of Quill written last (#647).
    Chapters,
    /// The cards of a chosen type (#648).
    TypeCards,
}

/// The order of a list of the Home (#649). Each kind of block offers some.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum HomeSort {
    /// By name, A to Z.
    Name,
    /// Opened last first (the recent documents).
    Opened,
    /// Changed last first.
    Updated,
    /// Created last first.
    Newest,
    /// Created first first.
    Oldest,
}

/// Most items a list of the Home shows.
pub const HOME_MAX_COUNT: u8 = 24;
/// Most properties a card of a « Fiches d'un type » block shows.
pub const HOME_MAX_PROPERTIES: usize = 4;
/// Bounds of a block's height, in rows (#658, ADR 0023 addendum): the front
/// draws a row as 2.5 rem.
pub const HOME_MIN_ROWS: u8 = 4;
pub const HOME_MAX_ROWS: u8 = 30;

/// A block of the Home, on its line.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct HomeBlock {
    pub id: String,
    pub kind: HomeBlockKind,
    /// Its width, in twelfths of the line.
    pub span: u8,
    /// The order of its list. Absent: the kind's own.
    #[serde(default)]
    #[specta(optional)]
    pub sort: Option<HomeSort>,
    /// How many items its list shows. Absent: the kind's own.
    #[serde(default)]
    #[specta(optional)]
    pub count: Option<u8>,
    /// The type whose cards it shows (« Fiches d'un type »).
    #[serde(default)]
    #[specta(optional)]
    pub type_id: Option<String>,
    /// The properties its cards show, in order (« Fiches d'un type »).
    #[serde(default)]
    #[specta(optional)]
    pub properties: Option<Vec<String>>,
    /// Its height, in rows (#658). Absent: the height of its content.
    #[serde(default)]
    #[specta(optional)]
    pub rows: Option<u8>,
}

/// A line of the Home: one to three blocks; what they leave is a free place.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct HomeLine {
    pub blocks: Vec<HomeBlock>,
}

/// The blocks of the Home under its header, line by line (ADR 0023).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct HomeLayout {
    pub lines: Vec<HomeLine>,
}

/// The Home as read, before each block is checked on its own.
#[derive(Deserialize)]
struct RawHomeLayout {
    #[serde(default)]
    lines: Vec<RawHomeLine>,
}

#[derive(Deserialize)]
struct RawHomeLine {
    #[serde(default)]
    blocks: Vec<serde_json::Value>,
}

fn is_short_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= HOME_ID_MAX
}

/// The layout within its bounds: ids short and unique, widths between a
/// quarter and the whole line, heights of 4 to 30 rows, lists of 1 to 24
/// items, four properties at most, three blocks a line at most, and a line
/// wider than the whole shared equally. Empty lines are left out.
fn bound_home(layout: HomeLayout) -> HomeLayout {
    let mut seen = std::collections::HashSet::new();
    let lines = layout
        .lines
        .into_iter()
        .filter_map(|line| {
            let mut blocks: Vec<HomeBlock> = line
                .blocks
                .into_iter()
                .filter(|block| {
                    !block.id.is_empty()
                        && block.id.len() <= HOME_ID_MAX
                        && seen.insert(block.id.clone())
                })
                .take(HOME_LINE_BLOCKS)
                .map(|block| HomeBlock {
                    span: block.span.clamp(HOME_MIN_SPAN, HOME_COLUMNS),
                    count: block.count.map(|count| count.clamp(1, HOME_MAX_COUNT)),
                    rows: block
                        .rows
                        .map(|rows| rows.clamp(HOME_MIN_ROWS, HOME_MAX_ROWS)),
                    type_id: block.type_id.filter(|id| is_short_id(id)),
                    properties: block.properties.map(|ids| {
                        let mut kept: Vec<String> = Vec::new();
                        for id in ids {
                            if is_short_id(&id) && !kept.contains(&id) {
                                kept.push(id);
                            }
                        }
                        kept.truncate(HOME_MAX_PROPERTIES);
                        kept
                    }),
                    ..block
                })
                .collect();
            let used: u32 = blocks.iter().map(|block| u32::from(block.span)).sum();
            if used > u32::from(HOME_COLUMNS) {
                // At most three blocks: 12, 6 or 4 columns each.
                let share = HOME_COLUMNS / blocks.len().max(1) as u8;
                for block in &mut blocks {
                    block.span = share;
                }
            }
            (!blocks.is_empty()).then_some(HomeLine { blocks })
        })
        .take(HOME_MAX_LINES)
        .collect();
    HomeLayout { lines }
}

/// The Home's layout as saved, or `None` for the default one. A block that
/// cannot be read (a kind from a newer app) is left out, the others stay.
pub async fn home_layout(pool: &SqlitePool) -> AppResult<Option<HomeLayout>> {
    let Some(json) = queries::get(pool, HOME_KEY).await? else {
        return Ok(None);
    };
    let raw: RawHomeLayout = match serde_json::from_str(&json) {
        Ok(raw) => raw,
        Err(error) => {
            tracing::warn!(%error, "unreadable Home layout, using the default one");
            return Ok(None);
        }
    };
    let lines = raw
        .lines
        .into_iter()
        .map(|line| HomeLine {
            blocks: line
                .blocks
                .into_iter()
                .filter_map(|block| {
                    serde_json::from_value(block)
                        .inspect_err(
                            |error| tracing::warn!(%error, "unreadable Home block, left out"),
                        )
                        .ok()
                })
                .collect(),
        })
        .collect();
    Ok(Some(bound_home(HomeLayout { lines })))
}

/// Saves the Home's layout, bounded, and returns it as saved; `None` forgets
/// it, and the Home goes back to its default layout.
pub async fn set_home_layout(
    pool: &SqlitePool,
    layout: Option<HomeLayout>,
) -> AppResult<Option<HomeLayout>> {
    let Some(layout) = layout else {
        queries::delete(pool, HOME_KEY).await?;
        return Ok(None);
    };
    let layout = bound_home(layout);
    let json = serde_json::to_string(&layout)
        .map_err(|error| crate::error::AppError::Internal(error.to_string()))?;
    queries::set(pool, HOME_KEY, &json).await?;
    Ok(Some(layout))
}
