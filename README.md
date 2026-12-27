# SkillNex

**Running on another computer?** Start with [NEW-SYSTEM-SETUP.md](NEW-SYSTEM-SETUP.md) for prerequisites, Gemini configuration, CodeLab setup and first launch.

**One website, one public link:** [SkillNex](https://skillnex-40n9.onrender.com) serves the frontend and backend together on Render, with persistent data in Neon. [FREE-DEPLOYMENT.md](docs/FREE-DEPLOYMENT.md) explains deployment and provider setup. No Vercel account is needed. AI, code execution and email depend on their configured services.

**Updating your existing project?** Read [UPDATE_AND_CHECK.md](UPDATE_AND_CHECK.md) first to retain your database and private Gemini settings.

**VS Code quick start:** [START_HERE_VSCODE.md](START_HERE_VSCODE.md). Open `SkillNex.code-workspace` for the included run tasks.

**AI assistant:** `/app/assistant` provides private saved conversations, longer follow-up context, Everyday/Study/Coding/Career modes, adjustable answer detail, Hindi/Hinglish support and opt-in career profile context. Search, rename or delete chats, copy individual code blocks, and follow safe links to SkillNex tools. [Assistant capabilities and limits](docs/AI-ASSISTANT.md) explains conversation memory and provider setup. Live replies require a configured AI provider. Copy `backend/config/ai.properties.example` to `backend/config/ai.properties`, fill in the provider details, and restart the backend. Keep the key file private.

**Career roadmap:** `/app/roadmap` provides a connected milestone map, a compact list for mobile, actionable learning steps and saved progress. Use **Download PDF** to take the complete plan with you. Exports are private to the roadmap owner.

**Aptitude Arena:** `/app/aptitude` offers 500 quantitative, reasoning and verbal MCQs, untimed practice, configurable timed mocks and answer explanations. [Aptitude and achievements](docs/APTITUDE-AND-ACHIEVEMENTS.md) documents the question sources, profile stickers, CodeLab-only SkillCoins and streaks, and password rules for new signups. Existing account passwords and saved progress are retained.

**ExamGrid:** `/app/examgrid` adds scheduled MCQ and Java/C++/Python tests using selected bank questions or the creator's own MCQs and coding problems, with difficulty-based suggested marks, saved answers, and a live dashboard showing participant details, scores, ranks, and final winners. Custom questions support private answer keys, sample/hidden test cases, and optional starters; published tests are immutable. Public links and eight-character codes let students register for open tests with their name, email, roll number, and branch without creating an account; returning guest access stays in the original browser. Invited tests require a matching signed-in SkillNex account. Approved faculty/admins can invite students, retry coding checks, and release results after the common deadline. Optional browser checks report limited activity; camera/microphone previews stay local and are not recordings or secure proctoring. Tests admit up to **100 participants**; this limit is not a verified 100-student capacity guarantee for free hosting. [ExamGrid](docs/EXAMGRID.md) explains authoring limits, permissions, guest sessions, durable grading, question-source limitations, and verification before a real exam. No paid resources are activated automatically.

**ExamGrid joining countdown:** Creators can keep a scheduled start or choose a **10- or 15-minute joining period** beginning when they first publish. New registration closes when that countdown ends; students who already joined can resume with the remaining exam time. The waiting period is separate from exam time, and the exam starts even with one student—the participant limit is a maximum, not a minimum. Refreshing or publishing again does not restart the countdown. Existing fixed schedules still accept late registration until their exam deadline.

**ExamGrid entry and sharing:** Joining appears first, with a clear **Create test** button above it for the existing creator workflow. Approved faculty/admin accounts can create; other accounts see an access explanation. Every test keeps one fixed invitation link and one unique code for all participants, including after draft edits, publication, and repeated sharing.

**Animated account pages:** Login and signup use a navy/teal feature panel with eight automatically animated feature cards, light/dark appearance and reduced-motion support. On small screens the form comes first. Password visibility can be toggled, while existing account passwords, signup/reset validation, recovery availability and the configured Google sign-in flow are retained.

**Overview workspace banner:** The responsive welcome banner includes the SkillNex logo, a colourful illustrated practice week and working shortcuts to Mock Interviews. Existing account scores and progress remain below the banner; the illustration is not presented as personal activity data.

**AI assistant workspace:** A branded introduction sits above a wider chat area and a compact, collapsible conversation history. On phones history starts closed. Blank chats use normal page scrolling; long conversations keep a slim message scrollbar. Search, rename, delete, reply preferences and profile-sharing controls remain available, and collapsing history preserves the current draft.

**AlgoTheatre:** `/app/algotheatre` is a separate animated algorithm workspace. Explore sorting, searching, trees, graphs, dynamic programming, backtracking, array patterns and data structures with pause, forward/backward steps, speed controls and Python/Java/C++ reference code. [AlgoTheatre](docs/ALGOTHEATRE.md) explains the catalog and visual conventions. It runs in the browser without an AI or code-runner connection.

### Craft Your Resume. Crack Your Interview

**Feature banners:** Fifteen feature landing pages use matching SkillNex-branded artwork. Thirteen now use the supplied `SkillNex_All_Banners_HD.zip` images at their original 2956 × 988 resolution, including Overview, AI Assistant, CodeLab, AlgoTheatre, Aptitude Arena, ExamGrid, career tools and About Creator. Profile and Admin keep their existing artwork. Posters retain their full image in both appearance modes; Overview and AI Assistant switch to readable live text and controls on smaller screens. Coding rooms, active tests, interview rooms, peer calls and ongoing AI chats keep their working space. Banners are excluded from print and document exports.

A full-stack career and campus platform with a React / TypeScript frontend, a Spring Boot API, PostgreSQL migrations, real document processing, provider-independent AI services, and a populated local demo.

## Run locally in two terminals

Prerequisites: **Java 21**, **Maven 3.9+**, and **Node.js 22.12+ or 24**.

Terminal 1:

```sh
cd backend
mvn spring-boot:run -Dspring-boot.run.profiles=demo
```

Terminal 2:

```sh
cd frontend
npm ci
npm run dev
```

Open **http://127.0.0.1:5173**. Choose **Explore the live demo**, or open **http://127.0.0.1:5173/demo**.

The explicit `demo` profile uses a persistent H2 database in PostgreSQL compatibility mode at `backend/data/careerx-demo`. It does not require Docker. Production uses PostgreSQL; the same integration suite has been run against both engines. Demo profile credentials must never be used for a public deployment.

PowerShell users can also run `./scripts/dev.ps1 -Demo` after installing the prerequisites.

## Demo accounts

Interviews also support **guided practice without an AI connection**. Choose **Start guided practice** in the interview room for curated questions matched to the role, interview type, and difficulty. Answers persist across reloads. Complete the session and open the practice review to see the transcript and a self-review checklist. This mode is explicitly labeled and does not produce AI scores. Adaptive AI interviews still require a configured provider.

All use **CareerX-demo-2026!**.

| Role           | Email                |
| -------------- | -------------------- |
| Student        | student@careerx.demo |
| Faculty        | faculty@careerx.demo |
| Admin          | admin@careerx.demo   |
| Second student | priya@careerx.demo   |

The login page offers one-click student, faculty, and admin demo access only when demo mode is enabled. Seed data includes questions, human answers, faculty verification, resume analysis, a completed interview report, an upcoming interview, notifications, badges, and a roadmap. All precomputed AI results are labeled as samples. New AI requests **never return fabricated fallback results**.

## Run with PostgreSQL using Docker Compose

```sh
cp .env.example .env
# Edit .env: choose strong DATABASE_PASSWORD and JWT_SECRET values.
# For a local populated demo set DEMO_MODE=true and SECURE_COOKIE=false.
docker compose up --build -d
```

Open **http://localhost:8088**. Keep `APP_ORIGIN` exactly equal to the browser origin, including the port. Compose exposes only the web service on loopback. The API and database remain inside the Compose network. Data persists in the `postgres-data` volume.

The Compose configuration does not select the H2 demo profile: `DEMO_MODE=true` seeds **PostgreSQL**. For a clean deployment set `DEMO_MODE=false` before the first start.

Without Docker, export the database variables in your shell and run the backend without a profile:

```sh
export DATABASE_URL=jdbc:postgresql://localhost:5432/careerx
export DATABASE_USER=careerx
export DATABASE_PASSWORD=your-database-password
export JWT_SECRET=your-random-secret-with-at-least-32-characters
export APP_ORIGIN=http://127.0.0.1:5173
export SECURE_COOKIE=false
cd backend && mvn spring-boot:run
```

Spring Boot does not automatically read the root `.env` file outside Compose. Export the variables explicitly or configure them in your IDE. In PowerShell use `$env:NAME='value'`.

## What works

- Email/password signup, login, logout, expiring signed JWT cookies, single-use reset tokens, SMTP reset delivery, and configurable Google OIDC.
- New signup/reset passwords require 9+ characters, a capital letter, a number and a symbol; the form shows a compact checklist and validation popup. Existing login passwords and account data remain unchanged. Google sign-in setup is currently deferred.
- Separate **Aptitude Arena** with 500 single-answer MCQs: quantitative aptitude, logical reasoning and verbal ability, searchable by topic, level, source and solved status. Includes 480 original exercises and 20 verified GATE paraphrases with official sources.
- Untimed practice with instant **Check my answer** feedback, explanations and solved stars; configurable mock tests with one overall timer, saved answers and question-by-question analysis after submission/expiry.
- Aptitude progress charts, weak-topic feedback, recent mock scores and five permanent profile stickers. Earned stickers appear in colour, locked stickers in grayscale, with a 5.5-second celebration on unlock.
- **CodeLab** with 100 DSA problems, 300 Java/C++/Python reference solutions and 661 test cases. Original questions 1–50 are unchanged; questions 51–100 add 15 Easy, 25 Medium and 10 Hard classics with official reference links. Each question has two examples and a variable number of hidden cases. Run/Submit and saved drafts are included; [CodeLab details](docs/CODELAB.md) explain the input/output adapters and flexible answer checkers. Each unique first fully accepted Submit earns one SkillCoin; sample runs and repeat solves do not. Profile totals, daily streaks, activity calendar and shared badges update from accepted submissions.
- Student/faculty/admin access controls; ownership checks for private resumes, interviews, and roadmaps.
- PDF and DOCX parsing with file and page limits; extracted-text review.
- Structured AI analysis and grounded wording improvements.
- Free resume builder with live preview, six styles, section reordering by drag or accessible move buttons, local draft recovery, saved versions, PDF and DOCX export.
- Adaptive interview context, saved text answers, browser voice recognition/read-aloud where supported, timer, completion, and retryable report generation.
- Scheduling, rescheduling, cancellation, dashboard reminders, and downloadable calendar events with a 15-minute alarm.
- Questions, answers, comments, voting, bookmarks, reports, preserved original questions, AI explanations, and faculty verification.
- Transactional reputation and badges; repeat voting and self-voting protections. Reports affect reputation only after an administrator removes the reported content.
- Embedding-based cosine similarity search when configured, with explicit related-keyword fallback when unavailable.
- Personalized roadmap generation, self-reported milestone progress, and recommendations using actual profile/resume/interview/community data.
- Profile editing, validated profile photo upload, public-profile opt-in, notifications, admin analytics, user bans, faculty approval, category management, and report moderation.
- One persistent light/dark switch across the homepage, login and every workspace tool, including AlgoTheatre; dark is the default. Responsive drawer navigation, reduced-motion support, loading states, empty states, and recoverable errors.
- **About Creator** on the homepage and in the signed-in sidebar, with Shlok Maurya's supplied circular portrait and LinkedIn profile.
- Compact CodeLab activity calendar with month separators; original first-accepted dates, unique SkillCoins and existing progress are retained.

## Connect an AI provider

All credentials and prompts stay on the backend. Set:

```dotenv
AI_PROVIDER=compatible
AI_BASE_URL=https://your-provider.example/v1
AI_API_KEY=your-private-server-key
AI_MODEL=your-provider-model-id
AI_EMBEDDING_MODEL=your-provider-embedding-model-id
```

`compatible` implements the OpenAI-compatible chat-completions and embeddings HTTP protocol. It can target providers exposing that protocol, including a locally hosted compatible service. For a local service without authentication, use a non-secret sentinel key such as `local`.

For Anthropic:

```dotenv
AI_PROVIDER=anthropic
AI_BASE_URL=https://api.anthropic.com/v1
AI_API_KEY=your-private-server-key
AI_MODEL=your-anthropic-model-id
AI_EMBEDDING_MODEL=
```

The Anthropic adapter uses the Messages API. Its embedding capability is disabled; community search falls back to expanded keywords. Add a new implementation of `AIService` for another protocol.

AI requests use a 10-second connection timeout, a 45-second response timeout, and one bounded retry for transient failures. Structured outputs are validated before persistence. A database-backed rate limiter allows 15 generation requests per account per hour. The API returns HTTP 503 with **“AI service is temporarily unavailable. Please try again.”** when no provider is configured or a provider fails.

Prompt instructions prohibit fabricated qualifications or numerical achievements. They do not mathematically guarantee factual output. The UI requires the user to review wording before applying or saving them. ATS scores are estimates, never selection guarantees.

Embedding search indexes questions when an AI explanation is generated. Existing questions can be indexed by refreshing their explanation. Search ranks up to the latest 2,000 indexed questions with matching model IDs. See the architecture document for this scale limit and how to upgrade to pgvector.

## Google sign-in and email

Set `GOOGLE_ENABLED=true`, `GOOGLE_CLIENT_ID`, and `GOOGLE_CLIENT_SECRET`. Register this redirect URI in the Google OAuth client:

```
https://your-domain.example/login/oauth2/code/google
```

For Vite development register `http://127.0.0.1:5173/login/oauth2/code/google`. The Vite and Nginx proxies preserve the browser-facing host. Password accounts are not silently linked to a Google identity with the same email; use the existing password to avoid implicit account takeover.

Configure the SMTP values from `.env.example`. Reset requests return the same message whether the account exists. The local demo exposes an explicitly labeled reset link for convenient testing; production never exposes reset tokens in API responses.

## Tests and builds

```sh
cd frontend
npm test
npm run build
cd ../backend
mvn verify
```

To run the backend suite against an isolated PostgreSQL database:

```sh
mvn test -Dspring.datasource.url=jdbc:postgresql://localhost:5432/careerx_test -Dspring.datasource.username=careerx -Dspring.datasource.password=your-test-password
```

**Use a disposable test database.** Integration tests insert test accounts and clear rate-limit buckets. AI fixtures live only in test sources. Provider contract tests use a local HTTP fixture server and exercise the real HTTP adapter and output validation.

See [verification notes](docs/VERIFICATION.md) for the exact checks and remaining external verification.

## Source layout

```
frontend/src/
  api/           typed fetch client and downloads
  components/    shared product components and shadcn-style Radix UI primitives
  hooks/         session and server configuration
  layouts/       persistent workspace shell
  pages/         dashboard, auth, resume, interview, community, roadmap, CodeLab, Aptitude, admin
  types/         API-facing TypeScript models
  utils/         timezone and presentation helpers
backend/src/main/java/com/careerx/
  aptitude/      question bank, practice grading, timed mocks and progress
  achievements/  shared CodeLab/Aptitude badge awards and historical backfill
  codelab/       coding questions, isolated runner integration, coins and streaks
  ai/            provider abstraction, orchestration, domain AI services
  config/        security configuration, Google registration, explicit demo seed
  controller/    REST endpoints and validated request DTO consumption
  dto/           validation-constrained input records
  repository/    parameterized JDBC access
  security/      JWT cookies, Origin validation, rate limiting
  service/       document, interview, community, reminder workflows
  exception/     safe API error responses
backend/src/main/resources/
  aptitude/      versioned 500-question MCQ source bank
  db/migration/  versioned PostgreSQL-compatible schema and indexes
  prompts/       backend prompt templates
```

The persistence layer intentionally uses Spring JDBC and explicit schema relationships rather than JPA entity serialization. API responses select permitted fields; password hashes and reset tokens are never returned.

## More documentation

Peer Practice is available below Career roadmap. Create a private room, share its
invite with one partner, and start a two-person interview. Cameras are optional;
the account photo or initials appear when video is off. A microphone selector,
live input meter, sound-unlock button and bounded automatic reconnection help
diagnose and recover interrupted calls. Cross-network media uses the configured
TURN relay; no provider credentials are committed to the repository.

After the interview ends, both participants can see a shared report with individual
practice points, strengths, supported mistakes, corrections and next steps.
Optional speech transcription requires each participant's consent and the configured
Gemini transcription provider. Written notes stay private unless explicitly shared
for the review; existing notes remain private. Analysis uses saved shared text, with
unscored areas when evidence is insufficient. It does not assess video or vocal
quality. See [Peer Practice setup and review details](docs/PEER-PRACTICE.md).

Career roadmap now includes 26 suggested goals, searchable by category. A custom
goal is still supported.

- [API reference](docs/API.md)
- [Aptitude Arena, stickers, coins and password rules](docs/APTITUDE-AND-ACHIEVEMENTS.md)
- [Architecture and data model](docs/ARCHITECTURE.md)
- [Peer Practice calls and two-person reports](docs/PEER-PRACTICE.md)
- [Production deployment](docs/DEPLOYMENT.md)
- [Verification and known boundaries](docs/VERIFICATION.md)

Use the verification record for dated checks and remaining provider-dependent limitations. Google OAuth and SMTP delivery still require their own configuration.
