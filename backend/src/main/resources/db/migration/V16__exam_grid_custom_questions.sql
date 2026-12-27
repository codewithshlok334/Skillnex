-- NULL identifies an authored question. Existing bank snapshots and their IDs stay unchanged.
-- The existing unique(test_id,kind,bank_id) constraint still rejects duplicate bank questions;
-- PostgreSQL and H2 permit multiple NULL bank IDs for independent custom questions.
ALTER TABLE exam_questions ALTER COLUMN bank_id DROP NOT NULL;
