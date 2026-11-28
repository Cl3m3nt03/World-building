//! The focal point of a cropped image (#637, ADR 0019): which part of a
//! banner shows when the image is cut to fit its frame. It is the CSS
//! `object-position` of the image, in percent: 0 is the left (top) edge,
//! 100 the right (bottom) edge, 50 the centre.

use serde::{Deserialize, Deserializer, Serialize};
use specta::Type;

use crate::error::{AppError, AppResult};

/// Where a cropped image is anchored, in percent of each axis.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct ImageFocus {
    /// 0 (left edge) to 100 (right edge).
    pub x: u8,
    /// 0 (top edge) to 100 (bottom edge).
    pub y: u8,
}

/// The centre, what every image had before focal points.
pub const CENTRE: ImageFocus = ImageFocus { x: 50, y: 50 };

impl Default for ImageFocus {
    fn default() -> Self {
        CENTRE
    }
}

impl ImageFocus {
    pub fn is_centre(&self) -> bool {
        *self == CENTRE
    }

    /// Refuses a point outside the image.
    pub fn checked(self) -> AppResult<Self> {
        if self.x > 100 || self.y > 100 {
            return Err(AppError::InvalidInput(format!(
                "a focal point is within 0 to 100 %: {} {}",
                self.x, self.y
            )));
        }
        Ok(self)
    }

    /// From two database columns, clamped (a hand-edited value never fails a read).
    pub fn from_columns(x: i64, y: i64) -> Self {
        let percent = |value: i64| u8::try_from(value.clamp(0, 100)).unwrap_or(50);
        Self {
            x: percent(x),
            y: percent(y),
        }
    }

    /// The columns of a row that may have no image (a left join): the centre.
    pub fn from_optional_columns(x: Option<i64>, y: Option<i64>) -> Self {
        match (x, y) {
            (Some(x), Some(y)) => Self::from_columns(x, y),
            _ => CENTRE,
        }
    }
}

/// Reads a focal point written by hand or by another version: anything
/// unreadable is the centre, so the world still opens.
pub fn deserialize_lenient<'de, D>(deserializer: D) -> Result<ImageFocus, D::Error>
where
    D: Deserializer<'de>,
{
    let value = serde_json::Value::deserialize(deserializer)?;
    let read = |key: &str| {
        value
            .get(key)
            .and_then(serde_json::Value::as_f64)
            .filter(|percent| percent.is_finite())
            // Clamped first, so the cast cannot truncate.
            .map(|percent| {
                #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
                let percent = percent.clamp(0.0, 100.0).round() as u8;
                percent
            })
    };
    match (read("x"), read("y")) {
        (Some(x), Some(y)) => Ok(ImageFocus { x, y }),
        _ => {
            tracing::warn!(%value, "unreadable focal point, using the centre");
            Ok(CENTRE)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_point_outside_the_image_is_refused() {
        assert!(ImageFocus { x: 100, y: 0 }.checked().is_ok());
        assert!(ImageFocus { x: 101, y: 50 }.checked().is_err());
        assert!(ImageFocus { x: 50, y: 255 }.checked().is_err());
    }

    #[test]
    fn columns_are_read_clamped_and_a_missing_image_is_centred() {
        assert_eq!(
            ImageFocus::from_columns(-4, 140),
            ImageFocus { x: 0, y: 100 }
        );
        assert_eq!(ImageFocus::from_optional_columns(None, Some(20)), CENTRE);
        assert_eq!(
            ImageFocus::from_optional_columns(Some(20), Some(80)),
            ImageFocus { x: 20, y: 80 }
        );
    }

    #[test]
    fn json_is_read_leniently() {
        let read = |json: &str| {
            let mut de = serde_json::Deserializer::from_str(json);
            deserialize_lenient(&mut de).unwrap()
        };
        assert_eq!(read(r#"{ "x": 30, "y": 70 }"#), ImageFocus { x: 30, y: 70 });
        assert_eq!(
            read(r#"{ "x": 30.6, "y": 170 }"#),
            ImageFocus { x: 31, y: 100 }
        );
        assert_eq!(read(r#"{ "x": "left", "y": 70 }"#), CENTRE);
        assert_eq!(read(r#""top""#), CENTRE);
    }
}
