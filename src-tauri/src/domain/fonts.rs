//! The fonts of a world (ADR 0020): `.ttf` and `.otf` files of its `assets/`,
//! grouped by the family written in them, and the references to a font saved
//! in the world theme, the wiki, the stories and the maps.
//!
//! A font file is untrusted input: its size is bounded, it is only read by
//! `ttf-parser` (safe, never panics), and every text taken from it is cut to
//! a length and cleaned of its control characters.

use std::collections::HashMap;
use std::fs::File;
use std::io::Read;
use std::path::Path;
use std::sync::{Mutex, PoisonError};

use serde::Serialize;
use specta::Type;
use sqlx::SqlitePool;
use ttf_parser::{Face, Language, Permissions, PlatformId, Style, Tag, name_id};

use crate::db::assets as queries;
use crate::domain::media::{Asset, AssetUsage};
use crate::error::{AppError, AppResult};
use crate::world::assets as files;

/// Largest font file accepted, in bytes (a large CJK font is about 20 MB).
pub const MAX_FONT_BYTES: u64 = 50 * 1024 * 1024;
/// Longest family name, in characters.
pub const MAX_FAMILY_LEN: usize = 100;
/// Longest key of a font shipped with the app.
const MAX_KEY_LEN: usize = 60;
/// Longest copyright and licence kept from a file, in characters (the whole
/// SIL OFL is about 4 400).
const MAX_NOTICE_LEN: usize = 10_000;

const WORLD_PREFIX: &str = "world:";
const SYSTEM_PREFIX: &str = "system:";

/// A font as saved where one is chosen (ADR 0020): one string.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FontRef<'a> {
    /// A font shipped with the app, by its key (`cinzel`, `ebGaramond`…).
    /// The front knows them; an unknown one shows the place's default.
    Shipped(&'a str),
    /// A font of the world, by family: `world:<family>`.
    World(&'a str),
    /// A font of this PC, by family: `system:<family>`.
    System(&'a str),
}

impl<'a> FontRef<'a> {
    /// Reads a reference; `None` when it is malformed.
    pub fn parse(value: &'a str) -> Option<Self> {
        if let Some(family) = value.strip_prefix(WORLD_PREFIX) {
            return is_family(family).then_some(Self::World(family));
        }
        if let Some(family) = value.strip_prefix(SYSTEM_PREFIX) {
            return is_family(family).then_some(Self::System(family));
        }
        let key = !value.is_empty()
            && value.len() <= MAX_KEY_LEN
            && value.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
        key.then_some(Self::Shipped(value))
    }
}

/// Whether `value` names a font of the world or of this PC, well formed or not.
pub fn has_prefix(value: &str) -> bool {
    value.starts_with(WORLD_PREFIX) || value.starts_with(SYSTEM_PREFIX)
}

/// The reference of the world's family `family`.
pub fn world_ref(family: &str) -> String {
    format!("{WORLD_PREFIX}{family}")
}

fn is_family(family: &str) -> bool {
    !family.is_empty()
        && family.trim() == family
        && family.chars().count() <= MAX_FAMILY_LEN
        && !family.chars().any(char::is_control)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum FontStyle {
    Normal,
    Italic,
    Oblique,
}

/// What the file lets be done with it (`OS/2.fsType`), from the most to the
/// least permissive.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum FontEmbedding {
    /// Embedded anywhere.
    Installable,
    /// Embedded in documents that can be edited.
    Editable,
    /// Embedded in documents to view and print: a PDF, not an ePub or a site.
    PreviewAndPrint,
    /// Never embedded. Also a file that does not say, or says it badly.
    Restricted,
}

/// What an export does with a font (ADR 0020).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum FontUse {
    /// Its files go with the export.
    Embedded,
    /// Only its name: the reader's device shows it if it has it.
    Named,
    /// Another font takes its place.
    Replaced,
}

/// What a PDF does with a font. Typst only embeds the glyphs used: a font
/// that must stay whole cannot go in (ADR 0020, addendum).
fn pdf_use(embedding: FontEmbedding, subsetting: bool) -> FontUse {
    if subsetting && embedding <= FontEmbedding::PreviewAndPrint {
        FontUse::Embedded
    } else {
        FontUse::Replaced
    }
}

/// What an ePub does with a font. Its files go in whole.
fn epub_use(embedding: FontEmbedding) -> FontUse {
    match embedding {
        FontEmbedding::Installable | FontEmbedding::Editable => FontUse::Embedded,
        FontEmbedding::PreviewAndPrint => FontUse::Named,
        FontEmbedding::Restricted => FontUse::Replaced,
    }
}

/// What a font file says about itself.
#[derive(Debug, Clone, PartialEq)]
pub struct FontFace {
    pub family: String,
    /// Name of the style (`Bold Italic`), empty when the file has none.
    pub style_name: String,
    pub style: FontStyle,
    /// Weights covered: the same twice, unless the font is variable.
    pub weight_min: u16,
    pub weight_max: u16,
    pub embedding: FontEmbedding,
    /// False: the file may only be embedded whole.
    pub subsetting: bool,
    pub copyright: Option<String>,
    pub licence: Option<String>,
    pub licence_url: Option<String>,
}

/// A font file of the world.
#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct WorldFontFile {
    /// `<sha256>.<ext>`, used by `useAssetUrl`.
    pub asset_id: String,
    /// Name of the asset, for display.
    pub name: String,
    /// Size in bytes (u64 has no safe JS type).
    pub size: f64,
    /// Name of the style (`Bold Italic`), empty when the file has none.
    pub style_name: String,
    pub style: FontStyle,
    /// Weights covered: the same twice, unless the font is variable.
    pub weight_min: u16,
    pub weight_max: u16,
    pub embedding: FontEmbedding,
    /// False: the file may only be embedded whole.
    pub subsetting: bool,
    pub copyright: Option<String>,
    pub licence: Option<String>,
    pub licence_url: Option<String>,
    /// A more recent file of the family has the same style and weight: that
    /// one is used, this one never is.
    pub replaced: bool,
}

/// A font of the world: the files of one family.
#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct WorldFont {
    pub family: String,
    /// The least permissive of the files used.
    pub embedding: FontEmbedding,
    /// False when one of the files used may only be embedded whole.
    pub subsetting: bool,
    /// What the book exports do with it, from the two fields above.
    pub pdf: FontUse,
    pub epub: FontUse,
    /// Upright first, from the lightest to the heaviest.
    pub files: Vec<WorldFontFile>,
}

/// Result of a font import.
#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ImportedFont {
    pub asset: Asset,
    /// The family the file joined.
    pub family: String,
    /// False when the same file was already in the world.
    pub created: bool,
}

/// Lower-case extension of a file that holds a font, or claims to.
fn font_extension(path: &Path) -> Option<String> {
    let extension = path.extension()?.to_str()?.to_ascii_lowercase();
    matches!(
        extension.as_str(),
        "ttf" | "otf" | "ttc" | "otc" | "woff" | "woff2"
    )
    .then_some(extension)
}

fn is_world_font_id(id: &str) -> bool {
    matches!(
        font_extension(Path::new(id)).as_deref(),
        Some("ttf" | "otf")
    )
}

/// The bytes of a font file, if it is not too large.
fn read_bounded(path: &Path) -> AppResult<Vec<u8>> {
    let mut data = Vec::new();
    // One byte more than the limit: enough to know it is passed.
    File::open(path)?
        .take(MAX_FONT_BYTES + 1)
        .read_to_end(&mut data)?;
    if data.len() as u64 > MAX_FONT_BYTES {
        return Err(AppError::FontTooLarge(format!("{MAX_FONT_BYTES} bytes")));
    }
    Ok(data)
}

/// Reads a `.ttf` or `.otf` file before it enters the world. Refuses web
/// fonts (WOFF, WOFF2), collections (TTC), unreadable and oversized files.
pub fn check_file(path: &Path) -> AppResult<FontFace> {
    read_file(path).map(|(_, face)| face)
}

/// `check_file`, with the bytes read.
pub fn read_file(path: &Path) -> AppResult<(Vec<u8>, FontFace)> {
    match font_extension(path).as_deref() {
        Some("ttf" | "otf") => {
            let data = read_bounded(path)?;
            let face = read_face(&data)?;
            Ok((data, face))
        }
        extension => Err(AppError::FontFormatUnsupported(format!(
            "not a .ttf or .otf file: {}",
            extension.unwrap_or_default()
        ))),
    }
}

/// `check_file`, for a file that only may be a font: any other file passes.
pub fn check_if_font(path: &Path) -> AppResult<()> {
    if path.is_file() && font_extension(path).is_some() {
        check_file(path)?;
    }
    Ok(())
}

/// What the font `data` says about itself.
pub fn read_face(data: &[u8]) -> AppResult<FontFace> {
    // The content decides, whatever the extension says.
    if let Some(format) = match data.get(..4) {
        Some(b"wOFF") => Some("WOFF"),
        Some(b"wOF2") => Some("WOFF2"),
        Some(b"ttcf") => Some("font collection"),
        _ => None,
    } {
        return Err(AppError::FontFormatUnsupported(format.into()));
    }
    let face = Face::parse(data, 0).map_err(|error| AppError::FontUnreadable(error.to_string()))?;
    if face.number_of_glyphs() == 0 {
        return Err(AppError::FontUnreadable("the font has no glyph".into()));
    }
    let family = [
        name_id::TYPOGRAPHIC_FAMILY,
        name_id::FAMILY,
        name_id::FULL_NAME,
        name_id::POST_SCRIPT_NAME,
    ]
    .into_iter()
    .find_map(|id| name(&face, id, MAX_FAMILY_LEN))
    .ok_or_else(|| AppError::FontUnreadable("the font has no name".into()))?;
    let (weight_min, weight_max) = weights(&face);
    Ok(FontFace {
        family,
        style_name: name(&face, name_id::TYPOGRAPHIC_SUBFAMILY, MAX_FAMILY_LEN)
            .or_else(|| name(&face, name_id::SUBFAMILY, MAX_FAMILY_LEN))
            .unwrap_or_default(),
        style: match face.style() {
            Style::Normal => FontStyle::Normal,
            Style::Italic => FontStyle::Italic,
            Style::Oblique => FontStyle::Oblique,
        },
        weight_min,
        weight_max,
        embedding: embedding(&face),
        subsetting: face.is_subsetting_allowed(),
        copyright: name(&face, name_id::COPYRIGHT_NOTICE, MAX_NOTICE_LEN),
        licence: name(&face, name_id::LICENSE, MAX_NOTICE_LEN),
        licence_url: name(&face, name_id::LICENSE_URL, MAX_NOTICE_LEN),
    })
}

/// The embedding rights. A font allowed as bitmaps only has outlines that may
/// not be embedded, and a missing or contradictory value gives no right.
fn embedding(face: &Face) -> FontEmbedding {
    if !face.is_outline_embedding_allowed() {
        return FontEmbedding::Restricted;
    }
    match face.permissions() {
        Some(Permissions::Installable) => FontEmbedding::Installable,
        Some(Permissions::Editable) => FontEmbedding::Editable,
        Some(Permissions::PreviewAndPrint) => FontEmbedding::PreviewAndPrint,
        Some(Permissions::Restricted) | None => FontEmbedding::Restricted,
    }
}

/// The weights covered: the `wght` axis of a variable font, or its weight.
fn weights(face: &Face) -> (u16, u16) {
    let weight = |value: f32| value.clamp(1.0, 1000.0).round() as u16;
    let axis = face
        .variation_axes()
        .into_iter()
        .find(|axis| axis.tag == Tag::from_bytes(b"wght"));
    match axis {
        Some(axis) if axis.min_value <= axis.max_value => {
            (weight(axis.min_value), weight(axis.max_value))
        }
        _ => {
            let weight = face.weight().to_number().clamp(1, 1000);
            (weight, weight)
        }
    }
}

/// The name `id` of the font: in English when it has one, cleaned and cut.
fn name(face: &Face, id: u16, max: usize) -> Option<String> {
    face.names()
        .into_iter()
        .filter(|name| name.name_id == id)
        .filter_map(|name| {
            let rank = match (name.platform_id, name.language()) {
                (PlatformId::Windows, Language::English_UnitedStates) => 0,
                (PlatformId::Unicode, _) => 1,
                (PlatformId::Windows, _) => 2,
                _ => 3,
            };
            let text = name.to_string().or_else(|| {
                // An old font may only have Macintosh names, in Mac Roman:
                // read when they are plain ASCII.
                (name.platform_id == PlatformId::Macintosh && name.name.is_ascii())
                    .then(|| String::from_utf8_lossy(name.name).into_owned())
            })?;
            let text: String = text
                .chars()
                .map(|c| if c.is_control() { ' ' } else { c })
                .collect();
            let text: String = text.trim().chars().take(max).collect();
            let text = text.trim_end();
            (!text.is_empty()).then(|| (rank, text.to_owned()))
        })
        .min_by_key(|(rank, _)| *rank)
        .map(|(_, text)| text)
}

/// What each font file says, kept for the session: a file is named by its
/// content, so it never changes. `None`: not a font that can be read.
#[derive(Debug, Default)]
pub struct FontCache(Mutex<HashMap<String, Option<FontFace>>>);

impl FontCache {
    fn get(&self, id: &str) -> Option<Option<FontFace>> {
        self.0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .get(id)
            .cloned()
    }

    fn set(&self, id: &str, face: Option<FontFace>) {
        self.0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .insert(id.to_owned(), face);
    }

    /// The font of the asset `id`, read once. `None`: unreadable or missing.
    async fn face(&self, assets_dir: &Path, id: &str) -> AppResult<Option<FontFace>> {
        if let Some(known) = self.get(id) {
            return Ok(known);
        }
        let path = files::resolve(assets_dir, id)?;
        let read = tokio::task::spawn_blocking(move || check_file(&path))
            .await
            .map_err(|error| AppError::Internal(format!("font task failed: {error}")))?;
        let face = match read {
            Ok(face) => Some(face),
            Err(error) => {
                tracing::warn!(%error, %id, "unreadable font in the world");
                // A file missing or locked may come back: not remembered.
                if matches!(error, AppError::Io(_)) {
                    return Ok(None);
                }
                None
            }
        };
        self.set(id, face.clone());
        Ok(face)
    }
}

/// The fonts of the world, by family name. Unreadable files are left out.
pub async fn list(
    pool: &SqlitePool,
    assets_dir: &Path,
    cache: &FontCache,
) -> AppResult<Vec<WorldFont>> {
    let mut fonts: Vec<WorldFont> = Vec::new();
    // Newest first: the first file of a style and weight is the one used.
    for row in queries::list(pool, None, None).await? {
        if !is_world_font_id(&row.id) {
            continue;
        }
        let Some(face) = cache.face(assets_dir, &row.id).await? else {
            continue;
        };
        let index = match fonts.iter().position(|font| font.family == face.family) {
            Some(index) => index,
            None => {
                fonts.push(WorldFont {
                    family: face.family.clone(),
                    embedding: face.embedding,
                    subsetting: true,
                    pdf: FontUse::Replaced,
                    epub: FontUse::Replaced,
                    files: Vec::new(),
                });
                fonts.len() - 1
            }
        };
        let font = &mut fonts[index];
        let replaced = font.files.iter().any(|file| {
            (file.style, file.weight_min, file.weight_max)
                == (face.style, face.weight_min, face.weight_max)
        });
        if !replaced {
            font.embedding = font.embedding.max(face.embedding);
            font.subsetting &= face.subsetting;
        }
        font.files.push(WorldFontFile {
            asset_id: row.id,
            name: row.name,
            size: row.size as f64,
            style_name: face.style_name,
            style: face.style,
            weight_min: face.weight_min,
            weight_max: face.weight_max,
            embedding: face.embedding,
            subsetting: face.subsetting,
            copyright: face.copyright,
            licence: face.licence,
            licence_url: face.licence_url,
            replaced,
        });
    }
    for font in &mut fonts {
        font.pdf = pdf_use(font.embedding, font.subsetting);
        font.epub = epub_use(font.embedding);
        font.files
            .sort_by_key(|file| (file.style, file.weight_min, file.weight_max, file.replaced));
    }
    fonts.sort_by_cached_key(|font| (font.family.to_lowercase(), font.family.clone()));
    Ok(fonts)
}

/// The family that uses the font asset `id`; `None` for any other asset, and
/// for a file replaced by a more recent one.
pub fn family_using<'a>(fonts: &'a [WorldFont], id: &str) -> Option<&'a str> {
    fonts
        .iter()
        .find(|font| {
            font.files
                .iter()
                .any(|file| file.asset_id == id && !file.replaced)
        })
        .map(|font| font.family.as_str())
}

/// Checks a reference being saved: well formed and, for a font of the world,
/// in the world when it is picked. One already saved there stays accepted
/// after its files are deleted, so the other settings can still be changed.
pub async fn check_choice(
    pool: &SqlitePool,
    assets_dir: &Path,
    cache: &FontCache,
    chosen: &str,
    saved: Option<&str>,
) -> AppResult<()> {
    if saved == Some(chosen) {
        return Ok(());
    }
    match FontRef::parse(chosen) {
        None => Err(AppError::InvalidInput(format!("invalid font: {chosen:?}"))),
        Some(FontRef::World(family)) => {
            let known = list(pool, assets_dir, cache)
                .await?
                .iter()
                .any(|font| font.family == family);
            if known {
                Ok(())
            } else {
                Err(AppError::InvalidInput(format!(
                    "font not in this world: {family:?}"
                )))
            }
        }
        Some(FontRef::Shipped(_) | FontRef::System(_)) => Ok(()),
    }
}

/// Where the world's family `family` is used in its database: the wiki, the
/// stories and the maps. The caller adds the world's own theme.
pub async fn usages(pool: &SqlitePool, family: &str) -> AppResult<Vec<AssetUsage>> {
    let font = world_ref(family);
    let mut usages = Vec::new();
    if crate::db::wiki::uses_font(pool, &font).await? {
        usages.push(AssetUsage::WikiFont);
    }
    for row in crate::db::quill::stories_using_font(pool, &font).await? {
        usages.push(AssetUsage::StoryFont {
            story_id: row.id,
            story_title: row.story_title,
        });
    }
    for row in crate::db::maps::using_font(pool, &font).await? {
        usages.push(AssetUsage::MapFont {
            map_id: row.id,
            map_title: row.title,
            in_trash: row.in_trash,
        });
    }
    Ok(usages)
}

#[cfg(test)]
mod tests;
