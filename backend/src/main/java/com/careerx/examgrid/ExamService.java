package com.careerx.examgrid;

import com.careerx.repository.Store;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.annotation.PostConstruct;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@Service
public class ExamService {
  private static final org.slf4j.Logger log=org.slf4j.LoggerFactory.getLogger(ExamService.class);
  private static final java.security.SecureRandom random=new java.security.SecureRandom();
  private static final String CODE_ALPHABET="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  private final Store db;private final ExamJudge judge;private final ExamEvents events;private final ExamIntegrityService integrity;private final ExamIdentity identity;private final ExamCustomQuestions customQuestions;
  private final ObjectMapper json;private final JdbcTemplate jdbc;
  private final TransactionTemplate tx;private volatile long nextDeadline=Long.MAX_VALUE;
  private static final String TEST_SELECT="SELECT t.*,u.name AS creator_name,(SELECT COUNT(*) FROM exam_questions q WHERE q.test_id=t.id) AS question_count,(SELECT COALESCE(SUM(q.points),0) FROM exam_questions q WHERE q.test_id=t.id) AS max_score,(SELECT COUNT(*) FROM exam_questions q WHERE q.test_id=t.id AND q.kind='CODE') AS coding_count FROM exam_tests t JOIN app_users u ON u.id=t.creator_id";
  public ExamService(Store db,ExamJudge judge,ExamEvents events,PlatformTransactionManager manager,ObjectMapper json,JdbcTemplate jdbc,ExamIntegrityService integrity,ExamIdentity identity,ExamCustomQuestions customQuestions){this.db=db;this.judge=judge;this.events=events;this.tx=new TransactionTemplate(manager);this.json=json;this.jdbc=jdbc;this.integrity=integrity;this.identity=identity;this.customQuestions=customQuestions;}
  @PostConstruct void deadlines(){arm();}
  /** Explicit maintenance/test entry point also discovers deadlines changed outside this process. */
  public void reconcileDue(){arm();expireDue();}
  private synchronized void arm(){
    var rows=db.list("SELECT MIN(t.end_ms) AS due FROM exam_tests t WHERE t.status='PUBLISHED' AND (t.end_ms>? OR EXISTS(SELECT 1 FROM exam_attempts a WHERE a.test_id=t.id AND a.status='ACTIVE'))",System.currentTimeMillis());
    nextDeadline=rows.isEmpty()||rows.getFirst().get("due")==null?Long.MAX_VALUE:num(rows.getFirst().get("due"));
  }
  @Scheduled(fixedDelay=3000)
  public void expireDue(){
    if(System.currentTimeMillis()<nextDeadline)return;
    for(var row:db.list("SELECT a.id FROM exam_attempts a JOIN exam_tests t ON t.id=a.test_id WHERE a.status='ACTIVE' AND t.status='PUBLISHED' AND t.end_ms<=? ORDER BY t.end_ms LIMIT 50",System.currentTimeMillis())) {
      try { tx.executeWithoutResult(ignored->{var attempt=lockAttempt((String)row.get("id"));expire(attempt,testRow((String)attempt.get("test_id")));}); }
      catch(RuntimeException error){log.warn("ExamGrid could not finalize an expired attempt; it will retry on the next sweep.");}
    }
    arm();
  }
  private static long num(Object n){return n==null?0:((Number)n).longValue();}
  private static int integer(Object n){return (int)num(n);}
  private static boolean yes(Object n){return Boolean.TRUE.equals(n);}
  private static String string(Object n){return n==null?"":String.valueOf(n);}
  private static Map<String,Object> map(Object...items){var result=new LinkedHashMap<String,Object>();for(int i=0;i<items.length;i+=2)result.put((String)items[i],items[i+1]);return result;}
  private static ResponseStatusException bad(String text){return new ResponseStatusException(HttpStatus.BAD_REQUEST,text);}
  private static ResponseStatusException conflict(String text){return new ResponseStatusException(HttpStatus.CONFLICT,text);}
  private static ResponseStatusException forbidden(){return new ResponseStatusException(HttpStatus.FORBIDDEN,"This test is not available to your account.");}
  private Map<String,Object> user(String uid){return identity.user(uid);}
  private boolean canCreate(Map<String,Object> u){return Set.of("FACULTY","ADMIN").contains(u.get("role"));}
  private void requireCreator(String uid){if(!canCreate(user(uid)))throw new ResponseStatusException(HttpStatus.FORBIDDEN,"Only approved faculty and administrators can create exams.");}
  private Map<String,Object> testRow(String id){return db.one(TEST_SELECT+" WHERE t.id=?",id);}
  private boolean manages(String uid,Map<String,Object> test){return uid.equals(test.get("creator_id"))||"ADMIN".equals(user(uid).get("role"));}
  public void assertManage(String uid,String id){if(!manages(uid,testRow(id)))throw forbidden();}
  private Map<String,Object> managed(String uid,String id){var test=testRow(id);if(!manages(uid,test))throw forbidden();return test;}
  private Map<String,Object> accessible(String uid,String id){
    var test=testRow(id);var u=user(uid);
    if(identity.isGuest(uid)&&(!id.equals(u.get("test_id"))||!"OPEN".equals(test.get("visibility"))))throw forbidden();
    if(uid.equals(test.get("creator_id"))||"ADMIN".equals(u.get("role")))return test;
    if("DRAFT".equals(test.get("status")))throw forbidden();
    if("OPEN".equals(test.get("visibility"))||db.exists("SELECT 1 FROM exam_invites WHERE test_id=? AND email=?",id,string(u.get("email")).toLowerCase(Locale.ROOT))||!identity.attempts(uid,id).isEmpty())return test;
    throw forbidden();
  }
  private String phase(Map<String,Object> test){
    if(!"PUBLISHED".equals(test.get("status")))return string(test.get("status"));long now=System.currentTimeMillis();
    return now<num(test.get("start_ms"))?"UPCOMING":now<num(test.get("end_ms"))?"LIVE":"ENDED";
  }
  private Map<String,Object> summary(String uid,Map<String,Object> test){
    return summary(test,manages(uid,test));
  }
  private Map<String,Object> summary(Map<String,Object> test,boolean manager){
    return map("id",test.get("id"),"joinCode",test.get("join_code"),"title",test.get("title"),"instructions",test.get("instructions"),"creatorId",test.get("creator_id"),"creatorName",test.get("creator_name"),"canManage",manager,"startAt",test.get("start_ms"),"endAt",test.get("end_ms"),"lobbyMinutes",integer(test.get("lobby_minutes")),"status",test.get("status"),"phase",phase(test),"visibility",test.get("visibility"),"maxParticipants",test.get("max_participants"),"browserChecks",yes(test.get("browser_checks")),"resultsPublished",test.get("results_published"),"questionCount",integer(test.get("question_count")),"codingCount",integer(test.get("coding_count")),"maxScore",integer(test.get("max_score")),"createdAt",test.get("created_ms"));
  }
  public Object catalog(String uid){
    if(identity.isGuest(uid))throw forbidden();
    var u=user(uid);String email=string(u.get("email")).toLowerCase(Locale.ROOT);
    var tests=db.list(TEST_SELECT+" WHERE t.creator_id=? OR (t.status<>'DRAFT' AND (t.visibility='OPEN' OR EXISTS(SELECT 1 FROM exam_invites i WHERE i.test_id=t.id AND i.email=?) OR EXISTS(SELECT 1 FROM exam_attempts a WHERE a.test_id=t.id AND a.user_id=?))) ORDER BY t.created_ms DESC LIMIT 100",uid,email,uid);
    var attempts=new HashMap<String,Map<String,Object>>();for(var a:db.list("SELECT a.id,a.test_id,a.status FROM exam_attempts a JOIN exam_tests t ON t.id=a.test_id WHERE a.user_id=? ORDER BY t.created_ms DESC LIMIT 100",uid))attempts.put((String)a.get("test_id"),a);
    var items=new ArrayList<Map<String,Object>>();for(var t:tests){var item=summary(t,uid.equals(t.get("creator_id"))||"ADMIN".equals(u.get("role")));var a=attempts.get(t.get("id"));item.put("attemptId",a==null?null:a.get("id"));item.put("attemptStatus",a==null?null:a.get("status"));items.add(item);}
    return map("canCreate",canCreate(u),"tests",items,"serverNow",System.currentTimeMillis());
  }
  public Object bank(String uid,String kind,String search,int page){
    requireCreator(uid);String term="%"+search.strip().toLowerCase(Locale.ROOT).replace("!","!!").replace("%","!%").replace("_","!_")+"%";
    String table=kind.equals("MCQ")?"aptitude_questions":"code_questions";
    String where=" WHERE LOWER(title) LIKE ? ESCAPE '!' OR LOWER(topic) LIKE ? ESCAPE '!'";
    var rows=db.list("SELECT id,title,topic,difficulty"+(kind.equals("MCQ")?",category":"")+" FROM "+table+where+" ORDER BY id LIMIT 20 OFFSET ?",term,term,page*20);
    for(var row:rows){row.put("kind",kind);int weight=switch(string(row.get("difficulty")).toUpperCase(Locale.ROOT)){case "HARD"->3;case "MEDIUM"->2;default->1;};row.put("recommendedPoints",weight*("CODE".equals(kind)?10:1));}
    return map("items",rows,"total",db.count("SELECT COUNT(*) FROM "+table+where,term,term),"page",page);
  }
  private void validate(ExamController.Create input){
    long now=System.currentTimeMillis();
    if(!Set.of(0,10,15).contains(input.lobbyMinutes()))throw bad("Choose a scheduled start or a joining countdown of 10 or 15 minutes.");
    if(input.lobbyMinutes()==0&&(input.startAt()<now+1000||input.startAt()>now+366L*86400000))throw bad("Choose a start time in the future, within the next year.");
    if(input.endAt()-input.startAt()<60000||input.endAt()-input.startAt()>240L*60000)throw bad("Choose an exam window between 1 and 240 minutes.");
    int mcq=0,customSize=0;var selectedBank=new HashSet<String>();
    if(input.questions()==null||input.questions().isEmpty()||input.questions().size()>110)throw bad("Choose between 1 and 110 questions.");
    for(var q:input.questions()){
      if(q==null||q.kind()==null||!Set.of("MCQ","CODE").contains(q.kind())||q.points()<1||q.points()>100)throw bad("Choose a valid question type and points between 1 and 100.");
      if("MCQ".equals(q.kind()))mcq++;
      if((q.bankId()!=null)==(q.custom()!=null))throw bad("Each question must use either a bank question or one custom definition.");
      if(q.bankId()!=null){if(q.bankId()<1)throw bad("Choose a valid bank question.");if(!selectedBank.add(q.kind()+":"+q.bankId()))throw bad("Each bank question can appear only once.");}
      else{customSize+=customQuestions.snapshot(q.kind(),q.custom()).textSize();if(customSize>ExamCustomQuestions.MAX_EXAM_TEXT)throw bad("Custom questions in one exam can contain at most 250,000 characters in total.");}
    }
    if(mcq>100||input.questions().size()-mcq>10)throw bad("Choose at most 100 MCQs and 10 coding questions.");
    if(input.visibility().equals("INVITE")&&input.inviteEmails().isEmpty())throw bad("Add at least one invited email address.");
    if(input.inviteEmails().stream().anyMatch(e->e==null||e.isBlank()))throw bad("Enter complete invited email addresses.");
    if(input.inviteEmails().stream().map(e->e.strip().toLowerCase(Locale.ROOT)).distinct().count()>input.maxParticipants())throw bad("The invitation list is larger than the participant limit.");
  }
  @Transactional public Object create(String uid,ExamController.Create input){
    requireCreator(uid);db.one("SELECT id FROM app_users WHERE id=? FOR UPDATE",uid);
    var existing=db.list("SELECT id,request_json FROM exam_tests WHERE creator_id=? AND request_key=?",uid,input.requestKey());
    if(!existing.isEmpty()){var original=db.parse((String)existing.getFirst().get("request_json"));if(original.isObject()&&!original.has("lobbyMinutes"))((ObjectNode)original).put("lobbyMinutes",0);if(!db.parse(db.text(input)).equals(original))throw conflict("This creation request was already used. Please retry with the original test details.");return summary(uid,testRow((String)existing.getFirst().get("id")));}
    validate(input);String id=db.id();boolean inserted=false;
    for(int attempt=0;attempt<8&&!inserted;attempt++){
      StringBuilder code=new StringBuilder(8);for(int i=0;i<8;i++)code.append(CODE_ALPHABET.charAt(random.nextInt(CODE_ALPHABET.length())));
      if(db.exists("SELECT 1 FROM exam_tests WHERE join_code=?",code.toString()))continue;
      inserted=db.exec("INSERT INTO exam_tests(id,creator_id,join_code,title,instructions,start_ms,end_ms,status,visibility,max_participants,browser_checks,lobby_minutes,created_ms,request_key,request_json) VALUES(?,?,?,?,?,?,?,'DRAFT',?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",id,uid,code.toString(),input.title().strip(),input.instructions().strip(),input.startAt(),input.endAt(),input.visibility(),input.maxParticipants(),input.browserChecks(),input.lobbyMinutes(),System.currentTimeMillis(),input.requestKey(),db.text(input))==1;
    }
    if(!inserted)throw conflict("Could not reserve a test code. Please retry creating this draft.");
    questions(id,input.questions());invitations(id,input.inviteEmails());return summary(uid,testRow(id));
  }
  @Transactional public Object edit(String uid,String id,ExamController.Create input){
    managed(uid,id);var locked=db.one("SELECT status FROM exam_tests WHERE id=? FOR UPDATE",id);if(!"DRAFT".equals(locked.get("status")))throw conflict("Published exams cannot be edited. Create a new draft instead.");
    validate(input);db.exec("UPDATE exam_tests SET title=?,instructions=?,start_ms=?,end_ms=?,visibility=?,max_participants=?,browser_checks=?,lobby_minutes=? WHERE id=?",input.title().strip(),input.instructions().strip(),input.startAt(),input.endAt(),input.visibility(),input.maxParticipants(),input.browserChecks(),input.lobbyMinutes(),id);
    db.exec("DELETE FROM exam_questions WHERE test_id=?",id);questions(id,input.questions());db.exec("DELETE FROM exam_invites WHERE test_id=?",id);invitations(id,input.inviteEmails());events.changed(id);return summary(uid,testRow(id));
  }
  private void invitations(String id,List<String> emails){
    List<Object[]> values=emails.stream().map(e->e.strip().toLowerCase(Locale.ROOT)).distinct().map(e->new Object[]{id,e}).toList();
    if(!values.isEmpty())jdbc.batchUpdate("INSERT INTO exam_invites(test_id,email) VALUES(?,?)",values);
  }
  private void questions(String testId,List<ExamController.Question> selected){
    List<Object[]> values=new ArrayList<>();int position=0;
    for(var chosen:selected){
      if(chosen.custom()!=null){var authored=customQuestions.snapshot(chosen.kind(),chosen.custom());values.add(new Object[]{db.id(),testId,position++,chosen.kind(),null,chosen.points(),db.text(authored.publicData()),db.text(authored.privateData())});continue;}
      var publicData=json.createObjectNode();var privateData=json.createObjectNode();
      if(chosen.kind().equals("MCQ")){
        var q=db.one("SELECT * FROM aptitude_questions WHERE id=?",chosen.bankId());
        for(String field:List.of("title","prompt","category","topic","difficulty","passage"))publicData.put(field,string(q.get(field)));
        publicData.set("options",db.parse((String)q.get("options_json")));
        privateData.put("correctIndex",integer(q.get("correct_index"))).put("explanation",string(q.get("explanation")));
      }else{
        var q=db.one("SELECT id,title,topic,difficulty,statement_json,checker FROM code_questions WHERE id=?",chosen.bankId());JsonNode statement=db.parse((String)q.get("statement_json"));
        publicData.put("title",string(q.get("title"))).put("topic",string(q.get("topic"))).put("difficulty",string(q.get("difficulty")));
        publicData.put("prompt",statement.path("description").asText(statement.path("prompt").asText("")));
        publicData.put("input",statement.path("inputFormat").asText(statement.path("input").asText("")));
        publicData.put("output",statement.path("outputFormat").asText(statement.path("output").asText("")));
        publicData.set("constraints",statement.hasNonNull("constraints")?statement.path("constraints"):json.createArrayNode());
        var starters=publicData.putObject("starters");for(var starter:db.list("SELECT language_id,starter FROM code_solutions WHERE question_id=?",chosen.bankId()))starters.put((String)starter.get("language_id"),(String)starter.get("starter"));
        if(starters.size()!=3)throw bad("This coding question is missing a supported language starter.");
        privateData.put("checker",string(q.get("checker")));var tests=privateData.putArray("tests");var examples=publicData.putArray("examples");
        for(var test:db.list("SELECT sample,input_text,expected_text FROM code_test_cases WHERE question_id=? ORDER BY position",chosen.bankId())){
          tests.addObject().put("sample",yes(test.get("sample"))).put("input",string(test.get("input_text"))).put("expected",string(test.get("expected_text")));
          if(yes(test.get("sample")))examples.addObject().put("input",string(test.get("input_text"))).put("output",string(test.get("expected_text")));
        }
        if(tests.isEmpty())throw bad("This coding question has no test cases.");
        if(examples.isEmpty()||publicData.path("input").asText().isBlank()||publicData.path("output").asText().isBlank())throw bad("This coding question is missing its input/output format or sample cases.");
      }
      values.add(new Object[]{db.id(),testId,position++,chosen.kind(),chosen.bankId(),chosen.points(),db.text(publicData),db.text(privateData)});
    }
    jdbc.batchUpdate("INSERT INTO exam_questions(id,test_id,position,kind,bank_id,points,public_json,private_json) VALUES(?,?,?,?,?,?,?,?)",values);
  }
  @Transactional public Object publish(String uid,String id){
    managed(uid,id);var test=db.one("SELECT * FROM exam_tests WHERE id=? FOR UPDATE",id);
    if("PUBLISHED".equals(test.get("status")))return summary(uid,testRow(id));
    if(!"DRAFT".equals(test.get("status")))throw conflict("This exam cannot be published.");
    long now=System.currentTimeMillis(),start=num(test.get("start_ms")),end=num(test.get("end_ms"));int lobby=integer(test.get("lobby_minutes"));
    if(lobby>0){long duration=end-start;if(duration<60000||duration>240L*60000)throw bad("Choose an exam duration between 1 and 240 minutes.");start=now+lobby*60000L;end=start+duration;}
    else if(start<=now)throw bad("Update the draft to a future start time before publishing.");
    if(!db.exists("SELECT 1 FROM exam_questions WHERE test_id=?",id))throw bad("Add questions before publishing.");
    db.exec("UPDATE exam_tests SET status='PUBLISHED',start_ms=?,end_ms=? WHERE id=?",start,end,id);
    if("INVITE".equals(test.get("visibility"))) {
      var invites=db.list("SELECT u.id FROM app_users u JOIN exam_invites i ON LOWER(u.email)=i.email WHERE i.test_id=? AND u.banned=FALSE",id);
      for(var invite:invites)db.notify((String)invite.get("id"),"EXAM_INVITE","You are invited to "+test.get("title"),"/app/examgrid/"+id);
    }
    long deadline=end;
    org.springframework.transaction.support.TransactionSynchronizationManager.registerSynchronization(new org.springframework.transaction.support.TransactionSynchronization(){
      @Override public void afterCommit(){synchronized(ExamService.this){nextDeadline=Math.min(nextDeadline,deadline);}}
    });
    events.changed(id);return summary(uid,testRow(id));
  }
  @Transactional public Object cancel(String uid,String id){
    managed(uid,id);var test=db.one("SELECT * FROM exam_tests WHERE id=? FOR UPDATE",id);
    if("CANCELLED".equals(test.get("status")))return summary(uid,testRow(id));
    if("PUBLISHED".equals(test.get("status"))&&num(test.get("end_ms"))<=System.currentTimeMillis())throw conflict("An ended exam cannot be cancelled.");
    db.exec("UPDATE exam_tests SET status='CANCELLED' WHERE id=?",id);
    db.exec("UPDATE exam_jobs SET status='ERROR',error_message='This test was cancelled.',lease_until_ms=NULL,claim_token=NULL WHERE attempt_id IN(SELECT id FROM exam_attempts WHERE test_id=?) AND status IN('QUEUED','RUNNING')",id);
    events.changed(id);return summary(uid,testRow(id));
  }
  @Transactional public Object release(String uid,String id){
    var test=managed(uid,id);if(!"PUBLISHED".equals(test.get("status"))||System.currentTimeMillis()<num(test.get("end_ms")))throw conflict("Results can be published only after the exam window closes.");
    if(db.exists("SELECT 1 FROM exam_attempts WHERE test_id=? AND status='ACTIVE'",id))throw conflict("Some attempts are being finalized. Wait a moment before publishing results.");
    if(db.exists("SELECT 1 FROM exam_jobs j JOIN exam_attempts a ON a.id=j.attempt_id WHERE a.test_id=? AND j.mode='FINAL' AND j.status<>'DONE'",id))throw conflict("Finish coding checks before publishing results. Retry any failed checks from the live dashboard.");
    db.exec("UPDATE exam_tests SET results_published=TRUE WHERE id=?",id);events.changed(id);return summary(uid,testRow(id));
  }
  private List<Map<String,Object>> questionViews(String testId){return questionViews(testId,false);}
  private List<Map<String,Object>> questionViews(String testId,boolean creatorDetail){
    var result=new ArrayList<Map<String,Object>>();for(var q:db.list("SELECT id,position,kind,bank_id,points,public_json"+(creatorDetail?",private_json":"")+" FROM exam_questions WHERE test_id=? ORDER BY position",testId)){
      JsonNode publicData=db.parse((String)q.get("public_json"));Map<String,Object> item=json.convertValue(publicData,Map.class);
      item.putAll(map("id",q.get("id"),"position",q.get("position"),"kind",q.get("kind"),"bankId",q.get("bank_id"),"source",q.get("bank_id")==null?"CUSTOM":"BANK","points",q.get("points")));
      if(creatorDetail&&q.get("bank_id")==null)item.put("custom",customQuestions.creatorDefinition((String)q.get("kind"),publicData,db.parse((String)q.get("private_json"))));result.add(item);
    }return result;
  }
  @Transactional public Object test(String uid,String id){
    var test=accessible(uid,id);var mine=identity.attempts(uid,id);Map<String,Object> attempt=null;
    if(!mine.isEmpty()){attempt=lockAttempt((String)mine.getFirst().get("id"));expire(attempt,test);attempt=db.one("SELECT * FROM exam_attempts WHERE id=?",attempt.get("id"));}
    boolean manager=manages(uid,test),show=manager||(attempt!=null&&!"WAITING".equals(attempt.get("status"))&&System.currentTimeMillis()>=num(test.get("start_ms")));
    var result=map("test",summary(test,manager),"attempt",attempt==null?null:attemptSummary(attempt,test,false),"questions",show?questionViews(id,manager):List.of(),"serverNow",System.currentTimeMillis());
    if(manager)result.put("inviteEmails",db.list("SELECT email FROM exam_invites WHERE test_id=? ORDER BY email",id).stream().map(row->row.get("email")).toList());return result;
  }
  private Map<String,Object> lockAttempt(String id){return db.one("SELECT * FROM exam_attempts WHERE id=? FOR UPDATE",id);}
  private Map<String,Object> ownedAttempt(String uid,String id){return identity.ownedAttempt(uid,id,true);}
  private Map<String,Object> joinInternal(String uid,Map<String,Object> test,ExamController.Join input){
    String testId=(String)test.get("id");if(uid.equals(test.get("creator_id")))throw conflict("Creators cannot take their own exam.");
    var existing=identity.attempts(uid,testId);if(!existing.isEmpty())return existing.getFirst();
    if(input==null||input.rollNumber()==null||input.rollNumber().isBlank())throw bad("Enter your roll number before joining this exam.");
    String roll=input.rollNumber().strip().toUpperCase(Locale.ROOT),college=string(input.college()).strip(),course=string(input.course()).strip();
    if(roll.length()>40||college.length()>160||course.length()>120||roll.chars().anyMatch(Character::isISOControl)||college.chars().anyMatch(Character::isISOControl)||course.chars().anyMatch(Character::isISOControl))throw bad("Check your roll number, college and course details.");
    if(!"PUBLISHED".equals(test.get("status"))||System.currentTimeMillis()>=num(test.get("end_ms")))throw conflict("This exam is not accepting participants.");
    var current=db.one("SELECT status,start_ms,end_ms,lobby_minutes,max_participants FROM exam_tests WHERE id=? FOR UPDATE",testId);
    if(!"PUBLISHED".equals(current.get("status"))||System.currentTimeMillis()>=num(current.get("end_ms")))throw conflict("This exam is not accepting participants.");
    existing=identity.attempts(uid,testId);if(!existing.isEmpty())return existing.getFirst();
    if(db.exists("SELECT 1 FROM exam_attempts WHERE test_id=? AND roll_number=?",testId,roll))throw conflict("This roll number is already registered for the exam. Check your details or contact its creator.");
    if(db.count("SELECT COUNT(*) FROM exam_attempts WHERE test_id=?",testId)>=integer(current.get("max_participants")))throw conflict("This exam has reached its participant limit.");
    if(integer(current.get("lobby_minutes"))>0&&System.currentTimeMillis()>=num(current.get("start_ms")))throw conflict("The joining window has closed. Only registered participants can continue.");
    String id=db.id();db.exec("INSERT INTO exam_attempts(id,test_id,user_id,guest_id,roll_number,college,course,status,last_seen_ms) VALUES(?,?,?,?,?,?,?,'WAITING',?)",id,testId,identity.isGuest(uid)?null:uid,identity.isGuest(uid)?identity.guestId(uid):null,roll,college,course,System.currentTimeMillis());events.changed(testId);return db.one("SELECT * FROM exam_attempts WHERE id=?",id);
  }
  @Transactional public Object join(String uid,String id,ExamController.Join input){var test=accessible(uid,id);var a=joinInternal(uid,test,input);return attemptSummary(a,test,false);}
  @Transactional public Object joinCode(String uid,String supplied){
    String code=supplied.strip().replaceAll("[\\s-]","").toUpperCase(Locale.ROOT);
    if(!code.matches("[A-Z0-9]{8}"))throw new ResponseStatusException(HttpStatus.NOT_FOUND,"No available exam was found for that code.");
    var rows=db.list("SELECT id FROM exam_tests WHERE join_code=? AND status='PUBLISHED'",code);
    if(rows.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND,"No available exam was found for that code.");
    String id=(String)rows.getFirst().get("id");var test=accessible(uid,id);
    if(!"PUBLISHED".equals(test.get("status"))||System.currentTimeMillis()>=num(test.get("end_ms")))throw new ResponseStatusException(HttpStatus.NOT_FOUND,"No available exam was found for that code.");
    if(uid.equals(test.get("creator_id")))throw conflict("Creators cannot take their own exam.");
    var mine=identity.attempts(uid,id);
    return map("testId",id,"attemptId",mine.isEmpty()?null:mine.getFirst().get("id"));
  }
  @Transactional public Object start(String uid,String id){
    var test=accessible(uid,id);if(!"LIVE".equals(phase(test)))throw conflict("The exam can be started only during its scheduled window.");
    var mine=identity.attempts(uid,id);
    if(mine.isEmpty())throw conflict("Join with your roll number first.");
    var a=lockAttempt((String)mine.getFirst().get("id"));
    test=testRow(id);if(!"LIVE".equals(phase(test)))throw conflict("The exam window has closed or this exam was cancelled.");
    if("WAITING".equals(a.get("status"))){long now=System.currentTimeMillis();db.exec("UPDATE exam_attempts SET status='ACTIVE',started_ms=?,last_seen_ms=? WHERE id=?",now,now,a.get("id"));events.changed(id);a=db.one("SELECT * FROM exam_attempts WHERE id=?",a.get("id"));}
    return attemptSummary(a,test,false);
  }
  private boolean reveal(Map<String,Object> test){return "PUBLISHED".equals(test.get("status"))&&yes(test.get("results_published"))&&System.currentTimeMillis()>=num(test.get("end_ms"));}
  private Map<String,Object> answerView(Map<String,Object> a){return map("questionId",a.get("question_id"),"choiceIndex",a.get("choice_index"),"language",a.get("language_id"),"code",a.get("source_code"),"marked",a.get("marked"),"revision",a.get("revision"));}
  private Map<String,Object> totals(String attemptId){
    return db.one("SELECT COUNT(CASE WHEN (q.kind='MCQ' AND a.choice_index IS NOT NULL) OR (q.kind='CODE' AND TRIM(a.source_code)<>'') THEN 1 END) AS answered,COALESCE(SUM(COALESCE(a.awarded_points,j.awarded_points,0)),0) AS score,COUNT(CASE WHEN j.id IS NOT NULL AND j.status<>'DONE' THEN 1 END) AS pending FROM exam_answers a JOIN exam_questions q ON q.id=a.question_id LEFT JOIN exam_jobs j ON j.id=a.final_job_id WHERE a.attempt_id=?",attemptId);
  }
  private Map<String,Object> attemptSummary(Map<String,Object> a,Map<String,Object> test,boolean manager){
    var totals=totals((String)a.get("id"));boolean submitted="SUBMITTED".equals(a.get("status"));boolean visible=manager||reveal(test);
    return map("id",a.get("id"),"testId",a.get("test_id"),"status",a.get("status"),"rollNumber",a.get("roll_number"),"college",a.get("college"),"course",a.get("course"),"branch",a.get("course"),"startedAt",a.get("started_ms"),"submittedAt",a.get("submitted_ms"),"lastSeen",a.get("last_seen_ms"),"answered",totals.get("answered"),"total",integer(test.get("question_count")),"score",submitted&&visible?totals.get("score"):null,"maxScore",integer(test.get("max_score")),"gradingPending",submitted&&num(totals.get("pending"))>0);
  }
  @Transactional public Object attempt(String uid,String id){var a=ownedAttempt(uid,id);var test=accessible(uid,(String)a.get("test_id"));expire(a,test);return snapshot(uid,db.one("SELECT * FROM exam_attempts WHERE id=?",id),test);}
  private Object snapshot(String uid,Map<String,Object> a,Map<String,Object> test){
    boolean opened=!"WAITING".equals(a.get("status"))&&System.currentTimeMillis()>=num(test.get("start_ms"));boolean visible=reveal(test)&&"SUBMITTED".equals(a.get("status"));
    var answers=opened?db.list("SELECT * FROM exam_answers WHERE attempt_id=?",a.get("id")).stream().map(this::answerView).toList():List.of();
    return map("test",summary(uid,test),"attempt",attemptSummary(a,test,false),"questions",opened?questionViews((String)test.get("id")):List.of(),"answers",answers,"jobs",opened?judge.ownAttemptJobs(uid,(String)a.get("id"),visible):List.of(),"serverNow",System.currentTimeMillis(),"result",visible?result(a,test):null);
  }
  @Transactional public Object save(String uid,String id,ExamController.Save input){
    var a=ownedAttempt(uid,id);var test=accessible(uid,(String)a.get("test_id"));
    var q=db.one("SELECT id,kind FROM exam_questions WHERE id=? AND test_id=?",input.questionId(),a.get("test_id"));
    var old=db.list("SELECT * FROM exam_answers WHERE attempt_id=? AND question_id=?",id,input.questionId());
    if(!old.isEmpty()&&input.requestKey().equals(old.getFirst().get("last_request_key"))){
      var row=old.getFirst();if(!Objects.equals(row.get("choice_index"),input.choiceIndex())||!Objects.equals(row.get("source_code"),input.code())||!Objects.equals(row.get("language_id"),input.language())||yes(row.get("marked"))!=input.marked())throw conflict("This answer request was already used for different content.");
      var ack=answerView(row);ack.put("serverNow",System.currentTimeMillis());return ack;
    }
    if(!"ACTIVE".equals(a.get("status"))||!"LIVE".equals(phase(test)))throw conflict("The exam window has closed or this attempt has already been submitted.");
    if(q.get("kind").equals("MCQ")&&!input.code().isEmpty())throw bad("A multiple-choice answer cannot contain code.");
    if(q.get("kind").equals("CODE")&&input.choiceIndex()!=null)throw bad("A coding answer cannot contain a selected MCQ option.");
    int revision=old.isEmpty()?0:integer(old.getFirst().get("revision"));if(revision!=input.revision())throw conflict("This answer changed in another tab. Reload the latest saved answer before editing.");
    if(old.isEmpty())db.exec("INSERT INTO exam_answers(attempt_id,question_id,choice_index,language_id,source_code,marked,revision,updated_ms,last_request_key) VALUES(?,?,?,?,?,?,1,?,?)",id,input.questionId(),input.choiceIndex(),input.language(),input.code(),input.marked(),System.currentTimeMillis(),input.requestKey());
    else db.exec("UPDATE exam_answers SET choice_index=?,language_id=?,source_code=?,marked=?,revision=revision+1,updated_ms=?,last_request_key=? WHERE attempt_id=? AND question_id=?",input.choiceIndex(),input.language(),input.code(),input.marked(),System.currentTimeMillis(),input.requestKey(),id,input.questionId());
    db.exec("UPDATE exam_attempts SET last_seen_ms=? WHERE id=?",System.currentTimeMillis(),id);events.changed((String)test.get("id"));
    var ack=answerView(db.one("SELECT * FROM exam_answers WHERE attempt_id=? AND question_id=?",id,input.questionId()));ack.put("serverNow",System.currentTimeMillis());return ack;
  }
  @Transactional public Object heartbeat(String uid,String id){
    var a=ownedAttempt(uid,id);var test=accessible(uid,(String)a.get("test_id"));expire(a,test);long now=System.currentTimeMillis();
    if(now-num(a.get("last_seen_ms"))>=10000){db.exec("UPDATE exam_attempts SET last_seen_ms=? WHERE id=?",now,id);events.changed((String)test.get("id"));}
    return map("serverNow",now,"status",db.one("SELECT status FROM exam_attempts WHERE id=?",id).get("status"));
  }
  private void expire(Map<String,Object> a,Map<String,Object> test){if("ACTIVE".equals(a.get("status"))&&"PUBLISHED".equals(test.get("status"))&&System.currentTimeMillis()>=num(test.get("end_ms")))finish(a,test);}
  private void finish(Map<String,Object> a,Map<String,Object> test){
    if(!"ACTIVE".equals(a.get("status")))return;String id=(String)a.get("id");
    db.exec("UPDATE exam_attempts SET status='SUBMITTED',submitted_ms=? WHERE id=?",Math.min(System.currentTimeMillis(),num(test.get("end_ms"))),id);
    var answers=new HashMap<String,Map<String,Object>>();for(var row:db.list("SELECT * FROM exam_answers WHERE attempt_id=?",id))answers.put((String)row.get("question_id"),row);
    List<Object[]> marks=new ArrayList<>();
    for(var q:db.list("SELECT * FROM exam_questions WHERE test_id=? ORDER BY position",test.get("id"))){
      var answer=answers.get(q.get("id"));if(answer==null)continue;
      if("MCQ".equals(q.get("kind"))){boolean correct=answer.get("choice_index")!=null&&integer(answer.get("choice_index"))==db.parse((String)q.get("private_json")).path("correctIndex").asInt();marks.add(new Object[]{correct?integer(q.get("points")):0,correct,id,q.get("id")});}
      else if(!string(answer.get("source_code")).isBlank()){
        String jobId=judge.enqueueFinal(id,q,(String)answer.get("language_id"),(String)answer.get("source_code"));
        db.exec("UPDATE exam_answers SET final_job_id=? WHERE attempt_id=? AND question_id=?",jobId,id,q.get("id"));
      }
    }
    if(!marks.isEmpty())jdbc.batchUpdate("UPDATE exam_answers SET awarded_points=?,correct=? WHERE attempt_id=? AND question_id=?",marks);
    events.changed((String)test.get("id"));
  }
  @Transactional public Object submit(String uid,String id){
    var a=ownedAttempt(uid,id);var test=accessible(uid,(String)a.get("test_id"));
    if(!"PUBLISHED".equals(test.get("status")))throw conflict("This exam is not accepting submissions.");
    if("WAITING".equals(a.get("status")))throw conflict("Start the exam before submitting.");
    finish(a,test);return snapshot(uid,db.one("SELECT * FROM exam_attempts WHERE id=?",id),test);
  }
  private Object result(Map<String,Object> a,Map<String,Object> test){
    var answers=new HashMap<String,Map<String,Object>>();for(var answer:db.list("SELECT a.*,j.status AS job_status,j.verdict,j.awarded_points AS code_points FROM exam_answers a LEFT JOIN exam_jobs j ON j.id=a.final_job_id WHERE a.attempt_id=?",a.get("id")))answers.put((String)answer.get("question_id"),answer);
    var items=new ArrayList<Map<String,Object>>();int correct=0,wrong=0,unanswered=0;
    for(var q:db.list("SELECT id,kind,points,private_json FROM exam_questions WHERE test_id=? ORDER BY position",test.get("id"))){
      var answer=answers.get(q.get("id"));var item=map("questionId",q.get("id"),"kind",q.get("kind"),"maxScore",q.get("points"));
      if("MCQ".equals(q.get("kind"))){var key=db.parse((String)q.get("private_json"));Integer chosen=answer==null||answer.get("choice_index")==null?null:integer(answer.get("choice_index"));boolean right=chosen!=null&&chosen==key.path("correctIndex").asInt();
        if(chosen==null)unanswered++;else if(right)correct++;else wrong++;
        item.putAll(map("score",right?integer(q.get("points")):0,"selectedIndex",chosen,"correctIndex",key.path("correctIndex").asInt(),"explanation",key.path("explanation").asText(),"correct",right));
      }else{
        boolean empty=answer==null||string(answer.get("source_code")).isBlank();if(empty)unanswered++;else if("ACCEPTED".equals(answer.get("verdict")))correct++;else if("DONE".equals(answer.get("job_status")))wrong++;
        item.putAll(map("score",answer==null?0:answer.get("code_points"),"verdict",empty?"UNANSWERED":answer.get("verdict"),"explanation","Coding marks are based on the passed test cases. Hidden test data stays private."));
      }items.add(item);
    }
    var totals=totals((String)a.get("id"));return map("score",totals.get("score"),"maxScore",integer(test.get("max_score")),"correct",correct,"wrong",wrong,"unanswered",unanswered,"gradingPending",num(totals.get("pending"))>0,"questions",items);
  }
  public Object dashboard(String uid,String id){
    var test=managed(uid,id);
    var rows=db.list("SELECT a.id AS attempt_id,a.user_id,a.guest_id,COALESCE(u.name,g.name) AS name,COALESCE(u.email,g.email) AS email,a.roll_number,a.college,a.course,a.status,a.started_ms,a.submitted_ms,a.last_seen_ms,COUNT(CASE WHEN (q.kind='MCQ' AND s.choice_index IS NOT NULL) OR(q.kind='CODE' AND TRIM(s.source_code)<>'') THEN 1 END) AS answered,COALESCE(SUM(COALESCE(s.awarded_points,j.awarded_points,0)),0) AS score,COUNT(CASE WHEN j.id IS NOT NULL AND j.status<>'DONE' THEN 1 END) AS pending FROM exam_attempts a LEFT JOIN app_users u ON u.id=a.user_id LEFT JOIN exam_guests g ON g.id=a.guest_id LEFT JOIN exam_answers s ON s.attempt_id=a.id LEFT JOIN exam_questions q ON q.id=s.question_id LEFT JOIN exam_jobs j ON j.id=s.final_job_id WHERE a.test_id=? GROUP BY a.id,a.user_id,a.guest_id,u.name,g.name,u.email,g.email,a.roll_number,a.college,a.course,a.status,a.started_ms,a.submitted_ms,a.last_seen_ms ORDER BY a.started_ms,a.id",id);
    var jobs=new HashMap<String,List<Map<String,Object>>>();for(var job:db.list("SELECT j.id,j.attempt_id,j.question_id,j.status,j.error_message FROM exam_jobs j JOIN exam_attempts a ON a.id=j.attempt_id WHERE a.test_id=? AND j.mode='FINAL' AND j.status<>'DONE'",id))jobs.computeIfAbsent((String)job.get("attempt_id"),ignored->new ArrayList<>()).add(map("id",job.get("id"),"questionId",job.get("question_id"),"status",job.get("status"),"errorMessage",job.get("error_message")));
    var checks=integrity.summaryForTest(id);
    int active=0,submitted=0,pending=0;var participants=new ArrayList<Map<String,Object>>();
    for(var row:rows){boolean done="SUBMITTED".equals(row.get("status"));if("ACTIVE".equals(row.get("status")))active++;if(done)submitted++;if(num(row.get("pending"))>0)pending++;
      participants.add(map("attemptId",row.get("attempt_id"),"userId",row.get("user_id"),"guest",row.get("guest_id")!=null,"name",row.get("name"),"email",row.get("email"),"rollNumber",row.get("roll_number"),"college",row.get("college"),"course",row.get("course"),"branch",row.get("course"),"status",row.get("status"),"answered",row.get("answered"),"total",integer(test.get("question_count")),"score",done?row.get("score"):null,"maxScore",integer(test.get("max_score")),"gradingPending",num(row.get("pending"))>0,"submittedAt",row.get("submitted_ms"),"lastSeen",row.get("last_seen_ms"),"rank",null,"integrity",checks.getOrDefault((String)row.get("attempt_id"),Map.of()),"jobs",jobs.getOrDefault((String)row.get("attempt_id"),List.of())));
    }
    var ranked=participants.stream().filter(p->"SUBMITTED".equals(p.get("status"))&&!yes(p.get("gradingPending"))).sorted((a,b)->new java.math.BigDecimal(string(b.get("score"))).compareTo(new java.math.BigDecimal(string(a.get("score"))))).toList();
    java.math.BigDecimal previous=null;int rank=0,index=0;
    for(var participant:ranked){index++;var score=new java.math.BigDecimal(string(participant.get("score")));if(previous==null||previous.compareTo(score)!=0)rank=index;participant.put("rank",rank);previous=score;}
    boolean rankingsFinal="ENDED".equals(phase(test))&&active==0&&pending==0;
    var winners=rankingsFinal?ranked.stream().filter(p->integer(p.get("rank"))==1).map(p->map("attemptId",p.get("attemptId"),"userId",p.get("userId"),"name",p.get("name"),"rollNumber",p.get("rollNumber"),"score",p.get("score"),"rank",1)).toList():List.of();
    return map("test",summary(uid,test),"participants",participants,"rankingsFinal",rankingsFinal,"winners",winners,"stats",map("joined",rows.size(),"active",active,"submitted",submitted,"gradingPending",pending),"serverNow",System.currentTimeMillis());
  }
}
