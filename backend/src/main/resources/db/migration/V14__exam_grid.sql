CREATE TABLE exam_tests (
 id VARCHAR(36) PRIMARY KEY, creator_id VARCHAR(36) NOT NULL REFERENCES app_users(id),
 join_code VARCHAR(8) NOT NULL UNIQUE,
 title VARCHAR(160) NOT NULL, instructions TEXT NOT NULL,
 start_ms BIGINT NOT NULL, end_ms BIGINT NOT NULL,
 status VARCHAR(12) NOT NULL CHECK(status IN ('DRAFT','PUBLISHED','CANCELLED')),
 visibility VARCHAR(10) NOT NULL CHECK(visibility IN ('OPEN','INVITE')),
 max_participants INT NOT NULL DEFAULT 100 CHECK(max_participants BETWEEN 1 AND 100),
 browser_checks BOOLEAN NOT NULL DEFAULT FALSE,
 results_published BOOLEAN NOT NULL DEFAULT FALSE, created_ms BIGINT NOT NULL,
 request_key VARCHAR(36) NOT NULL, request_json TEXT NOT NULL,
 UNIQUE(creator_id,request_key), CHECK(end_ms>start_ms)
);
CREATE INDEX idx_exam_tests_window ON exam_tests(status,start_ms,end_ms);
CREATE INDEX idx_exam_tests_creator ON exam_tests(creator_id,created_ms);
CREATE TABLE exam_invites (
 test_id VARCHAR(36) NOT NULL REFERENCES exam_tests(id) ON DELETE CASCADE,
 email VARCHAR(254) NOT NULL, PRIMARY KEY(test_id,email)
);
CREATE INDEX idx_exam_invites_email ON exam_invites(email,test_id);
CREATE TABLE exam_questions (
 id VARCHAR(36) PRIMARY KEY, test_id VARCHAR(36) NOT NULL REFERENCES exam_tests(id) ON DELETE CASCADE,
 position INT NOT NULL, kind VARCHAR(4) NOT NULL CHECK(kind IN ('MCQ','CODE')),
 bank_id INT NOT NULL, points INT NOT NULL CHECK(points BETWEEN 1 AND 100),
 public_json TEXT NOT NULL, private_json TEXT NOT NULL,
 UNIQUE(test_id,position), UNIQUE(test_id,kind,bank_id)
);
CREATE TABLE exam_guests (
 id VARCHAR(36) PRIMARY KEY, test_id VARCHAR(36) NOT NULL REFERENCES exam_tests(id),
 name VARCHAR(160) NOT NULL, email VARCHAR(254) NOT NULL, branch VARCHAR(120) NOT NULL DEFAULT '', college VARCHAR(160) NOT NULL DEFAULT '',
 token_hash VARCHAR(64) NOT NULL UNIQUE, expires_ms BIGINT NOT NULL, created_ms BIGINT NOT NULL
);
CREATE INDEX idx_exam_guests_test ON exam_guests(test_id);
CREATE TABLE exam_attempts (
 id VARCHAR(36) PRIMARY KEY, test_id VARCHAR(36) NOT NULL REFERENCES exam_tests(id),
 user_id VARCHAR(36) REFERENCES app_users(id), guest_id VARCHAR(36) REFERENCES exam_guests(id),
 roll_number VARCHAR(40) NOT NULL, college VARCHAR(160) NOT NULL DEFAULT '', course VARCHAR(120) NOT NULL DEFAULT '',
 status VARCHAR(10) NOT NULL CHECK(status IN ('WAITING','ACTIVE','SUBMITTED')),
 started_ms BIGINT, submitted_ms BIGINT, last_seen_ms BIGINT NOT NULL,
 UNIQUE(test_id,user_id), UNIQUE(test_id,guest_id), UNIQUE(test_id,roll_number),
 CHECK((user_id IS NOT NULL AND guest_id IS NULL) OR (user_id IS NULL AND guest_id IS NOT NULL))
);
CREATE INDEX idx_exam_attempts_test ON exam_attempts(test_id,status);
CREATE INDEX idx_exam_attempts_owner ON exam_attempts(user_id,test_id);
CREATE TABLE exam_answers (
 attempt_id VARCHAR(36) NOT NULL REFERENCES exam_attempts(id) ON DELETE CASCADE,
 question_id VARCHAR(36) NOT NULL REFERENCES exam_questions(id),
 choice_index INT CHECK(choice_index BETWEEN 0 AND 3),
 language_id VARCHAR(8) NOT NULL DEFAULT 'python' CHECK(language_id IN ('java','cpp','python')),
 source_code TEXT NOT NULL DEFAULT '', marked BOOLEAN NOT NULL DEFAULT FALSE,
 revision INT NOT NULL DEFAULT 0, updated_ms BIGINT NOT NULL,
 last_request_key VARCHAR(36), final_job_id VARCHAR(36),
 awarded_points DECIMAL(10,2), correct BOOLEAN,
 PRIMARY KEY(attempt_id,question_id)
);
CREATE TABLE exam_jobs (
 id VARCHAR(36) PRIMARY KEY, attempt_id VARCHAR(36) NOT NULL REFERENCES exam_attempts(id),
 question_id VARCHAR(36) NOT NULL REFERENCES exam_questions(id),
 mode VARCHAR(5) NOT NULL CHECK(mode IN ('RUN','FINAL')),
 language_id VARCHAR(8) NOT NULL CHECK(language_id IN ('java','cpp','python')),
 source_code TEXT NOT NULL, request_key VARCHAR(80) NOT NULL,
 status VARCHAR(10) NOT NULL CHECK(status IN ('QUEUED','RUNNING','DONE','ERROR')),
 verdict VARCHAR(30), passed INT NOT NULL DEFAULT 0, total INT NOT NULL DEFAULT 0,
 result_json TEXT, awarded_points DECIMAL(10,2) NOT NULL DEFAULT 0,
 created_ms BIGINT NOT NULL, lease_until_ms BIGINT, claim_token VARCHAR(36),
 try_count INT NOT NULL DEFAULT 0, error_message VARCHAR(500),
 UNIQUE(attempt_id,request_key)
);
CREATE INDEX idx_exam_jobs_queue ON exam_jobs(status,created_ms);
CREATE INDEX idx_exam_jobs_lease ON exam_jobs(status,lease_until_ms);
CREATE INDEX idx_exam_jobs_attempt ON exam_jobs(attempt_id,created_ms);
ALTER TABLE exam_answers ADD CONSTRAINT fk_exam_answer_job FOREIGN KEY(final_job_id) REFERENCES exam_jobs(id);
