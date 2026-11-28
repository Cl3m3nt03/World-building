-- #637, from #587 (ADR 0019): the focal point of a cropped image, the part of it that
-- shows in its frame, as the CSS object-position in percent (0 = left or
-- top edge, 100 = right or bottom edge). 50 50, the centre, is what every
-- image showed before.
ALTER TABLE cards ADD COLUMN image_focus_x INTEGER NOT NULL DEFAULT 50
    CHECK (image_focus_x BETWEEN 0 AND 100);
ALTER TABLE cards ADD COLUMN image_focus_y INTEGER NOT NULL DEFAULT 50
    CHECK (image_focus_y BETWEEN 0 AND 100);
ALTER TABLE chapters ADD COLUMN header_focus_x INTEGER NOT NULL DEFAULT 50
    CHECK (header_focus_x BETWEEN 0 AND 100);
ALTER TABLE chapters ADD COLUMN header_focus_y INTEGER NOT NULL DEFAULT 50
    CHECK (header_focus_y BETWEEN 0 AND 100);
ALTER TABLE wiki_settings ADD COLUMN banner_focus_x INTEGER NOT NULL DEFAULT 50
    CHECK (banner_focus_x BETWEEN 0 AND 100);
ALTER TABLE wiki_settings ADD COLUMN banner_focus_y INTEGER NOT NULL DEFAULT 50
    CHECK (banner_focus_y BETWEEN 0 AND 100);
