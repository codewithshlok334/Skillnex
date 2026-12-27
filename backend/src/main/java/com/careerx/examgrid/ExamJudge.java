package com.careerx.examgrid;

import com.careerx.codelab.CodeRunner;
import com.careerx.codelab.OutputChecker;
import com.careerx.repository.Store;
import com.careerx.security.RateLimit;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.annotation.PreDestroy;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

/**
 * Exam submissions are committed before they are judged. Only a bounded number of
 * workers run here; the waiting queue and lease tokens live in PostgreSQL so a
 * restart cannot lose accepted code or let an old worker overwrite a new verdict.
 */
@Service
@EnableScheduling
public class ExamJudge implements AutoCloseable {
  private static final int MAX_TRIES = 3;
  // Piston can enter its last 35-second request just before its 150-second batch deadline.
  private static final long LEASE_MS = 240_000;
  private final Store db;
  private final CodeRunner runner;
  private final RateLimit rate;
  private final ExamEvents events;
  private final ExamIdentity identity;
  private final TransactionTemplate tx;
  private final boolean enabled;
  private final AtomicBoolean armed = new AtomicBoolean(false);
  private final Semaphore slots = new Semaphore(2);
  private final ExecutorService workers = Executors.newFixedThreadPool(2, task -> {
    Thread thread = new Thread(task, "examgrid-judge");
    thread.setDaemon(true);
    return thread;
  });

  public ExamJudge(Store db, CodeRunner runner, RateLimit rate, ExamEvents events, ExamIdentity identity,
      PlatformTransactionManager transactions,
      @Value("${app.examgrid.worker-enabled:true}") boolean enabled) {
    this.db = db;
    this.runner = runner;
    this.rate = rate;
    this.events = events;
    this.identity = identity;
    this.enabled = enabled;
    tx = new TransactionTemplate(transactions);
    tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
  }

  @EventListener(ApplicationReadyEvent.class)
  public void resumeQueue() {
    armed.set(true);
  }

  @PreDestroy
  @Override
  public void close() {
    workers.shutdownNow();
  }

  /** Called from the same transaction that freezes the attempt's answers. */
  @Transactional
  public String enqueueFinal(String attemptId, Map<String, Object> question,
      String language, String source) {
    validateCode(language, source);
    if (!"CODE".equals(question.get("kind"))) throw bad("Choose a coding question.");
    String questionId = (String) question.get("id");
    String key = UUID.nameUUIDFromBytes(("exam-final:" + attemptId + ":" + questionId)
      .getBytes(StandardCharsets.UTF_8)).toString();
    var existing = db.list("SELECT id FROM exam_jobs WHERE attempt_id=? AND request_key=?", attemptId, key);
    if (!existing.isEmpty()) return (String) existing.getFirst().get("id");
    String id = insert(attemptId, questionId, "FINAL", language, source, key);
    wakeAfterCommit();
    return id;
  }

  /** Convenience entry point for finalization; the caller already owns the attempt lock. */
  @Transactional
  public void enqueueFinal(String attemptId) {
    for (var answer : db.list("SELECT question_id,language_id,source_code FROM exam_answers WHERE attempt_id=?", attemptId)) {
      String source = (String) answer.get("source_code");
      if (source == null || source.isBlank()) continue;
      var questions = db.list("SELECT q.* FROM exam_questions q JOIN exam_attempts a ON a.test_id=q.test_id "
        + "WHERE a.id=? AND q.id=? AND q.kind='CODE'", attemptId, answer.get("question_id"));
      if (questions.isEmpty()) continue;
      String jobId = enqueueFinal(attemptId, questions.getFirst(), (String) answer.get("language_id"), source);
      db.exec("UPDATE exam_answers SET final_job_id=? WHERE attempt_id=? AND question_id=?", jobId, attemptId, answer.get("question_id"));
    }
  }

  public Map<String, Object> run(String uid, String attemptId, String questionId,
      String language, String code, String requestKey) {
    validateCode(language, code);
    validateKey(requestKey);
    identity.user(uid);
    // RateLimit opens its own transaction; do not hold an attempt connection while it runs.
    rate.check("examgrid-run:" + uid, 30, 600);
    return tx.execute(status -> runLocked(uid, attemptId, questionId, language, code, requestKey));
  }

  private Map<String, Object> runLocked(String uid, String attemptId, String questionId,
      String language, String code, String requestKey) {
    var attempt = identity.ownedAttempt(uid, attemptId, true);
    var previous = db.list("SELECT * FROM exam_jobs WHERE attempt_id=? AND request_key=?", attemptId, requestKey);
    if (!previous.isEmpty()) {
      var job = previous.getFirst();
      if (!Objects.equals(questionId, job.get("question_id")) || !language.equals(job.get("language_id"))
          || !code.equals(job.get("source_code")) || !"RUN".equals(job.get("mode")))
        throw conflict("This run identifier was already used for different code. Try a new run.");
      return publicJob(job, false);
    }
    var test = db.one("SELECT * FROM exam_tests WHERE id=?", attempt.get("test_id"));
    long now = System.currentTimeMillis();
    if (!"PUBLISHED".equals(test.get("status")) || !"ACTIVE".equals(attempt.get("status"))
        || now < number(test.get("start_ms")) || now >= number(test.get("end_ms")))
      throw conflict("Runs are available only while your test is active.");
    var question = db.one("SELECT * FROM exam_questions WHERE id=? AND test_id=? AND kind='CODE'",
      questionId, attempt.get("test_id"));
    boolean sample = false;
    for (JsonNode item : db.parse((String) question.get("private_json")).path("tests"))
      sample |= item.path("sample").asBoolean();
    if (!sample) throw bad("This question has no sample tests to run.");
    if (!runner.configured()) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
      "The code runner is not connected. You can still save your code.");
    if (db.exists("SELECT 1 FROM exam_jobs WHERE attempt_id=? AND mode='RUN' AND status IN ('QUEUED','RUNNING')", attemptId))
      throw conflict("Your previous run is still being checked. Wait for its result.");
    String id = insert(attemptId, questionId, "RUN", language, code, requestKey);
    wakeAfterCommit();
    return publicJob(db.one("SELECT * FROM exam_jobs WHERE id=?", id), false);
  }

  private String insert(String attemptId, String questionId, String mode,
      String language, String source, String key) {
    String id = db.id();
    db.exec("INSERT INTO exam_jobs(id,attempt_id,question_id,mode,language_id,source_code,request_key,status,created_ms,try_count) "
      + "VALUES(?,?,?,?,?,?,?,'QUEUED',?,0)", id, attemptId, questionId, mode, language, source, key, System.currentTimeMillis());
    return id;
  }

  private void wakeAfterCommit() {
    if (TransactionSynchronizationManager.isSynchronizationActive()) {
      TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
        @Override public void afterCommit() { armed.set(true); }
      });
    } else armed.set(true);
  }

  /** No network call or database connection is held for the duration of judging. */
  @Scheduled(fixedDelayString = "${app.examgrid.worker-poll-ms:2000}")
  public void dispatch() {
    if (!enabled || !armed.get() || workers.isShutdown()) return;
    try {
      // Inactive installations stop polling; new committed jobs arm the worker.
      if (!db.exists("SELECT 1 FROM exam_jobs WHERE status IN ('QUEUED','RUNNING')")) {
        armed.set(false);
        // Close the race with a job committed between the query and disarming.
        if (db.exists("SELECT 1 FROM exam_jobs WHERE status IN ('QUEUED','RUNNING')")) armed.set(true);
        return;
      }
      for (int i = 0; i < 2 && slots.tryAcquire(); i++) {
        try {
          workers.execute(() -> {
            try { processOnce(); }
            catch (RuntimeException ignored) { /* A committed lease is recoverable on a later poll. */ }
            finally { slots.release(); }
          });
        } catch (RejectedExecutionException ignored) { slots.release(); }
      }
    } catch (RuntimeException ignored) {
      // A temporary database outage must not destroy the queue or stop scheduling.
    }
  }

  /** Synchronous entry point for focused tests; production calls it on two workers. */
  public boolean processOnce() {
    Map<String, Object> job = tx.execute(status -> claim());
    if (job == null) return false;
    try {
      if (!runner.configured()) throw new IllegalStateException("Runner is not configured");
      var question = db.one("SELECT * FROM exam_questions WHERE id=?", job.get("question_id"));
      var snapshot = db.parse((String) question.get("private_json"));
      List<JsonNode> tests = new ArrayList<>();
      for (JsonNode item : snapshot.path("tests")) {
        if ("FINAL".equals(job.get("mode")) || item.path("sample").asBoolean()) tests.add(item);
      }
      if (tests.isEmpty()) throw new IllegalStateException("Question has no tests");
      var runs = runner.execute((String) job.get("language_id"), (String) job.get("source_code"),
        tests.stream().map(test -> test.path("input").asText()).toList());
      if (runs.size() != tests.size()) throw new IllegalStateException("Incomplete runner response");
      int passed = 0;
      String verdict = "ACCEPTED";
      List<Map<String, Object>> cases = new ArrayList<>();
      for (int index = 0; index < tests.size(); index++) {
        JsonNode test = tests.get(index);
        var run = runs.get(index);
        String outcome = switch (run.status()) {
          case 3 -> OutputChecker.accepts(snapshot.path("checker").asText("TOKENS"),
            test.path("input").asText(), test.path("expected").asText(), run.stdout()) ? "ACCEPTED" : "WRONG_ANSWER";
          case 4 -> "WRONG_ANSWER";
          case 5 -> "TIME_LIMIT";
          case 6 -> "COMPILATION_ERROR";
          case 7, 8, 9, 10, 11, 12 -> "RUNTIME_ERROR";
          default -> "RUNNER_ERROR";
        };
        if ("RUNNER_ERROR".equals(outcome)) throw new IllegalStateException("Runner could not finish judging");
        if ("ACCEPTED".equals(outcome)) passed++;
        else if ("ACCEPTED".equals(verdict)) verdict = outcome;
        var item = new LinkedHashMap<String, Object>();
        boolean sample = test.path("sample").asBoolean();
        item.put("number", index + 1);
        item.put("sample", sample);
        item.put("status", outcome);
        item.put("seconds", run.seconds());
        item.put("memoryKb", run.memoryKb());
        if (sample) {
          item.put("input", test.path("input").asText());
          item.put("expected", test.path("expected").asText());
          item.put("output", clip(run.stdout()));
          item.put("error", clip("COMPILATION_ERROR".equals(outcome) ? run.compileOutput() : run.stderr()));
        }
        cases.add(item);
      }
      BigDecimal score = "FINAL".equals(job.get("mode"))
        ? BigDecimal.valueOf(number(question.get("points"))).multiply(BigDecimal.valueOf(passed))
          .divide(BigDecimal.valueOf(tests.size()), 2, RoundingMode.HALF_UP)
        : BigDecimal.ZERO;
      String message = "ACCEPTED".equals(verdict) ? "All selected test cases passed."
        : "Some test cases did not pass. Review the available results.";
      int finalPassed = passed;
      String finalVerdict = verdict;
      Boolean accepted = tx.execute(status -> db.exec("UPDATE exam_jobs SET status='DONE',verdict=?,passed=?,total=?,result_json=?,"
          + "awarded_points=?,lease_until_ms=NULL,error_message=NULL WHERE id=? AND claim_token=? AND status='RUNNING'",
        finalVerdict, finalPassed, tests.size(), db.text(Map.of("message", message, "cases", cases)), score,
        job.get("id"), job.get("claim_token")) == 1);
      if (Boolean.TRUE.equals(accepted)) changed(job);
    } catch (Exception error) {
      if (error instanceof InterruptedException) Thread.currentThread().interrupt();
      providerFailure(job);
    }
    return true;
  }

  private Map<String, Object> claim() {
    long now = System.currentTimeMillis();
    var affectedTests = db.list("SELECT DISTINCT a.test_id FROM exam_jobs j JOIN exam_attempts a ON a.id=j.attempt_id "
      + "JOIN exam_tests t ON t.id=a.test_id WHERE j.status IN ('QUEUED','RUNNING') AND "
      + "(t.status='CANCELLED' OR (j.mode='RUN' AND (a.status='SUBMITTED' OR t.end_ms<=?)) "
      + "OR (j.try_count>=? AND (j.status='QUEUED' OR j.lease_until_ms<=?)))", now, MAX_TRIES, now);
    // Abandoned jobs exhaust their retry budget as an infrastructure error, never a wrong answer.
    db.exec("UPDATE exam_jobs SET status='ERROR',verdict='RUNNER_ERROR',lease_until_ms=NULL,"
      + "error_message='Code checking could not finish. The test creator can retry the saved submission.' "
      + "WHERE try_count>=? AND (status='QUEUED' OR (status='RUNNING' AND lease_until_ms<=?))", MAX_TRIES, now);
    db.exec("UPDATE exam_jobs SET status='ERROR',verdict='RUNNER_ERROR',lease_until_ms=NULL,error_message='This test was cancelled.' "
      + "WHERE status IN ('QUEUED','RUNNING') AND attempt_id IN (SELECT a.id FROM exam_attempts a "
      + "JOIN exam_tests t ON t.id=a.test_id WHERE t.status='CANCELLED')");
    // After submission, final judging takes priority over obsolete sample runs.
    db.exec("UPDATE exam_jobs SET status='ERROR',verdict='RUNNER_ERROR',lease_until_ms=NULL,"
      + "error_message='This sample run ended with your test. Your saved final code is checked separately.' "
      + "WHERE mode='RUN' AND status IN ('QUEUED','RUNNING') AND attempt_id IN "
      + "(SELECT a.id FROM exam_attempts a JOIN exam_tests t ON t.id=a.test_id "
      + "WHERE a.status='SUBMITTED' OR t.end_ms<=?)", now);
    if (!affectedTests.isEmpty()) TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
      @Override public void afterCommit() {
        for (var test : affectedTests) notifyChange((String) test.get("test_id"));
      }
    });
    var eligible = db.list("SELECT * FROM exam_jobs WHERE try_count<? AND "
      + "((status='QUEUED' AND (lease_until_ms IS NULL OR lease_until_ms<=?)) OR "
      + "(status='RUNNING' AND lease_until_ms<=?)) ORDER BY CASE WHEN mode='FINAL' THEN 0 ELSE 1 END,created_ms,id LIMIT 1 FOR UPDATE", MAX_TRIES, now, now);
    if (eligible.isEmpty()) return null;
    var job = eligible.getFirst();
    String token = db.id();
    int claimed = db.exec("UPDATE exam_jobs SET status='RUNNING',claim_token=?,lease_until_ms=?,try_count=try_count+1 "
      + "WHERE id=? AND try_count<? AND ((status='QUEUED' AND (lease_until_ms IS NULL OR lease_until_ms<=?)) "
      + "OR (status='RUNNING' AND lease_until_ms<=?))", token, now + LEASE_MS, job.get("id"), MAX_TRIES, now, now);
    if (claimed != 1) return null;
    return db.one("SELECT * FROM exam_jobs WHERE id=?", job.get("id"));
  }

  private void providerFailure(Map<String, Object> job) {
    boolean retry = number(job.get("try_count")) < MAX_TRIES && runner.configured();
    String message = retry ? "Code checking is delayed. Your saved submission will be retried."
      : "Code checking could not finish. The test creator can retry the saved submission.";
    Boolean accepted = tx.execute(status -> db.exec("UPDATE exam_jobs SET status=?,verdict='RUNNER_ERROR',error_message=?,"
        + "lease_until_ms=? WHERE id=? AND claim_token=? AND status='RUNNING'",
      retry ? "QUEUED" : "ERROR", message,
      retry ? System.currentTimeMillis() + 10_000L * number(job.get("try_count")) : null,
      job.get("id"), job.get("claim_token")) == 1);
    if (Boolean.TRUE.equals(accepted)) changed(job);
  }

  @Transactional
  public Map<String, Object> retry(String uid, String jobId) {
    if (identity.isGuest(uid)) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only the test creator can retry checking.");
    var rows = db.list("SELECT j.id,a.test_id,t.creator_id,t.status AS test_status,u.role FROM exam_jobs j "
      + "JOIN exam_attempts a ON a.id=j.attempt_id JOIN exam_tests t ON t.id=a.test_id "
      + "JOIN app_users u ON u.id=? WHERE j.id=?", uid, jobId);
    if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Not found");
    var owner = rows.getFirst();
    if (!uid.equals(owner.get("creator_id")) && !"ADMIN".equals(owner.get("role")))
      throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only the test creator can retry checking.");
    var test = db.one("SELECT status FROM exam_tests WHERE id=? FOR UPDATE", owner.get("test_id"));
    if (!"PUBLISHED".equals(test.get("status"))) throw conflict("This test is not available for judging.");
    var job = db.one("SELECT * FROM exam_jobs WHERE id=? FOR UPDATE", jobId);
    if (!"FINAL".equals(job.get("mode"))) throw bad("Only final submissions can be retried here.");
    if (!"ERROR".equals(job.get("status"))) throw conflict("This submission does not need a retry.");
    db.exec("UPDATE exam_jobs SET status='QUEUED',try_count=0,claim_token=NULL,lease_until_ms=NULL,"
      + "error_message=NULL,verdict=NULL WHERE id=?", jobId);
    wakeAfterCommit();
    TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
      @Override public void afterCommit() { notifyChange((String) owner.get("test_id")); }
    });
    return publicJob(db.one("SELECT * FROM exam_jobs WHERE id=?", jobId), true);
  }

  public List<Map<String, Object>> ownAttemptJobs(String uid, String attemptId, boolean revealFinalDetails) {
    var attempt = identity.ownedAttempt(uid, attemptId, false);
    var access = db.one("SELECT end_ms,results_published FROM exam_tests WHERE id=?", attempt.get("test_id"));
    boolean reveal = revealFinalDetails && Boolean.TRUE.equals(access.get("results_published"))
      && System.currentTimeMillis() >= number(access.get("end_ms"));
    return db.list("SELECT * FROM exam_jobs WHERE attempt_id=? ORDER BY created_ms DESC,id DESC LIMIT 40", attemptId)
      .stream().map(job -> publicJob(job, reveal)).toList();
  }

  public Map<String, Object> job(String uid, String jobId) {
    var user = identity.user(uid);
    var access = db.list("SELECT a.*,t.creator_id,t.results_published,t.end_ms FROM exam_jobs j "
      + "JOIN exam_attempts a ON a.id=j.attempt_id JOIN exam_tests t ON t.id=a.test_id WHERE j.id=?", jobId);
    if (access.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Not found");
    var owner = access.getFirst();
    boolean manager = !identity.isGuest(uid) && (uid.equals(owner.get("creator_id")) || "ADMIN".equals(user.get("role")));
    if (!manager && !identity.isOwner(uid, owner)) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Not found");
    boolean reveal = manager || Boolean.TRUE.equals(owner.get("results_published")) && System.currentTimeMillis() >= number(owner.get("end_ms"));
    return publicJob(db.one("SELECT * FROM exam_jobs WHERE id=?", jobId), reveal);
  }

  private Map<String, Object> publicJob(Map<String, Object> job, boolean revealFinalDetails) {
    var result = new LinkedHashMap<String, Object>();
    result.put("id", job.get("id"));
    result.put("questionId", job.get("question_id"));
    result.put("mode", job.get("mode"));
    result.put("status", job.get("status"));
    result.put("createdAt", job.get("created_ms"));
    boolean details = "RUN".equals(job.get("mode")) || revealFinalDetails;
    boolean graded = "DONE".equals(job.get("status"));
    result.put("verdict", details && (graded || "ERROR".equals(job.get("status"))) ? job.get("verdict") : null);
    result.put("passed", details && graded ? job.get("passed") : null);
    result.put("total", details && graded ? job.get("total") : null);
    // The database's zero default is a storage placeholder, not a completed grade.
    if (details) result.put("awardedPoints", graded ? job.get("awarded_points") : null);
    JsonNode report = job.get("result_json") instanceof String value && !value.isBlank() ? db.parse(value) : null;
    String message = job.get("error_message") instanceof String error ? error
      : report != null ? report.path("message").asText()
      : "RUNNING".equals(job.get("status")) ? "Checking your code…" : "Your code is safely queued for checking.";
    if (!details && "DONE".equals(job.get("status"))) message = "Checking is complete. Results will appear when the test creator publishes them.";
    result.put("message", message);
    result.put("cases", details && report != null ? report.path("cases") : List.of());
    return result;
  }

  private void changed(Map<String, Object> job) {
    try {
      var attempt = db.one("SELECT test_id FROM exam_attempts WHERE id=?", job.get("attempt_id"));
      notifyChange((String) attempt.get("test_id"));
    } catch (RuntimeException ignored) { /* The committed result remains available on dashboard refresh. */ }
  }

  private void notifyChange(String testId) {
    try { events.changed(testId); }
    catch (RuntimeException ignored) { /* Dashboard polling can recover a missed notification. */ }
  }

  private static void validateCode(String language, String source) {
    if (!Set.of("java", "cpp", "python").contains(language == null ? "" : language)) throw bad("Choose Java, C++ or Python.");
    if (source == null || source.isBlank() || source.length() > 40_000) throw bad("Enter code between 1 and 40,000 characters.");
  }

  private static void validateKey(String key) {
    if (key == null || !key.matches("[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}"))
      throw bad("Use a valid run request identifier.");
  }

  private static long number(Object value) { return ((Number) value).longValue(); }
  private static String clip(String value) {
    if (value == null) return "";
    return value.length() > 8_000 ? value.substring(0, 8_000) + "\n[output truncated]" : value;
  }
  private static ResponseStatusException bad(String message) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, message); }
  private static ResponseStatusException conflict(String message) { return new ResponseStatusException(HttpStatus.CONFLICT, message); }
}
