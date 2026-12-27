package com.careerx.examgrid;

import com.careerx.repository.Store;
import com.careerx.security.RateLimit;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

/** Self-reported browser events, never recordings or an automatic cheating verdict. */
@Service
public class ExamIntegrityService {
  public enum Kind {
    FOCUS_LOST, FULLSCREEN_EXIT, PASTE_BLOCKED, COPY_BLOCKED,
    CAMERA_ON, CAMERA_OFF, MIC_ON, MIC_OFF
  }

  private static final int MAX_EVENTS = 200;
  private final Store db;
  private final RateLimit rate;
  private final ExamEvents events;
  private final ExamIdentity identity;
  private final TransactionTemplate tx;

  public ExamIntegrityService(Store db, RateLimit rate, ExamEvents events, ExamIdentity identity,
      PlatformTransactionManager transactions) {
    this.db = db;
    this.rate = rate;
    this.events = events;
    this.identity = identity;
    tx = new TransactionTemplate(transactions);
  }

  /** The attempt lock serializes event IDs, sequence allocation and the fixed storage cap. */
  public Map<String, Object> checkin(String uid, String attemptId, String eventId, Kind kind) {
    if (kind == null || eventId == null || !eventId.matches("[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}"))
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose a valid browser check-in.");
    String key = UUID.fromString(eventId).toString();
    identity.user(uid);
    // Check the request rate before holding an attempt lock or a second connection.
    rate.check("examgrid-checkin:" + uid, 120, 600);
    return tx.execute(status -> record(uid, attemptId, key, kind));
  }

  private Map<String, Object> record(String uid, String attemptId, String key, Kind kind) {
    var attempt = identity.ownedAttempt(uid, attemptId, true);
    var prior = db.list("SELECT kind FROM exam_browser_checkins WHERE attempt_id=? AND event_id=?", attemptId, key);
    int count = db.count("SELECT COUNT(*) FROM exam_browser_checkins WHERE attempt_id=?", attemptId);
    if (!prior.isEmpty()) {
      if (!kind.name().equals(prior.getFirst().get("kind")))
        throw new ResponseStatusException(HttpStatus.CONFLICT, "This check-in ID was already used for another event.");
      return receipt(true, true, count);
    }
    var test = db.one("SELECT status,start_ms,end_ms,browser_checks FROM exam_tests WHERE id=?", attempt.get("test_id"));
    long now = System.currentTimeMillis();
    if (!"ACTIVE".equals(attempt.get("status")) || !"PUBLISHED".equals(test.get("status"))
        || now < ((Number) test.get("start_ms")).longValue() || now >= ((Number) test.get("end_ms")).longValue())
      throw new ResponseStatusException(HttpStatus.CONFLICT, "Browser checks are available only while your test is active.");
    boolean clipboard = kind == Kind.PASTE_BLOCKED || kind == Kind.COPY_BLOCKED;
    if (!clipboard && !Boolean.TRUE.equals(test.get("browser_checks")))
      throw new ResponseStatusException(HttpStatus.CONFLICT, "This test does not use browser checks.");
    if (count >= MAX_EVENTS) return receipt(false, false, count);
    db.exec("INSERT INTO exam_browser_checkins(attempt_id,event_id,event_seq,kind,created_ms) VALUES(?,?,?,?,?)",
      attemptId, key, count + 1, kind.name(), now);
    events.changed((String) attempt.get("test_id"));
    return receipt(true, false, count + 1);
  }

  private static Map<String, Object> receipt(boolean accepted, boolean duplicate, int count) {
    return Map.of("accepted", accepted, "duplicate", duplicate, "limitReached", count >= MAX_EVENTS, "eventCount", count);
  }

  /** Internal creator-dashboard lookup: one query, at most 100 attempts x 200 events. */
  public Map<String, Map<String, Object>> summaryForTest(String testId) {
    Map<String, Map<String, Object>> summaries = new LinkedHashMap<>();
    for (var row : db.list("SELECT a.id AS attempt_id,c.kind,c.created_ms FROM exam_attempts a "
        + "LEFT JOIN exam_browser_checkins c ON c.attempt_id=a.id WHERE a.test_id=? ORDER BY a.id,c.event_seq", testId)) {
      String attemptId = (String) row.get("attempt_id");
      var summary = summaries.computeIfAbsent(attemptId, ignored -> emptySummary());
      if (row.get("kind") == null) continue;
      switch (Kind.valueOf((String) row.get("kind"))) {
        case FOCUS_LOST -> increment(summary, "focusLosses");
        case FULLSCREEN_EXIT -> increment(summary, "fullscreenExits");
        case COPY_BLOCKED, PASTE_BLOCKED -> increment(summary, "clipboardBlocks");
        case CAMERA_ON -> summary.put("cameraState", "ON");
        case CAMERA_OFF -> summary.put("cameraState", "OFF");
        case MIC_ON -> summary.put("microphoneState", "ON");
        case MIC_OFF -> summary.put("microphoneState", "OFF");
      }
      summary.put("lastChecked", row.get("created_ms"));
    }
    return summaries;
  }

  private static Map<String, Object> emptySummary() {
    Map<String, Object> summary = new LinkedHashMap<>();
    summary.put("focusLosses", 0);
    summary.put("fullscreenExits", 0);
    summary.put("clipboardBlocks", 0);
    summary.put("cameraState", "UNKNOWN");
    summary.put("microphoneState", "UNKNOWN");
    summary.put("lastChecked", null);
    return summary;
  }

  private static void increment(Map<String, Object> summary, String key) {
    summary.put(key, ((Number) summary.get(key)).intValue() + 1);
  }
}
