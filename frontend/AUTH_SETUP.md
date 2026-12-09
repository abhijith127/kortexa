# Social sign-in setup

Kortexa uses Supabase Auth for Google, GitHub, Microsoft, and Apple sign-in.

1. Create a Supabase project and enable the desired providers under **Authentication → Sign In / Providers**. Add each provider's client credentials in Supabase; never put provider secrets in frontend environment variables.
2. Under **Authentication → URL Configuration**, set the app's site URL and allow the local and deployed app callback URLs. Add both `http://localhost:5173/auth/callback` and `http://localhost:5174/auth/callback`; Vite uses `5174` when `5173` is already occupied, and the current workspace is open on `5174`.
3. Configure each OAuth provider's redirect/callback URL to the callback URL shown by the Supabase dashboard (usually `https://<project-ref>.supabase.co/auth/v1/callback`).
4. Copy `frontend/.env.example` to `frontend/.env.local` and fill in the Supabase project URL and public anon key.
5. Add `SUPABASE_URL` and `SUPABASE_ANON_KEY` to the Edge API environment. For local Wrangler, use an untracked `edge-api/.dev.vars`; for production, configure both as Worker secrets. They validate access tokens through Supabase Auth; provider client secrets remain in Supabase.
6. Create the Cloudflare D1 database named `kortexa-db` and copy its returned ID into `database_id` in `edge-api/wrangler.toml`. From `edge-api/`, apply `../db/schema.sql` to a new empty database with `pnpm exec wrangler d1 execute kortexa-db --remote --file=../db/schema.sql`. For an existing database created from the older schema without `auth_provider_id`, apply `../db/migrations/20261205_add_auth_provider_id.sql`. If the column exists but its index is non-unique, apply `../db/migrations/20261205_make_auth_provider_id_unique.sql`. Use `--local` instead of `--remote` to initialize Wrangler's local D1 database for development.

The browser stores only the Supabase session using the Supabase client. API requests send its access token over HTTPS; the Edge API validates the token and maps the Supabase user ID to the existing `users` row. The Worker adapts D1's prepared-statement API to the query interface used by the API routes.

The Vite development server proxies `/api/*` to the local Edge API on port `8787`. Start the Edge API and frontend together during local OAuth testing, and add the Vite origin to Supabase's allowed redirect URLs.


## Forge quota migration

For a database created before Forge, apply `edge-api/migrations/0004_kortexa_forge.sql` after the authentication migrations, followed by `edge-api/migrations/0005_forge_catalog.sql`. If 0004 was already applied, apply only 0005. Run `pnpm db:migrate:local` from the workspace root to initialize or upgrade the local database. Use `--remote` when deploying the migration to the target D1 database. A fresh database initialized from `db/schema.sql` already includes the Forge schema.

Forge uses the authenticated user's D1 quota ledger. The rollover bank is capped at 25,000 tokens and Eco usage draws from the daily allowance before spending the bank. Studio project files are saved to browser storage under the signed-in account and can be exported as ZIPs. BYOK keys are held in page memory and sent per request to the Worker, which forwards each key only to its selected provider. Vision BYOK uses Google AI Studio.

## Local App Bridge and mounted folders

Forge mounts one directory through the browser picker in supported browsers. Mounted files stay in memory and must be saved explicitly. The editor writes existing files under the selected directory only, and rejects a save when the disk copy differs from the copy that was mounted. Use **Bundle .ZIP** for new/generated files or in browsers without the picker.

Use `@app open vscode`, `@app open obsidian`, `@app run shortcut "Name"`, or `@app compose address@example.com` for native protocol handoffs. Each exact action needs an Action Gate approval unless already approved in the current session. The browser cannot confirm an external app handled a protocol link.

The optional companion can serve Streamable HTTP MCP at `http://localhost:4317/mcp`. The web client allows `@system status` (tool `status`) and `@system open vscode` or `@system open obsidian` (tool `open_app`, with the exact allowlisted `app` argument). Configure the companion to accept only the intended Kortexa origin, bind it to loopback, and expose `Mcp-Session-Id` through CORS when using sessions. The client sends no Supabase or provider credentials to the companion. Arbitrary shell commands and writes outside a mounted directory are unavailable.
