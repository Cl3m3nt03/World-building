//! The world's calendar (ADR 0011), saved in `world.json`: its eras, its
//! months and its week (ADR 0022). The timelines count days from the year 0;
//! the calendar only says how to name them. Read tolerantly: an unreadable
//! calendar is the default, an unreadable week the default week, and the
//! keys this app does not know are written back.

use serde::{Deserialize, Deserializer, Serialize, Serializer};
use specta::Type;

use crate::error::{AppError, AppResult};

/// Most eras and months a calendar holds.
pub const MAX_ERAS: usize = 20;
pub const MAX_MONTHS: usize = 24;
/// Longest month, in days.
pub const MAX_MONTH_DAYS: u16 = 400;
/// Longest name, in characters.
pub const MAX_NAME: usize = 60;
/// Shortest and longest week, in days (ADR 0022).
pub const MIN_WEEK_DAYS: usize = 2;
pub const MAX_WEEK_DAYS: usize = 20;

/// A named stretch of years, from `start_year` to the next era's start.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Era {
    pub name: String,
    /// Shown after a year: « 298 DC ».
    pub abbreviation: String,
    /// The first year of the era (counted from the calendar's year 0).
    pub start_year: i32,
    /// Its years count down to the next era (« 2 AC » before the Conquest),
    /// as before Christ; else they count up from its start.
    #[serde(default)]
    pub backwards: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Month {
    /// Empty: « Mois 3 » (translated by the front).
    pub name: String,
    pub days: u16,
}

/// The world's week (ADR 0022): it runs on from month to month and from
/// year to year. Only names a day: changing it moves no date.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Week {
    /// The weekdays in order, 2 to 20; an empty name is « Jour 2 »
    /// (translated by the front).
    pub days: Vec<String>,
    /// The weekday (its place in `days`) of the first day of the year 0.
    pub day_zero: u16,
}

impl Week {
    fn check(&self) -> AppResult<()> {
        let invalid = |message: String| Err(AppError::InvalidInput(message));
        if self.days.len() < MIN_WEEK_DAYS || self.days.len() > MAX_WEEK_DAYS {
            return invalid(format!(
                "a week has {MIN_WEEK_DAYS} to {MAX_WEEK_DAYS} days"
            ));
        }
        if usize::from(self.day_zero) >= self.days.len() {
            return invalid("the first day of the year 0 is a day of the week".to_owned());
        }
        if self.days.iter().any(|day| day.chars().count() > MAX_NAME) {
            return invalid(format!(
                "a weekday's name has at most {MAX_NAME} characters"
            ));
        }
        Ok(())
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct WorldCalendar {
    /// In order of their start; none: years are shown as they are.
    pub eras: Vec<Era>,
    /// At least one.
    pub months: Vec<Month>,
    /// Absent: Monday to Sunday, named in the app's language, the year 0
    /// starting on a Monday. Not written in `world.json` while absent
    /// (ADR 0004, see `StoredCalendar`).
    #[serde(default)]
    #[specta(optional)]
    pub week: Option<Week>,
}

impl Default for WorldCalendar {
    fn default() -> Self {
        Self {
            week: None,
            eras: Vec::new(),
            months: (0..12)
                .map(|_| Month {
                    name: String::new(),
                    days: 30,
                })
                .collect(),
        }
    }
}

impl WorldCalendar {
    pub fn is_default(&self) -> bool {
        *self == Self::default()
    }

    /// Checks the calendar and puts its eras in the order of their start.
    pub fn checked(mut self) -> AppResult<Self> {
        let invalid = |message: String| Err(AppError::InvalidInput(message));
        if self.months.is_empty() || self.months.len() > MAX_MONTHS {
            return invalid(format!("a calendar has 1 to {MAX_MONTHS} months"));
        }
        if self.eras.len() > MAX_ERAS {
            return invalid(format!("a calendar has at most {MAX_ERAS} eras"));
        }
        for month in &self.months {
            if month.days == 0 || month.days > MAX_MONTH_DAYS {
                return invalid(format!("a month has 1 to {MAX_MONTH_DAYS} days"));
            }
            if month.name.chars().count() > MAX_NAME {
                return invalid(format!("a month's name has at most {MAX_NAME} characters"));
            }
        }
        for era in &self.eras {
            if era.name.chars().count() > MAX_NAME || era.abbreviation.chars().count() > MAX_NAME {
                return invalid(format!("an era's names have at most {MAX_NAME} characters"));
            }
        }
        if let Some(week) = &self.week {
            week.check()?;
        }
        self.eras.sort_by_key(|era| era.start_year);
        if self
            .eras
            .windows(2)
            .any(|pair| pair[0].start_year == pair[1].start_year)
        {
            return invalid("two eras cannot start the same year".to_owned());
        }
        Ok(self)
    }
}

/// The calendar as kept in `world.json`: the keys this app does not know
/// (written by a newer app, or by hand) are written back as they were.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct StoredCalendar {
    pub calendar: WorldCalendar,
    pub unknown: serde_json::Map<String, serde_json::Value>,
}

impl StoredCalendar {
    pub fn is_default(&self) -> bool {
        self.calendar.is_default() && self.unknown.is_empty()
    }

    /// Sets the calendar, keeping the keys this app does not know.
    pub fn set(&mut self, calendar: WorldCalendar) -> AppResult<()> {
        self.calendar = calendar.checked()?;
        Ok(())
    }

    /// Reads a `calendar` value tolerantly: eras and months that are not
    /// valid are the default ones, a week that is not valid is the default
    /// week (each logged); the rest is kept, the world still opens.
    fn read(value: serde_json::Value) -> Self {
        let serde_json::Value::Object(mut fields) = value else {
            tracing::warn!(%value, "unreadable world calendar, using the default");
            return Self::default();
        };
        let week = fields.remove("week");
        let mut known = serde_json::Map::new();
        for key in ["eras", "months"] {
            if let Some(field) = fields.remove(key) {
                known.insert(key.to_owned(), field);
            }
        }
        let known = serde_json::Value::Object(known);
        let mut calendar = match serde_json::from_value::<WorldCalendar>(known.clone())
            .map_err(|error| error.to_string())
            .and_then(|calendar| calendar.checked().map_err(|error| error.to_string()))
        {
            Ok(calendar) => calendar,
            Err(error) => {
                tracing::warn!(value = %known, %error, "unreadable world calendar, using the default");
                WorldCalendar::default()
            }
        };
        calendar.week = week.and_then(|value| {
            match serde_json::from_value::<Week>(value.clone())
                .map_err(|error| error.to_string())
                .and_then(|week| {
                    week.check()
                        .map(|()| week)
                        .map_err(|error| error.to_string())
                }) {
                Ok(week) => Some(week),
                Err(error) => {
                    tracing::warn!(%value, %error, "unreadable world week, using the default");
                    None
                }
            }
        });
        Self {
            calendar,
            unknown: fields,
        }
    }
}

impl<'de> Deserialize<'de> for StoredCalendar {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        Ok(Self::read(serde_json::Value::deserialize(deserializer)?))
    }
}

/// Writes the calendar (without an absent week), then the keys kept unread.
impl Serialize for StoredCalendar {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        #[derive(Serialize)]
        #[serde(rename_all = "camelCase")]
        struct Written<'a> {
            eras: &'a [Era],
            months: &'a [Month],
            #[serde(skip_serializing_if = "Option::is_none")]
            week: Option<&'a Week>,
            #[serde(flatten)]
            unknown: &'a serde_json::Map<String, serde_json::Value>,
        }
        Written {
            eras: &self.calendar.eras,
            months: &self.calendar.months,
            week: self.calendar.week.as_ref(),
            unknown: &self.unknown,
        }
        .serialize(serializer)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(Deserialize, Serialize)]
    struct Holder {
        #[serde(default, skip_serializing_if = "StoredCalendar::is_default")]
        calendar: StoredCalendar,
    }

    fn stored(json: &str) -> StoredCalendar {
        serde_json::from_str::<Holder>(json).unwrap().calendar
    }

    fn read(json: &str) -> WorldCalendar {
        stored(json).calendar
    }

    fn rewritten(json: &str) -> serde_json::Value {
        serde_json::to_value(serde_json::from_str::<Holder>(json).unwrap()).unwrap()
    }

    fn week(days: &[&str], day_zero: u16) -> Week {
        Week {
            days: days.iter().map(|&day| day.to_owned()).collect(),
            day_zero,
        }
    }

    #[test]
    fn twelve_months_of_thirty_days_by_default() {
        let calendar = read("{}");
        assert_eq!(calendar, WorldCalendar::default());
        assert_eq!(calendar.months.len(), 12);
        assert!(calendar.months.iter().all(|month| month.days == 30));
    }

    #[test]
    fn a_calendar_is_read_with_its_eras_in_order() {
        let calendar = read(
            r#"{ "calendar": { "eras": [
                { "name": "Après la Conquête", "abbreviation": "DC", "startYear": 0 },
                { "name": "Avant la Conquête", "abbreviation": "AC", "startYear": -10000 }
            ], "months": [{ "name": "Lune 1", "days": 28 }] } }"#,
        );
        assert_eq!(calendar.eras[0].abbreviation, "AC");
        assert_eq!(calendar.months[0].days, 28);
    }

    #[test]
    fn a_bad_calendar_is_the_default_one() {
        assert_eq!(
            read(r#"{ "calendar": { "eras": [], "months": [] } }"#),
            WorldCalendar::default()
        );
        assert_eq!(read(r#"{ "calendar": 3 }"#), WorldCalendar::default());
        let zero_days = r#"{ "calendar": { "eras": [], "months": [{ "name": "", "days": 0 }] } }"#;
        assert_eq!(read(zero_days), WorldCalendar::default());
    }

    #[test]
    fn two_eras_cannot_start_together() {
        let calendar = WorldCalendar {
            eras: vec![
                Era {
                    name: "A".into(),
                    abbreviation: "A".into(),
                    start_year: 0,
                    backwards: false,
                },
                Era {
                    name: "B".into(),
                    abbreviation: "B".into(),
                    start_year: 0,
                    backwards: false,
                },
            ],
            ..WorldCalendar::default()
        };
        assert!(calendar.checked().is_err());
    }

    #[test]
    fn an_absent_week_stays_absent() {
        let calendar =
            read(r#"{ "calendar": { "eras": [], "months": [{ "name": "", "days": 28 }] } }"#);
        assert_eq!(calendar.week, None);
        let written =
            rewritten(r#"{ "calendar": { "eras": [], "months": [{ "name": "", "days": 28 }] } }"#);
        assert!(written["calendar"].get("week").is_none());
        assert_eq!(rewritten("{}"), serde_json::json!({}));
    }

    #[test]
    fn a_week_is_read_and_written_in_full() {
        let json = r#"{ "calendar": { "eras": [], "months": [{ "name": "Brume", "days": 30 }],
            "week": { "days": ["Lunaire", "", "Forgeron", "Ventôse", "Sabbat"], "dayZero": 2 } } }"#;
        let calendar = read(json);
        assert_eq!(
            calendar.week,
            Some(week(&["Lunaire", "", "Forgeron", "Ventôse", "Sabbat"], 2))
        );
        assert_eq!(
            rewritten(json)["calendar"]["week"],
            serde_json::json!({ "days": ["Lunaire", "", "Forgeron", "Ventôse", "Sabbat"], "dayZero": 2 })
        );
    }

    #[test]
    fn an_unreadable_week_is_the_default_one_and_the_rest_is_kept() {
        let months = r#""eras": [], "months": [{ "name": "Brume", "days": 30 }]"#;
        for bad in [
            r#"{ "days": ["Seul"], "dayZero": 0 }"#,
            r#"{ "days": ["A", "B", "C"], "dayZero": 3 }"#,
            r#"{ "days": "lundi", "dayZero": 0 }"#,
            r#"7"#,
        ] {
            let calendar = read(&format!(
                r#"{{ "calendar": {{ {months}, "week": {bad} }} }}"#
            ));
            assert_eq!(calendar.week, None, "{bad}");
            assert_eq!(calendar.months[0].name, "Brume", "{bad}");
        }
        let long = (0..21)
            .map(|day| format!("\"J{day}\""))
            .collect::<Vec<_>>()
            .join(",");
        let calendar = read(&format!(
            r#"{{ "calendar": {{ {months}, "week": {{ "days": [{long}], "dayZero": 0 }} }} }}"#
        ));
        assert_eq!(calendar.week, None);
    }

    #[test]
    fn a_readable_week_is_kept_beside_unreadable_months() {
        let calendar = read(
            r#"{ "calendar": { "eras": [], "months": [], "week": { "days": ["A", "B"], "dayZero": 1 } } }"#,
        );
        assert_eq!(calendar.months, WorldCalendar::default().months);
        assert_eq!(calendar.week, Some(week(&["A", "B"], 1)));
    }

    #[test]
    fn unknown_keys_of_the_calendar_are_kept() {
        let json = r#"{ "calendar": { "eras": [], "months": [{ "name": "", "days": 30 }],
            "leapYears": { "every": 4 }, "intercalary": [1, 2] } }"#;
        let mut kept = stored(json);
        assert_eq!(kept.unknown.len(), 2);
        kept.set(WorldCalendar {
            week: Some(week(&["A", "B", "C"], 0)),
            ..WorldCalendar::default()
        })
        .unwrap();
        let written = serde_json::to_value(Holder { calendar: kept }).unwrap();
        assert_eq!(
            written["calendar"]["leapYears"],
            serde_json::json!({ "every": 4 })
        );
        assert_eq!(
            written["calendar"]["intercalary"],
            serde_json::json!([1, 2])
        );
        assert_eq!(
            written["calendar"]["week"]["days"],
            serde_json::json!(["A", "B", "C"])
        );
    }

    #[test]
    fn a_week_out_of_bounds_is_refused_when_set() {
        let mut stored = StoredCalendar::default();
        for bad in [
            week(&["A"], 0),
            week(&["A", "B"], 2),
            week(&[&"x".repeat(61), "B"], 0),
            Week {
                days: vec![String::new(); 21],
                day_zero: 0,
            },
        ] {
            let calendar = WorldCalendar {
                week: Some(bad),
                ..WorldCalendar::default()
            };
            assert!(stored.set(calendar).is_err());
        }
        assert_eq!(stored, StoredCalendar::default());
        let twenty = WorldCalendar {
            week: Some(Week {
                days: vec![String::new(); 20],
                day_zero: 19,
            }),
            ..WorldCalendar::default()
        };
        assert!(stored.set(twenty).is_ok());
    }
}
