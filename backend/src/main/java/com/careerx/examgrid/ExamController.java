package com.careerx.examgrid;

import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.security.Principal;
import java.util.*;
import org.springframework.http.MediaType;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController @RequestMapping("/api/exams") @Validated
public class ExamController {
  private final ExamService service;private final ExamJudge judge;private final ExamEvents events;private final com.careerx.security.RateLimit rate;
  public ExamController(ExamService service,ExamJudge judge,ExamEvents events,com.careerx.security.RateLimit rate){this.service=service;this.judge=judge;this.events=events;this.rate=rate;}
  public record JoinCode(@NotBlank @Size(max=32) String code){}
  public record Join(@NotBlank @Size(max=40) String rollNumber,@Size(max=160) String college,@Size(max=120) String course){}
  public record CustomTest(boolean sample,@NotNull @Size(max=8000) String input,@NotNull @Size(max=8000) String expected){}
  public record CustomQuestion(@NotBlank @Size(max=160) String title,@NotBlank @Size(max=12000) String prompt,
    @NotBlank @Size(max=120) String topic,@NotNull @Pattern(regexp="Easy|Medium|Hard") String difficulty,
    @Size(max=8000) String passage,@Size(max=4) List<@NotBlank @Size(max=2000) String> options,
    @Min(0) @Max(3) Integer correctIndex,@Size(max=8000) String explanation,
    @Size(max=4000) String input,@Size(max=4000) String output,
    @Size(max=40) List<@NotBlank @Size(max=500) String> constraints,
    @Size(max=20) List<@NotNull @Valid CustomTest> tests,@Pattern(regexp="TOKENS") String checker,
    @Size(max=3) Map<@Pattern(regexp="java|cpp|python") String,@NotBlank @Size(max=12000) String> starters){}
  public record Question(@NotNull @Pattern(regexp="MCQ|CODE") String kind,@Min(1) Integer bankId,
    @Min(1) @Max(100) int points,@Valid CustomQuestion custom){
    public Question(String kind,int bankId,int points){this(kind,Integer.valueOf(bankId),points,null);}
  }
  public record Create(@NotBlank @Size(max=160) String title,@NotNull @Size(max=5000) String instructions,
    @Min(1) long startAt,@Min(1) long endAt,@NotNull @Pattern(regexp="OPEN|INVITE") String visibility,
    @Min(1) @Max(100) int maxParticipants,@NotNull @Size(max=100) List<@Email @Size(max=254) String> inviteEmails,
    @NotEmpty @Size(max=110) List<@NotNull @Valid Question> questions,boolean browserChecks,
    @NotNull @Pattern(regexp="[a-fA-F0-9-]{36}") String requestKey,@Min(0) @Max(15) int lobbyMinutes){
    public Create(String title,String instructions,long startAt,long endAt,String visibility,int maxParticipants,
      List<String> inviteEmails,List<Question> questions,boolean browserChecks,String requestKey){
      this(title,instructions,startAt,endAt,visibility,maxParticipants,inviteEmails,questions,browserChecks,requestKey,0);
    }
  }
  public record Save(@NotNull @Pattern(regexp="[a-fA-F0-9-]{36}") String questionId,
    @Min(0) @Max(3) Integer choiceIndex,@NotNull @Pattern(regexp="java|cpp|python") String language,
    @NotNull @Size(max=40000) String code,boolean marked,@Min(0) int revision,
    @NotNull @Pattern(regexp="[a-fA-F0-9-]{36}") String requestKey){}
  public record Run(@NotNull @Pattern(regexp="[a-fA-F0-9-]{36}") String questionId,
    @NotNull @Pattern(regexp="java|cpp|python") String language,@NotBlank @Size(max=40000) String code,
    @NotNull @Pattern(regexp="[a-fA-F0-9-]{36}") String requestKey){}
  @ModelAttribute void headers(HttpServletResponse response){response.setHeader("Cache-Control","no-store");}
  @GetMapping({"","/"}) Object catalog(Principal p){return service.catalog(p.getName());}
  @PostMapping("/join-code") Object joinCode(Principal p,@Valid @RequestBody JoinCode input){rate.check("examgrid-code:"+p.getName(),30,600);return service.joinCode(p.getName(),input.code());}
  @GetMapping("/bank") Object bank(Principal p,@RequestParam(defaultValue="MCQ") @Pattern(regexp="MCQ|CODE") String kind,
    @RequestParam(defaultValue="") @Size(max=120) String search,@RequestParam(defaultValue="0") @Min(0) @Max(1000) int page){return service.bank(p.getName(),kind,search,page);}
  @PostMapping("/tests") Object create(Principal p,@Valid @RequestBody Create input){return service.create(p.getName(),input);}
  @PutMapping("/tests/{id}") Object edit(Principal p,@PathVariable String id,@Valid @RequestBody Create input){return service.edit(p.getName(),id,input);}
  @PostMapping("/tests/{id}/publish") Object publish(Principal p,@PathVariable String id){return service.publish(p.getName(),id);}
  @PostMapping("/tests/{id}/cancel") Object cancel(Principal p,@PathVariable String id){return service.cancel(p.getName(),id);}
  @PostMapping("/tests/{id}/release-results") Object release(Principal p,@PathVariable String id){return service.release(p.getName(),id);}
  @GetMapping("/tests/{id}") Object test(Principal p,@PathVariable String id){return service.test(p.getName(),id);}
  @PostMapping("/tests/{id}/join") Object join(Principal p,@PathVariable String id,@Valid @RequestBody(required=false) Join input){return service.join(p.getName(),id,input);}
  @PostMapping("/tests/{id}/start") Object start(Principal p,@PathVariable String id){return service.start(p.getName(),id);}
  @GetMapping("/attempts/{id}") Object attempt(Principal p,@PathVariable String id){return service.attempt(p.getName(),id);}
  @PutMapping("/attempts/{id}/answers") Object save(Principal p,@PathVariable String id,@Valid @RequestBody Save input){return service.save(p.getName(),id,input);}
  @PostMapping("/attempts/{id}/heartbeat") Object heartbeat(Principal p,@PathVariable String id){return service.heartbeat(p.getName(),id);}
  @PostMapping("/attempts/{id}/submit") Object submit(Principal p,@PathVariable String id){return service.submit(p.getName(),id);}
  @PostMapping("/attempts/{id}/run") Object run(Principal p,@PathVariable String id,@Valid @RequestBody Run input){return judge.run(p.getName(),id,input.questionId(),input.language(),input.code(),input.requestKey());}
  @GetMapping("/jobs/{id}") Object job(Principal p,@PathVariable String id){return judge.job(p.getName(),id);}
  @PostMapping("/jobs/{id}/retry") Object retry(Principal p,@PathVariable String id){return judge.retry(p.getName(),id);}
  @GetMapping("/tests/{id}/dashboard") Object dashboard(Principal p,@PathVariable String id){return service.dashboard(p.getName(),id);}
  @GetMapping(value="/tests/{id}/events",produces=MediaType.TEXT_EVENT_STREAM_VALUE)
  SseEmitter stream(Principal p,@PathVariable String id){service.assertManage(p.getName(),id);return events.subscribe(p.getName(),id);}
}
