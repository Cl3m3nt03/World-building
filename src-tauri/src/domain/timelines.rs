//! The world's timelines (docs/features/09-frise.md, M11, ADR 0011): a
//! document made of tracks, with events (a date) and periods (two dates) on
//! them. Dates are whole days from the year 0 of the world's calendar, with
//! their precision. An item standing for a card makes the timeline cite it.

use serde::{Deserialize, Serialize};
use specta::Type;
use sqlx::{Sqlite, SqlitePool, Transaction};
use uuid::Uuid;

use crate::db;
use crate::db::timelines::{self as queries, ItemRow, TrackRow};
use crate::domain::documents::{self, DocumentKind, now, validate_title};
use crate::domain::links::{self, LinkKind};
use crate::domain::properties::PropertyDate;
use crate::domain::tree;
use crate::error::{AppError, AppResult};

/// Longest track name and item title, in characters.
pub const MAX_NAME: usize = 120;
/// Longest item description, in characters.
pub const MAX_DESCRIPTION: usize = 4000;
/// Most tracks a timeline holds.
pub const MAX_TRACKS: usize = 50;
/// Most tags on an item, and the longest tag in characters.
pub const MAX_TAGS: usize = 20;
pub const MAX_TAG: usize = 40;
/// The colour keys a track or an item may take (the card types' palette).
pub const COLORS: [&str; 9] = [
    "red", "orange", "amber", "green", "teal", "blue", "violet", "pink", "slate",
];

/// What the date of an item names.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum DatePrecision {
    Year,
    Month,
    Day,
}

impl DatePrecision {
    fn as_str(self) -> &'static str {
        match self {
            Self::Year => "year",
            Self::Month => "month",
            Self::Day => "day",
        }
    }

    fn parse(value: &str) -> Self {
        match value {
            "month" => Self::Month,
            "day" => Self::Day,
            _ => Self::Year,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TimelineTrack {
    pub id: String,
    pub name: String,
    pub color: String,
}

/// An event (`end` none) or a period, on a track.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TimelineItem {
    pub id: String,
    pub track_id: String,
    /// The card the item stands for.
    pub card_id: Option<String>,
    pub title: String,
    pub color: String,
    pub description: String,
    /// Days from the year 0 of the world's calendar.
    pub start: i32,
    /// For a period: its last day (not before `start`).
    pub end: Option<i32>,
    pub precision: DatePrecision,
    /// An image of its own (a card's item shows the card's image without one).
    #[serde(default)]
    pub image_asset_id: Option<String>,
    /// Free tags, to filter the timeline by.
    #[serde(default)]
    pub tags: Vec<String>,
    /// Left out of the wiki.
    #[serde(default)]
    pub hidden: bool,
    /// A period standing for a card: its life, birth to death (ages are counted from it).
    #[serde(default)]
    pub life: bool,
}

/// An arrow from an item to another (« mène à »), on the same timeline.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TimelineLink {
    pub id: String,
    pub from: String,
    pub to: String,
}

/// The first and last dates set on a timeline by hand (#623): they frame its
/// view instead of its items. A date of the world's calendar each, like a
/// « Date » property's (ADR 0014); either may be left out.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TimelineBounds {
    /// Its first day is the timeline's first.
    pub from: Option<PropertyDate>,
    /// Its last day (the year's or the month's last, when less precise) is the timeline's last.
    pub to: Option<PropertyDate>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Timeline {
    pub id: String,
    pub title: String,
    /// Its first and last dates, when set.
    pub bounds: TimelineBounds,
    /// In order, from the top.
    pub tracks: Vec<TimelineTrack>,
    /// In time order.
    pub items: Vec<TimelineItem>,
    /// Cause and effect, oldest first.
    pub links: Vec<TimelineLink>,
}

fn invalid(message: impl Into<String>) -> AppError {
    AppError::InvalidInput(message.into())
}

fn check_name(name: &str, what: &str) -> AppResult<String> {
    let name = name.trim();
    if name.chars().count() > MAX_NAME {
        return Err(invalid(format!("{what} has at most {MAX_NAME} characters")));
    }
    Ok(name.to_owned())
}

fn check_color(color: &str) -> AppResult<()> {
    if COLORS.contains(&color) {
        Ok(())
    } else {
        Err(invalid(format!("unknown colour: {color}")))
    }
}

fn day(value: i64) -> i32 {
    i32::try_from(value).unwrap_or(if value < 0 { i32::MIN } else { i32::MAX })
}

fn item_of(row: ItemRow) -> TimelineItem {
    TimelineItem {
        id: row.id,
        track_id: row.track_id,
        card_id: row.card_id,
        title: row.title,
        color: row.color,
        description: row.description,
        start: day(row.start_day),
        end: row.end_day.map(day),
        precision: DatePrecision::parse(&row.precision),
        image_asset_id: row.image_asset_id,
        // Unreadable tags read as none.
        tags: serde_json::from_str(&row.tags).unwrap_or_default(),
        hidden: row.hidden,
        life: row.life,
    }
}

/// A bound as it is kept: a day without a precision names its year.
fn bound_of(day_value: Option<i64>, precision: Option<String>) -> Option<PropertyDate> {
    day_value.map(|value| PropertyDate {
        days: day(value),
        precision: DatePrecision::parse(precision.as_deref().unwrap_or("year")),
    })
}

fn bounds_of(row: queries::BoundsRow) -> TimelineBounds {
    TimelineBounds {
        from: bound_of(row.from_day, row.from_precision),
        to: bound_of(row.to_day, row.to_precision),
    }
}

/// The bounds as they are kept, once checked: the last date never comes
/// before the first (its last day is not checked here, as the Rust does
/// not know the calendar: a first day after it is what is refused).
fn bounds_row(bounds: &TimelineBounds) -> AppResult<queries::BoundsRow> {
    if let (Some(from), Some(to)) = (bounds.from, bounds.to)
        && to.days < from.days
    {
        return Err(invalid("a timeline cannot end before it starts"));
    }
    Ok(queries::BoundsRow {
        from_day: bounds.from.map(|date| i64::from(date.days)),
        from_precision: bounds.from.map(|date| date.precision.as_str().to_owned()),
        to_day: bounds.to.map(|date| i64::from(date.days)),
        to_precision: bounds.to.map(|date| date.precision.as_str().to_owned()),
    })
}

/// Sets (or clears) the first and last dates of a timeline.
pub async fn set_bounds(
    pool: &SqlitePool,
    id: &str,
    bounds: &TimelineBounds,
) -> AppResult<Timeline> {
    let row = bounds_row(bounds)?;
    let mut tx = db::begin_write(pool).await?;
    if queries::title(&mut *tx, id).await?.is_none() {
        return Err(invalid(format!("timeline not found: {id}")));
    }
    queries::set_bounds(&mut *tx, id, &row).await?;
    db::documents::touch(&mut tx, id, &now()).await?;
    tx.commit().await?;
    get(pool, id).await
}

/// The tags of an item, trimmed, without empty ones nor duplicates (case aside).
fn check_tags(tags: &[String]) -> AppResult<Vec<String>> {
    let mut kept: Vec<String> = Vec::new();
    for tag in tags {
        let tag = tag.trim();
        if tag.is_empty() {
            continue;
        }
        if tag.chars().count() > MAX_TAG {
            return Err(invalid(format!("a tag has at most {MAX_TAG} characters")));
        }
        if !kept
            .iter()
            .any(|other| other.to_lowercase() == tag.to_lowercase())
        {
            kept.push(tag.to_owned());
        }
    }
    if kept.len() > MAX_TAGS {
        return Err(invalid(format!("an item has at most {MAX_TAGS} tags")));
    }
    Ok(kept)
}

/// The timeline `id` with its tracks and items.
pub async fn get(pool: &SqlitePool, id: &str) -> AppResult<Timeline> {
    let title = queries::title(pool, id)
        .await?
        .ok_or_else(|| invalid(format!("timeline not found: {id}")))?;
    let tracks = queries::tracks(pool, id)
        .await?
        .into_iter()
        .map(|row| TimelineTrack {
            id: row.id,
            name: row.name,
            color: row.color,
        })
        .collect();
    let items = queries::items(pool, id)
        .await?
        .into_iter()
        .map(item_of)
        .collect();
    let bounds = queries::bounds(pool, id)
        .await?
        .map(bounds_of)
        .unwrap_or_default();
    Ok(Timeline {
        bounds,
        links: queries::links(pool, id)
            .await?
            .into_iter()
            .map(|row| TimelineLink {
                id: row.id,
                from: row.from_item,
                to: row.to_item,
            })
            .collect(),
        id: id.to_owned(),
        title,
        tracks,
        items,
    })
}

/// The timeline an item is on.
async fn timeline_of_item(tx: &mut Transaction<'_, Sqlite>, item: &str) -> AppResult<String> {
    let row = queries::item(&mut **tx, item)
        .await?
        .ok_or_else(|| invalid(format!("item not found: {item}")))?;
    Ok(track_of(tx, &row.track_id).await?.timeline_id)
}

/// Draws the arrow `link.from` → `link.to` (two items of one timeline). The
/// same arrow twice stays one.
pub async fn save_link(pool: &SqlitePool, link: &TimelineLink) -> AppResult<Timeline> {
    if Uuid::parse_str(&link.id).is_err() {
        return Err(invalid(format!("invalid link id: {}", link.id)));
    }
    if link.from == link.to {
        return Err(invalid("an item cannot lead to itself"));
    }
    let mut tx = db::begin_write(pool).await?;
    let timeline = timeline_of_item(&mut tx, &link.from).await?;
    if timeline_of_item(&mut tx, &link.to).await? != timeline {
        return Err(invalid("an arrow joins two items of one timeline"));
    }
    queries::insert_link(&mut *tx, &link.id, &timeline, &link.from, &link.to, &now()).await?;
    db::documents::touch(&mut tx, &timeline, &now()).await?;
    tx.commit().await?;
    get(pool, &timeline).await
}

pub async fn delete_link(pool: &SqlitePool, id: &str) -> AppResult<Timeline> {
    let mut tx = db::begin_write(pool).await?;
    let timeline = queries::delete_link(&mut *tx, id)
        .await?
        .ok_or_else(|| invalid(format!("link not found: {id}")))?;
    db::documents::touch(&mut tx, &timeline, &now()).await?;
    tx.commit().await?;
    get(pool, &timeline).await
}

/// The cards the timeline's items stand for are the targets of its links.
async fn relink(tx: &mut Transaction<'_, Sqlite>, timeline_id: &str) -> AppResult<()> {
    let mut cards: Vec<String> = queries::items(&mut **tx, timeline_id)
        .await?
        .into_iter()
        .filter_map(|item| item.card_id)
        .collect();
    cards.sort();
    cards.dedup();
    links::replace_in(tx, timeline_id, LinkKind::Timeline, None, &cards).await?;
    db::documents::touch(tx, timeline_id, &now()).await
}

async fn track_of(tx: &mut Transaction<'_, Sqlite>, id: &str) -> AppResult<TrackRow> {
    queries::track(&mut **tx, id)
        .await?
        .ok_or_else(|| invalid(format!("track not found: {id}")))
}

/// Creates a timeline named `title` with one track named `track_name` (both
/// translated by the front), between its `bounds` if any.
pub async fn create(
    pool: &SqlitePool,
    title: &str,
    track_name: &str,
    bounds: &TimelineBounds,
) -> AppResult<Timeline> {
    let title = validate_title(title)?;
    let track_name = check_name(track_name, "a track's name")?;
    let bounds = bounds_row(bounds)?;
    let mut tx = db::begin_write(pool).await?;
    let document = documents::create_in(&mut tx, DocumentKind::Timeline, &title).await?;
    queries::insert(&mut *tx, &document.id).await?;
    queries::set_bounds(&mut *tx, &document.id, &bounds).await?;
    queries::insert_track(
        &mut *tx,
        &TrackRow {
            id: Uuid::new_v4().to_string(),
            timeline_id: document.id.clone(),
            name: track_name,
            color: "slate".to_owned(),
            sort_order: 0,
        },
    )
    .await?;
    tx.commit().await?;
    get(pool, &document.id).await
}

pub async fn add_track(
    pool: &SqlitePool,
    timeline_id: &str,
    name: &str,
    color: &str,
) -> AppResult<Timeline> {
    let name = check_name(name, "a track's name")?;
    check_color(color)?;
    let mut tx = db::begin_write(pool).await?;
    if queries::title(&mut *tx, timeline_id).await?.is_none() {
        return Err(invalid(format!("timeline not found: {timeline_id}")));
    }
    let tracks = queries::tracks(&mut *tx, timeline_id).await?;
    if tracks.len() >= MAX_TRACKS {
        return Err(invalid(format!(
            "a timeline holds at most {MAX_TRACKS} tracks"
        )));
    }
    queries::insert_track(
        &mut *tx,
        &TrackRow {
            id: Uuid::new_v4().to_string(),
            timeline_id: timeline_id.to_owned(),
            name,
            color: color.to_owned(),
            sort_order: i64::try_from(tracks.len()).unwrap_or(i64::MAX),
        },
    )
    .await?;
    db::documents::touch(&mut tx, timeline_id, &now()).await?;
    tx.commit().await?;
    get(pool, timeline_id).await
}

pub async fn update_track(
    pool: &SqlitePool,
    id: &str,
    name: &str,
    color: &str,
) -> AppResult<Timeline> {
    let name = check_name(name, "a track's name")?;
    check_color(color)?;
    let mut tx = db::begin_write(pool).await?;
    let track = track_of(&mut tx, id).await?;
    queries::update_track(&mut *tx, id, &name, color).await?;
    db::documents::touch(&mut tx, &track.timeline_id, &now()).await?;
    tx.commit().await?;
    get(pool, &track.timeline_id).await
}

/// Moves a track to `index` among its timeline's.
pub async fn move_track(pool: &SqlitePool, id: &str, index: u32) -> AppResult<Timeline> {
    let mut tx = db::begin_write(pool).await?;
    let track = track_of(&mut tx, id).await?;
    let mut ids: Vec<String> = queries::tracks(&mut *tx, &track.timeline_id)
        .await?
        .into_iter()
        .map(|row| row.id)
        .filter(|other| other != id)
        .collect();
    let at = usize::try_from(index).unwrap_or(usize::MAX).min(ids.len());
    ids.insert(at, id.to_owned());
    for (order, track_id) in ids.iter().enumerate() {
        queries::set_track_order(&mut *tx, track_id, i64::try_from(order).unwrap_or(i64::MAX))
            .await?;
    }
    db::documents::touch(&mut tx, &track.timeline_id, &now()).await?;
    tx.commit().await?;
    get(pool, &track.timeline_id).await
}

/// Deletes a track and its items; a timeline keeps at least one track.
pub async fn delete_track(pool: &SqlitePool, id: &str) -> AppResult<Timeline> {
    let mut tx = db::begin_write(pool).await?;
    let track = track_of(&mut tx, id).await?;
    if queries::tracks(&mut *tx, &track.timeline_id).await?.len() <= 1 {
        return Err(invalid("a timeline keeps at least one track"));
    }
    queries::delete_track(&mut *tx, id).await?;
    relink(&mut tx, &track.timeline_id).await?;
    tx.commit().await?;
    get(pool, &track.timeline_id).await
}

/// Adds the item (a new id) or changes it (an existing one), once checked.
pub async fn save_item(pool: &SqlitePool, item: &TimelineItem) -> AppResult<Timeline> {
    let title = check_name(&item.title, "an item's title")?;
    check_color(&item.color)?;
    if item.description.chars().count() > MAX_DESCRIPTION {
        return Err(invalid(format!(
            "a description has at most {MAX_DESCRIPTION} characters"
        )));
    }
    if item.end.is_some_and(|end| end < item.start) {
        return Err(invalid("a period cannot end before it starts"));
    }
    if Uuid::parse_str(&item.id).is_err() {
        return Err(invalid(format!("invalid item id: {}", item.id)));
    }
    let tags = check_tags(&item.tags)?;
    if let Some(asset) = &item.image_asset_id
        && !crate::world::assets::is_valid_id(asset)
    {
        return Err(invalid(format!("invalid asset id: {asset}")));
    }
    if let Some(card) = &item.card_id
        && !queries::is_card(pool, card).await?
    {
        return Err(invalid(format!("card not found: {card}")));
    }
    let mut tx = db::begin_write(pool).await?;
    let track = track_of(&mut tx, &item.track_id).await?;
    let existing = queries::item(&mut *tx, &item.id).await?;
    // An item moves between the tracks of its own timeline only.
    let old_timeline = match &existing {
        Some(row) => Some(track_of(&mut tx, &row.track_id).await?.timeline_id),
        None => None,
    };
    if old_timeline
        .as_ref()
        .is_some_and(|old| *old != track.timeline_id)
    {
        return Err(invalid("an item stays on its timeline"));
    }
    let now = now();
    queries::upsert_item(
        &mut *tx,
        &ItemRow {
            id: item.id.clone(),
            track_id: item.track_id.clone(),
            card_id: item.card_id.clone(),
            title,
            color: item.color.clone(),
            description: item.description.clone(),
            start_day: i64::from(item.start),
            end_day: item.end.map(i64::from),
            precision: item.precision.as_str().to_owned(),
            image_asset_id: item.image_asset_id.clone(),
            tags: serde_json::to_string(&tags)
                .map_err(|error| AppError::Internal(format!("tags: {error}")))?,
            hidden: item.hidden,
            // Only a period standing for a card can be a life.
            life: item.life && item.end.is_some() && item.card_id.is_some(),
            created_at: existing.map_or_else(|| now.clone(), |row| row.created_at),
            updated_at: now,
        },
    )
    .await?;
    relink(&mut tx, &track.timeline_id).await?;
    tx.commit().await?;
    get(pool, &track.timeline_id).await
}

pub async fn delete_item(pool: &SqlitePool, id: &str) -> AppResult<Timeline> {
    let mut tx = db::begin_write(pool).await?;
    let row = queries::item(&mut *tx, id)
        .await?
        .ok_or_else(|| invalid(format!("item not found: {id}")))?;
    let track = track_of(&mut tx, &row.track_id).await?;
    queries::delete_item(&mut *tx, id).await?;
    relink(&mut tx, &track.timeline_id).await?;
    tx.commit().await?;
    get(pool, &track.timeline_id).await
}

/// Copies a timeline (its bounds, tracks and items, new ids) as `title`, right
/// after it; the copy cites the same cards.
pub async fn duplicate(pool: &SqlitePool, id: &str, title: &str) -> AppResult<Timeline> {
    let title = validate_title(title)?;
    let mut tx = db::begin_write(pool).await?;
    if queries::title(&mut *tx, id).await?.is_none() {
        return Err(invalid(format!("timeline not found: {id}")));
    }
    let document = documents::create_in(&mut tx, DocumentKind::Timeline, &title).await?;
    queries::insert(&mut *tx, &document.id).await?;
    if let Some(bounds) = queries::bounds(&mut *tx, id).await? {
        queries::set_bounds(&mut *tx, &document.id, &bounds).await?;
    }
    let mut tracks = std::collections::HashMap::new();
    for track in queries::tracks(&mut *tx, id).await? {
        let copy = Uuid::new_v4().to_string();
        tracks.insert(track.id.clone(), copy.clone());
        queries::insert_track(
            &mut *tx,
            &TrackRow {
                id: copy,
                timeline_id: document.id.clone(),
                ..track
            },
        )
        .await?;
    }
    let now = now();
    let mut items = std::collections::HashMap::new();
    for item in queries::items(&mut *tx, id).await? {
        let Some(track_id) = tracks.get(&item.track_id).cloned() else {
            continue;
        };
        let copy = Uuid::new_v4().to_string();
        items.insert(item.id.clone(), copy.clone());
        queries::upsert_item(
            &mut *tx,
            &ItemRow {
                id: copy,
                track_id,
                created_at: now.clone(),
                updated_at: now.clone(),
                ..item
            },
        )
        .await?;
    }
    for link in queries::links(&mut *tx, id).await? {
        if let (Some(from), Some(to)) = (items.get(&link.from_item), items.get(&link.to_item)) {
            let copy = Uuid::new_v4().to_string();
            queries::insert_link(&mut *tx, &copy, &document.id, from, to, &now).await?;
        }
    }
    relink(&mut tx, &document.id).await?;
    tree::place_after(&mut tx, id, &document.id).await?;
    tx.commit().await?;
    get(pool, &document.id).await
}

#[cfg(test)]
mod tests;
