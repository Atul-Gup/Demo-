# Demo Video Platform (working name: DemoForge)

Upload a screen recording, brand kit and product knowledge. Get a branded, narrated product demo video.

## Docs

| Doc | Purpose |
|---|---|
| [docs/01-PRD.md](docs/01-PRD.md) | What we build, for whom, requirements, metrics, risks |
| [docs/02-architecture.md](docs/02-architecture.md) | Pipeline, components, model use, technical risks |
| [docs/03-storyboard-schema.md](docs/03-storyboard-schema.md) | The JSON contract between all stages |
| [docs/04-roadmap.md](docs/04-roadmap.md) | Milestones M0-M7 and decision gates |
| [docs/05-validation-plan.md](docs/05-validation-plan.md) | Concierge test, hypotheses, kill criteria |

## Current status

Engine CLI works end to end on one recording (diwo Assign Pathway): analyze, knowledge, script, voice (ElevenLabs), draft render (ffmpeg, 720p).

Settings: voice is chosen by the customer (`npm run engine -- voices`); zoom is a setting, default `off` (fixed screen), `push` available; brand font comes from `brand.json` `fontFile` (Poppins for diwo, not yet added; renders fall back to Arial Bold).

Open items: click detection and click-follow zoom, Whisper caption timing, automatic crop of browser chrome and recorder widgets, privacy blur, brand font file, second test recording (Analytics).

## Web app (local preview)

```
npm run web
```
Then open http://127.0.0.1:4173. Flow: create a project, set the brand kit and knowledge, add a recording, check the auto-detected crop, review and edit the script, approve it, pick a voice and render. Files for each project live in `projects/<name>/` (recordings, assets, knowledge, output).

Not built yet: login, billing, hosting, multiple users, click-follow zoom, real word-timed captions. Heavy jobs run one at a time because of the laptop. Server code: `src/server.ts` and `src/pipeline.ts`; UI: `web/`.

## Hosting: Vercel (UI) + Railway (API and worker)

- **Railway** runs this repo with the `Dockerfile` (ffmpeg included). Add a volume mounted at `/data`. Variables: `APP_PASSWORD`, `ANTHROPIC_API_KEY`, `ELEVENLABS_API_KEY`, `ALLOWED_ORIGINS` (the Vercel URL), optional `AUTH_SECRET`. The container sets `HOST=0.0.0.0` and `DATA_DIR=/data`; it refuses to start on a public address without `APP_PASSWORD`. Health check: `/health`.
- **Vercel** serves `web/` as a static site. Set the env var `API_URL` to the Railway address; `vercel.json` runs `scripts/make-config.mjs` to write `web/config.js`.
- Uploads go from the browser straight to Railway, not through Vercel, so Vercel's request size limit does not apply.
- Login is a single shared password that returns a token. Real customer accounts come later (M5, Supabase is a candidate).

Local use is unchanged: no `APP_PASSWORD`, listens on 127.0.0.1 only.

Commands (engine CLI, older flow writing to `output/`):
```
npm run engine -- analyze <video> [fps]
npm run engine -- knowledge projects/<name>/knowledge
npm run engine -- script projects/<name> "<recording>" [seconds]
npm run engine -- voice "<recording>" <speaker>
npm run engine -- render projects/<name> "<recording>" <speaker> [off|push]
```

## Rules

- API keys live in `.env` only. Never commit or paste them.
- Engine is CLI-first; the web app wraps it later.
- Numbers marked as estimates are unverified until measured in M1 or taken from official pricing pages.
