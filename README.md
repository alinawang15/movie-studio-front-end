# Continuity pilot: Graphon Engine setup

Sets up a Graphon Engine collection for the world-continuity pilot and proves that editors and marketing can't see each other's files. The frontend comes next and will use the same layout and key.

## Permission model

One collection, `studio-poc/continuity`, with `access_control: "enforced"`. Access is split by top-level folder (see [lib/config.mjs](lib/config.mjs)):

| Folder | Who can read | Sealed |
|---|---|---|
| `/` | nobody | no |
| `/shared/` (released canon) | `group:editors`, `group:marketing` | yes |
| `/editorial/` | `group:editors` | yes |
| `/marketing/` | `group:marketing` | yes |

Sealing a folder means no rule deeper inside it can widen access. The app's server sends the reader labels for the signed-in persona. The browser never sends them.

Two things Engine's access rules don't cover, so the app has to handle them:
- **Downloads.** The file-content endpoint ignores readers. Call `access-rules:check` before handing out a link.
- **Uploads.** Rules control reading only. The server picks the upload folder from the persona (`UPLOAD_FOLDER`).

## Sample data

`data/sample/` holds an invented franchise, *Saltglass*: a series bible and two released scripts in `/shared/`, a draft and editor notes for film 3 in `/editorial/`, and a campaign brief and trailer cut list in `/marketing/`. The film 3 draft breaks canon on purpose (wrong scar hand, a dead character alive, the mast colour, a forgotten memory), for the continuity-check demo. Each private file contains a unique phrase (a canary, listed in `data/manifest.json`) that the permission tests search for.

## Run it

Needs Node 22.9 or later. No dependencies.

```bash
cp .env.example .env.local     # then fill in GRAPHON_ENGINE_URL and GRAPHON_ENGINE_CLUSTER_KEY
npm run setup:dry              # show what setup will do; sends nothing
npm run setup                  # create everything; writes GRAPHON_ENGINE_APP_KEY to .env.local
npm run verify                 # permission tests with the app key; exits 1 on any leak
npm test                       # unit tests for the rule model
```

Setup is safe to run again. It skips files whose content hasn't changed and doesn't create a second app key if one is already in `.env.local`.

**No cluster yet?** `npm run mock` starts an in-memory stand-in on port 8787. Set `GRAPHON_ENGINE_URL=http://localhost:8787` and use any key value. It only shows that the scripts are wired correctly. It says nothing about how the real Engine behaves.

## The app

A Next.js app for people who won't read API docs. You sign in by picking a persona (a demo sign-in; the studio's own login replaces it), then:

| Tab | What it does |
|---|---|
| Ask | Questions answered from the files you can see, with numbered sources and follow-ups |
| Check a scene | Paste a scene or a line of copy; it's compared with released canon (`/shared/`) only |
| Search | Words-and-meaning or exact-word search, filtered by film and type; shows who can see each file |
| Library | Every file you can see, grouped by folder, and **Add files** (drag and drop, progress, then "preparing for search" until Engine has indexed it) |
| Permissions | Program manager only: the live rules, and Engine's answer for every file and persona |
| Pilot results | Program manager only: 👍/👎 on every answer, by team and feature, with comments and a spreadsheet download |

Uploads:
- The server picks the folder from the persona (editors → `/editorial/uploads/…`, marketing → `/marketing/uploads/…`, program manager → `/shared/uploads/…`) and the content type from the file extension. The browser only names the file.
- `POST /api/uploads` asks Engine for an upload URL and seals it into an encrypted token tied to the person ([lib/server/seal.ts](lib/server/seal.ts)). `PUT /api/uploads/bytes` streams the file through to Engine without holding it in memory, so Engine's URL never reaches the browser and there are no CORS questions.
- Allowed: .txt .md .fountain .pdf .docx .mp4 .mov .mp3 .wav .m4a .png .jpg, up to 2 GB. Engine doesn't publish its own limits, so check these on the real cluster.

Feedback is stored in `.data/feedback.jsonl` (or `FEEDBACK_DIR`). That works locally and on one server; a hosted pilot needs a database or bucket behind [lib/server/feedback-store.ts](lib/server/feedback-store.ts).

How access is enforced:
- The persona lives in a signed, httpOnly cookie ([lib/server/session.ts](lib/server/session.ts)). Every route reads the reader labels from it. Labels sent in a request body are ignored.
- Opening a file asks `access-rules:check` first, because Engine's file-content endpoint doesn't check readers.
- The Engine key stays on the server (`lib/server/*` imports `server-only`).

Run it locally against the mock (two terminals):

```bash
npm run dev:mock      # mock Engine on :8787, seeded with the sample files and rules
npm run dev           # the app on :3000; .env.local needs GRAPHON_ENGINE_URL=http://localhost:8787 and any GRAPHON_ENGINE_APP_KEY
```

On a real cluster, run `npm run setup` (it writes the app key), set `GRAPHON_ENGINE_URL`, and set `SESSION_SECRET` in production. Nothing else changes.

`npm run check` runs lint, types and unit tests.

## Demo mode (hosting without a cluster)

With `DEMO_MODE=1` the app runs the mock Engine inside itself ([lib/server/demo.ts](lib/server/demo.ts)), seeded from `lib/demo-data.json`. The build regenerates that file from `data/` (`npm run demo-data`). Only the Engine client switches. Routes, access checks and UI run the same code as against a real cluster, and a banner tells people it's a demo.

```bash
npm run dev:demo      # locally, no mock server needed
```

On Vercel, set these environment variables:

| Variable | Value |
|---|---|
| `DEMO_MODE` | `1` |
| `SESSION_SECRET` | a long random string (`openssl rand -hex 32`). The demo falls back to a built-in one if it's missing, since anyone can pick any desk there. Outside demo mode, sign-in refuses to work in production without it. |

Limits of the demo:
- State is in memory. It resets when the server restarts, and on Vercel whenever a new instance starts. Different instances can briefly show different uploads.
- Uploads stop at 4 MB, because Vercel refuses larger function request bodies. The pilot itself takes up to 2 GB.
- Feedback goes to `/tmp` on Vercel, which doesn't last. Pilot results need a real store before the pilot starts.
- Answers are quoted passages, not written answers (see the mock's note).

To move to a real cluster: remove `DEMO_MODE`, then set `GRAPHON_ENGINE_URL` and `GRAPHON_ENGINE_APP_KEY` (from `npm run setup`).

## Files

| File | What it does |
|---|---|
| `lib/config.mjs` | Namespace, collection, groups, personas, rules, metadata fields |
| `lib/engine.mjs` | Engine client: errors, retries with one Idempotency-Key, job polling |
| `lib/access.mjs` | The governing-rule model from Engine's docs (mock, tests, "who can see this") |
| `scripts/setup.mjs` | Setup steps 1–7 |
| `scripts/verify-permissions.mjs` | Enforcement, access check, search canaries, listing, read-segments, answers, downloads |
| `scripts/mock-engine.mjs` | Local stand-in for Engine |
