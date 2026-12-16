//! Queries of the wiki (migration 0017).

use sqlx::SqlitePool;

use crate::error::AppResult;

pub struct SettingsRow {
    pub title: String,
    pub description: String,
    pub banner_asset_id: Option<String>,
    pub banner_focus_x: i64,
    pub banner_focus_y: i64,
    pub featured: String,
    pub theme: String,
}

/// A page of the wiki: a live card, map or timeline marked visible.
pub struct PageRow {
    pub id: String,
    pub kind: String,
    pub title: String,
    pub type_id: Option<String>,
    pub image_asset_id: Option<String>,
    pub image_focus_x: Option<i64>,
    pub image_focus_y: Option<i64>,
    pub aliases: Option<String>,
}

pub async fn settings(pool: &SqlitePool) -> AppResult<SettingsRow> {
    Ok(sqlx::query_as!(
        SettingsRow,
        "SELECT title, description, banner_asset_id, banner_focus_x, banner_focus_y, featured, theme
         FROM wiki_settings WHERE id = 1"
    )
    .fetch_one(pool)
    .await?)
}

pub async fn save_settings(pool: &SqlitePool, row: &SettingsRow) -> AppResult<()> {
    sqlx::query!(
        "UPDATE wiki_settings SET title = ?, description = ?, banner_asset_id = ?,
                banner_focus_x = ?, banner_focus_y = ?, featured = ?, theme = ? WHERE id = 1",
        row.title,
        row.description,
        row.banner_asset_id,
        row.banner_focus_x,
        row.banner_focus_y,
        row.featured,
        row.theme
    )
    .execute(pool)
    .await?;
    Ok(())
}

/// Marks a card, a map or a timeline visible in the wiki or not; whether it was found.
pub async fn set_visible(pool: &SqlitePool, id: &str, visible: bool) -> AppResult<bool> {
    let visible = i64::from(visible);
    let done = sqlx::query!(
        "UPDATE documents SET wiki_visible = ? WHERE id = ? AND kind IN ('card', 'map', 'timeline')",
        visible,
        id
    )
    .execute(pool)
    .await?;
    Ok(done.rows_affected() > 0)
}

/// The wiki's pages: live cards, maps and timelines marked visible, by title.
pub async fn pages(pool: &SqlitePool) -> AppResult<Vec<PageRow>> {
    Ok(sqlx::query_as!(
        PageRow,
        r#"SELECT d.id AS "id!", d.kind AS "kind!", d.title AS "title!", c.type_id,
                  c.image_asset_id, c.image_focus_x, c.image_focus_y, c.aliases
           FROM documents d LEFT JOIN cards c ON c.document_id = d.id
           WHERE d.wiki_visible = 1 AND d.trashed_at IS NULL
             AND d.kind IN ('card', 'map', 'timeline')
           ORDER BY d.title COLLATE NOCASE, d.created_at"#
    )
    .fetch_all(pool)
    .await?)
}

/// Whether `font` is the wiki's font of the titles or of the text.
pub async fn uses_font(pool: &SqlitePool, font: &str) -> AppResult<bool> {
    Ok(sqlx::query_scalar!(
        r#"SELECT COUNT(*) AS "count!: i64" FROM wiki_settings
           WHERE json_extract(theme, '$.headingFont') = ?1
              OR json_extract(theme, '$.bodyFont') = ?1"#,
        font
    )
    .fetch_one(pool)
    .await?
        > 0)
}

/// Whether the wiki's banner is the asset `asset_id`.
pub async fn is_banner(pool: &SqlitePool, asset_id: &str) -> AppResult<bool> {
    Ok(sqlx::query_scalar!(
        r#"SELECT COUNT(*) AS "count!: i64" FROM wiki_settings WHERE banner_asset_id = ?"#,
        asset_id
    )
    .fetch_one(pool)
    .await?
        > 0)
}
