CREATE TABLE exam_browser_checkins (
 attempt_id VARCHAR(36) NOT NULL REFERENCES exam_attempts(id) ON DELETE CASCADE,
 event_id VARCHAR(36) NOT NULL,
 event_seq INT NOT NULL CHECK(event_seq BETWEEN 1 AND 200),
 kind VARCHAR(20) NOT NULL CHECK(kind IN ('FOCUS_LOST','FULLSCREEN_EXIT','PASTE_BLOCKED','COPY_BLOCKED','CAMERA_ON','CAMERA_OFF','MIC_ON','MIC_OFF')),
 created_ms BIGINT NOT NULL,
 PRIMARY KEY(attempt_id,event_id),
 UNIQUE(attempt_id,event_seq)
);
