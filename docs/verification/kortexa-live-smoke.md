# Kortexa local and live smoke checks

## Current verification status

- Edge API and Math OCR health checks pass locally. The OCR service reports `pypdf`, Pillow, pytesseract, and Tesseract ready; local PDF extraction and equation OCR have also been exercised.
- Supabase Auth settings are reachable and report Google and email providers enabled.
- Groq is configured and checked against its model-list endpoint with the `Kortexa-Edge/1.0` user agent. A 403 means that configured credential fails verification; runtime routing rotates to other configured providers in the same request.
- Empty provider pools report `SKIP ... skipped (not yet configured)`. The router and smoke harness read endpoint and binding names from `edge-api/src/config/tokens.ts`, so adding a key does not require route-handler edits. The fallback order starts with Groq, Google AI Studio, Cerebras, SambaNova, GitHub Models, OpenRouter, and Cohere, then other configured providers.
- Compound deterministic/cache/LLM stitching and the `DEF|`, `RULE|`, and `EX|` study-card tags are implemented. Their authenticated UI checks are listed below and should be run with a signed-in browser session.
- Authenticated API and browser-based OAuth/composer checks were not run in the latest command because no `KORTEXA_ACCESS_TOKEN` or interactive browser session was available.

## Start services and run the command-line suite

1. Install OCR prerequisites once on macOS: `brew install tesseract`, then `pnpm --dir math-ocr-service setup`.
2. Start the services using `pnpm start:all`, or in separate terminals run `pnpm dev:ocr`, `pnpm dev:edge`, and `pnpm dev:web`.
3. Wrangler logs, cache, config, and state are kept under the ignored `edge-api/.wrangler/runtime` directory; local D1 state is under `edge-api/.wrangler/state`.
4. Run `pnpm smoke:live`. It checks Edge/OCR health, OCR feature readiness, each endpoint declaration, and every configured provider token against its model-list endpoint. It never prints token values or provider response bodies. Empty provider bindings are skipped; network errors and non-2xx responses for configured tokens fail the suite.

Provider credentials belong in ignored local bindings or deployment secrets, never committed files. Canonical pool bindings are `GROQ_API_KEYS`, `GEMINI_API_KEYS`, `CEREBRAS_API_KEYS`, `SAMBANOVA_API_KEYS`, `GITHUB_MODELS_TOKENS`, `OPENROUTER_API_KEYS`, `COHERE_API_KEYS`, `MISTRAL_API_KEYS`, `HF_API_TOKENS`, `NVIDIA_NIM_API_KEYS`, `REQUESTY_API_KEYS`, and `FREELLM_API_TOKENS`. Each accepts comma- or newline-separated values. Existing singular bindings remain supported as compatibility aliases. The current local file is `edge-api/.dev.vars`.

## Authenticated API checks

1. Sign in to the local app and obtain the current account’s Supabase access token from the authenticated session in browser developer tools. Keep it in a private terminal; do not paste it into chat, commit it, or put it in a command argument.
2. In zsh, enter it without echoing or adding it to shell history: `read -s "KORTEXA_ACCESS_TOKEN?Access token: "; export KORTEXA_ACCESS_TOKEN; printf '\\n'`.
3. For media checks, set `KORTEXA_SMOKE_AUDIO` to a short local audio sample and/or `KORTEXA_SMOKE_MEDIA` to an image or PDF. Run `pnpm smoke:live` again. It checks authenticated chat, Whisper upload when supplied, vision analysis when supplied, and PDF extraction for a PDF sample.
4. Remove the token from the shell after verification (`unset KORTEXA_ACCESS_TOKEN`). A Groq 403 with another configured provider triggers a same-request fallback check through the authenticated chat endpoint.

The command-line suite cannot exercise browser microphone permissions, speech-recognition fallback, “send only on submit,” OAuth redirects, or workspace persistence. Use the browser checklist below for those behaviors.

## Browser verification: Google OAuth PKCE and account isolation

Google is the active OAuth provider. The sign-in screen reads `VITE_ENABLED_OAUTH_PROVIDERS` (comma-separated); it defaults to `google`. GitHub, Microsoft (`azure`), and Apple stay hidden unless they are enabled in Supabase and explicitly added to that setting.

1. Start `pnpm start:all`, open the local Vite URL, and confirm the sign-in UI shows Google only by default. Confirm the Supabase project’s Auth URL configuration includes the local site URL and exact callback URL used by the app (`http://localhost:<vite-port>/auth/callback`). Confirm Google is enabled in Supabase and its OAuth redirect URI points to the Supabase callback. If enabling another provider, add its Supabase provider ID to `VITE_ENABLED_OAUTH_PROVIDERS` and restart Vite.
2. In a private browser profile, sign in with Google account A. Confirm the callback completes without a full-page error, the workspace loads, and a new chat can be sent. Record an account-A-only preference and chat.
3. Switch to account B using the app’s account-switch/sign-out flow. Confirm the session changes and B sees B’s own history/preferences, with no A conversation, modal, attachment, or draft carried over.
4. While signed in as A, submit a prompt and use browser DevTools Network throttling to delay its response. Sign out, sign in as B before it returns, and then release the request. Confirm A’s late result does not appear in B’s chat, history, or saved workspace. Repeat with a delayed history/preferences request if available.
5. Reload as B and confirm the session and B-scoped UI state remain correct. Switch back to A and confirm A’s own history/preferences are still available.

## Browser verification: composer and specialized routing

- **Compound prompt stitching:** Submit `Solve 10+30 and explain DBMS 3NF`. Confirm the arithmetic appears in an `AIM|` block, only the 3NF clause is sent to the cache/LLM route, and both answers appear in the same response. Repeat with `I attended 28/35 classes, also define CGPA`; confirm attendance is calculated locally at 0 LLM tokens and only the uncached CGPA clause reaches the model. Check `plus`, `&`, and `, also` connector variants. Single-intent prompts should keep their existing fast paths.
- **Study pipe cards:** Ask for a novel concept explanation and confirm `DEF|`, `RULE|`, and `EX|` blocks render as Definition, Key Rule / Constraint, and Worked Example cards. Existing `AIM|`, `ALGO|`, `CODE|`, `VIVA|`, and `SLIDE|` rendering should remain intact.

- **Microphone:** Allow microphone permission, record and stop a short utterance, and confirm transcription reaches the composer. Make cloud transcription unavailable or use an unconfigured transcription provider; confirm a clear fallback state appears and the next mic action uses browser speech recognition. Verify there is no silent empty assistant reply.
- **Image submit boundary:** Attach an equation image and a diagram separately. Before pressing Send, confirm DevTools Network shows no `/api/vision/analyze` request. Press Send and confirm that endpoint is called. With cloud vision unavailable, confirm the equation OCR fallback is used for math and an understandable error is shown when a diagram cannot be read locally.
- **PDF submit boundary:** Attach a text PDF and ask a question. Confirm no `/api/pdf/extract` or vision request occurs before Send. On submit, verify the intended extraction/vision request and confirm local `pypdf` text is used when cloud vision is unavailable.
- **Preferences:** Set the default workspace (Student/Personal), glass intensity, reduced motion, history preference, and default virtual alias in Profile Settings. Reload and confirm each value persists. Exercise `kortexa-fast`, `kortexa-coder`, `kortexa-vision`, `kortexa-audio`, and `kortexa-image`; verify a specialized code/image/audio task keeps its specialized route when a different default alias is saved.
- **History privacy:** Disable history, reload, and verify no new chat is written to local history and any cleared history stays cleared for that account.
- **Routing fallback:** With at least two configured provider tokens/providers, temporarily make the first provider return a rate limit or provider error in a local test setup. Submit a basic prompt such as `hello`; verify the router attempts the next healthy provider and the UI returns a normal assistant result. Restore the provider setting after the test. Do not deliberately disrupt production credentials.
- **Viewport layout:** At 1440×900 verify the sidebar pushes the workspace without covering header controls. At 390×844 verify the sidebar opens as a scrim-backed drawer, the top bar wraps into two compact rows, template pills scroll horizontally, and the page itself has no horizontal overflow.
