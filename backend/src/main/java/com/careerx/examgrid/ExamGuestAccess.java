package com.careerx.examgrid;

import com.careerx.repository.Store;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/** Public-link registration creates an exam-only identity, never an application account. */
@Service
public class ExamGuestAccess {
  private static final SecureRandom random=new SecureRandom();
  private final Store db;private final ExamService exams;private final ExamIdentity identity;
  public ExamGuestAccess(Store db,ExamService exams,ExamIdentity identity){this.db=db;this.exams=exams;this.identity=identity;}
  public record GuestSession(String token,String actor,long expiresAt,String attemptId,String testId){}
  private static ResponseStatusException unavailable(){return new ResponseStatusException(HttpStatus.NOT_FOUND,"No available exam was found for that code.");}
  private static ResponseStatusException unauthorized(){return new ResponseStatusException(HttpStatus.UNAUTHORIZED,"Your exam session is unavailable or expired. Open the original exam link.");}
  private static String text(Object value){return value==null?"":String.valueOf(value);}
  private static Map<String,Object> map(Object...values){var result=new LinkedHashMap<String,Object>();for(int i=0;i<values.length;i+=2)result.put((String)values[i],values[i+1]);return result;}
  private static String hash(String token){try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)));}catch(NoSuchAlgorithmException impossible){throw new IllegalStateException(impossible);}}
  public String resolveCode(String supplied,String expectedTestId){
    String code=text(supplied).strip().replaceAll("[\\s-]","").toUpperCase(Locale.ROOT);
    if(!code.matches("[A-Z0-9]{8}"))throw unavailable();
    var rows=db.list("SELECT id FROM exam_tests WHERE join_code=? AND status='PUBLISHED' AND end_ms>?",code,System.currentTimeMillis());
    if(rows.isEmpty())throw unavailable();String id=(String)rows.getFirst().get("id");
    if(expectedTestId!=null&&!expectedTestId.isBlank()&&!id.equals(expectedTestId))throw unavailable();return id;
  }
  public String authenticate(String rawToken,String testId){
    if(rawToken==null||!rawToken.matches("[A-Za-z0-9_-]{43}"))throw unauthorized();
    var rows=db.list("SELECT g.id FROM exam_guests g JOIN exam_tests t ON t.id=g.test_id WHERE g.token_hash=? AND g.test_id=? AND g.expires_ms>? AND t.visibility='OPEN'",hash(rawToken),testId,System.currentTimeMillis());
    if(rows.isEmpty())throw unauthorized();return "guest:"+rows.getFirst().get("id");
  }
  @Transactional public GuestSession join(String testId,String name,String email,String rollNumber,String branch,String college,String existingRawToken){
    var rows=db.list("SELECT status,start_ms,end_ms,lobby_minutes,visibility FROM exam_tests WHERE id=? FOR UPDATE",testId);
    if(rows.isEmpty()||!"PUBLISHED".equals(rows.getFirst().get("status"))||((Number)rows.getFirst().get("end_ms")).longValue()<=System.currentTimeMillis())throw unavailable();
    if(!"OPEN".equals(rows.getFirst().get("visibility")))throw new ResponseStatusException(HttpStatus.FORBIDDEN,"This exam requires an invited SkillNex account. Sign in to join.");
    if(existingRawToken!=null){
      String previous=null;try{previous=authenticate(existingRawToken,testId);}catch(ResponseStatusException ignored){}
      if(previous!=null){var attempts=identity.attempts(previous,testId);if(!attempts.isEmpty()){var guest=db.one("SELECT expires_ms FROM exam_guests WHERE id=?",identity.guestId(previous));return new GuestSession(existingRawToken,previous,((Number)guest.get("expires_ms")).longValue(),(String)attempts.getFirst().get("id"),testId);}}
    }
    if(((Number)rows.getFirst().get("lobby_minutes")).intValue()>0&&System.currentTimeMillis()>=((Number)rows.getFirst().get("start_ms")).longValue())throw new ResponseStatusException(HttpStatus.CONFLICT,"The joining window has closed. Only registered participants can continue.");
    String cleanName=text(name).strip(),cleanEmail=text(email).strip().toLowerCase(Locale.ROOT),cleanRoll=text(rollNumber).strip().toUpperCase(Locale.ROOT),cleanBranch=text(branch).strip(),cleanCollege=text(college).strip();
    if(cleanName.isBlank()||cleanName.length()>160||cleanEmail.length()>254||!cleanEmail.matches("[^\\s@]+@[^\\s@]+\\.[^\\s@]+")||cleanRoll.isBlank()||cleanRoll.length()>40||cleanBranch.isBlank()||cleanBranch.length()>120||cleanCollege.length()>160||List.of(cleanName,cleanEmail,cleanRoll,cleanBranch,cleanCollege).stream().anyMatch(value->value.chars().anyMatch(Character::isISOControl)))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Enter your name, email, roll number and branch. Check the length of your details.");
    byte[] bytes=new byte[32];random.nextBytes(bytes);String token=Base64.getUrlEncoder().withoutPadding().encodeToString(bytes),guestId=db.id(),actor="guest:"+guestId;
    long now=System.currentTimeMillis(),expires=((Number)rows.getFirst().get("end_ms")).longValue()+7L*86400000;
    db.exec("INSERT INTO exam_guests(id,test_id,name,email,branch,college,token_hash,expires_ms,created_ms) VALUES(?,?,?,?,?,?,?,?,?)",guestId,testId,cleanName,cleanEmail,cleanBranch,cleanCollege,hash(token),expires,now);
    exams.join(actor,testId,new ExamController.Join(cleanRoll,cleanCollege,cleanBranch));
    String attemptId=(String)identity.attempts(actor,testId).getFirst().get("id");return new GuestSession(token,actor,expires,attemptId,testId);
  }
  public Object metadata(String testId){
    var rows=db.list("SELECT t.*,u.name AS creator_name,(SELECT COUNT(*) FROM exam_questions q WHERE q.test_id=t.id) AS question_count,(SELECT COUNT(*) FROM exam_questions q WHERE q.test_id=t.id AND q.kind='CODE') AS coding_count,(SELECT COALESCE(SUM(q.points),0) FROM exam_questions q WHERE q.test_id=t.id) AS max_score FROM exam_tests t JOIN app_users u ON u.id=t.creator_id WHERE t.id=? AND t.status IN('PUBLISHED','CANCELLED')",testId);
    if(rows.isEmpty())throw unavailable();var t=rows.getFirst();long now=System.currentTimeMillis();
    String phase="CANCELLED".equals(t.get("status"))?"CANCELLED":now<((Number)t.get("start_ms")).longValue()?"UPCOMING":now<((Number)t.get("end_ms")).longValue()?"LIVE":"ENDED";
    var summary=map("id",t.get("id"),"title",t.get("title"),"instructions",t.get("instructions"),"creatorName",t.get("creator_name"),"canManage",false,"startAt",t.get("start_ms"),"endAt",t.get("end_ms"),"lobbyMinutes",t.get("lobby_minutes"),"status",t.get("status"),"phase",phase,"visibility",t.get("visibility"),"maxParticipants",t.get("max_participants"),"browserChecks",t.get("browser_checks"),"questionCount",t.get("question_count"),"codingCount",t.get("coding_count"),"maxScore",t.get("max_score"),"resultsPublished",t.get("results_published"));
    return map("test",summary,"attempt",null,"questions",List.of(),"serverNow",now);
  }
}
