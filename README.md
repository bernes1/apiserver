# apiserver

A tiny Hono service that keeps exactly one "message + color" pair in memory, so a
status blurb can be set from a script and read back by a page. No database: the
state lives in the process and resets on every restart or redeploy.

Runtime is **Bun** (1.4.5). Bun is also the only package manager here — `bun.lock`
is the committed lockfile, do not add `package-lock.json` / `pnpm-lock.yaml`.

## Run it

```sh
bun install --frozen-lockfile
bun run dev          # watch mode, src/index.ts
```

| Script | What it does |
| --- | --- |
| `bun run dev` | `bun run --watch src/index.ts` (loads `.env` if present) |
| `bun run build` | `tsc -p tsconfig.build.json` → `dist/` (what the image ships) |
| `bun run start` | `bun run dist/index.js` |
| `bun run typecheck` | `tsc --noEmit` over `src/` **and** `src/tests/` |
| `bun run test` | `vitest run` |

The server listens on port 3000. `src/index.ts` deliberately does **not**
default-export the Hono app (Bun auto-serves a default export with `.fetch` and
would race `@hono/node-server` for the port); the app itself lives in
`src/app.ts`.

## API

Production base URL: `https://api.duky.dev`

| Method | Path | Basic auth | Purpose |
| --- | --- | --- | --- |
| GET | `/` | no | `Hello World!` plain text |
| GET | `/api/message/json` | no | read the current state |
| POST | `/api/message/new` | **yes** | set the state from a JSON body |
| POST | `/api/message/new/form` | **yes** | set the state from form fields |
| GET | `/api/message/new/html` | **yes** | the human page (reads and writes) |

Everything under `/api/message/new` is behind HTTP basic auth, including the HTML
page — which has no login form of its own and relies on the browser's native
prompt, so the `WWW-Authenticate` challenge on 401 must stay.

### Write: request body

Identical for both write endpoints (`application/json` for `/new`, form fields for
`/new/form`):

```json
{ "message": "shipping is slow this week", "color": "yellow" }
```

| Field | Rules |
| --- | --- |
| `message` | required string, trimmed, **1–280 characters** (the cap is counted after trimming); blank/whitespace-only is rejected |
| `color` | required, exactly one of `red`, `green`, `yellow`, `blue`, `white` |

The message length cap is a policy choice, not a technical limit: the value is
rendered on one card, so it is capped at one long line. `GET /api/message/new/html`
mirrors it as `maxlength="280"` on the input.

### Write / read: response body

Both write endpoints **and** `GET /api/message/json` return the same canonical
state object:

```json
{ "message": "shipping is slow this week", "color": "0xFFD500" }
```

`color` on the way out is always the hex form, whichever endpoint wrote it. The
HTML page maps that hex back to a name for display.

### Errors

Every non-2xx response is JSON shaped `{ "error": "<code>", ... }`.

| Status | `error` | Extra fields | Cause |
| --- | --- | --- | --- |
| 400 | `validation_failed` | `issues: [{ field, message }]` | body failed the schema above |
| 400 | `bad_request` | `detail` | body could not be parsed at all (e.g. malformed JSON) |
| 401 | `unauthorized` | — | missing/wrong credentials; response keeps `WWW-Authenticate: Basic realm=...` |
| 404 | `not_found` | `detail` | no route for that method + path |
| 500 | `internal_error` | — | unhandled bug (logged server-side, not echoed) |

```json
{
  "error": "validation_failed",
  "issues": [{ "field": "message", "message": "message must be <= 280 characters" }]
}
```

### Smoke test

```sh
bun run build && bun run start
curl -u admin:admin -X POST -H 'content-type: application/json' \
  -d '{"message":"hi","color":"green"}' localhost:3000/api/message/new
# {"message":"hi","color":"0x37FD12"}
```

Locally, if a `.env` exists, bun loads it and the credentials come from there
instead of `admin`/`admin`.

## ⚠ Breaking release for API consumers

Validation changed the public contract of `POST /api/message/new` (and
`/new/form`). Any caller that relied on the old behaviour needs to change:

1. **The response is canonical state, not an echo.** `{"message":"hi","color":"0x37FD12"}`
   — `color` is hex, not the name you sent.
2. **An unknown `color` is now a 400.** It used to be a 200 with the color silently
   falling back to white.
3. **A missing `message` or `color` is now a 400.** It used to be a 200 that stored
   `undefined`.
4. **`color` is always hex from every write endpoint.** `GET /api/message/json` used
   to serve whichever representation whoever wrote last had used, so
   `GET /api/message/new/html` could render white for a color that was set.
5. **Errors are JSON now**, including malformed JSON bodies (400), unknown routes
   (404) and auth failures (401, with the challenge header preserved).

Callers must therefore (a) send both fields with an accepted color name, and (b)
treat 400/401 as expected outcomes and read `error` / `issues[].field` instead of
assuming a 200.

Known consumers in this repo: only `GET /api/message/new/html`, whose script posts
to the hardcoded absolute URL `https://api.duky.dev/api/message/new/form` and relies
on browser-cached basic auth. It sends `message` + `color` and is compatible.
**Consumers outside this repo cannot be seen from the code** — check the reverse
proxy access logs for `POST /api/message/new` (especially `content-type:
application/json` clients, scripts, bookmarks, or a frontend in another repo) before
cutting the release, and watch for a spike in 400s right after.

## Environment variables

Basic-auth credentials are resolved **once at import time** (`src/auth.ts`);
changing them needs a restart. First non-empty value wins:

| Purpose | Preferred | Legacy fallback | Default |
| --- | --- | --- | --- |
| username | `API_USER` | `USERNAME` | `admin` |
| password | `API_PASSWORD` | `USER_PASSWORD` | `admin` |

- `USERNAME` is kept as a fallback so an already deployed secret keeps working, but
  it is a bad name to deploy against: shells set it on some platforms, and the
  original `.env` used `USER`, which matched nothing — so the username override never
  actually applied while the password one did. Prefer `API_USER` / `API_PASSWORD`.
- `.env` is gitignored and holds secrets: never commit it, never print its values.
  `bun -e`, `bun run dev` and `bun run start` load it; **vitest does not** — the tests
  pin `admin`/`admin` and pass an env bag into `resolveCredentials` directly, so they
  behave identically with and without a local `.env`.

### What the deployed container actually needs

Nothing today, which is the problem: `.dockerignore` excludes `.env`, so the image
starts with **`admin`/`admin`** unless the two variables are injected. That is what
the smoke test above uses, and it is guessable. Set `API_USER` and `API_PASSWORD` as
deploy-time secrets (Compose `environment`/`env_file` outside the image, a Kubernetes
Secret, or the platform's secret store) before exposing the service.

## Container

`dockerfile` is a multi-stage Bun build: install → `bun run build` → a release stage
that copies only `dist/`, `package.json` and production `node_modules`, running as the
non-root `bun` user on port 3000.

Tests are deliberately **not** run in the image: vitest/vite is not supported on the
Bun runtime, so test runs belong to CI.

## CI

- `.github/workflows/ci.yml` — on PRs to `main` (and on `main` itself):
  `bun install --frozen-lockfile`, `bun run typecheck`, `bun run build`, `bun run test`.
- `.github/workflows/zizmor.yaml` — static security audit of the workflow definitions
  themselves, on PRs and on `main`. Run with `strict-collection` so an unparseable
  workflow fails the job instead of quietly dropping out of the audit.
- `.github/workflows/docker-publish.yml` — builds and publishes the image to GHCR on
  pushes to `main` and semver tags.

### Action pinning and Dependabot

Every `uses:` in `.github/workflows` is pinned to a full commit SHA, with the tag that
commit points at in a trailing comment — e.g.
`actions/checkout@3d3c42e5… # v7.0.1`. A tag is rewritable upstream, so a moving tag
defeats the point of pinning; the comment is what keeps a SHA reviewable.

`.github/dependabot.yml` keeps those pins current for both the workflows
(`github-actions`) and the app's own deps (`bun`, via `bun.lock`): weekly, minor and
patch bumps batched into one grouped PR, **majors left as individual PRs** because
majors are the ones that change behaviour and want their own read. Dependabot also has
to be switched on for the repository (Settings → Code security and analysis →
Dependabot) — a config file alone does nothing.
