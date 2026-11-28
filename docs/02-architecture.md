# System Architecture

Status: Draft v0.1, 2026-11-27

## 1. Principle

Claude understands and writes; code measures and renders. Claude cannot ingest video or produce audio/video. It works on **sampled frames** and returns **structured JSON**. Everything numeric (cursor position, click timing, durations, zoom rectangles) is computed by code and only *verified or named* by the model.

## 2. Pipeline

```
Upload
  |
  v
[1] Ingest        ffprobe metadata, normalize to H.264 MP4, extract audio-less proxy
  |
  v
[2] Sample        frames at 1-2 fps + extra frames at detected change points
  |
  v
[3] Detect (local code, no LLM)
      - cursor position per frame (template match / diff)
      - click events (cursor pause + local visual change)
      - idle segments (low frame diff)
  |
  v
[4] Understand (Claude Haiku 5.5, vision)
      - label each frame window: screen, action, UI element names
      - output: observed_steps[]
  |
  v
[5] Script (Claude Sonnet 5.5)
      inputs: observed_steps + knowledge + tone + output type
      output: storyboard.json (scenes, narration, zoom targets)
      guardrail pass: flag claims not in knowledge or screen
  |
  v
[6] Voice (ElevenLabs API)
      per-scene audio + word timestamps (or Whisper CPU fallback)
  |
  v
[7] Re-time
      fit footage to each scene's audio length:
      trim idle, speed-ramp, hold last frame, never stretch cursor motion
  |
  v
[8] Review (storyboard editor, human in the loop)
  |
  v
[9] Render (ffmpeg + HyperFrames composition)
      background, frame, zoom, cursor FX, captions, logo, intro/outro, music
  |
  v
Deliver (MP4, share link)
```

## 3. Components

| Component | Responsibility | Tech |
|---|---|---|
| Web app | Auth, upload, brand kit, knowledge, storyboard editor, preview, billing | Next.js (TypeScript) |
| API | Projects, jobs, credits, signed URLs | Next.js route handlers or small Node service |
| Job queue | Runs pipeline stages, retries, progress events | BullMQ + Redis (or Postgres-backed queue) |
| Engine | Stages 1-9 as a library and CLI | Node/TypeScript, reuses HyperFrames |
| Render worker | Executes stage 9 | Docker container, ffmpeg, headless Chromium |
| Storage | Uploads, audio, renders | S3-compatible (Cloudflare R2 or Railway bucket) |
| Database | Users, workspaces, projects, storyboards, jobs, credits | Postgres |
| Payments | Subscriptions, credits | Stripe |

Engine is built **CLI-first**: `engine analyze`, `engine script`, `engine voice`, `engine render`, each reading and writing files on disk. The web app later wraps the same functions. This lets the concierge test run before any SaaS code exists.

## 3a. Voice layer

Voice is a pluggable provider behind one interface (`text, voice, language, pace -> audio`). Current providers: Sarvam `bulbul:v3` (37 speakers, tested 2026-11-27; `bulbul:v2` is deprecated) and ElevenLabs (key not configured yet). The customer picks a voice from the catalog in `src/voices.ts` and can preview it on their own first line. Changing voice regenerates audio only and never re-runs analysis or scripting. Sarvam does not return word timestamps (as tested), so caption timing comes from Whisper on the generated audio, or from ElevenLabs timestamps when that provider is used.

## 4. Model use

| Task | Model | Reason |
|---|---|---|
| Frame labeling (many images) | claude-haiku-5-5 | cheap, high volume |
| Script and storyboard | claude-sonnet-5-5 | quality of writing and structure |
| Guardrail/claims check | claude-haiku-5-5 | simple comparison |

Use prompt caching for the knowledge doc and system prompt, which repeat across calls. Return JSON validated against a schema; retry on invalid output. Verify current model ids and pricing against the API docs before building the cost model.

## 5. Key technical risks and designs

**Cursor and click detection.** Done locally. Approach: detect the cursor sprite by template matching or by diffing a cursor-only mask; a click is a cursor dwell followed by a local pixel change near it. Fallback: the customer drags a zoom box in the editor. The model only receives crops around detected clicks to name the UI element.

**Fitting footage to narration.** Each scene has `audio_ms` and a source segment `[t_in, t_out]`. Rules, in order: trim idle, speed up non-interactive stretches up to 2x, hold the final frame up to 1.5s, otherwise ask the user to edit narration length. Never time-stretch cursor travel beyond 1.25x (looks wrong).

**Hallucinated features.** Narration prompt forbids claims outside the supplied knowledge and observed steps. A second pass lists any claim without a source and the editor marks those lines for review.

**Cost control.** Cap frames per video, downscale to the minimum legible resolution, cache analysis per recording so regenerating a script never re-analyzes the video, and make audio regeneration per scene, not per video.

**Local hardware.** Laptop has no GPU and about 1 GB RAM free at times. Whisper runs on CPU; render about 3.7 fps. Use ElevenLabs timestamps to avoid Whisper where possible, render drafts at 540p, and tell the user to close apps and plug in before final renders. Production rendering runs on a cloud worker.

## 6. Data model (sketch)

```
User 1-n Workspace
Workspace 1-1 BrandKit {logo, colors, font, template}
Workspace 1-1 Knowledge {text, files[], tone, banned_words}
Workspace 1-n Project {type, aspect, status}
Project 1-1 Recording {storage_key, duration, fps, analysis_cache_key}
Project 1-n StoryboardVersion {json, created_at}
Project 1-n Job {stage, status, cost_usd, error}
Project 1-n Render {storage_key, resolution, credit_charged}
User 1-n CreditLedger {delta, reason, project_id}
```

## 7. Deployment

- Dev: everything local on the laptop, files on disk.
- Beta: Railway (web, API, Postgres, Redis), R2 or Railway bucket, one render worker container. Railway login is not set up yet.
- Scale-out: add render workers; render is the only CPU-heavy stage.

## 8. Security and privacy

- Private buckets, signed URLs, short expiry.
- Retention: source recordings deleted 30 days after last export unless user keeps them (proposal).
- No customer content used for training; stated in terms.
- API keys only in environment variables (`.env`, never committed, never pasted in chat).
- Third parties that see content: Anthropic API, ElevenLabs, hosting. List in the privacy policy.
