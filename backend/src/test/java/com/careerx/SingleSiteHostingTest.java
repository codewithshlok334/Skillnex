package com.careerx;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.careerx.controller.FrontendController;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.FilteredClassLoader;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest(properties = {
  "spring.config.import=",
  "spring.datasource.url=jdbc:h2:mem:single-site-hosting;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH;NON_KEYWORDS=VALUE;DB_CLOSE_DELAY=-1",
  "spring.datasource.username=sa", "spring.datasource.password=", "app.examgrid.worker-enabled=false"
})
@AutoConfigureMockMvc(print = org.springframework.boot.test.autoconfigure.web.servlet.MockMvcPrint.NONE)
@ActiveProfiles("test")
class SingleSiteHostingTest {
  @Autowired MockMvc mvc;

  @DynamicPropertySource
  static void frontendPublicResources(DynamicPropertyRegistry registry) {
    // Serve the real worklet in source-checkout tests; do not shadow the packaged
    // asset with a test fixture that could hide a broken production file.
    var publicDirectory = Path.of(System.getProperty("basedir", "."), "..", "frontend", "public")
      .toAbsolutePath().normalize().toUri();
    registry.add("spring.web.resources.static-locations", () -> publicDirectory + ",classpath:/static/");
  }

  @Test
  void directNavigationAndRefreshServeTheShellWithoutAuthentication() throws Exception {
    for (String route : new String[] {"/", "/login", "/signup", "/forgot-password", "/reset-password",
        "/demo", "/app", "/app/resumes", "/app/codelab/42", "/app/interviews/session-123", "/app/admin"}) {
      mvc.perform(get(route).accept(MediaType.TEXT_HTML))
        .andExpect(status().isOk())
        .andExpect(content().contentTypeCompatibleWith(MediaType.TEXT_HTML))
        .andExpect(content().string(containsString("SPA_TEST_SHELL")))
        .andExpect(header().string("Cache-Control", containsString("no-store")));
    }
    mvc.perform(head("/app/codelab/42")).andExpect(status().isOk());
  }

  @Test
  void javascriptAndMissingAssetsNeverReceiveTheHtmlShell() throws Exception {
    mvc.perform(get("/assets/hosting-test.js"))
      .andExpect(status().isOk())
      .andExpect(content().string(containsString("window.skillnexHostingTest")))
      .andExpect(content().string(not(containsString("SPA_TEST_SHELL"))));
    mvc.perform(get("/assets/missing.js"))
      .andExpect(status().isNotFound())
      .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
      .andExpect(jsonPath("$.message").value("Not found."));
  }

  @Test
  void microphoneWorkletIsPublicJavascriptAndNeverReceivesTheHtmlShell() throws Exception {
    mvc.perform(get("/audio/pcm-capture.js"))
      .andExpect(status().isOk())
      .andExpect(content().contentTypeCompatibleWith(MediaType.valueOf("text/javascript")))
      .andExpect(content().string(containsString("registerProcessor('skillnex-pcm-capture'")))
      .andExpect(content().string(not(containsString("SPA_TEST_SHELL"))))
      .andExpect(header().string("X-Content-Type-Options", "nosniff"));
    mvc.perform(head("/audio/pcm-capture.js"))
      .andExpect(status().isOk())
      .andExpect(content().contentTypeCompatibleWith(MediaType.valueOf("text/javascript")));
    mvc.perform(get("/audio/missing-worklet.js"))
      .andExpect(status().isNotFound())
      .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
      .andExpect(jsonPath("$.message").value("Not found."));
    mvc.perform(post("/audio/pcm-capture.js").header("Origin", "http://localhost:5173"))
      .andExpect(status().isUnauthorized());
  }

  @Test
  void featureBannersArePublicPngFilesIncludingCacheVersionedReads() throws Exception {
    var publicDirectory = Path.of(System.getProperty("basedir", "."), "..", "frontend", "public")
      .toAbsolutePath().normalize();
    for (String feature : new String[] {"overview", "ai-assistant", "mock-interviews", "codelab",
        "algotheatre", "aptitude-arena", "examgrid", "peer-practice", "resume-analyzer",
        "resume-builder", "career-roadmap", "community", "about-creator"}) {
      String route = "/banners/" + feature + ".png";
      byte[] expected = Files.readAllBytes(publicDirectory.resolve("banners/" + feature + ".png"));
      for (String suffix : new String[] {"", "?v=all-banners-hd-v1"}) {
        mvc.perform(get(route + suffix))
          .andExpect(status().isOk())
          .andExpect(content().contentTypeCompatibleWith(MediaType.IMAGE_PNG))
          .andExpect(content().bytes(expected))
          .andExpect(header().string("X-Content-Type-Options", "nosniff"));
        mvc.perform(head(route + suffix))
          .andExpect(status().isOk())
          .andExpect(content().contentTypeCompatibleWith(MediaType.IMAGE_PNG))
          .andExpect(header().string("Content-Length", String.valueOf(expected.length)))
          .andExpect(content().bytes(new byte[0]));
      }
    }
    mvc.perform(get("/banners/missing-banner.png?v=all-banners-hd-v1"))
      .andExpect(status().isNotFound())
      .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
      .andExpect(jsonPath("$.message").value("Not found."));
  }

  @Test
  void publicBannerReadsDoNotAuthorizeWritesOrProtectedApiRequests() throws Exception {
    mvc.perform(post("/banners/overview.png?v=all-banners-hd-v1")
        .header("Origin", "http://localhost:5173"))
      .andExpect(status().isUnauthorized())
      .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON));
    mvc.perform(put("/banners/overview.png").header("Origin", "http://localhost:5173"))
      .andExpect(status().isUnauthorized());
    mvc.perform(delete("/banners/overview.png").header("Origin", "http://localhost:5173"))
      .andExpect(status().isUnauthorized());
    mvc.perform(get("/api/resumes")).andExpect(status().isUnauthorized());
    mvc.perform(head("/api/resumes")).andExpect(status().isUnauthorized());
  }

  @Test
  void frontendHeadersPermitOnlyTheNeededVoiceAndAssetOrigins() throws Exception {
    mvc.perform(get("/login"))
      .andExpect(header().string("Content-Security-Policy", allOf(
        containsString("script-src 'self'"), containsString("media-src 'self' blob:"),
        containsString("connect-src 'self' wss://generativelanguage.googleapis.com"),
        containsString("frame-ancestors 'none'"))))
      .andExpect(header().string("Permissions-Policy", "camera=(self), microphone=(self), geolocation=()"))
      .andExpect(header().string("X-Content-Type-Options", "nosniff"));
  }

  @Test
  void apiAuthenticationAdminAuthorizationAndMissingRoutesStaySeparate() throws Exception {
    mvc.perform(get("/api/config")).andExpect(status().isOk())
      .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON));
    mvc.perform(get("/api/resumes")).andExpect(status().isUnauthorized())
      .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON));
    mvc.perform(get("/api/admin/users").with(user("student").roles("STUDENT")))
      .andExpect(status().isForbidden());
    mvc.perform(get("/api/missing-route").with(user("student").roles("STUDENT")))
      .andExpect(status().isNotFound()).andExpect(jsonPath("$.message").value("Not found."));
    mvc.perform(get("/not-a-frontend-route").with(user("student").roles("STUDENT")))
      .andExpect(status().isNotFound());
    mvc.perform(post("/app/resumes").header("Origin", "http://localhost:5173"))
      .andExpect(status().isUnauthorized());
  }

  @Test
  void oauthPathsAreNotCapturedByTheLoginPage() throws Exception {
    // OAuth is disabled in the test profile, so these are real 404s instead of HTML.
    for (String route : new String[] {"/oauth2/authorization/google", "/login/oauth2/code/google"}) {
      mvc.perform(get(route)).andExpect(status().isNotFound())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
        .andExpect(jsonPath("$.message").value("Not found."));
    }
  }

  @Test
  void noFrontendControllerIsRegisteredWithoutTheBundledIndex() {
    new ApplicationContextRunner().withUserConfiguration(FrontendController.class)
      .withClassLoader(new FilteredClassLoader(new ClassPathResource("static/index.html")))
      .run(context -> assertThat(context).doesNotHaveBean(FrontendController.class));
  }
}
