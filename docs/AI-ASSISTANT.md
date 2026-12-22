# SkillNex AI assistant

Open `/app/assistant` or the floating **Ask AI** panel. Existing saved conversations remain available; this upgrade needs no database migration.

## Conversation controls

- **Everyday, Study, Coding and Career** modes adjust the guidance without restricting what users may ask.
- **Auto, Brief and Detailed** response preferences control depth. An explicit request in the message takes priority.
- Messages may contain up to 12,000 characters. A chat holds up to 100 user/assistant exchanges; users can start a new chat afterwards.
- Search the latest 100 conversation titles, rename chats, or delete a selected chat after confirmation. Deletion removes its stored messages too. All endpoints enforce account ownership.
- Retry preserves the original message, options and request identifier to prevent duplicate saved exchanges. Stopping the wait does not guarantee that an already-started provider request stops; retrying the same request retrieves its saved result if it completed.

## Memory and privacy

Each reply receives up to 20 recent complete exchanges, within a 48,000-character history budget. Whole messages are preserved rather than cutting code in half. When earlier exchanges are omitted, the opening user message is included if it fits the remaining budget. This is bounded conversation context, not unlimited memory or an invented summary. Saved history remains readable even when it is outside the model context.

The provider receives actual user/assistant conversation roles. Current preferences, optional profile data and the opening-message anchor remain user-level context. Other chats, interview transcripts, resumes and other users' data are not retrieved automatically. The career profile checkbox is off by default; only course, branch, career goal, skills and projects are included when selected.

The assistant knows curated descriptions and links for SkillNex tools, including CodeLab and AlgoTheatre. These links do not grant it access to private tool records or permission to take actions.

## Replies and providers

Replies support paragraphs, headings, lists, quotes, simple tables, safe HTTP(S)/workspace links and copyable fenced code blocks. Model text is never inserted as raw HTML. External images are not fetched by the renderer. Both website themes are supported.

The existing server-configured provider and model continue to be used. Compatible chat-completions providers and Anthropic Messages receive role-based conversations; only text blocks are read from Anthropic responses. Known Gemini 3 models on Google's compatibility endpoint use low reasoning effort for Coding, Study or Detailed requests, and minimal effort otherwise. Other provider/model combinations retain their existing settings. No new subscription, model switch or provider credential is introduced.

Chat generation allows up to 60 seconds, with a 65-second browser deadline. Requests are not automatically repeated on provider failures. Existing usage limits still apply, and longer context or more detailed requests consume more of the provider's token allowance. This upgrade does not promise unlimited free usage or the same quality as a particular commercial assistant.

The assistant has no live web browsing, file-upload analysis, code execution or autonomous account actions. Suggested tests and expected outputs are not presented as executed results. It can still make mistakes; time-sensitive facts and important decisions need independent verification.

## Validation

Backend tests cover history bounds, complete exchanges, ownership, rename/delete, legacy requests, idempotent retries and provider payloads. Frontend tests cover request cancellation/deadlines, Markdown parsing, code preservation and unsafe-link handling. Browser checks exercise full and compact chat, modes/detail, history controls, retry, mobile layout and theme changes.
