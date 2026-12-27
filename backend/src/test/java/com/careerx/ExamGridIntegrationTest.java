package com.careerx;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.careerx.codelab.CodeRunner;
import com.careerx.examgrid.ExamJudge;
import com.careerx.examgrid.ExamService;
import com.careerx.repository.Store;
import com.careerx.security.Tokens;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.*;

@SpringBootTest(properties={"app.examgrid.worker-enabled=false", "spring.datasource.url=${examgrid.test-db:jdbc:h2:mem:examgrid-core-test;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH;NON_KEYWORDS=VALUE;DB_CLOSE_DELAY=-1}","spring.datasource.username=${examgrid.test-user:sa}","spring.datasource.password="})
@AutoConfigureMockMvc(print=org.springframework.boot.test.autoconfigure.web.servlet.MockMvcPrint.NONE) @ActiveProfiles("test")
class ExamGridIntegrationTest {
  @Autowired MockMvc mvc; @Autowired Store db; @Autowired Tokens tokens;
  @Autowired ObjectMapper json; @Autowired ExamService service; @Autowired ExamJudge judge;
  @Autowired org.springframework.security.web.FilterChainProxy securityFilters;
  @MockitoBean CodeRunner runner;
  record Account(String id,String email,Cookie cookie) {}
  @BeforeEach void configureRunner(){when(runner.configured()).thenReturn(true);when(runner.destination()).thenReturn("test-runner.invalid");}
  Account account(String role){String id=db.id(),email=id+"@exam.example.test";db.exec("INSERT INTO app_users(id,email,name,role) VALUES(?,?,?,?)",id,email,"Exam QA "+id.substring(0,6),role);return new Account(id,email,new Cookie("careerx_session",tokens.create(id,0)));}
  ResultActions getAs(Account a,String path)throws Exception{return mvc.perform(get("/api/exams"+path).cookie(a.cookie()));}
  ResultActions postAs(Account a,String path,Object body)throws Exception{
    if(path.endsWith("/join") && body instanceof Map<?,?> values && values.isEmpty())body=Map.of("rollNumber",a.id(),"college","QA College","course","Computer Science");
    return mvc.perform(post("/api/exams"+path).cookie(a.cookie()).header("Origin","http://localhost:5173").contentType("application/json").content(db.text(body)));
  }
  ResultActions putAs(Account a,String path,Object body)throws Exception{return mvc.perform(put("/api/exams"+path).cookie(a.cookie()).header("Origin","http://localhost:5173").contentType("application/json").content(db.text(body)));}
  JsonNode body(ResultActions result)throws Exception{return json.readTree(result.andReturn().getResponse().getContentAsString());}
  Map<String,Object> config(boolean coding,int seats){long start=System.currentTimeMillis()+60000;var input=new LinkedHashMap<String,Object>();input.put("title","Scheduled integration exam");input.put("instructions","Read each question and save your answers.");input.put("startAt",start);input.put("endAt",start+3600000);input.put("visibility","OPEN");input.put("maxParticipants",seats);input.put("inviteEmails",List.of());input.put("requestKey",db.id());var questions=new ArrayList<Map<String,Object>>();questions.add(Map.of("kind","MCQ","bankId",1,"points",5));if(coding)questions.add(Map.of("kind","CODE","bankId",1,"points",10));input.put("questions",questions);return input;}
  String create(Account teacher,Map<String,Object> input)throws Exception{return body(postAs(teacher,"/tests",input).andExpect(status().isOk())).path("id").asText();}
  void publish(Account teacher,String test)throws Exception{postAs(teacher,"/tests/"+test+"/publish",Map.of()).andExpect(status().isOk());}
  void makeLive(String test){db.exec("UPDATE exam_tests SET start_ms=? WHERE id=?",System.currentTimeMillis()-5000,test);}
  String start(Account student,String test)throws Exception{postAs(student,"/tests/"+test+"/join",Map.of()).andExpect(status().isOk());return body(postAs(student,"/tests/"+test+"/start",Map.of()).andExpect(status().isOk())).path("id").asText();}
  String question(String test,String kind){return (String)db.one("SELECT id FROM exam_questions WHERE test_id=? AND kind=?",test,kind).get("id");}
  int correct(String q){return db.parse((String)db.one("SELECT private_json FROM exam_questions WHERE id=?",q).get("private_json")).path("correctIndex").asInt();}
  Map<String,Object> answer(String q,Integer choice,String code,int revision,String request){var result=new LinkedHashMap<String,Object>();result.put("questionId",q);result.put("choiceIndex",choice);result.put("language","python");result.put("code",code);result.put("marked",false);result.put("revision",revision);result.put("requestKey",request);return result;}
  void end(String test){db.exec("UPDATE exam_tests SET end_ms=? WHERE id=?",System.currentTimeMillis()-1,test);service.reconcileDue();}

  @Test void relativeJoiningLobbiesAnchorOnceAndStartWithoutAQuorum()throws Exception{
    var teacher=account("FACULTY");
    for(int minutes:List.of(10,15)){
      var input=config(false,100);long draftStart=System.currentTimeMillis()-2L*86400000,duration=35L*60000;
      input.put("lobbyMinutes",minutes);input.put("startAt",draftStart);input.put("endAt",draftStart+duration);
      String test=create(teacher,input);assertEquals(minutes,body(getAs(teacher,"/tests/"+test)).path("test").path("lobbyMinutes").asInt());
      input.put("title","Edited relative lobby "+minutes);putAs(teacher,"/tests/"+test,input).andExpect(status().isOk());
      long before=System.currentTimeMillis();publish(teacher,test);long after=System.currentTimeMillis();var published=body(getAs(teacher,"/tests/"+test)).path("test");
      long startAt=published.path("startAt").asLong(),endAt=published.path("endAt").asLong();
      assertTrue(startAt>=before+minutes*60000L);assertTrue(startAt<=after+minutes*60000L);assertEquals(duration,endAt-startAt);assertEquals("UPCOMING",published.path("phase").asText());assertEquals(0,db.count("SELECT COUNT(*) FROM exam_attempts WHERE test_id=?",test));
      var student=account("STUDENT");String attempt=body(postAs(student,"/tests/"+test+"/join",Map.of()).andExpect(status().isOk())).path("id").asText();
      assertEquals(0,body(getAs(student,"/tests/"+test)).path("questions").size());assertEquals(0,body(getAs(student,"/attempts/"+attempt)).path("questions").size());postAs(student,"/tests/"+test+"/start",Map.of()).andExpect(status().isConflict());
      var repeated=body(postAs(teacher,"/tests/"+test+"/publish",Map.of()).andExpect(status().isOk()));assertEquals(startAt,repeated.path("startAt").asLong());assertEquals(endAt,repeated.path("endAt").asLong());
      makeLive(test);var outsider=account("STUDENT");postAs(outsider,"/tests/"+test+"/join",Map.of()).andExpect(status().isConflict());postAs(outsider,"/tests/"+test+"/start",Map.of()).andExpect(status().isConflict());
      assertEquals(attempt,body(postAs(student,"/tests/"+test+"/join",Map.of()).andExpect(status().isOk())).path("id").asText());assertEquals(attempt,body(postAs(student,"/tests/"+test+"/start",Map.of()).andExpect(status().isOk())).path("id").asText());
      var dashboard=body(getAs(teacher,"/tests/"+test+"/dashboard"));assertEquals(100,dashboard.path("test").path("maxParticipants").asInt());assertEquals(1,dashboard.path("stats").path("joined").asInt());assertEquals(1,dashboard.path("stats").path("active").asInt());assertEquals(1,body(getAs(student,"/attempts/"+attempt)).path("questions").size());
      long liveStart=dashboard.path("test").path("startAt").asLong();var republished=body(postAs(teacher,"/tests/"+test+"/publish",Map.of()).andExpect(status().isOk()));assertEquals(liveStart,republished.path("startAt").asLong());assertEquals(endAt,republished.path("endAt").asLong());
    }
  }

  @Test void relativeLobbyClosesNewGuestEntriesButOriginalCookieCanResume()throws Exception{
    var teacher=account("FACULTY");
    for(int minutes:List.of(10,15)){
      var input=config(false,100);input.put("lobbyMinutes",minutes);String test=create(teacher,input);publish(teacher,test);String code=body(getAs(teacher,"/tests/"+test)).path("test").path("joinCode").asText();
      var metadata=body(guestGet("/tests/"+test).andExpect(status().isOk()));assertEquals(minutes,metadata.path("test").path("lobbyMinutes").asInt());assertEquals(0,metadata.path("questions").size());
      var registration=guestInput(test,code,"Lobby Guest","lobby-"+test+"@exam.example.test","LOBBY-1");var joined=guestPost("/join",registration).andExpect(status().isOk()).andReturn().getResponse();String attempt=json.readTree(joined.getContentAsString()).path("attemptId").asText();Cookie cookie=joined.getCookie("skillnex_exam_"+test);assertNotNull(cookie);
      guestPost("/tests/"+test+"/start",Map.of(),cookie).andExpect(status().isConflict());assertEquals("WAITING",body(guestGet("/attempts/"+attempt,cookie)).path("attempt").path("status").asText());assertEquals(0,body(guestGet("/tests/"+test,cookie)).path("questions").size());
      makeLive(test);guestPost("/join",guestInput(test,code,"Late Guest","late-"+test+"@exam.example.test","LOBBY-2")).andExpect(status().isConflict());assertEquals(1,db.count("SELECT COUNT(*) FROM exam_guests WHERE test_id=?",test));assertEquals(1,db.count("SELECT COUNT(*) FROM exam_attempts WHERE test_id=?",test));
      assertEquals(attempt,body(guestPost("/join",registration,cookie).andExpect(status().isOk())).path("attemptId").asText());guestPost("/tests/"+test+"/start",Map.of(),cookie).andExpect(status().isOk());var resumed=body(guestGet("/attempts/"+attempt,cookie));assertEquals("ACTIVE",resumed.path("attempt").path("status").asText());assertEquals(1,resumed.path("questions").size());
      assertEquals(attempt,body(guestPost("/join",registration,cookie).andExpect(status().isOk())).path("attemptId").asText());assertEquals(1,body(getAs(teacher,"/tests/"+test+"/dashboard")).path("stats").path("active").asInt());
    }
  }

  @Test void legacyFixedSchedulesAndCreationRetriesKeepTheirOriginalBehavior()throws Exception{
    var teacher=account("FACULTY");var input=config(false,100);long startAt=((Number)input.get("startAt")).longValue(),endAt=((Number)input.get("endAt")).longValue();String test=create(teacher,input);
    var original=(com.fasterxml.jackson.databind.node.ObjectNode)db.parse((String)db.one("SELECT request_json FROM exam_tests WHERE id=?",test).get("request_json"));original.remove("lobbyMinutes");db.exec("UPDATE exam_tests SET request_json=? WHERE id=?",db.text(original),test);assertEquals(test,create(teacher,input));
    var legacy=new com.careerx.examgrid.ExamController.Create("Legacy constructor","Instructions",startAt,endAt,"OPEN",100,List.of(),List.of(new com.careerx.examgrid.ExamController.Question("MCQ",1,5)),false,db.id());assertEquals(0,legacy.lobbyMinutes());
    publish(teacher,test);var summary=body(getAs(teacher,"/tests/"+test)).path("test");assertEquals(0,summary.path("lobbyMinutes").asInt());assertEquals(startAt,summary.path("startAt").asLong());assertEquals(endAt,summary.path("endAt").asLong());makeLive(test);
    String attempt=start(account("STUDENT"),test);assertFalse(attempt.isBlank());String code=summary.path("joinCode").asText();guestPost("/join",guestInput(test,code,"Late fixed guest","fixed-"+test+"@exam.example.test","FIXED-LATE")).andExpect(status().isOk());
    var invalid=config(false,100);invalid.put("lobbyMinutes",5);postAs(teacher,"/tests",invalid).andExpect(status().isBadRequest());invalid=config(false,100);invalid.put("lobbyMinutes",10);invalid.put("endAt",invalid.get("startAt"));postAs(teacher,"/tests",invalid).andExpect(status().isBadRequest());
    String stale=create(teacher,config(false,100));db.exec("UPDATE exam_tests SET start_ms=? WHERE id=?",System.currentTimeMillis()-1,stale);postAs(teacher,"/tests/"+stale+"/publish",Map.of()).andExpect(status().isBadRequest());
  }

  @Test void sseCompletionRestoresOnlyItsInitiallyAuthenticatedRequest()throws Exception{
    var teacher=account("FACULTY");var outsider=account("STUDENT");String test=create(teacher,config(false,10)),path="/api/exams/tests/"+test+"/events";
    mvc.perform(get(path)).andExpect(status().isUnauthorized());getAs(outsider,"/tests/"+test+"/events").andExpect(status().isForbidden());
    var request=new org.springframework.mock.web.MockHttpServletRequest("GET",path);request.setServletPath(path);request.setCookies(teacher.cookie());
    var initial=new org.springframework.mock.web.MockHttpServletResponse();var reached=new java.util.concurrent.atomic.AtomicBoolean();
    securityFilters.doFilter(request,initial,(req,res)->{assertEquals(teacher.id(),org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication().getName());reached.set(true);});
    assertTrue(reached.get());assertEquals(200,initial.getStatus());assertNull(request.getSession(false));
    org.springframework.security.core.context.SecurityContextHolder.clearContext();request.setDispatcherType(jakarta.servlet.DispatcherType.ASYNC);request.setCookies();reached.set(false);
    var completion=new org.springframework.mock.web.MockHttpServletResponse();
    securityFilters.doFilter(request,completion,(req,res)->{assertEquals(teacher.id(),org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication().getName());reached.set(true);});
    assertTrue(reached.get());assertEquals(200,completion.getStatus());assertNull(request.getSession(false));
    var unrelated=new org.springframework.mock.web.MockHttpServletRequest("GET",path);unrelated.setServletPath(path);unrelated.setDispatcherType(jakarta.servlet.DispatcherType.ASYNC);reached.set(false);var denied=new org.springframework.mock.web.MockHttpServletResponse();
    securityFilters.doFilter(unrelated,denied,(req,res)->reached.set(true));assertFalse(reached.get());assertEquals(401,denied.getStatus());
    mvc.perform(get(path)).andExpect(status().isUnauthorized());
  }

  @Test void creatorPermissionsSnapshotsAndDraftPrivacy()throws Exception{
    var faculty=account("FACULTY");var student=account("STUDENT");var other=account("FACULTY");var input=config(true,100);
    postAs(student,"/tests",input).andExpect(status().isForbidden());getAs(student,"/bank").andExpect(status().isForbidden());
    String test=create(faculty,input);assertEquals(test,create(faculty,input));assertEquals(1,db.count("SELECT COUNT(*) FROM exam_tests WHERE creator_id=?",faculty.id()));
    var changed=new LinkedHashMap<>(input);changed.put("title","Changed creation request");postAs(faculty,"/tests",changed).andExpect(status().isConflict());
    getAs(student,"/tests/"+test).andExpect(status().isForbidden());getAs(other,"/tests/"+test+"/dashboard").andExpect(status().isForbidden());
    var preview=body(getAs(faculty,"/tests/"+test).andExpect(status().isOk()));assertEquals(2,preview.path("questions").size());
    assertEquals(3,preview.path("questions").get(1).path("starters").size());
    assertFalse(preview.path("questions").get(1).path("input").asText("").isBlank());
    assertFalse(preview.path("questions").get(1).path("output").asText("").isBlank());
    assertTrue(preview.path("questions").get(1).path("examples").size()>0);
    String snapshot=(String)db.one("SELECT public_json FROM exam_questions WHERE test_id=? AND kind='MCQ'",test).get("public_json");
    assertFalse(snapshot.contains("correctIndex"));assertFalse(snapshot.contains("explanation"));
    publish(faculty,test);putAs(faculty,"/tests/"+test,input).andExpect(status().isConflict());
    var waiting=body(getAs(student,"/tests/"+test).andExpect(status().isOk()));assertEquals(0,waiting.path("questions").size());
    postAs(student,"/tests/"+test+"/start",Map.of()).andExpect(status().isConflict());
    postAs(faculty,"/tests/"+test+"/join",Map.of()).andExpect(status().isConflict());
    var invalid=config(false,101);postAs(faculty,"/tests",invalid).andExpect(status().isBadRequest());
    mvc.perform(get("/api/exams")).andExpect(status().isUnauthorized());
  }

  @Test void invitesArePrivateAndPublishingDoesNotDuplicateNotifications()throws Exception{
    var teacher=account("FACULTY");var invited=account("STUDENT");var outsider=account("STUDENT");var input=config(false,2);
    input.put("visibility","INVITE");input.put("inviteEmails",List.of(invited.email().toUpperCase(Locale.ROOT)));
    String test=create(teacher,input);publish(teacher,test);publish(teacher,test);
    assertEquals(1,db.count("SELECT COUNT(*) FROM notifications WHERE user_id=? AND kind='EXAM_INVITE'",invited.id()));
    String code=(String)db.one("SELECT join_code FROM exam_tests WHERE id=?",test).get("join_code");
    guestPost("/join",guestInput(test,code,"Claimed invited identity",invited.email(),"INVITE-GUEST")).andExpect(status().isForbidden());
    assertEquals(0,db.count("SELECT COUNT(*) FROM exam_guests WHERE test_id=?",test));
    assertEquals(0,db.count("SELECT COUNT(*) FROM exam_attempts WHERE test_id=?",test));
    assertTrue(body(getAs(invited,"")).path("tests").toString().contains(test));assertFalse(body(getAs(outsider,"")).path("tests").toString().contains(test));
    getAs(outsider,"/tests/"+test).andExpect(status().isForbidden());postAs(outsider,"/tests/"+test+"/join",Map.of()).andExpect(status().isForbidden());
    String attempt=body(postAs(invited,"/tests/"+test+"/join",Map.of()).andExpect(status().isOk())).path("id").asText();
    assertEquals(attempt,body(postAs(invited,"/tests/"+test+"/join",Map.of())).path("id").asText());
    assertEquals(0,body(getAs(invited,"/attempts/"+attempt)).path("questions").size());
  }

  @Test void sharedInvitationIdentitySurvivesEditsPublishingReadsAndParticipantJoins()throws Exception{
    var teacher=account("FACULTY");var student=account("STUDENT");var input=config(false,100);
    var created=body(postAs(teacher,"/tests",input).andExpect(status().isOk()));
    String test=created.path("id").asText(),code=created.path("joinCode").asText();
    assertFalse(test.isBlank());assertTrue(code.matches("[A-HJ-NP-Z2-9]{8}"));
    var observed=new ArrayList<JsonNode>();observed.add(created);
    observed.add(body(postAs(teacher,"/tests",input).andExpect(status().isOk())));
    var edited=new LinkedHashMap<>(input);edited.put("title","Edited title keeps the original invitation");
    edited.put("instructions","Updated instructions without changing the invitation.");
    observed.add(body(putAs(teacher,"/tests/"+test,edited).andExpect(status().isOk())));
    for(int refresh=0;refresh<2;refresh++)observed.add(body(getAs(teacher,"/tests/"+test).andExpect(status().isOk())).path("test"));
    observed.add(body(postAs(teacher,"/tests/"+test+"/publish",Map.of()).andExpect(status().isOk())));
    observed.add(body(postAs(teacher,"/tests/"+test+"/publish",Map.of()).andExpect(status().isOk())));

    assertEquals(test,body(postAs(student,"/join-code",Map.of("code",code)).andExpect(status().isOk())).path("testId").asText());
    String studentAttempt=body(postAs(student,"/tests/"+test+"/join",Map.of()).andExpect(status().isOk())).path("id").asText();
    var registration=guestInput(test,code,"Shared Link Guest","shared-"+test+"@exam.example.test","SHARED-1");
    var guestResponse=guestPost("/join",registration).andExpect(status().isOk()).andReturn().getResponse();
    var guestJoined=json.readTree(guestResponse.getContentAsString());
    assertEquals(test,guestJoined.path("testId").asText());String guestAttempt=guestJoined.path("attemptId").asText();
    Cookie guestCookie=guestResponse.getCookie("skillnex_exam_"+test);assertNotNull(guestCookie);
    assertNotEquals(studentAttempt,guestAttempt);assertEquals(2,db.count("SELECT COUNT(*) FROM exam_attempts WHERE test_id=?",test));
    observed.add(body(getAs(student,"/tests/"+test).andExpect(status().isOk())).path("test"));
    observed.add(body(guestGet("/tests/"+test,guestCookie).andExpect(status().isOk())).path("test"));

    makeLive(test);
    assertEquals(studentAttempt,body(postAs(student,"/tests/"+test+"/start",Map.of()).andExpect(status().isOk())).path("id").asText());
    assertEquals(guestAttempt,body(guestPost("/tests/"+test+"/start",Map.of(),guestCookie).andExpect(status().isOk())).path("id").asText());
    assertEquals(guestAttempt,body(guestPost("/join",registration,guestCookie).andExpect(status().isOk())).path("attemptId").asText());
    observed.add(body(postAs(teacher,"/tests/"+test+"/publish",Map.of()).andExpect(status().isOk())));
    observed.add(body(getAs(teacher,"/tests/"+test+"/dashboard").andExpect(status().isOk())).path("test"));
    observed.add(body(getAs(student,"/attempts/"+studentAttempt).andExpect(status().isOk())).path("test"));
    observed.add(body(guestGet("/attempts/"+guestAttempt,guestCookie).andExpect(status().isOk())).path("test"));
    for(var summary:observed){assertEquals(test,summary.path("id").asText(),"The shared-link test ID must remain stable");assertEquals(code,summary.path("joinCode").asText(),"Every participant must use the original test code");}
    var stored=db.one("SELECT id,join_code FROM exam_tests WHERE id=?",test);assertEquals(test,stored.get("id"));assertEquals(code,stored.get("join_code"));
    var different=body(postAs(teacher,"/tests",config(false,100)).andExpect(status().isOk()));
    assertNotEquals(test,different.path("id").asText());assertNotEquals(code,different.path("joinCode").asText());
  }

  @Test void joinCodesPreserveAudienceCapacityAndSchedule()throws Exception{
    var teacher=account("FACULTY");var student=account("STUDENT");var outsider=account("STUDENT");var input=config(false,1);
    input.put("visibility","INVITE");input.put("inviteEmails",List.of(student.email()));
    String test=create(teacher,input);var draft=body(getAs(teacher,"/tests/"+test));String code=draft.path("test").path("joinCode").asText();
    assertTrue(code.matches("[A-HJ-NP-Z2-9]{8}"));
    postAs(student,"/join-code",Map.of("code",code)).andExpect(status().isNotFound());publish(teacher,test);
    postAs(outsider,"/join-code",Map.of("code",code)).andExpect(status().isForbidden());
    String formatted=code.substring(0,4).toLowerCase(Locale.ROOT)+"- "+code.substring(4).toLowerCase(Locale.ROOT);
    var resolved=body(postAs(student,"/join-code",Map.of("code",formatted)).andExpect(status().isOk()));assertEquals(test,resolved.path("testId").asText());assertTrue(resolved.path("attemptId").isNull());
    String attempt=body(postAs(student,"/tests/"+test+"/join",Map.of()).andExpect(status().isOk())).path("id").asText();
    assertEquals(attempt,body(postAs(student,"/join-code",Map.of("code",code))).path("attemptId").asText());
    assertEquals("WAITING",body(getAs(student,"/attempts/"+attempt)).path("attempt").path("status").asText());
    assertEquals(0,body(getAs(student,"/attempts/"+attempt)).path("questions").size());
    postAs(student,"/join-code",Map.of("code","invalid")).andExpect(status().isNotFound());
    mvc.perform(post("/api/exams/join-code").header("Origin","http://localhost:5173").contentType("application/json").content(db.text(Map.of("code",code)))).andExpect(status().isUnauthorized());
    postAs(teacher,"/tests/"+test+"/cancel",Map.of()).andExpect(status().isOk());postAs(student,"/join-code",Map.of("code",code)).andExpect(status().isNotFound());
    String open=create(teacher,config(false,1));publish(teacher,open);String openCode=body(getAs(teacher,"/tests/"+open)).path("test").path("joinCode").asText();
    postAs(student,"/join-code",Map.of("code",openCode)).andExpect(status().isOk());postAs(student,"/tests/"+open+"/join",Map.of()).andExpect(status().isOk());postAs(outsider,"/tests/"+open+"/join",Map.of()).andExpect(status().isConflict());
  }

  @Test void savedAnswersAreVersionedRetrySafeAndPrivate()throws Exception{
    var teacher=account("FACULTY");var student=account("STUDENT");var outsider=account("STUDENT");String test=create(teacher,config(false,100));publish(teacher,test);makeLive(test);
    String attempt=start(student,test),q=question(test,"MCQ"),request=db.id();var input=answer(q,correct(q),"",0,request);
    var saved=body(putAs(student,"/attempts/"+attempt+"/answers",input).andExpect(status().isOk()));assertEquals(1,saved.path("revision").asInt());
    assertEquals(1,body(putAs(student,"/attempts/"+attempt+"/answers",input)).path("revision").asInt());
    putAs(student,"/attempts/"+attempt+"/answers",answer(q,(correct(q)+1)%4,"",0,request)).andExpect(status().isConflict());
    putAs(student,"/attempts/"+attempt+"/answers",answer(q,correct(q),"",0,db.id())).andExpect(status().isConflict());
    getAs(outsider,"/attempts/"+attempt).andExpect(status().isForbidden());putAs(outsider,"/attempts/"+attempt+"/answers",input).andExpect(status().isForbidden());
    getAs(student,"/tests/"+test+"/dashboard").andExpect(status().isForbidden());
    var resumed=body(getAs(student,"/attempts/"+attempt));assertEquals(correct(q),resumed.path("answers").get(0).path("choiceIndex").asInt());
    assertTrue(resumed.path("attempt").path("score").isNull());assertTrue(resumed.path("result").isNull());
    var dashboard=body(getAs(teacher,"/tests/"+test+"/dashboard"));assertEquals(1,dashboard.path("participants").get(0).path("answered").asInt());assertTrue(dashboard.path("participants").get(0).path("score").isNull());
  }

  @Test void mixedSubmissionIsDurableAndResultsReleaseOnlyAfterAllChecks()throws Exception{
    var teacher=account("FACULTY");var student=account("STUDENT");String test=create(teacher,config(true,100));publish(teacher,test);makeLive(test);String attempt=start(student,test);
    String mcq=question(test,"MCQ"),code=question(test,"CODE");
    putAs(student,"/attempts/"+attempt+"/answers",answer(mcq,correct(mcq),"",0,db.id())).andExpect(status().isOk());
    putAs(student,"/attempts/"+attempt+"/answers",answer(code,null,"print(sum(map(int, input().split())))",0,db.id())).andExpect(status().isOk());
    JsonNode submitted=body(postAs(student,"/attempts/"+attempt+"/submit",Map.of("score",999)).andExpect(status().isOk()));assertEquals("SUBMITTED",submitted.path("attempt").path("status").asText());
    assertTrue(submitted.path("attempt").path("score").isNull());assertEquals(1,db.count("SELECT COUNT(*) FROM exam_jobs WHERE attempt_id=? AND mode='FINAL'",attempt));
    postAs(student,"/attempts/"+attempt+"/submit",Map.of()).andExpect(status().isOk());assertEquals(1,db.count("SELECT COUNT(*) FROM exam_jobs WHERE attempt_id=?",attempt));
    putAs(student,"/attempts/"+attempt+"/answers",answer(mcq,0,"",1,db.id())).andExpect(status().isConflict());
    var dashboard=body(getAs(teacher,"/tests/"+test+"/dashboard"));assertEquals(5,dashboard.path("participants").get(0).path("score").asInt());assertTrue(dashboard.path("participants").get(0).path("gradingPending").asBoolean());
    postAs(teacher,"/tests/"+test+"/release-results",Map.of()).andExpect(status().isConflict());end(test);
    postAs(teacher,"/tests/"+test+"/release-results",Map.of()).andExpect(status().isConflict());
    JsonNode cases=db.parse((String)db.one("SELECT private_json FROM exam_questions WHERE id=?",code).get("private_json")).path("tests");
    when(runner.execute(anyString(),anyString(),anyList())).thenAnswer(invocation->{List<String> inputs=invocation.getArgument(2);return inputs.stream().map(input->{String expected="";for(JsonNode c:cases)if(c.path("input").asText().equals(input))expected=c.path("expected").asText();return new CodeRunner.Execution(3,expected,"","",.01,100);}).toList();});
    judge.processOnce();
    assertTrue(body(getAs(student,"/attempts/"+attempt)).path("result").isNull());
    postAs(teacher,"/tests/"+test+"/release-results",Map.of()).andExpect(status().isOk());var result=body(getAs(student,"/attempts/"+attempt));
    assertEquals(15,result.path("result").path("score").asInt());assertEquals(correct(mcq),result.path("result").path("questions").get(0).path("correctIndex").asInt());
    assertEquals(0,db.count("SELECT COUNT(*) FROM code_submissions WHERE user_id=?",student.id()));
  }

  @Test void offlineDeadlineFinalizesSavedWorkAndCancelStopsParticipation()throws Exception{
    var teacher=account("FACULTY");var student=account("STUDENT");String test=create(teacher,config(false,100));publish(teacher,test);makeLive(test);String attempt=start(student,test),q=question(test,"MCQ");
    putAs(student,"/attempts/"+attempt+"/answers",answer(q,correct(q),"",0,db.id())).andExpect(status().isOk());end(test);
    assertEquals("SUBMITTED",db.one("SELECT status FROM exam_attempts WHERE id=?",attempt).get("status"));
    putAs(student,"/attempts/"+attempt+"/answers",answer(q,(correct(q)+1)%4,"",1,db.id())).andExpect(status().isConflict());
    assertEquals(correct(q),db.count("SELECT choice_index FROM exam_answers WHERE attempt_id=?",attempt));
    String cancelled=create(teacher,config(false,2));publish(teacher,cancelled);makeLive(cancelled);String active=start(student,cancelled);
    postAs(teacher,"/tests/"+cancelled+"/cancel",Map.of()).andExpect(status().isOk());
    postAs(student,"/attempts/"+active+"/submit",Map.of()).andExpect(status().isConflict());
    postAs(account("STUDENT"),"/tests/"+cancelled+"/join",Map.of()).andExpect(status().isConflict());
  }

  ResultActions guestPost(String path,Object input,Cookie...cookies)throws Exception{var request=post("/api/exam-access"+path).header("Origin","http://localhost:5173").contentType("application/json").content(db.text(input));if(cookies.length>0)request.cookie(cookies);return mvc.perform(request);}
  ResultActions guestGet(String path,Cookie...cookies)throws Exception{var request=get("/api/exam-access"+path);if(cookies.length>0)request.cookie(cookies);return mvc.perform(request);}
  Map<String,Object> guestInput(String test,String code,String name,String email,String roll){return Map.of("testId",test,"code",code,"name",name,"email",email,"rollNumber",roll,"branch","Computer Science","college","QA College");}
  Map<String,Object> customMcq(String title,int correctIndex){var custom=new LinkedHashMap<String,Object>();custom.put("title",title);custom.put("prompt","Choose the matching value.");custom.put("topic","Custom reasoning");custom.put("difficulty","Medium");custom.put("options",List.of("First","Second","Third","Fourth"));custom.put("correctIndex",correctIndex);custom.put("explanation","PRIVATE_AUTHORED_EXPLANATION: apply the stated rule.");return custom;}
  Map<String,Object> customCode(String title){var custom=new LinkedHashMap<String,Object>();custom.put("title",title);custom.put("prompt","Read an integer and print twice its value.");custom.put("topic","Custom arithmetic");custom.put("difficulty","Easy");custom.put("input","One integer.");custom.put("output","Print twice the integer.");custom.put("constraints",List.of("-1000 <= n <= 1000"));custom.put("checker","TOKENS");custom.put("tests",List.of(Map.of("sample",true,"input","4\n","expected","8\n"),Map.of("sample",false,"input","731\n","expected","1462\n")));return custom;}
  Map<String,Object> authored(String kind,int points,Map<String,Object> custom){return Map.of("kind",kind,"points",points,"custom",custom);}

  @Test void customQuestionsRoundTripPrivatelyAndScoreAlongsideBankQuestions()throws Exception{
    var teacher=account("FACULTY");var admin=account("ADMIN");var student=account("STUDENT");var outsider=account("FACULTY");var input=config(false,10);
    input.put("questions",List.of(Map.of("kind","MCQ","bankId",1,"points",5),authored("MCQ",7,customMcq("Authored choice one",1)),authored("MCQ",3,customMcq("Authored choice two",2)),authored("CODE",20,customCode("Authored doubling"))));
    String test=create(teacher,input);assertEquals(3,db.count("SELECT COUNT(*) FROM exam_questions WHERE test_id=? AND bank_id IS NULL",test));
    var draft=body(getAs(teacher,"/tests/"+test).andExpect(status().isOk()));assertEquals(4,draft.path("questions").size());
    var mcq=draft.path("questions").get(1);assertTrue(mcq.path("bankId").isNull());assertEquals(1,mcq.path("custom").path("correctIndex").asInt());assertTrue(mcq.path("custom").path("explanation").asText().startsWith("PRIVATE_AUTHORED"));
    var code=draft.path("questions").get(3);assertEquals(2,code.path("custom").path("tests").size());assertEquals(1,code.path("examples").size());assertEquals(3,code.path("starters").size());assertTrue(code.path("starters").path("java").asText().contains("class Main"));
    assertTrue(body(getAs(admin,"/tests/"+test).andExpect(status().isOk())).path("questions").get(1).has("custom"));getAs(outsider,"/tests/"+test).andExpect(status().isForbidden());getAs(student,"/tests/"+test).andExpect(status().isForbidden());
    var roundTrip=new ArrayList<Map<String,Object>>();for(var q:draft.path("questions")){var definition=new LinkedHashMap<String,Object>();definition.put("kind",q.path("kind").asText());definition.put("points",q.path("points").asInt());if(q.path("bankId").isNull())definition.put("custom",json.convertValue(q.path("custom"),Map.class));else definition.put("bankId",q.path("bankId").asInt());roundTrip.add(definition);}
    @SuppressWarnings("unchecked") var edited=(Map<String,Object>)roundTrip.get(1).get("custom");edited.put("title","Edited authored choice");input.put("questions",roundTrip);
    putAs(teacher,"/tests/"+test,input).andExpect(status().isOk());var reloaded=body(getAs(teacher,"/tests/"+test));assertEquals("Edited authored choice",reloaded.path("questions").get(1).path("title").asText());assertEquals("731\n",reloaded.path("questions").get(3).path("custom").path("tests").get(1).path("input").asText());assertEquals(1,reloaded.path("questions").get(1).path("custom").path("correctIndex").asInt());
    publish(teacher,test);putAs(teacher,"/tests/"+test,input).andExpect(status().isConflict());makeLive(test);String attempt=start(student,test);
    var studentDetail=body(getAs(student,"/tests/"+test));var attemptDetail=body(getAs(student,"/attempts/"+attempt));
    for(var detail:List.of(studentDetail,attemptDetail)){for(var q:detail.path("questions")){assertFalse(q.has("custom"));assertFalse(q.has("correctIndex"));assertFalse(q.has("private_json"));}assertFalse(detail.toString().contains("PRIVATE_AUTHORED_EXPLANATION"));assertFalse(detail.toString().contains("731\\n"));assertFalse(detail.toString().contains("1462\\n"));}
    String publicCode=reloaded.path("test").path("joinCode").asText();var guestResponse=guestPost("/join",guestInput(test,publicCode,"Authored Guest","authored-"+test+"@exam.example.test","CUSTOM-GUEST")).andExpect(status().isOk()).andReturn().getResponse();Cookie guestCookie=guestResponse.getCookie("skillnex_exam_"+test);String guestAttempt=json.readTree(guestResponse.getContentAsString()).path("attemptId").asText();guestPost("/tests/"+test+"/start",Map.of(),guestCookie).andExpect(status().isOk());
    var guestDetail=body(guestGet("/attempts/"+guestAttempt,guestCookie));for(var q:guestDetail.path("questions"))assertFalse(q.has("custom"));assertFalse(guestDetail.toString().contains("PRIVATE_AUTHORED_EXPLANATION"));assertFalse(guestDetail.toString().contains("731\\n"));
    String authoredId=attemptDetail.path("questions").get(1).path("id").asText();putAs(student,"/attempts/"+attempt+"/answers",answer(authoredId,1,"",0,db.id())).andExpect(status().isOk());postAs(student,"/attempts/"+attempt+"/submit",Map.of()).andExpect(status().isOk());assertEquals(7,db.count("SELECT CAST(awarded_points AS INT) FROM exam_answers WHERE attempt_id=? AND question_id=?",attempt,authoredId));
    assertTrue(body(getAs(student,"/attempts/"+attempt)).path("result").isNull());end(test);postAs(teacher,"/tests/"+test+"/release-results",Map.of()).andExpect(status().isOk());var result=body(getAs(student,"/attempts/"+attempt));assertEquals(7,result.path("result").path("score").asInt());assertEquals(1,result.path("result").path("questions").get(1).path("correctIndex").asInt());for(var q:result.path("questions"))assertFalse(q.has("custom"));assertFalse(result.toString().contains("731\\n"));
  }

  @Test void malformedAndOversizedCustomDefinitionsAreRejected()throws Exception{
    var teacher=account("FACULTY");var invalid=new ArrayList<Map<String,Object>>();
    invalid.add(Map.of("kind","MCQ","points",1));invalid.add(Map.of("kind","MCQ","bankId",1,"points",1,"custom",customMcq("Both sources",1)));
    var duplicate=customMcq("Duplicate options",0);duplicate.put("options",List.of("same"," SAME ","third","fourth"));invalid.add(authored("MCQ",1,duplicate));
    var missingExplanation=customMcq("Missing explanation",1);missingExplanation.put("explanation","");invalid.add(authored("MCQ",1,missingExplanation));
    var wrongType=customCode("Wrong kind");invalid.add(authored("MCQ",1,wrongType));
    var noHidden=customCode("Missing hidden case");noHidden.put("tests",List.of(Map.of("sample",true,"input","1","expected","2"),Map.of("sample",true,"input","2","expected","4")));invalid.add(authored("CODE",1,noHidden));
    var arbitraryChecker=customCode("Invalid checker");arbitraryChecker.put("checker","EXEC_SCRIPT");invalid.add(authored("CODE",1,arbitraryChecker));
    var unsupported=customCode("Unsupported starter");unsupported.put("starters",Map.of("javascript","console.log(2)"));invalid.add(authored("CODE",1,unsupported));
    var tooLong=customMcq("Too much prompt",1);tooLong.put("prompt","x".repeat(12001));invalid.add(authored("MCQ",1,tooLong));
    var tooLarge=customCode("Aggregate question limit");tooLarge.put("tests",List.of(Map.of("sample",true,"input","1".repeat(8000),"expected","2".repeat(8000)),Map.of("sample",false,"input","3".repeat(8000),"expected","4".repeat(8000)),Map.of("sample",false,"input","5".repeat(8000),"expected","6".repeat(8000)),Map.of("sample",false,"input","7".repeat(8000),"expected","8".repeat(8000))));invalid.add(authored("CODE",1,tooLarge));
    for(var question:invalid){var input=config(false,10);input.put("questions",List.of(question));postAs(teacher,"/tests",input).andExpect(status().isBadRequest());}
    var largeExam=config(false,10);var questions=new ArrayList<Map<String,Object>>();for(int i=0;i<10;i++){var custom=customMcq("Large custom "+i,1);custom.put("prompt","p".repeat(10000));custom.put("passage","s".repeat(6000));custom.put("options",List.of("a".repeat(1000),"b".repeat(1000),"c".repeat(1000),"d".repeat(1000)));custom.put("explanation","e".repeat(6000));questions.add(authored("MCQ",1,custom));}largeExam.put("questions",questions);postAs(teacher,"/tests",largeExam).andExpect(status().isBadRequest());
    assertEquals(0,db.count("SELECT COUNT(*) FROM exam_tests WHERE creator_id=?",teacher.id()));
  }

  @Test void guestLinkRequiresCodeAndCreatesOnlyExamScopedIdentity()throws Exception{
    var teacher=account("FACULTY");var existing=account("STUDENT");var config=config(true,100);config.put("browserChecks",true);
    String test=create(teacher,config);publish(teacher,test);String code=body(getAs(teacher,"/tests/"+test)).path("test").path("joinCode").asText();
    var publicDetail=body(guestGet("/tests/"+test).andExpect(status().isOk()));assertFalse(publicDetail.path("test").has("joinCode"));assertEquals(0,publicDetail.path("questions").size());
    int accounts=db.count("SELECT COUNT(*) FROM app_users");var input=guestInput(test,code,"Guest Candidate",existing.email()," cs-101 ");
    guestPost("/join",guestInput(test,"ZZZZZZZZ","Wrong code",existing.email(),"CS-X")).andExpect(status().isNotFound());
    var response=guestPost("/join",input).andExpect(status().isOk()).andReturn().getResponse();String attempt=json.readTree(response.getContentAsString()).path("attemptId").asText();Cookie cookie=response.getCookie("skillnex_exam_"+test);assertNotNull(cookie);assertTrue(cookie.isHttpOnly());assertEquals("/api/exam-access",cookie.getPath());
    assertEquals(accounts,db.count("SELECT COUNT(*) FROM app_users"));assertEquals(existing.email(),db.one("SELECT email FROM app_users WHERE id=?",existing.id()).get("email"));
    mvc.perform(get("/api/users/me").cookie(cookie)).andExpect(status().isUnauthorized());
    guestGet("/attempts/"+attempt).andExpect(status().isUnauthorized());guestGet("/attempts/"+attempt,new Cookie(cookie.getName(),"invalid")).andExpect(status().isUnauthorized());
    guestPost("/tests/"+test+"/start",Map.of(),cookie).andExpect(status().isConflict());
    assertEquals(attempt,body(guestPost("/join",input,cookie)).path("attemptId").asText());
    guestPost("/join",input).andExpect(status().isConflict());
    var otherResponse=guestPost("/join",guestInput(test,code,"Other Candidate","other-"+test+"@exam.example.test","CS-102")).andExpect(status().isOk()).andReturn().getResponse();Cookie otherCookie=otherResponse.getCookie(cookie.getName());String otherAttempt=json.readTree(otherResponse.getContentAsString()).path("attemptId").asText();
    guestGet("/attempts/"+attempt,otherCookie).andExpect(status().isForbidden());
    makeLive(test);guestPost("/tests/"+test+"/start",Map.of(),cookie).andExpect(status().isOk());
    String question=question(test,"CODE"),savedCode="print('my original code survives refresh')";
    mvc.perform(put("/api/exam-access/attempts/"+attempt+"/answers").cookie(cookie).header("Origin","http://localhost:5173").contentType("application/json").content(db.text(answer(question,null,savedCode,0,db.id())))).andExpect(status().isOk());
    assertEquals(savedCode,body(guestGet("/attempts/"+attempt,cookie)).path("answers").get(0).path("code").asText());
    String eventId=db.id();guestPost("/attempts/"+attempt+"/checkins",Map.of("eventId",eventId,"kind","PASTE_BLOCKED"),cookie).andExpect(status().isOk());guestPost("/attempts/"+attempt+"/checkins",Map.of("eventId",eventId,"kind","PASTE_BLOCKED"),cookie).andExpect(status().isOk());
    guestPost("/attempts/"+otherAttempt+"/checkins",Map.of("eventId",db.id(),"kind","PASTE_BLOCKED"),cookie).andExpect(status().isForbidden());
    var dashboard=body(getAs(teacher,"/tests/"+test+"/dashboard"));JsonNode row=null;for(var p:dashboard.path("participants"))if(p.path("attemptId").asText().equals(attempt))row=p;assertNotNull(row);assertEquals("CS-101",row.path("rollNumber").asText());assertEquals("Guest Candidate",row.path("name").asText());assertEquals(existing.email(),row.path("email").asText());assertEquals(1,row.path("integrity").path("clipboardBlocks").asInt());
    guestPost("/attempts/"+attempt+"/submit",Map.of(),cookie).andExpect(status().isOk());assertEquals(savedCode,body(guestGet("/attempts/"+attempt,cookie)).path("answers").get(0).path("code").asText());
    assertEquals(1,db.count("SELECT COUNT(*) FROM exam_jobs WHERE attempt_id=? AND mode='FINAL'",attempt));
    db.exec("UPDATE exam_tests SET status='CANCELLED' WHERE id=?",test);db.exec("UPDATE exam_jobs SET status='ERROR' WHERE attempt_id=?",attempt);
  }

  @Test void registrationAndDifficultyPointsProduceSharedFinalRanks()throws Exception{
    var teacher=account("FACULTY");var first=account("STUDENT");var second=account("STUDENT");var third=account("STUDENT");String test=create(teacher,config(false,100));publish(teacher,test);
    postAs(first,"/tests/"+test+"/join",Map.of("rollNumber"," cs-01 ","college","College One","course","CS")).andExpect(status().isOk());
    postAs(second,"/tests/"+test+"/join",Map.of("rollNumber","CS-01","college","College One","course","CS")).andExpect(status().isConflict());
    makeLive(test);String q=question(test,"MCQ");
    for(var student:List.of(first,second,third)){String attempt=start(student,test);putAs(student,"/attempts/"+attempt+"/answers",answer(q,student==third?(correct(q)+1)%4:correct(q),"",0,db.id())).andExpect(status().isOk());postAs(student,"/attempts/"+attempt+"/submit",Map.of()).andExpect(status().isOk());}
    var before=body(getAs(teacher,"/tests/"+test+"/dashboard"));assertFalse(before.path("rankingsFinal").asBoolean());end(test);
    var after=body(getAs(teacher,"/tests/"+test+"/dashboard"));assertTrue(after.path("rankingsFinal").asBoolean());assertEquals(2,after.path("winners").size());
    var ranks=new ArrayList<Integer>();for(var p:after.path("participants"))ranks.add(p.path("rank").asInt());Collections.sort(ranks);assertEquals(List.of(1,1,3),ranks);
    var bank=body(getAs(teacher,"/bank?kind=MCQ"));for(var qn:bank.path("items")){int recommended=qn.path("recommendedPoints").asInt();assertTrue(recommended>=1&&recommended<=3);}
  }

  @Test void mixedPartialCodingRanksWaitForInfrastructureRecoveryAndPreserveTies()throws Exception{
    var teacher=account("FACULTY");var students=List.of(account("STUDENT"),account("STUDENT"),account("STUDENT"));
    var input=config(false,100);input.put("questions",List.of(Map.of("kind","MCQ","bankId",1,"points",5),authored("CODE",10,customCode("Mixed-ranking doubling"))));
    String test=create(teacher,input);publish(teacher,test);makeLive(test);String mcq=question(test,"MCQ"),code=question(test,"CODE");
    var sources=List.of("value = int(input()); print(8 if value == 4 else 0)","value = int(input()); print(value * 2)","value = int(input()); print(0)");
    var attempts=new ArrayList<String>();
    for(int i=0;i<students.size();i++){
      var student=students.get(i);String attempt=start(student,test);attempts.add(attempt);
      putAs(student,"/attempts/"+attempt+"/answers",answer(mcq,i==1?(correct(mcq)+1)%4:correct(mcq),"",0,db.id())).andExpect(status().isOk());
      putAs(student,"/attempts/"+attempt+"/answers",answer(code,null,sources.get(i),0,db.id())).andExpect(status().isOk());
      postAs(student,"/attempts/"+attempt+"/submit",Map.of()).andExpect(status().isOk());
    }
    String failedJob=(String)db.one("SELECT final_job_id FROM exam_answers WHERE attempt_id=? AND question_id=?",attempts.get(2),code).get("final_job_id");
    var providerUnavailable=new java.util.concurrent.atomic.AtomicBoolean(true);
    when(runner.execute(anyString(),anyString(),anyList())).thenAnswer(call->{
      String source=call.getArgument(1);assertEquals(List.of("4\n","731\n"),call.getArgument(2));
      if(source.equals(sources.get(2))&&providerUnavailable.get())throw new java.io.IOException("Mock provider temporarily unavailable");
      String sample=source.equals(sources.get(2))?"0":"8",hidden=source.equals(sources.get(1))?"1462":"0";
      return List.of(new CodeRunner.Execution(3,sample,"","",.01,100),new CodeRunner.Execution(3,hidden,"","",.01,100));
    });
    for(int i=0;i<3;i++)assertTrue(judge.processOnce());
    for(int retry=0;retry<2;retry++){db.exec("UPDATE exam_jobs SET lease_until_ms=0 WHERE id=?",failedJob);assertTrue(judge.processOnce());}
    assertEquals("ERROR",db.one("SELECT status FROM exam_jobs WHERE id=?",failedJob).get("status"));
    assertFalse(body(getAs(teacher,"/tests/"+test+"/dashboard")).path("rankingsFinal").asBoolean());end(test);
    var pending=body(getAs(teacher,"/tests/"+test+"/dashboard").andExpect(status().isOk()));
    assertFalse(pending.path("rankingsFinal").asBoolean());assertEquals(0,pending.path("winners").size());assertEquals(1,pending.path("stats").path("gradingPending").asInt());
    for(var row:pending.path("participants")){
      if(row.path("attemptId").asText().equals(attempts.get(2))){assertEquals(5,row.path("score").asInt());assertTrue(row.path("gradingPending").asBoolean());assertTrue(row.path("rank").isNull());assertEquals("ERROR",row.path("jobs").get(0).path("status").asText());}
      else{assertEquals(10,row.path("score").asInt());assertFalse(row.path("gradingPending").asBoolean());assertEquals(1,row.path("rank").asInt());}
    }
    postAs(teacher,"/tests/"+test+"/release-results",Map.of()).andExpect(status().isConflict());
    for(int i=0;i<students.size();i++)assertTrue(body(getAs(students.get(i),"/attempts/"+attempts.get(i))).path("result").isNull());

    providerUnavailable.set(false);postAs(teacher,"/jobs/"+failedJob+"/retry",Map.of()).andExpect(status().isOk());assertTrue(judge.processOnce());
    var finished=body(getAs(teacher,"/tests/"+test+"/dashboard").andExpect(status().isOk()));
    assertTrue(finished.path("rankingsFinal").asBoolean());assertEquals(0,finished.path("stats").path("gradingPending").asInt());assertEquals(2,finished.path("winners").size());
    var winnerAttempts=new HashSet<String>();for(var winner:finished.path("winners")){winnerAttempts.add(winner.path("attemptId").asText());assertEquals(10,winner.path("score").asInt());}
    assertEquals(Set.of(attempts.get(0),attempts.get(1)),winnerAttempts);
    for(var row:finished.path("participants")){boolean recovered=row.path("attemptId").asText().equals(attempts.get(2));assertEquals(recovered?5:10,row.path("score").asInt());assertEquals(recovered?3:1,row.path("rank").asInt());assertFalse(row.path("gradingPending").asBoolean());}
    postAs(teacher,"/tests/"+test+"/release-results",Map.of()).andExpect(status().isOk());
    for(int i=0;i<students.size();i++)assertEquals(i==2?5:10,body(getAs(students.get(i),"/attempts/"+attempts.get(i))).path("result").path("score").asInt());
  }

  @Test void oneHundredConcurrentStudentsRetainIndependentAnswersAndScores()throws Exception{
    var teacher=account("FACULTY");String test=create(teacher,config(false,100));publish(teacher,test);String q=question(test,"MCQ");int correct=correct(q);
    List<Account> students=new ArrayList<>();for(int i=0;i<100;i++)students.add(account("STUDENT"));
    Map<String,String> attempts=new ConcurrentHashMap<>();long began=System.nanoTime();
    try(var pool=Executors.newFixedThreadPool(100)){
      var joins=new ArrayList<Callable<Void>>();for(var s:students)joins.add(()->{String id=body(postAs(s,"/tests/"+test+"/join",Map.of()).andExpect(status().isOk())).path("id").asText();attempts.put(s.id(),id);return null;});
      for(var f:pool.invokeAll(joins,90,TimeUnit.SECONDS))f.get();
      postAs(account("STUDENT"),"/tests/"+test+"/join",Map.of()).andExpect(status().isConflict());makeLive(test);
      var gate=new CyclicBarrier(100);var runs=new ArrayList<Callable<Void>>();
      for(int i=0;i<students.size();i++){var s=students.get(i);int choice=i%2==0?correct:(correct+1)%4;runs.add(()->{gate.await(30,TimeUnit.SECONDS);assertEquals(attempts.get(s.id()),start(s,test));putAs(s,"/attempts/"+attempts.get(s.id())+"/answers",answer(q,choice,"",0,db.id())).andExpect(status().isOk());return null;});}
      for(var f:pool.invokeAll(runs,90,TimeUnit.SECONDS))f.get();
      var before=body(getAs(teacher,"/tests/"+test+"/dashboard"));assertEquals(100,before.path("stats").path("active").asInt());
      var submitGate=new CyclicBarrier(100);var submits=new ArrayList<Callable<Void>>();for(var s:students)submits.add(()->{submitGate.await(30,TimeUnit.SECONDS);postAs(s,"/attempts/"+attempts.get(s.id())+"/submit",Map.of()).andExpect(status().isOk());return null;});
      for(var f:pool.invokeAll(submits,90,TimeUnit.SECONDS))f.get();
    }
    var after=body(getAs(teacher,"/tests/"+test+"/dashboard"));assertEquals(100,after.path("stats").path("submitted").asInt());
    int full=0,zero=0;for(var p:after.path("participants")){if(p.path("score").asInt()==5)full++;else if(p.path("score").asInt()==0)zero++;}
    assertEquals(50,full);assertEquals(50,zero);assertEquals(100,db.count("SELECT COUNT(*) FROM exam_answers s JOIN exam_attempts a ON a.id=s.attempt_id WHERE a.test_id=?",test));
    System.out.println("ExamGrid local integration rehearsal: 100 students, independent saves and simultaneous submit verified in "+((System.nanoTime()-began)/1000000)+" ms. Not a Render capacity benchmark.");
  }

  @Test void oneHundredConcurrentGuestsRetainTheirRegistrationsAnswersAndScores()throws Exception{
    var teacher=account("FACULTY");String test=create(teacher,config(false,100));publish(teacher,test);
    String code=body(getAs(teacher,"/tests/"+test)).path("test").path("joinCode").asText(),q=question(test,"MCQ");int correct=correct(q),accounts=db.count("SELECT COUNT(*) FROM app_users");
    record Guest(String attempt,Cookie cookie,String name,String email,String roll,int choice){}
    Map<Integer,Guest> guests=new ConcurrentHashMap<>();long began=System.nanoTime();
    try(var pool=Executors.newFixedThreadPool(100)){
      var joinGate=new CyclicBarrier(100);var joins=new ArrayList<Callable<Void>>();
      for(int i=0;i<100;i++){int index=i;joins.add(()->{
        String name="Guest Candidate "+index,email="guest-"+index+"-"+test+"@exam.example.test",roll=String.format(Locale.ROOT,"GUEST-%03d",index);
        joinGate.await(30,TimeUnit.SECONDS);
        var response=guestPost("/join",guestInput(test,code,name,email,roll)).andExpect(status().isOk()).andReturn().getResponse();
        Cookie cookie=response.getCookie("skillnex_exam_"+test);assertNotNull(cookie);
        guests.put(index,new Guest(json.readTree(response.getContentAsString()).path("attemptId").asText(),cookie,name,email,roll,index%2==0?correct:(correct+1)%4));return null;
      });}
      for(var future:pool.invokeAll(joins,120,TimeUnit.SECONDS))future.get();
      assertEquals(100,guests.size());assertEquals(accounts,db.count("SELECT COUNT(*) FROM app_users"));
      guestPost("/join",guestInput(test,code,"Guest Overflow","overflow-"+test+"@exam.example.test","GUEST-OVERFLOW")).andExpect(status().isConflict());
      assertEquals(100,db.count("SELECT COUNT(*) FROM exam_guests WHERE test_id=?",test));
      makeLive(test);var startGate=new CyclicBarrier(100);var saves=new ArrayList<Callable<Void>>();
      for(var guest:guests.values())saves.add(()->{
        startGate.await(30,TimeUnit.SECONDS);
        assertEquals(guest.attempt(),body(guestPost("/tests/"+test+"/start",Map.of(),guest.cookie()).andExpect(status().isOk())).path("id").asText());
        mvc.perform(put("/api/exam-access/attempts/"+guest.attempt()+"/answers").cookie(guest.cookie()).header("Origin","http://localhost:5173").contentType("application/json").content(db.text(answer(q,guest.choice(),"",0,db.id())))).andExpect(status().isOk());return null;
      });
      for(var future:pool.invokeAll(saves,120,TimeUnit.SECONDS))future.get();
      var before=body(getAs(teacher,"/tests/"+test+"/dashboard"));assertEquals(100,before.path("stats").path("active").asInt());
      var submitGate=new CyclicBarrier(100);var submits=new ArrayList<Callable<Void>>();
      for(var guest:guests.values())submits.add(()->{submitGate.await(30,TimeUnit.SECONDS);var submitted=body(guestPost("/attempts/"+guest.attempt()+"/submit",Map.of(),guest.cookie()).andExpect(status().isOk()));assertEquals("SUBMITTED",submitted.path("attempt").path("status").asText());assertTrue(submitted.path("attempt").path("score").isNull());return null;});
      for(var future:pool.invokeAll(submits,120,TimeUnit.SECONDS))future.get();
    }
    var after=body(getAs(teacher,"/tests/"+test+"/dashboard"));assertEquals(100,after.path("stats").path("submitted").asInt());assertEquals(100,after.path("participants").size());
    Map<String,Guest> expected=new HashMap<>();for(var guest:guests.values())expected.put(guest.attempt(),guest);
    int full=0,zero=0;for(var row:after.path("participants")){
      var guest=expected.remove(row.path("attemptId").asText());assertNotNull(guest);assertTrue(row.path("guest").asBoolean());assertTrue(row.path("userId").isNull());
      assertEquals(guest.name(),row.path("name").asText());assertEquals(guest.email(),row.path("email").asText());assertEquals(guest.roll(),row.path("rollNumber").asText());assertEquals("Computer Science",row.path("branch").asText());assertEquals("QA College",row.path("college").asText());
      assertEquals(guest.choice()==correct?5:0,row.path("score").asInt());assertEquals(1,row.path("answered").asInt());if(row.path("score").asInt()==5)full++;else zero++;
    }
    assertTrue(expected.isEmpty());assertEquals(50,full);assertEquals(50,zero);assertEquals(100,db.count("SELECT COUNT(*) FROM exam_answers s JOIN exam_attempts a ON a.id=s.attempt_id WHERE a.test_id=?",test));
    System.out.println("ExamGrid local integration rehearsal: 100 guests, separate registrations, saved answers and simultaneous submissions verified in "+((System.nanoTime()-began)/1000000)+" ms. Not a Render capacity benchmark.");
  }
}
