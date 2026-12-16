//! The cards' dates on a timeline's calendar (ADR 0022): the « Date »
//! properties of the world's cards (ADR 0014) falling in a period. Read
//! only: they make no timeline item.

use serde::Serialize;
use specta::Type;
use sqlx::SqlitePool;

use crate::db::properties as queries;
use crate::domain::properties::{PropertyDate, PropertyValue};
use crate::domain::timelines::DatePrecision;
use crate::error::{AppError, AppResult};
use crate::world::WorldCalendar;

/// Most dates given for one period.
pub const MAX_DATES: usize = 2000;

/// A card's date, as the calendar shows it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CardDate {
    pub card_id: String,
    pub card_title: String,
    pub type_id: Option<String>,
    pub property_id: String,
    pub property_label: String,
    pub date: PropertyDate,
}

fn year_length(calendar: &WorldCalendar) -> i64 {
    calendar
        .months
        .iter()
        .map(|month| i64::from(month.days))
        .sum::<i64>()
        .max(1)
}

/// The last day a date covers: its own, or its month's or its year's last.
pub fn last_day(calendar: &WorldCalendar, date: PropertyDate) -> i64 {
    let days = i64::from(date.days);
    let length = year_length(calendar);
    let year = days.div_euclid(length);
    match date.precision {
        DatePrecision::Day => days,
        DatePrecision::Year => (year + 1) * length - 1,
        DatePrecision::Month => {
            let mut start = year * length;
            for month in &calendar.months {
                let end = start + i64::from(month.days);
                if days < end {
                    return end - 1;
                }
                start = end;
            }
            (year + 1) * length - 1
        }
    }
}

/// The cards' dates that cover a day between `from` and `to` (both
/// included), in the order of their day, then of the cards' names.
pub async fn between(
    pool: &SqlitePool,
    calendar: &WorldCalendar,
    from: i32,
    to: i32,
) -> AppResult<Vec<CardDate>> {
    if to < from {
        return Err(AppError::InvalidInput(
            "a period cannot end before it starts".into(),
        ));
    }
    // A date dated to the year starts at most a year before the period.
    let earliest = i64::from(from) - year_length(calendar);
    let rows = queries::date_values_between(pool, earliest, i64::from(to)).await?;
    Ok(rows
        .into_iter()
        .filter_map(|row| {
            // A value that cannot be read is no date, as on the card.
            let Ok(PropertyValue::Date(date)) = serde_json::from_str(&row.value) else {
                return None;
            };
            (last_day(calendar, date) >= i64::from(from)).then_some(CardDate {
                card_id: row.card_id,
                card_title: row.card_title,
                type_id: row.type_id,
                property_id: row.property_id,
                property_label: row.label,
                date,
            })
        })
        .take(MAX_DATES)
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;
    use crate::domain::card_types::{self, NewCardType};
    use crate::domain::properties::{self, PropertyKind, PropertyOwner};
    use crate::domain::{cards, documents};
    use crate::world;

    fn calendar() -> WorldCalendar {
        WorldCalendar {
            months: (0..10)
                .map(|_| crate::world::calendar::Month {
                    name: String::new(),
                    days: 36,
                })
                .collect(),
            ..WorldCalendar::default()
        }
    }

    fn date(days: i32, precision: DatePrecision) -> PropertyDate {
        PropertyDate { days, precision }
    }

    #[test]
    fn a_less_precise_date_covers_its_month_or_its_year() {
        let calendar = calendar();
        assert_eq!(last_day(&calendar, date(400, DatePrecision::Day)), 400);
        // 400 is in the second month of year 1 (360 + 36 to 360 + 71).
        assert_eq!(last_day(&calendar, date(396, DatePrecision::Month)), 431);
        assert_eq!(last_day(&calendar, date(360, DatePrecision::Year)), 719);
        // Before the year 0.
        assert_eq!(last_day(&calendar, date(-360, DatePrecision::Year)), -1);
        assert_eq!(last_day(&calendar, date(-36, DatePrecision::Month)), -1);
    }

    #[tokio::test]
    async fn the_cards_dates_of_a_period() {
        let dir = tempfile::tempdir().unwrap();
        let world = world::create(&dir.path().join("W"), "W", &db::MIGRATOR)
            .await
            .unwrap();
        let pool = &world.pool;
        let character = card_types::create(
            pool,
            NewCardType {
                parent_id: None,
                name: "Personnage".into(),
                icon: "user".into(),
                color: "blue".into(),
            },
        )
        .await
        .unwrap()
        .id;
        let birth = properties::create(
            pool,
            PropertyOwner::Type {
                type_id: character.clone(),
            },
            "Naissance",
            PropertyKind::Date,
        )
        .await
        .unwrap();
        let text = properties::create(
            pool,
            PropertyOwner::Type {
                type_id: character.clone(),
            },
            "Surnom",
            PropertyKind::Text,
        )
        .await
        .unwrap();
        let mut ids = Vec::new();
        for (title, value) in [
            ("Aren", date(400, DatePrecision::Day)),
            ("Lysa", date(396, DatePrecision::Month)),
            ("Ancien", date(0, DatePrecision::Year)),
            ("Loin", date(5000, DatePrecision::Day)),
            ("Corbeille", date(401, DatePrecision::Day)),
        ] {
            let card = cards::create(pool, &character, title).await.unwrap().id;
            properties::set_value(pool, &card, &birth.id, Some(PropertyValue::Date(value)))
                .await
                .unwrap();
            ids.push(card);
        }
        properties::set_value(
            pool,
            &ids[0],
            &text.id,
            Some(PropertyValue::Text("400".into())),
        )
        .await
        .unwrap();
        documents::trash(pool, &ids[4]).await.unwrap();

        let calendar = calendar();
        let names = |dates: Vec<CardDate>| {
            dates
                .into_iter()
                .map(|each| each.card_title)
                .collect::<Vec<_>>()
        };
        // The second month of year 1: Lysa's month and Aren's day; not
        // the trashed card, nor the far one, nor a text property.
        let month = between(pool, &calendar, 396, 431).await.unwrap();
        assert_eq!(month[0].property_label, "Naissance");
        assert_eq!(names(month), ["Lysa", "Aren"]);
        // The year 0's last day: « Ancien », dated to the year 0.
        assert_eq!(
            names(between(pool, &calendar, 359, 359).await.unwrap()),
            ["Ancien"]
        );
        assert!(between(pool, &calendar, 360, 395).await.unwrap().is_empty());
        assert!(between(pool, &calendar, 10, 5).await.is_err());
        world.close().await;
    }
}
