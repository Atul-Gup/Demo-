# Roadmap and Milestones

Status: Draft v0.1, 2026-11-27. Durations are guesses for one person building full-time with Claude. Re-estimate after Milestone 1.

## Order of work

Prove the engine and the demand before building the SaaS shell.

### M0: Foundations (2-3 days)
- Repo structure, TypeScript engine skeleton, `.env` handling, CLI scaffold.
- Collect 5-10 benchmark screen recordings of different web apps (record a few ourselves).
- Decide product name and brand template look (1 template).
- **Done when:** `engine --help` runs and benchmark set exists in `bench/`.

### M1: Analyzer (about 1 week)
- Ingest, frame sampling, local cursor and click detection, idle detection.
- Haiku vision labeling producing `observed_steps`.
- Measure: click detection accuracy on the benchmark set; cost per recording.
- **Done when:** click detection finds at least 85% of true clicks with few false positives, and analysis cost per 2-minute recording is known.

### M2: Script and voice (about 1 week)
- Sonnet script and storyboard generation with the grounding check.
- ElevenLabs voiceover with word timings, per-scene regeneration.
- **Done when:** storyboard.json validates and a founder reads the narration and finds no invented features on 8 of 10 benchmark recordings.

### M3: Render engine (1-2 weeks)
- HyperFrames composition: gradient background, window frame, auto-zoom, cursor FX, captions, intro/outro, re-timing.
- 16:9 first; 9:16 after.
- **Done when:** end-to-end CLI run from recording plus brand plus knowledge gives an MP4 that passes the quality bar on 7 of 10 benchmarks with only JSON edits.

### M4: Concierge test (2 weeks, overlaps M3 end)
- Make demos for 5 founders using the CLI, charge $50-100 each.
- Log: edit time, regenerations, cost, customer reactions, will they pay monthly.
- **Decision gate:** at least 2 of 5 pay and at least 2 say they would subscribe. If not, stop or pivot before building the SaaS.

### M5: Storyboard editor and web app (3-4 weeks)
- Auth, workspaces, brand kit, knowledge, upload, job progress.
- Storyboard editor with draft preview.
- Stripe subscriptions and credit ledger.
- Deploy on Railway with one render worker (login to Railway needed).
- **Done when:** a new user can go from signup to exported video unaided.

### M6: Private beta (4 weeks)
- 10-20 founders from the concierge list and communities.
- Fix top issues, add deletion and retention controls, publish terms and privacy policy.
- Weekly metrics review against PRD section 8.

### M7: Public launch
- Product Hunt, YouTube walkthrough on the existing channel, build-in-public posts, template gallery.
- Add "refresh demo from new recording" flow if not already shipped.

## Dependencies and inputs needed from the founder

- Anthropic API key and ElevenLabs API key in `D:\Atul\AI Projects\Demo\.env` (never in chat).
- 2-3 real screen recordings (or permission to record sample web apps).
- Railway login before M5.
- A list of 10 candidate founders for the concierge test.

## Budget guardrail (under $100/month)

| Item | Rough monthly | Note |
|---|---|---|
| Claude API (dev and tests) | $20-40 | cap with test budgets, cache analysis |
| ElevenLabs | $5-22 | plan limits matter; check before M2 |
| Hosting (Railway) | $5-20 | from M5 |
| Domain, email | $2-3 | |
| Storage | under $5 | |

All figures are estimates to verify against current pricing pages.
