package com.careerx.examgrid;

import com.careerx.repository.Store;
import com.careerx.security.RateLimit;
import jakarta.servlet.http.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseCookie;
import org.springframework.web.bind.annotation.*;

/** Exam-scoped guest access never grants a SkillNex account or application role. */
@RestController @RequestMapping("/api/exam-access")
public class ExamGuestController {
  private final ExamGuestAccess access; private final ExamService service; private final ExamJudge judge;
  private final ExamIntegrityService integrity; private final Store db; private final RateLimit rate; private final boolean secure;
  public ExamGuestController(ExamGuestAccess access,ExamService service,ExamJudge judge,ExamIntegrityService integrity,Store db,RateLimit rate,@Value("${app.secure-cookie}") boolean secure){this.access=access;this.service=service;this.judge=judge;this.integrity=integrity;this.db=db;this.rate=rate;this.secure=secure;}
  public record Join(@Pattern(regexp="[a-fA-F0-9-]{36}") String testId,@NotBlank @Size(max=32) String code,
    @NotBlank @Size(max=120) String name,@NotBlank @Email @Size(max=254) String email,
    @NotBlank @Size(max=40) String rollNumber,@NotBlank @Size(max=120) String branch,@Size(max=160) String college){}
  public record Checkin(@NotNull @Pattern(regexp="[a-fA-F0-9-]{36}") String eventId,
    @NotNull ExamIntegrityService.Kind kind){}
  @ModelAttribute void headers(HttpServletResponse response){response.setHeader("Cache-Control","no-store");}
  private String cookieName(String testId){return "skillnex_exam_"+testId;}
  private String token(HttpServletRequest request,String testId){if(request.getCookies()!=null)for(Cookie cookie:request.getCookies())if(cookie.getName().equals(cookieName(testId)))return cookie.getValue();return null;}
  private String actor(HttpServletRequest request,String testId){return access.authenticate(token(request,testId),testId);}
  private String attemptTest(String id){return (String)db.one("SELECT test_id FROM exam_attempts WHERE id=?",id).get("test_id");}
  @PostMapping("/join") Object join(@Valid @RequestBody Join input,HttpServletRequest request,HttpServletResponse response){
    // A college lab can share one public IP; this is an abuse limit, not a seat limit.
    rate.check("examgrid-guest-join:"+request.getRemoteAddr(),600,600);
    String testId=access.resolveCode(input.code(),input.testId());
    var guest=access.join(testId,input.name(),input.email(),input.rollNumber(),input.branch(),input.college()==null?"":input.college(),token(request,testId));
    response.addHeader("Set-Cookie",ResponseCookie.from(cookieName(testId),guest.token()).httpOnly(true).secure(secure).sameSite("Lax").path("/api/exam-access").maxAge(Math.max(0,(guest.expiresAt()-System.currentTimeMillis())/1000)).build().toString());
    return Map.of("testId",testId,"attemptId",guest.attemptId());
  }
  @GetMapping("/tests/{id}") Object test(@PathVariable String id,HttpServletRequest request){return token(request,id)==null?access.metadata(id):service.test(actor(request,id),id);}
  @PostMapping("/tests/{id}/start") Object start(@PathVariable String id,HttpServletRequest request){return service.start(actor(request,id),id);}
  @GetMapping("/attempts/{id}") Object attempt(@PathVariable String id,HttpServletRequest request){return service.attempt(actor(request,attemptTest(id)),id);}
  @PutMapping("/attempts/{id}/answers") Object save(@PathVariable String id,@Valid @RequestBody ExamController.Save input,HttpServletRequest request){return service.save(actor(request,attemptTest(id)),id,input);}
  @PostMapping("/attempts/{id}/heartbeat") Object heartbeat(@PathVariable String id,HttpServletRequest request){return service.heartbeat(actor(request,attemptTest(id)),id);}
  @PostMapping("/attempts/{id}/submit") Object submit(@PathVariable String id,HttpServletRequest request){return service.submit(actor(request,attemptTest(id)),id);}
  @PostMapping("/attempts/{id}/run") Object run(@PathVariable String id,@Valid @RequestBody ExamController.Run input,HttpServletRequest request){return judge.run(actor(request,attemptTest(id)),id,input.questionId(),input.language(),input.code(),input.requestKey());}
  @GetMapping("/jobs/{id}") Object job(@PathVariable String id,HttpServletRequest request){String testId=(String)db.one("SELECT a.test_id FROM exam_jobs j JOIN exam_attempts a ON a.id=j.attempt_id WHERE j.id=?",id).get("test_id");return judge.job(actor(request,testId),id);}
  @PostMapping("/attempts/{id}/checkins") Object checkin(@PathVariable String id,@Valid @RequestBody Checkin input,HttpServletRequest request){return integrity.checkin(actor(request,attemptTest(id)),id,input.eventId(),input.kind());}
}
