//! The reading font of a book and what each format does with it (ADR 0020):
//! a font shipped with the app, or the files of a font of the world, with
//! the rights they declare.

use std::path::Path;

use sqlx::SqlitePool;

use crate::domain::fonts::{self, FontCache, FontFace, FontRef, FontUse};
use crate::error::AppResult;
use crate::world::assets;

/// A file of a font shipped with the app.
pub struct ShippedFile {
    /// Its name in an ePub.
    pub name: &'static str,
    pub bytes: &'static [u8],
}

/// A reading font shipped with the app (SIL OFL).
pub struct ShippedFont {
    pub key: &'static str,
    /// Its family, as its files say it.
    pub family: &'static str,
    /// The CSS generic family behind it.
    pub generic: &'static str,
    pub files: &'static [ShippedFile],
    /// Its copyright and the text of its licence.
    pub licence: &'static str,
}

macro_rules! shipped_file {
    ($name:literal) => {
        ShippedFile {
            name: $name,
            bytes: include_bytes!(concat!("../../../fonts/", $name)),
        }
    };
}

/// The reading fonts, the default first (licences in `licenses/fonts/`).
pub const SHIPPED: [ShippedFont; 6] = [
    ShippedFont {
        key: "garamond",
        family: "EB Garamond",
        generic: "Georgia, serif",
        files: &[
            shipped_file!("EBGaramond.ttf"),
            shipped_file!("EBGaramond-Italic.ttf"),
        ],
        licence: include_str!("../../../../licenses/fonts/EB-Garamond-OFL.txt"),
    },
    ShippedFont {
        key: "inter",
        family: "Inter",
        generic: "sans-serif",
        files: &[
            shipped_file!("Inter.ttf"),
            shipped_file!("Inter-Italic.ttf"),
        ],
        licence: include_str!("../../../../licenses/fonts/Inter-OFL.txt"),
    },
    ShippedFont {
        key: "cinzel",
        family: "Cinzel",
        generic: "serif",
        files: &[shipped_file!("Cinzel.ttf")],
        licence: include_str!("../../../../licenses/fonts/Cinzel-OFL.txt"),
    },
    ShippedFont {
        key: "playfair",
        family: "Playfair Display",
        generic: "serif",
        files: &[
            shipped_file!("PlayfairDisplay.ttf"),
            shipped_file!("PlayfairDisplay-Italic.ttf"),
        ],
        licence: include_str!("../../../../licenses/fonts/Playfair-Display-OFL.txt"),
    },
    ShippedFont {
        key: "lora",
        family: "Lora",
        generic: "serif",
        files: &[shipped_file!("Lora.ttf"), shipped_file!("Lora-Italic.ttf")],
        licence: include_str!("../../../../licenses/fonts/Lora-OFL.txt"),
    },
    ShippedFont {
        key: "source-serif",
        family: "Source Serif 4",
        generic: "serif",
        files: &[
            shipped_file!("SourceSerif4.ttf"),
            shipped_file!("SourceSerif4-Italic.ttf"),
        ],
        licence: include_str!("../../../../licenses/fonts/Source-Serif-4-OFL.txt"),
    },
];

/// The shipped font of `key`; the default one for anything else. It is also
/// the one behind a font of the world, as in the reading preview.
pub fn shipped(key: &str) -> &'static ShippedFont {
    SHIPPED
        .iter()
        .find(|font| font.key == key)
        .unwrap_or(&SHIPPED[0])
}

/// A file of a font of the world.
#[derive(Debug, Clone, PartialEq)]
pub struct WorldFile {
    /// `ttf` or `otf`.
    pub extension: &'static str,
    pub bytes: Vec<u8>,
    pub face: FontFace,
}

/// A font of the world, read for an export.
#[derive(Debug, Clone, PartialEq)]
pub struct WorldBookFont {
    pub family: String,
    pub pdf: FontUse,
    pub epub: FontUse,
    /// The files used; empty when no format may take them.
    pub files: Vec<WorldFile>,
}

/// The font of the world that `chosen` names, with its files. `None` for a
/// shipped font, and for one no longer in the world: the book is then set in
/// the shipped font `shipped(chosen)`, as the app says before the export.
pub async fn of_world(
    pool: &SqlitePool,
    assets_dir: &Path,
    cache: &FontCache,
    chosen: &str,
) -> AppResult<Option<WorldBookFont>> {
    let Some(FontRef::World(family)) = FontRef::parse(chosen) else {
        return Ok(None);
    };
    let Some(font) = fonts::list(pool, assets_dir, cache)
        .await?
        .into_iter()
        .find(|font| font.family == family)
    else {
        return Ok(None);
    };
    let embedded = font.pdf == FontUse::Embedded || font.epub == FontUse::Embedded;
    let mut files = Vec::new();
    for file in font.files.iter().filter(|file| embedded && !file.replaced) {
        let path = assets::resolve(assets_dir, &file.asset_id)?;
        let read = tokio::task::spawn_blocking(move || fonts::read_file(&path))
            .await
            .map_err(|error| {
                crate::error::AppError::Internal(format!("font task failed: {error}"))
            })?;
        match read {
            Ok((bytes, face)) => files.push(WorldFile {
                extension: if file.asset_id.ends_with(".otf") {
                    "otf"
                } else {
                    "ttf"
                },
                bytes,
                face,
            }),
            // Gone or damaged since it was listed: the rest is used.
            Err(error) => tracing::warn!(%error, id = %file.asset_id, "font left out of the book"),
        }
    }
    Ok(Some(WorldBookFont {
        family: font.family,
        pdf: font.pdf,
        epub: font.epub,
        files,
    }))
}
