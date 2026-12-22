package com.careerx.service;

import java.util.*;

/** Bounded conversation evidence, never an AI-generated or cross-conversation memory. */
public final class AssistantContext {

  public static final int MAX_MESSAGES = 40;
  public static final int MAX_HISTORY_CHARACTERS = 48000;
  public static final int MAX_MESSAGE_CHARACTERS = 12000;

  private AssistantContext() {}

  public record History(
    List<Map<String, String>> conversation,
    String earlierUserMessage,
    int omittedMessages,
    int characters
  ) {
    public Map<String, Object> metadata() {
      return Map.of(
        "includedMessages", conversation.size(),
        "omittedMessages", omittedMessages,
        "earlierUserMessageIncluded", !earlierUserMessage.isEmpty(),
        "limited", omittedMessages > 0,
        "maxMessages", MAX_MESSAGES,
        "maxHistoryCharacters", MAX_HISTORY_CHARACTERS
      );
    }
  }

  /**
   * Select a chronological suffix of complete user/assistant pairs. Whole messages
   * are retained: cutting code or a preceding question in half harms follow-ups.
   * totalMessages includes older rows not present in the supplied recent window.
   */
  public static History selectHistory(
    List<? extends Map<String, ?>> chronological,
    int totalMessages,
    String firstUserMessage
  ) {
    var pairs = new ArrayDeque<List<Map<String, String>>>();
    int characters = 0;
    int messageCount = 0;
    for (int index = chronological.size() - 1; index > 0; index -= 2) {
      var answer = chronological.get(index);
      var question = chronological.get(index - 1);
      if (!"assistant".equals(answer.get("role")) || !"user".equals(question.get("role"))) break;
      if (!(question.get("content") instanceof String userText)
        || !(answer.get("content") instanceof String assistantText)
        || userText.isBlank() || assistantText.isBlank()) break;
      int pairCharacters = userText.length() + assistantText.length();
      if (messageCount + 2 > MAX_MESSAGES
        || pairCharacters > MAX_HISTORY_CHARACTERS - characters) break;
      pairs.addFirst(List.of(
        Map.of("role", "user", "content", userText),
        Map.of("role", "assistant", "content", assistantText)
      ));
      messageCount += 2;
      characters += pairCharacters;
    }
    var conversation = new ArrayList<Map<String, String>>(messageCount);
    pairs.forEach(conversation::addAll);
    int omitted = Math.max(0, totalMessages - messageCount);
    String anchor = "";
    if (omitted > 0 && firstUserMessage != null && !firstUserMessage.isBlank()
      && firstUserMessage.length() <= MAX_MESSAGE_CHARACTERS
      && firstUserMessage.length() <= MAX_HISTORY_CHARACTERS - characters) {
      anchor = firstUserMessage;
      characters += anchor.length();
    }
    return new History(List.copyOf(conversation), anchor, omitted, characters);
  }

  public static Map<String, Object> build(
    History history,
    String message,
    String mode,
    String detail
  ) {
    String selectedMode = normalize(mode, "general", Set.of("general", "study", "coding", "career"));
    String selectedDetail = normalize(detail, "auto", Set.of("auto", "brief", "detailed"));
    var context = new LinkedHashMap<String, Object>();
    context.put("conversation", history.conversation());
    if (!history.earlierUserMessage().isEmpty()) context.put("earlierUserMessage", history.earlierUserMessage());
    context.put("memory", history.metadata());
    context.put("mode", selectedMode);
    context.put("detail", selectedDetail);
    context.put("skillNexTools", tools());
    context.put("message", message.trim());
    return context;
  }

  private static String normalize(String value, String fallback, Set<String> supported) {
    if (value == null) return fallback;
    if (!supported.contains(value)) throw new IllegalArgumentException("Unsupported assistant preference");
    return value;
  }

  /** Product facts only. These links grant no access to a user's records or actions. */
  private static List<Map<String, String>> tools() {
    return List.of(
      tool("Resume analyzer", "/app/resumes", "Upload and review a resume in its dedicated tool."),
      tool("Resume builder", "/app/builder", "Create a resume and export PDF or DOCX."),
      tool("Mock interviews", "/app/interviews", "Practice a guided or AI interview and review saved answers."),
      tool("CodeLab", "/app/codelab", "Practice coding problems in Java, C++ or Python; use Run and Submit in CodeLab to execute code."),
      tool("AlgoTheatre", "/app/algotheatre", "Explore 29 animated algorithms with step controls and Python, Java or C++ reference code."),
      tool("Aptitude Arena", "/app/aptitude", "Practice quantitative, reasoning and verbal MCQs or take a timed mock test."),
      tool("Career roadmap", "/app/roadmap", "Build a learning roadmap and track its milestones."),
      tool("Peer Practice", "/app/peer-practice", "Join a peer interview room with optional camera and microphone; review shared answers after the interview."),
      tool("Community", "/app/community", "Browse and discuss questions with the community.")
    );
  }

  private static Map<String, String> tool(String name, String path, String purpose) {
    return Map.of("name", name, "path", path, "purpose", purpose);
  }
}
