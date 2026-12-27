package com.careerx.examgrid;

import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.security.Principal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/exams/attempts")
public class ExamIntegrityController {
  private final ExamIntegrityService service;

  public ExamIntegrityController(ExamIntegrityService service) {
    this.service = service;
  }

  public record Checkin(
    @NotNull @Pattern(regexp="[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}") String eventId,
    @NotNull ExamIntegrityService.Kind kind) {}

  @PostMapping("/{id}/checkins")
  public Object checkin(Principal principal, @PathVariable String id, @Valid @RequestBody Checkin input,
      HttpServletResponse response) {
    response.setHeader("Cache-Control", "no-store");
    return service.checkin(principal.getName(), id, input.eventId(), input.kind());
  }
}
