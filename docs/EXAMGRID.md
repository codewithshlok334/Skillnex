# ExamGrid

ExamGrid adds scheduled, shared-window assessments to SkillNex at `/app/examgrid`. A test can combine questions selected from Aptitude Arena and CodeLab with the creator's own MCQs and Java/C++/Python coding problems. Its creator receives live progress and grading updates.

## Capacity and hosting

The first version enforces **at most 100 enrolled participants per test**, including students waiting for the start. This is a maximum, not a minimum or attendance target: a test opens at its scheduled time even with one registered student. It never waits for all seats to fill. This is an application admission limit, **not certification that the current free Render service and shared code runner can support 100 simultaneous real exam participants**.

No paid service, hosting upgrade, or new API subscription is activated by this feature. It reuses the configured database and code runner. Coding execution remains subject to the runner's availability, throughput, and usage limits. A production exam needs a representative load rehearsal of starts, answer saves, simultaneous final submissions, and coding workloads on appropriately provisioned infrastructure.

## Permissions

- Approved `FACULTY` and `ADMIN` accounts can create tests and browse the question picker.
- Only the test's creator or an administrator can edit its draft, publish or cancel it, view participant details and scores, retry failed grading, and release results.
- Existing administrators can grant faculty access through the Admin user-management screen. The existing endpoint is `POST /api/admin/users/{id}/faculty`; it promotes an existing student and invalidates their previous session, so they must sign in again. ExamGrid does not promote users automatically.
- `OPEN` tests support signed-in students and exam-only guests. `INVITE` tests require an authenticated SkillNex account whose email matches the invite list; addresses are normalized to lowercase. A share link, join code, or guest registration cannot bypass that restriction. Guest emails on open tests remain self-declared and are not verified or linked to existing accounts.
- Creating a test does not send email. Publishing an invited test adds an in-app notification for matching existing accounts. Invited accounts can also open the shared test link.
- A creator cannot take their own exam.

## Creator flow

Open **ExamGrid** from the sidebar. Joining comes first on the page, with a **Create test** button at the top right. Approved creators open the test editor directly; other accounts see an explanation of the required access. If faculty access has just been granted, sign out and sign in again with the same account.

1. Create a draft with a title, instructions, participant limit, timing option, audience, and question marks.
2. Select bank questions or write your own, up to 100 MCQs and 10 coding questions in total. Duplicate bank selections are rejected; multiple independently authored questions of the same type are supported. Suggested marks are Easy/Medium/Hard = 1/2/3 for MCQs and 10/20/30 for coding. The creator can override each question's value within 1–100 points.
3. Choose 1–240 minutes of exam time. Keep a fixed start/end schedule within the next year, or choose a 10- or 15-minute joining countdown from publication. The joining wait is additional to the exam duration.
4. Publish the draft. A joining countdown is anchored once, using the server time of the first successful publication; publishing again keeps the same start and end. Its question content, answer keys, code starters, and judging cases are already copied into a separate test snapshot. Later changes to a practice-bank question do not change this exam.
5. Share the public test link and its eight-character join code, or use the in-app invitations. For a joining countdown, students must register before it reaches zero; new registration closes when the exam starts. Review joined, active, submitted, and grading-pending counts from the management page, with student names, email addresses, roll numbers, branch/course, and college.
6. After the common exam deadline, wait for active attempts to finalize and all final coding checks to finish. Retry any failed infrastructure checks, then release results.

Published exams cannot be edited. A creator may cancel an exam before its end; cancellation stops new answers and code runs. Previously saved work is retained. Ended exams cannot be cancelled.

Each test has one stored ID and one unique eight-character code. Share the **same public link and code with every student**. Copying the invitation, editing the draft, publishing again, or students joining does not rotate either value. A different test receives a different ID and code. Closing admission or ending a test changes whether it can be joined, not its invitation identity.

For example, publishing at 10:00 with a 10-minute joining countdown and 30 minutes of exam time closes new registration and opens the test at 10:10, then ends the exam at 10:40. A 15-minute countdown would close registration/open the test at 10:15 and end it at 10:45. Students already registered can reconnect or resume after registration closes; newcomers cannot reserve a seat then. Joining, refreshing, reconnecting, or restarting the application does not create a new personal countdown. The stored start/end times remain authoritative.

## Authoring custom questions

Each selected question uses either a positive `bankId` or a `custom` definition, never both. Authored questions have a null bank ID and remain separate from the public practice banks. Saving or reopening a draft preserves the author's complete question, answer key, and hidden cases. Only the creator or an administrator receives that full editable definition. Student and guest question responses never contain the `custom` object, MCQ key, explanation, or hidden test cases. After results are released, MCQ review can reveal its explanation and answer as usual; hidden coding cases remain private.

Every custom question needs a title, prompt, topic, and Easy/Medium/Hard difficulty. MCQs require exactly four nonblank, distinct options, one correct option, and an explanation. Coding problems require input/output instructions, between 2 and 20 test cases with at least one sample and one hidden case, and expected output for each case. Constraints can contain up to 40 lines. Sample cases are shown to students and used by `Run`; final grading uses both sample and hidden cases.

The server provides compilable Java `Main`, C++, and Python stdin/stdout starter templates when custom starters are omitted. Authors may supply starters for those three languages only. Starters are public to students, so a complete model solution should not be put in a starter field. Custom questions currently support only the built-in `TOKENS` checker: whitespace is ignored, but token spelling and order must match exactly. There is no floating-point tolerance, alternate-answer validator, or author-supplied checker execution. Choose questions with an unambiguous output format and test the expected outputs before publishing.

Definitions are bounded: title 160 characters, prompt 12,000, topic 120, optional passage 8,000, each MCQ option 2,000, explanation 8,000, coding input/output instructions 4,000 each, each constraint line 500, each case's input/expected output 8,000 each, and each starter 12,000. Combined text is limited to 64,000 characters per custom question and 250,000 across an exam's custom questions. Missing fields, duplicate MCQ options, unsupported languages/checkers, invalid combinations, and oversized definitions are rejected before saving the draft.

## Student flow and timing

- The student sees the schedule, instructions, countdown, and current test state before starting.
- During a joining countdown, registration reserves a seat while questions remain locked. An open waiting-room page starts the student's attempt when the shared window opens, regardless of how many other students registered. At that instant, new registration closes. A previously registered student can still start or reconnect, with only the remaining exam time. The joining wait is never deducted from the configured exam duration.
- Fixed-schedule tests (`lobbyMinutes: 0`) retain their existing behavior: a new student may register after the start while the exam is still live and seats remain. The common deadline still applies; no late entrant gets extra time.
- Joining requires a roll number and reserves one participant slot. Roll numbers are normalized to uppercase and unique within that exam. Repeated joins from the same identity keep the original registration and do not consume additional slots. Signed-in students can also enter their college and course.
- A signed-in student can enter the eight-character code instead of opening a link. This resolves the exam but does not reserve a seat until registration is complete. Codes are unique per exam and remain unchanged when its draft is edited. Lowercase letters, spaces, and hyphens are accepted as input formatting. Draft, cancelled, and ended exams cannot accept a new code join, and repeated guesses are rate-limited.
- For an `OPEN` test, the public `/examgrid` entry and `/examgrid/{id}` share page let a student register during its admission window without creating a SkillNex account. They supply the code, name, email, roll number, and branch, with optional college. Future exams open a waiting room; registered students can enter when the exam is live. A guest's existing session can resume after a joining countdown closes, but a new guest cannot bypass the cutoff with a code. Invited tests require SkillNex sign-in and cannot be joined as a guest.
- Guest access uses a separate, exam-scoped `HttpOnly` cookie. Only its token hash is stored in the database; the cookie is secure in the deployed secure-cookie configuration and expires seven days after the test ends. It grants access only to that guest's exam attempt, never the rest of SkillNex or a matching-email account. Existing account data is never merged by email.
- Refreshing in the same guest browser resumes the original registration and saved attempt. A different browser cannot reclaim a roll number by entering the same email. Keep the original browser's cookie; guest account recovery across browsers is not part of this version.
- Questions remain unavailable to the student until the test window has opened and their attempt has started.
- Every participant shares the same server-controlled start and end times. Starting late does not extend the deadline. Browser clocks and network delays cannot change the deadline enforced by the server.
- A student has one attempt per test. Refreshing or reconnecting resumes that attempt and its acknowledged saved answers.
- Saving an MCQ selection or a code draft uses a question revision and request identifier. A retry of the same saved request is acknowledged; an outdated or conflicting edit receives a conflict response instead of silently replacing newer work.
- `Run` checks the coding question's sample cases. Final submission freezes saved answers and queues final coding checks. Code grading does not hold the submission request open.
- At the deadline, a server sweep finalizes active attempts even if a student's browser is closed. Waiting students who never started are not silently converted into completed attempts.

The interface must distinguish a confirmed saved answer from an unsaved edit. Data that has not reached the server is not counted as saved, and reconnecting does not grant extra time.

## Live dashboard and results

Creator-only server-sent events notify the management page that its data changed. These events contain no answers, student names, or scores. The authenticated dashboard endpoint supplies the current aggregate data and participant rows.

Notifications are coalesced and delivered through a bounded, separate executor. Slow dashboard connections therefore do not perform network writes inside a student's answer-saving transaction. Streams reconnect periodically to recheck account permissions. The dashboard also supports refreshing its current snapshot.

MCQ marks are calculated when an attempt is submitted. Coding marks arrive after the final jobs finish. While checks are pending or failed, the creator's displayed score is provisional; an execution-service error is not a student wrong answer. A participant's last-seen timestamp indicates recent contact, not proof of cheating or a definitive network diagnosis.

Only submitted, fully graded attempts receive a rank. Ranks use descending scores and competition ranking: equal scores share a place, such as 1, 1, 3. Rankings remain provisional until the common deadline has passed, all active attempts have finalized, and grading is complete. The final winner list includes every tied first-place participant. No unseen speed-based tiebreaker is applied.

Students cannot see final scores, answer explanations, or final coding verdicts until **both** the shared deadline has passed and the creator has released results. Publishing is blocked while active attempts remain or any final coding job is queued, running, or in an error state. Hidden coding test inputs and expected outputs remain private even after publication.

## Coding queue and recovery

The database stores final grading jobs and frozen source code in the same transaction that submits an attempt. Jobs have explicit states, ownership leases, and retry information. Work is processed with bounded concurrency; restarting the application does not discard the pending database queue.

The initial worker runs at most two local grading jobs concurrently. Pending work stays in the database. It polls every two seconds while work exists, uses a four-minute claim lease, and permits up to three automatic execution attempts with retry delays. Final grading has priority over sample runs. `app.examgrid.worker-enabled` defaults to `true`; `app.examgrid.worker-poll-ms` defaults to `2000`. Tests can disable the automatic worker and invoke processing deterministically. These bounds protect the application; they are not a promise of immediate grading under peak load.

Custom questions use the existing runner's fixed execution limits; authors cannot override them. Judge0 uses 3 seconds of CPU time, a 10-second wall limit, and 256 MiB memory per case, with network access disabled. The Piston path uses 256 MiB run memory and 512 MiB compile memory; compilation is limited to 10 seconds. Its Java run uses a 15-second wall/10-second CPU limit, while C++ and Python use a 5-second wall/3-second CPU limit. Provider availability and queue delays remain separate from student execution limits. Choose constraints and test sizes that fit the configured runner.

A creator retry uses the already submitted source. It cannot replace a student's final answer after the deadline. Old or cancelled workers must not overwrite a newer job claim. Cancelling an exam invalidates its pending/running work. Runner failures remain visible for retry rather than being published as final zero scores.

Existing CodeLab practice submissions, solved-question rewards, and SkillCoins remain separate from ExamGrid assessments.

## Question-source and assessment limitations

Questions selected from SkillNex's existing practice banks may already be known, and their solutions may be available through practice features or other resources. The exam snapshot protects grading data within ExamGrid; it does **not** turn previously published questions into confidential, unseen assessment material. Authors can instead write custom questions whose grading data is not added to those practice banks. They remain responsible for the content, answer correctness, test coverage, and any earlier distribution of their material.

This release does not claim secure proctoring, plagiarism detection, or cheating prevention. Browser clipboard restrictions discourage copying and pasting in the exam editor, but they cannot stop another device, browser tools, or content already known to the student.

Creators can enable optional browser checks. Camera and microphone permissions are requested with consent for a local preview only: no webcam video, audio, or screen recording is uploaded or streamed to the creator. The dashboard receives limited, client-reported counts of focus losses, fullscreen exits, blocked clipboard actions, and camera/microphone on/off states. These reports can be blocked or manipulated and are not proof of cheating. There is no automatic disqualification.

Check-ins are limited to 120 requests per identity per ten minutes and at most 200 stored events per attempt. Event retries use identifiers to avoid duplicate storage. Use this release for supervised practice assessments unless appropriate identity verification and assessment supervision have also been established.

## Storage and API

Flyway migration `V14__exam_grid.sql` adds `exam_tests`, `exam_invites`, `exam_questions`, `exam_guests`, `exam_attempts`, `exam_answers`, and `exam_jobs`. The following browser-check migration adds the bounded check-in history. `V16__exam_grid_custom_questions.sql` allows a null bank reference for authored questions while retaining the uniqueness check for real bank selections. `V17__exam_grid_joining_lobby.sql` adds the optional joining-countdown setting. These migrations do not rewrite existing student profiles, practice progress, or previous migrations.

The draft request's `lobbyMinutes` accepts `0`, `10`, or `15`. Zero, including an omitted value from older clients, retains the fixed start/end schedule and late registration until `endAt`. Ten or fifteen preserves the draft's exam duration (`endAt - startAt`), anchors its actual `startAt` and `endAt` on first publication, and closes new registration at `startAt`. Existing registrations remain resumable. This setting cannot be changed after publication.

The authenticated API is under `/api/exams`:

| Operation | Endpoint |
| --- | --- |
| List visible tests | `GET /api/exams` |
| Resolve short code before registration | `POST /api/exams/join-code` with `{"code":"ABCDEFGH"}` |
| Creator question picker | `GET /api/exams/bank?kind=MCQ` or `kind=CODE` |
| Create or edit draft | `POST /api/exams/tests`, `PUT /api/exams/tests/{id}` |
| Publish, cancel, release | `POST /api/exams/tests/{id}/publish`, `/cancel`, `/release-results` |
| Read test / join / start | `GET /api/exams/tests/{id}`, `POST .../{id}/join`, `POST .../{id}/start` |
| Resume an attempt | `GET /api/exams/attempts/{id}` |
| Save an answer | `PUT /api/exams/attempts/{id}/answers` |
| Submit / heartbeat / sample run | `POST /api/exams/attempts/{id}/submit`, `/heartbeat`, `/run` |
| Read or retry a code job | `GET /api/exams/jobs/{id}`, `POST .../{id}/retry` |
| Creator dashboard / event stream | `GET /api/exams/tests/{id}/dashboard`, `/events` |
| Browser check-in | `POST /api/exams/attempts/{id}/checkins` |

Public-link access uses the separate `/api/exam-access` API. `POST /join` accepts `code`, optional `testId`, `name`, `email`, `rollNumber`, `branch`, and optional `college`, and sets the exam-scoped cookie. Its test, start, attempt, save, heartbeat, submit, run, job-read, and check-in endpoints enforce that cookie's ownership. It exposes no creation, bank browsing, dashboard, grader-retry, or administration endpoints.

## Validation before a real exam

Run the project checks from their corresponding directories:

```sh
# frontend/
npm test
npm test -- src/features/examgrid/model.test.ts
npm run build

# backend/ — Java 21 and Maven required
mvn test
mvn "-Dtest=ExamGridIntegrationTest,ExamJudgeIntegrationTest" test
mvn -DskipTests package
```

These commands are verification instructions, not a claim that a particular release passed them. Release notes should record the actual results.

Rehearse the complete workflow with separate creator and student accounts and separate guest browsers. Verify that guests cannot join invited tests even when they claim an invited email, duplicate-roll rejection, guest cookie scope and expiry, the 100th/101st admission boundary, common deadlines, stale-tab edits, duplicate saves/submits, tied ranks, results withheld until publication, coding failures and retries, and recovery after disconnects/restarts. For both joining-countdown options, check that one participant in a 100-seat test can start on time, questions stay locked beforehand, repeated publication/refresh leaves timing unchanged, and the full exam duration follows the wait. At the joining cutoff, verify that new signed-in and guest registrations are rejected while existing registrations can resume; fixed schedules must still accept eligible late entrants. Check mixed bank/custom drafts, private author-data round trips, custom grading, and sample-only runs in each coding language. Check that camera/microphone previews are local and optional. Load testing must measure the intended environment; fast mocked or local tests alone do not establish live Render or external-runner capacity.
