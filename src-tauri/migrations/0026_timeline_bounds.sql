-- A timeline's own first and last dates (#623, part of #589): set by hand,
-- they frame the view instead of its items. Each is a day from the year 0
-- of the world's calendar with its precision, like an item's (ADR 0011);
-- both are optional, and a timeline made before has none.
ALTER TABLE timelines ADD COLUMN from_day INTEGER;
ALTER TABLE timelines ADD COLUMN from_precision TEXT CHECK (from_precision IN ('year', 'month', 'day'));
ALTER TABLE timelines ADD COLUMN to_day INTEGER;
ALTER TABLE timelines ADD COLUMN to_precision TEXT CHECK (to_precision IN ('year', 'month', 'day'));
