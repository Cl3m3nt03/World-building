-- The scale of a zone's fill pattern (hatches, dots, cross), issue #625:
-- 1 is the tile drawn until now, from 0.5 to 4. Existing zones keep 1.
-- Never edit a merged migration: add a new file instead (CLAUDE.md).

ALTER TABLE map_zones
    ADD COLUMN pattern_scale REAL NOT NULL DEFAULT 1 CHECK (pattern_scale BETWEEN 0.5 AND 4);
