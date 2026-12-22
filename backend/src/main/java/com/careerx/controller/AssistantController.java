package com.careerx.controller;

import com.careerx.ai.AIExecutor;
import com.careerx.ai.AIService;
import com.careerx.repository.Store;
import com.careerx.security.RateLimit;
import com.careerx.service.AssistantContext;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.security.Principal;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/assistant/threads")
public class AssistantController {

  private final Store db;
  private final AIExecutor ai;
  private final AIService provider;
  private final RateLimit rate;

  public AssistantController(Store db, AIExecutor ai, AIService provider, RateLimit rate) {
    this.db = db;
    this.ai = ai;
    this.provider = provider;
    this.rate = rate;
  }

  public record Message(
    @NotBlank @Size(max = 12000) String text,
    @NotBlank @Pattern(regexp = "[a-fA-F0-9-]{36}") String requestId,
    boolean includeProfile,
    @Pattern(regexp = "general|study|coding|career") String mode,
    @Pattern(regexp = "auto|brief|detailed") String detail
  ) {
    public Message(String text, String requestId, boolean includeProfile) {
      this(text, requestId, includeProfile, null, null);
    }
  }

  public record Rename(@NotBlank @Size(max = 100) String title) {}

  @GetMapping
  public Object list(Principal p) {
    return db.list(
      "SELECT * FROM assistant_threads WHERE user_id=? ORDER BY updated_at DESC LIMIT 100",
      p.getName()
    );
  }

  @PostMapping
  public Object create(Principal p) {
    rate.check("assistant-thread:" + p.getName(), 30, 3600);
    String id = db.id();
    db.exec("INSERT INTO assistant_threads(id,user_id) VALUES(?,?)", id, p.getName());
    return Map.of("id", id);
  }

  @GetMapping("/{id}")
  public Object get(@PathVariable String id, Principal p) {
    return view(id, p.getName());
  }

  @PutMapping("/{id}")
  @Transactional
  public Object rename(@PathVariable String id, @Valid @RequestBody Rename in, Principal p) {
    db.one("SELECT id FROM assistant_threads WHERE id=? AND user_id=? FOR UPDATE", id, p.getName());
    db.exec("UPDATE assistant_threads SET title=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=?",
      in.title().strip(), id, p.getName());
    return view(id, p.getName());
  }

  @DeleteMapping("/{id}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @Transactional
  public void delete(@PathVariable String id, Principal p) {
    // Serialize with in-flight messages so a deleted thread cannot be recreated by a late reply.
    db.one("SELECT id FROM assistant_threads WHERE id=? AND user_id=? FOR UPDATE", id, p.getName());
    db.exec("DELETE FROM assistant_threads WHERE id=? AND user_id=?", id, p.getName());
  }

  private Object view(String id, String uid) {
    var thread = new HashMap<>(
      db.one("SELECT * FROM assistant_threads WHERE id=? AND user_id=?", id, uid)
    );
    var messages = db.list(
      "SELECT id,role,content,created_at FROM assistant_messages WHERE thread_id=? ORDER BY position", id
    );
    thread.put("messages", messages);
    String firstUserMessage = messages.isEmpty() ? null : (String) messages.getFirst().get("content");
    thread.put("memory", AssistantContext.selectHistory(messages, messages.size(), firstUserMessage).metadata());
    thread.put("messageLimit", 200);
    return thread;
  }

  @PostMapping("/{id}/messages")
  @Transactional
  public Object send(@PathVariable String id, @Valid @RequestBody Message in, Principal p) {
    var thread = db.one(
      "SELECT * FROM assistant_threads WHERE id=? AND user_id=? FOR UPDATE",
      id,
      p.getName()
    );
    if (
      db.exists(
        "SELECT 1 FROM assistant_messages WHERE thread_id=? AND request_id=?",
        id,
        in.requestId()
      )
    ) return view(id, p.getName());
    if (!provider.available()) throw new ResponseStatusException(
      HttpStatus.SERVICE_UNAVAILABLE,
      "AI assistant is not connected yet. Configure the server's AI provider, API key, and model, then restart the backend."
    );
    int count = db.count("SELECT COUNT(*) FROM assistant_messages WHERE thread_id=?", id);
    if (count >= 200) throw new ResponseStatusException(
      HttpStatus.CONFLICT,
      "This conversation is full. Start a new chat to continue."
    );
    var recent = new ArrayList<>(
      db.list(
        "SELECT role,content FROM assistant_messages WHERE thread_id=? ORDER BY position DESC LIMIT 40",
        id
      )
    );
    Collections.reverse(recent);
    var opening = db.list("SELECT content FROM assistant_messages WHERE thread_id=? AND role='user' ORDER BY position LIMIT 1", id);
    String firstUserMessage = opening.isEmpty() ? null : (String) opening.getFirst().get("content");
    var history = AssistantContext.selectHistory(recent, count, firstUserMessage);
    var context = AssistantContext.build(history, in.text(), in.mode(), in.detail());
    if (in.includeProfile()) {
      context.put(
        "profile",
        db.one(
          "SELECT course,branch,career_goal,skills,projects FROM profiles WHERE user_id=?",
          p.getName()
        )
      );
    }
    var reply = ai.run(p.getName(), "AssistantPrompt", context).path("reply").asText();
    db.exec(
      "INSERT INTO assistant_messages(id,thread_id,position,role,content,request_id) VALUES(?,?,?,'user',?,?)",
      db.id(),
      id,
      count,
      in.text().trim(),
      in.requestId()
    );
    db.exec(
      "INSERT INTO assistant_messages(id,thread_id,position,role,content,request_id) VALUES(?,?,?,'assistant',?,?)",
      db.id(),
      id,
      count + 1,
      reply,
      in.requestId()
    );
    String title =
      count == 0 && "New conversation".equals(thread.get("title"))
        ? in.text().trim().replaceAll("\\s+", " ")
        : (String) thread.get("title");
    db.exec(
      "UPDATE assistant_threads SET title=?,updated_at=CURRENT_TIMESTAMP WHERE id=?",
      title.substring(0, Math.min(100, title.length())),
      id
    );
    return view(id, p.getName());
  }
}
