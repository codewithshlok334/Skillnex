package com.careerx;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.careerx.codelab.CodeRunner;
import com.careerx.examgrid.ExamJudge;
import com.careerx.examgrid.ExamEvents;
import com.careerx.examgrid.ExamIdentity;
import com.careerx.examgrid.ExamIntegrityService;
import com.careerx.examgrid.ExamIntegrityService.Kind;
import com.careerx.repository.Store;
import com.careerx.security.RateLimit;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(properties = {
  "app.examgrid.worker-enabled=false",
  "spring.datasource.url=jdbc:h2:mem:examgrid-judge-test;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH;NON_KEYWORDS=VALUE;DB_CLOSE_DELAY=-1"
})
@ActiveProfiles("test")
class ExamJudgeIntegrationTest {
  @Autowired Store db;
  @Autowired ExamJudge judge;
  @Autowired ObjectMapper json;
  @Autowired RateLimit rate;
  @Autowired ExamEvents events;
  @Autowired ExamIdentity identity;
  @Autowired ExamIntegrityService integrity;
  @Autowired PlatformTransactionManager transactions;
  @MockitoBean CodeRunner runner;
  String creator, student, stranger, testId, questionId, attemptId;
  final List<String> users = new ArrayList<>();

  @BeforeEach void fixture() {
    creator = user("FACULTY"); student = user("STUDENT"); stranger = user("STUDENT");
    testId = db.id(); questionId = db.id(); attemptId = db.id();
    long now = System.currentTimeMillis();
    db.exec("INSERT INTO exam_tests(id,creator_id,title,instructions,start_ms,end_ms,status,visibility,max_participants,results_published,created_ms,request_key,request_json,join_code) "
      + "VALUES(?,?,?,?,?,?,'PUBLISHED','OPEN',100,FALSE,?,?,?,?)", testId,creator,"Judge integration test","Write code.",now-1000,now+3600000,now,db.id(),"{}",db.id().substring(0,8).toUpperCase(Locale.ROOT));
    var tests = List.of(Map.of("sample",true,"input","2 3","expected","5"),
      Map.of("sample",false,"input","PRIVATE_HIDDEN_INPUT","expected","9"));
    db.exec("INSERT INTO exam_questions(id,test_id,position,kind,bank_id,points,public_json,private_json) VALUES(?,?,1,'CODE',1,10,?,?)",
      questionId,testId,db.text(Map.of("title","Sum","prompt","Print the sum.")),db.text(Map.of("checker","tokens","tests",tests)));
    db.exec("INSERT INTO exam_attempts(id,test_id,user_id,roll_number,status,started_ms,last_seen_ms) VALUES(?,?,?,?,'ACTIVE',?,?)",
      attemptId,testId,student,"QA-000",now,now);
    db.exec("INSERT INTO exam_answers(attempt_id,question_id,language_id,source_code,marked,revision,updated_ms) VALUES(?,?,'python','print(5)',FALSE,0,?)",
      attemptId,questionId,now);
    when(runner.configured()).thenReturn(true);
  }

  private String user(String role) {
    String id=db.id();db.exec("INSERT INTO app_users(id,email,name,role) VALUES(?,?,?,?)",id,id+"@example.test","Judge QA",role);users.add(id);return id;
  }
  private CodeRunner.Execution execution(String output) { return new CodeRunner.Execution(3,output,"","",0.01,1000); }
  private String finish() {
    db.exec("UPDATE exam_attempts SET status='SUBMITTED',submitted_ms=? WHERE id=?",System.currentTimeMillis(),attemptId);
    judge.enqueueFinal(attemptId);
    return (String)db.one("SELECT final_job_id FROM exam_answers WHERE attempt_id=? AND question_id=?",attemptId,questionId).get("final_job_id");
  }
  private Map<String,Object> row(String id) { return db.one("SELECT * FROM exam_jobs WHERE id=?",id); }

  @AfterEach void cleanup() {
    db.exec("UPDATE exam_answers SET final_job_id=NULL WHERE attempt_id IN (SELECT id FROM exam_attempts WHERE test_id=?)",testId);
    db.exec("DELETE FROM exam_jobs WHERE attempt_id IN (SELECT id FROM exam_attempts WHERE test_id=?)",testId);
    db.exec("DELETE FROM exam_answers WHERE attempt_id IN (SELECT id FROM exam_attempts WHERE test_id=?)",testId);
    db.exec("DELETE FROM exam_attempts WHERE test_id=?",testId);
    db.exec("DELETE FROM exam_questions WHERE test_id=?",testId);
    db.exec("DELETE FROM exam_invites WHERE test_id=?",testId);
    db.exec("DELETE FROM exam_tests WHERE id=?",testId);
    for(String uid:users) {
      db.exec("DELETE FROM rate_limits WHERE bucket_key IN (?,?)","examgrid-run:"+uid,"examgrid-checkin:"+uid);
      db.exec("DELETE FROM app_users WHERE id=?",uid);
    }
  }

  @Test void sampleRunIsRetrySafeAndRunsOnlyPublicCases() throws Exception {
    when(runner.execute(anyString(),anyString(),anyList())).thenAnswer(call -> {
      assertEquals(List.of("2 3"),call.getArgument(2));return List.of(execution("5"));
    });
    String key=db.id();
    var initial=judge.run(student,attemptId,questionId,"python","print(5)",key);
    var repeat=judge.run(student,attemptId,questionId,"python","print(5)",key);
    assertEquals(initial.get("id"),repeat.get("id"));
    assertEquals(1,db.count("SELECT COUNT(*) FROM exam_jobs WHERE attempt_id=?",attemptId));
    assertEquals(409,assertThrows(ResponseStatusException.class,()->judge.run(student,attemptId,questionId,"python","print(6)",key)).getStatusCode().value());
    assertTrue(judge.processOnce());
    var result=judge.job(student,(String)initial.get("id"));
    assertEquals("DONE",result.get("status"));assertEquals("ACCEPTED",result.get("verdict"));
    assertEquals(1,((Number)result.get("total")).intValue());assertFalse(db.text(result).contains("PRIVATE_HIDDEN_INPUT"));
  }

  @Test void finalSubmissionIsDurableIdempotentAndScoresAreWithheldUntilPublication() throws Exception {
    when(runner.execute(anyString(),anyString(),anyList())).thenReturn(List.of(execution("5"),execution("0")));
    String jobId=finish();judge.enqueueFinal(attemptId);
    assertEquals(1,db.count("SELECT COUNT(*) FROM exam_jobs WHERE attempt_id=?",attemptId));
    assertEquals("QUEUED",row(jobId).get("status"));assertTrue(judge.processOnce());
    assertEquals(5.0,((Number)row(jobId).get("awarded_points")).doubleValue());
    var hidden=judge.job(student,jobId);assertNull(hidden.get("verdict"));assertNull(hidden.get("passed"));assertFalse(hidden.containsKey("awardedPoints"));
    var manager=judge.job(creator,jobId);assertEquals("WRONG_ANSWER",manager.get("verdict"));
    assertEquals(404,assertThrows(ResponseStatusException.class,()->judge.job(stranger,jobId)).getStatusCode().value());
    db.exec("UPDATE exam_tests SET results_published=TRUE WHERE id=?",testId);
    assertNull(judge.job(student,jobId).get("verdict"));
    db.exec("UPDATE exam_tests SET end_ms=? WHERE id=?",System.currentTimeMillis()-1,testId);
    var published=judge.job(student,jobId);assertEquals("WRONG_ANSWER",published.get("verdict"));
    var cases=json.valueToTree(published.get("cases"));assertEquals(2,cases.size());
    assertFalse(cases.get(1).has("input"));assertFalse(cases.get(1).has("expected"));assertFalse(cases.get(1).has("output"));assertFalse(cases.get(1).has("error"));
    assertFalse(db.text(published).contains("PRIVATE_HIDDEN_INPUT"));
  }

  @Test void providerFailureIsRetriedThenReportedAsInfrastructureErrorAndCreatorCanRetry() throws Exception {
    when(runner.execute(anyString(),anyString(),anyList())).thenThrow(new IOException("PRIVATE_PROVIDER_SECRET"));
    String jobId=finish();
    for(int i=0;i<3;i++) { db.exec("UPDATE exam_jobs SET lease_until_ms=0 WHERE id=?",jobId);assertTrue(judge.processOnce()); }
    var failed=row(jobId);assertEquals("ERROR",failed.get("status"));assertEquals("RUNNER_ERROR",failed.get("verdict"));
    assertNull(judge.job(creator,jobId).get("awardedPoints"));
    assertNull(judge.job(creator,jobId).get("passed"));
    assertFalse(db.text(judge.job(student,jobId)).contains("PRIVATE_PROVIDER_SECRET"));
    assertEquals(403,assertThrows(ResponseStatusException.class,()->judge.retry(student,jobId)).getStatusCode().value());
    assertEquals("QUEUED",judge.retry(creator,jobId).get("status"));
    assertEquals("print(5)",row(jobId).get("source_code"));assertEquals(0,((Number)row(jobId).get("try_count")).intValue());
  }

  @Test void abandonedWorkerLeaseIsRecoveredAndOldWorkerCannotOverwriteNewVerdict() throws Exception {
    String jobId=finish();CountDownLatch firstStarted=new CountDownLatch(1),releaseFirst=new CountDownLatch(1);
    AtomicInteger calls=new AtomicInteger();
    when(runner.execute(anyString(),anyString(),anyList())).thenAnswer(call -> {
      if(calls.incrementAndGet()==1) { firstStarted.countDown();assertTrue(releaseFirst.await(10,TimeUnit.SECONDS));return List.of(execution("0"),execution("0")); }
      return List.of(execution("5"),execution("9"));
    });
    try(var executor=Executors.newSingleThreadExecutor()) {
      Future<Boolean> first=executor.submit(judge::processOnce);
      try {
        assertTrue(firstStarted.await(10,TimeUnit.SECONDS));String oldToken=(String)row(jobId).get("claim_token");
        db.exec("UPDATE exam_jobs SET lease_until_ms=0 WHERE id=?",jobId);
        assertTrue(judge.processOnce());assertNotEquals(oldToken,row(jobId).get("claim_token"));
        assertEquals("ACCEPTED",row(jobId).get("verdict"));
      } finally { releaseFirst.countDown(); }
      assertTrue(first.get(10,TimeUnit.SECONDS));
    }
    assertEquals("ACCEPTED",row(jobId).get("verdict"));assertEquals(10.0,((Number)row(jobId).get("awarded_points")).doubleValue());
  }

  @Test void cancelledAndExpiredSampleRunsNeverUseTheProvider() throws Exception {
    var initial=judge.run(student,attemptId,questionId,"python","print(5)",db.id());
    db.exec("UPDATE exam_tests SET end_ms=? WHERE id=?",System.currentTimeMillis()-1,testId);
    assertFalse(judge.processOnce());assertEquals("ERROR",row((String)initial.get("id")).get("status"));
    verify(runner,never()).execute(anyString(),anyString(),anyList());
    assertEquals(409,assertThrows(ResponseStatusException.class,()->judge.run(student,attemptId,questionId,"python","print(5)",db.id())).getStatusCode().value());
    db.exec("UPDATE exam_tests SET status='CANCELLED' WHERE id=?",testId);
    assertEquals(409,assertThrows(ResponseStatusException.class,()->judge.retry(creator,(String)initial.get("id"))).getStatusCode().value());
  }

  @Test void anotherStudentCannotRunCodeForAnAttempt() {
    assertEquals(403,assertThrows(ResponseStatusException.class,()->judge.run(stranger,attemptId,questionId,"python","print(5)",db.id())).getStatusCode().value());
    assertEquals(0,db.count("SELECT COUNT(*) FROM exam_jobs WHERE attempt_id=?",attemptId));
  }

  @Test void oneHundredFinalSubmissionsSurviveTheBurstAndUseOnlyTwoWorkers() throws Exception {
    record Participant(String uid,String attempt,int ordinal) {}
    List<Participant> participants=new ArrayList<>();
    participants.add(new Participant(student,attemptId,0));
    long now=System.currentTimeMillis();
    db.exec("UPDATE exam_attempts SET status='SUBMITTED',submitted_ms=? WHERE id=?",now,attemptId);
    db.exec("UPDATE exam_answers SET source_code='print(0)' WHERE attempt_id=?",attemptId);
    for(int i=1;i<100;i++) {
      String uid=user("STUDENT"),attempt=db.id();
      db.exec("INSERT INTO exam_attempts(id,test_id,user_id,roll_number,status,started_ms,submitted_ms,last_seen_ms) VALUES(?,?,?,?,'SUBMITTED',?,?,?)",attempt,testId,uid,"QA-"+i,now,now,now);
      db.exec("INSERT INTO exam_answers(attempt_id,question_id,language_id,source_code,marked,revision,updated_ms) VALUES(?,?,'python',?,FALSE,0,?)",attempt,questionId,"print("+i+")",now);
      participants.add(new Participant(uid,attempt,i));
    }
    try(var submitters=Executors.newFixedThreadPool(16)) {
      List<Future<?>> queued=new ArrayList<>();
      for(var person:participants)queued.add(submitters.submit(()->judge.enqueueFinal(person.attempt())));
      for(var accepted:queued)accepted.get(30,TimeUnit.SECONDS);
    }
    assertEquals(100,db.count("SELECT COUNT(*) FROM exam_jobs WHERE status='QUEUED'"));
    assertEquals(100,db.count("SELECT COUNT(DISTINCT final_job_id) FROM exam_answers WHERE final_job_id IS NOT NULL"));
    AtomicInteger active=new AtomicInteger(),peak=new AtomicInteger(),executed=new AtomicInteger();
    Map<String,Integer> executionsBySource=new ConcurrentHashMap<>();
    when(runner.execute(anyString(),anyString(),anyList())).thenAnswer(call -> {
      String source=call.getArgument(1);int ordinal=Integer.parseInt(source.substring(6,source.length()-1));
      peak.accumulateAndGet(active.incrementAndGet(),Math::max);
      try {
        executionsBySource.merge(source,1,Integer::sum);executed.incrementAndGet();
        Thread.sleep(5);
        return switch(ordinal%3) {
          case 0 -> List.of(execution("5"),execution("9"));
          case 1 -> List.of(execution("5"),execution("0"));
          default -> List.of(execution("0"),execution("0"));
        };
      } finally { active.decrementAndGet(); }
    });
    // Exercise the production dispatcher's real two-worker bound, with an in-process fake runner.
    try(var worker=new ExamJudge(db,runner,rate,events,identity,transactions,true)) {
      worker.resumeQueue();long deadline=System.nanoTime()+TimeUnit.SECONDS.toNanos(90);
      while(db.count("SELECT COUNT(*) FROM exam_jobs WHERE status='DONE'")<100 && System.nanoTime()<deadline) {
        worker.dispatch();Thread.sleep(10);
      }
      assertEquals(100,db.count("SELECT COUNT(*) FROM exam_jobs WHERE status='DONE'"));
    }
    assertEquals(100,executed.get());assertTrue(peak.get()>=1&&peak.get()<=2);
    assertEquals(100,executionsBySource.size());assertTrue(executionsBySource.values().stream().allMatch(count->count==1));
    db.exec("UPDATE exam_tests SET end_ms=?,results_published=TRUE WHERE id=?",System.currentTimeMillis()-1,testId);
    String firstJob=null;
    for(var person:participants) {
      String jobId=(String)db.one("SELECT final_job_id FROM exam_answers WHERE attempt_id=?",person.attempt()).get("final_job_id");
      var result=judge.job(person.uid(),jobId);
      assertEquals("DONE",result.get("status"));
      assertEquals(person.ordinal()%3==0?10.0:person.ordinal()%3==1?5.0:0.0,((Number)result.get("awardedPoints")).doubleValue());
      assertEquals("print("+person.ordinal()+")",row(jobId).get("source_code"));
      if(firstJob==null)firstJob=jobId;
    }
    String foreignJob=firstJob;
    assertEquals(404,assertThrows(ResponseStatusException.class,()->judge.job(participants.get(1).uid(),foreignJob)).getStatusCode().value());
    assertEquals(0,db.count("SELECT COUNT(*) FROM exam_jobs WHERE status IN ('QUEUED','RUNNING','ERROR')"));
  }

  @Test void browserCheckinsRespectOwnershipPolicyAndIdempotency() {
    assertEquals(403,assertThrows(ResponseStatusException.class,()->integrity.checkin(stranger,attemptId,db.id(),Kind.COPY_BLOCKED)).getStatusCode().value());
    assertEquals(409,assertThrows(ResponseStatusException.class,()->integrity.checkin(student,attemptId,db.id(),Kind.CAMERA_ON)).getStatusCode().value());
    String clipboardId=db.id();
    assertEquals(true,integrity.checkin(student,attemptId,clipboardId,Kind.PASTE_BLOCKED).get("accepted"));
    assertEquals(true,integrity.checkin(student,attemptId,clipboardId,Kind.PASTE_BLOCKED).get("duplicate"));
    assertEquals(409,assertThrows(ResponseStatusException.class,()->integrity.checkin(student,attemptId,clipboardId,Kind.COPY_BLOCKED)).getStatusCode().value());
    db.exec("UPDATE exam_tests SET browser_checks=TRUE WHERE id=?",testId);
    integrity.checkin(student,attemptId,db.id(),Kind.CAMERA_ON);
    integrity.checkin(student,attemptId,db.id(),Kind.MIC_OFF);
    integrity.checkin(student,attemptId,db.id(),Kind.FOCUS_LOST);
    var result=integrity.summaryForTest(testId).get(attemptId);
    assertEquals("ON",result.get("cameraState"));assertEquals("OFF",result.get("microphoneState"));
    assertEquals(1,result.get("focusLosses"));assertEquals(1,result.get("clipboardBlocks"));assertEquals(0,result.get("fullscreenExits"));
    assertNotNull(result.get("lastChecked"));
    assertEquals(4,db.count("SELECT COUNT(*) FROM exam_browser_checkins WHERE attempt_id=?",attemptId));
    db.exec("UPDATE exam_tests SET end_ms=? WHERE id=?",System.currentTimeMillis()-1,testId);
    assertEquals(409,assertThrows(ResponseStatusException.class,()->integrity.checkin(student,attemptId,db.id(),Kind.MIC_ON)).getStatusCode().value());
  }

  @Test void browserCheckinsHaveDefaultsAndAnEnforcedTwoHundredEventCap() {
    var empty=integrity.summaryForTest(testId).get(attemptId);
    assertEquals("UNKNOWN",empty.get("cameraState"));assertNull(empty.get("lastChecked"));
    for(int i=1;i<=200;i++)db.exec("INSERT INTO exam_browser_checkins(attempt_id,event_id,event_seq,kind,created_ms) VALUES(?,?,?,'COPY_BLOCKED',?)",attemptId,db.id(),i,System.currentTimeMillis());
    var capped=integrity.checkin(student,attemptId,db.id(),Kind.PASTE_BLOCKED);
    assertEquals(false,capped.get("accepted"));assertEquals(true,capped.get("limitReached"));
    assertEquals(200,db.count("SELECT COUNT(*) FROM exam_browser_checkins WHERE attempt_id=?",attemptId));
    assertEquals(200,integrity.summaryForTest(testId).get(attemptId).get("clipboardBlocks"));
  }

  private void customSnapshot() {
    var cases=List.of(
      Map.of("sample",true,"input","2 3","expected","5"),
      Map.of("sample",false,"input","441122337788 550066112233","expected","991188450021"),
      Map.of("sample",true,"input","0 0","expected","0"),
      Map.of("sample",false,"input","-101230000001 101230000006","expected","5"));
    var publicData=Map.of("title","Warehouse totals","prompt","Add all input integers.",
      "input","Whitespace-separated integers.","output","Print their sum.","constraints",List.of("At most 1000 integers."),
      "examples",List.of(Map.of("input","2 3","output","5"),Map.of("input","0 0","output","0")));
    db.exec("UPDATE exam_questions SET bank_id=NULL,points=12,public_json=?,private_json=? WHERE id=?",
      db.text(publicData),db.text(Map.of("checker","TOKENS","tests",cases)),questionId);
  }

  private String customSource(String language) {
    return switch(language) {
      case "java" -> "import java.util.Scanner; public class Main { public static void main(String[] args) { Scanner feed = new Scanner(System.in); long basket = 0; while(feed.hasNextLong()) basket += feed.nextLong(); System.out.println(basket); } }";
      case "cpp" -> "#include <iostream>\nint main(){long long pebble=0,totalTrail=0; while(std::cin>>pebble) totalTrail+=pebble; std::cout<<totalTrail<<'\\n';}\n";
      default -> "import sys\nparcel_items = list(map(int, sys.stdin.read().split()))\nprint(sum(parcel_items))\n";
    };
  }

  private void assertHiddenCustomDataAbsent(Object value) {
    String serialized=db.text(value);
    for(String secret:List.of("441122337788","550066112233","991188450021","-101230000001","101230000006","HIDDEN_STDERR_MARKER","HIDDEN_COMPILER_MARKER","PRIVATE_PROVIDER_SECRET"))
      assertFalse(serialized.contains(secret),"Hidden case or provider details escaped the result boundary: "+secret);
  }

  @ParameterizedTest
  @ValueSource(strings={"java","cpp","python"})
  void customSnapshotsJudgeOutputsIndependentlyOfStudentVariableNames(String language) throws Exception {
    customSnapshot();
    String original=customSource(language);
    String renamed=original.replace("feed","myScanner").replace("basket","aggregate")
      .replace("pebble","reading").replace("totalTrail","answer").replace("parcel_items","numbersIChose");
    assertNotEquals(original,renamed);
    List<List<String>> receivedInputs=new ArrayList<>();
    when(runner.execute(eq(language),anyString(),anyList())).thenAnswer(call->{
      String supplied=call.getArgument(1);assertTrue(supplied.equals(original)||supplied.equals(renamed));
      List<String> inputs=call.getArgument(2);receivedInputs.add(List.copyOf(inputs));
      // Mock execution only. Production OutputChecker still compares every stdout to its expected tokens.
      return inputs.stream().map(input->execution(" \t"+Arrays.stream(input.split("\\s+")).mapToLong(Long::parseLong).sum()+"\r\n")).toList();
    });
    for(String source:List.of(original,renamed)) {
      String runId=(String)judge.run(student,attemptId,questionId,language,source,db.id()).get("id");
      assertTrue(judge.processOnce());
      var result=judge.job(student,runId);
      assertEquals("ACCEPTED",result.get("verdict"));assertEquals(2,((Number)result.get("total")).intValue());
      assertEquals(source,row(runId).get("source_code"));assertHiddenCustomDataAbsent(result);
      for(var sample:json.valueToTree(result.get("cases")))assertTrue(sample.path("sample").asBoolean());
    }
    // Even unchanged source must fail when execution returns the wrong tokens.
    doReturn(List.of(execution("6"),execution("0"))).when(runner).execute(language,renamed,List.of("2 3","0 0"));
    String incorrectRun=(String)judge.run(student,attemptId,questionId,language,renamed,db.id()).get("id");
    assertTrue(judge.processOnce());var incorrect=judge.job(student,incorrectRun);
    assertEquals("WRONG_ANSWER",incorrect.get("verdict"));assertEquals(1,((Number)incorrect.get("passed")).intValue());assertHiddenCustomDataAbsent(incorrect);
    db.exec("UPDATE exam_answers SET language_id=?,source_code=? WHERE attempt_id=? AND question_id=?",language,renamed,attemptId,questionId);
    String finalId=finish();assertTrue(judge.processOnce());
    assertNull(db.one("SELECT bank_id FROM exam_questions WHERE id=?",questionId).get("bank_id"));
    assertEquals(renamed,row(finalId).get("source_code"));
    assertEquals(List.of(List.of("2 3","0 0"),List.of("2 3","0 0"),List.of("2 3","441122337788 550066112233","0 0","-101230000001 101230000006")),receivedInputs);
    assertNull(judge.job(student,finalId).get("verdict"));assertHiddenCustomDataAbsent(judge.job(student,finalId));
    var manager=judge.job(creator,finalId);
    assertEquals("ACCEPTED",manager.get("verdict"));assertEquals(4,((Number)manager.get("passed")).intValue());
    assertEquals(12.0,((Number)manager.get("awardedPoints")).doubleValue());assertHiddenCustomDataAbsent(manager);
    db.exec("UPDATE exam_tests SET end_ms=?,results_published=TRUE WHERE id=?",System.currentTimeMillis()-1,testId);
    var released=judge.job(student,finalId);assertEquals("ACCEPTED",released.get("verdict"));assertHiddenCustomDataAbsent(released);
    var results=json.valueToTree(released.get("cases"));assertEquals(4,results.size());
    for(int index:List.of(1,3))for(String field:List.of("input","expected","output","error"))assertFalse(results.get(index).has(field));
    verify(runner,times(1)).execute(language,original,List.of("2 3","0 0"));
    verify(runner,times(2)).execute(language,renamed,List.of("2 3","0 0"));
    verify(runner,times(1)).execute(language,renamed,List.of("2 3","441122337788 550066112233","0 0","-101230000001 101230000006"));
  }

  @Test void customFinalFailuresKeepHiddenStdoutStderrAndCompileDiagnosticsPrivate() throws Exception {
    customSnapshot();
    when(runner.execute(anyString(),anyString(),anyList())).thenReturn(List.of(
      execution("5"),
      new CodeRunner.Execution(11,"441122337788 550066112233 991188450021","HIDDEN_STDERR_MARKER","",0.01,1000),
      execution("0"),
      new CodeRunner.Execution(6,"-101230000001 101230000006","HIDDEN_STDERR_MARKER","HIDDEN_COMPILER_MARKER",0.01,1000)));
    String finalId=finish();assertTrue(judge.processOnce());
    var manager=judge.job(creator,finalId);
    assertEquals("RUNTIME_ERROR",manager.get("verdict"));assertEquals(2,((Number)manager.get("passed")).intValue());
    assertEquals(6.0,((Number)manager.get("awardedPoints")).doubleValue());
    assertHiddenCustomDataAbsent(manager);assertHiddenCustomDataAbsent(row(finalId).get("result_json"));
    db.exec("UPDATE exam_tests SET end_ms=?,results_published=TRUE WHERE id=?",System.currentTimeMillis()-1,testId);
    assertHiddenCustomDataAbsent(judge.job(student,finalId));
  }

  @Test void customRunProviderFailuresNeverFetchHiddenCasesOrExposePrivateDiagnostics() throws Exception {
    customSnapshot();
    when(runner.execute(anyString(),anyString(),anyList())).thenAnswer(call->{
      assertEquals(List.of("2 3","0 0"),call.getArgument(2));
      throw new IOException("PRIVATE_PROVIDER_SECRET 441122337788 550066112233 991188450021");
    });
    String runId=(String)judge.run(student,attemptId,questionId,"python",customSource("python"),db.id()).get("id");
    for(int i=0;i<3;i++){db.exec("UPDATE exam_jobs SET lease_until_ms=0 WHERE id=?",runId);assertTrue(judge.processOnce());}
    var result=judge.job(student,runId);assertEquals("ERROR",result.get("status"));assertEquals("RUNNER_ERROR",result.get("verdict"));
    assertNull(result.get("passed"));assertNull(result.get("awardedPoints"));
    assertEquals(0,json.valueToTree(result.get("cases")).size());assertHiddenCustomDataAbsent(result);
    verify(runner,times(3)).execute("python",customSource("python"),List.of("2 3","0 0"));
  }
}
