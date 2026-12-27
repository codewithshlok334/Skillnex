package com.careerx.examgrid;

import com.careerx.repository.Store;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

/** Guest actors are scoped to one exam and never become application login identities. */
@Service
public class ExamIdentity {
  private final Store db;
  public ExamIdentity(Store db){this.db=db;}
  public boolean isGuest(String actor){return actor!=null&&actor.startsWith("guest:");}
  public String guestId(String actor){if(!isGuest(actor))throw forbidden();return actor.substring(6);}
  public Map<String,Object> user(String actor){
    if(!isGuest(actor))return db.one("SELECT id,name,email,role FROM app_users WHERE id=? AND banned=FALSE",actor);
    var rows=db.list("SELECT g.id,g.test_id,g.name,g.email FROM exam_guests g JOIN exam_tests t ON t.id=g.test_id WHERE g.id=? AND g.expires_ms>? AND t.visibility='OPEN'",guestId(actor),System.currentTimeMillis());
    if(rows.isEmpty())throw forbidden();var result=new LinkedHashMap<>(rows.getFirst());result.put("id",actor);result.put("role","GUEST");return result;
  }
  public boolean isOwner(String actor,Map<String,Object> attempt){
    if(!isGuest(actor))return actor!=null&&actor.equals(attempt.get("user_id"));
    if(!guestId(actor).equals(attempt.get("guest_id")))return false;
    return Objects.equals(user(actor).get("test_id"),attempt.get("test_id"));
  }
  public Map<String,Object> ownedAttempt(String actor,String id,boolean lock){
    var rows=db.list("SELECT * FROM exam_attempts WHERE id=?"+(lock?" FOR UPDATE":""),id);
    if(rows.isEmpty()||!isOwner(actor,rows.getFirst()))throw forbidden();return rows.getFirst();
  }
  public List<Map<String,Object>> attempts(String actor,String testId){
    if(isGuest(actor)){if(!Objects.equals(user(actor).get("test_id"),testId))throw forbidden();return db.list("SELECT * FROM exam_attempts WHERE test_id=? AND guest_id=?",testId,guestId(actor));}
    return db.list("SELECT * FROM exam_attempts WHERE test_id=? AND user_id=?",testId,actor);
  }
  private static ResponseStatusException forbidden(){return new ResponseStatusException(HttpStatus.FORBIDDEN,"This exam attempt is not available to you.");}
}
