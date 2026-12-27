-- Existing exams keep their fixed schedule. Relative lobbies are anchored only at first publish.
ALTER TABLE exam_tests ADD COLUMN lobby_minutes INT NOT NULL DEFAULT 0 CHECK(lobby_minutes IN (0,10,15));
