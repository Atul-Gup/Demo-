# Product Requirements Document: Branded Demo Video Platform

Working name: **TBD** (placeholder: "DemoForge")
Status: Draft v0.1, 2026-11-27
Owner: Atul

---

## 1. Summary

A web platform where a customer uploads three inputs: a **screen recording** of their product, a **brand kit** (colors, logo, fonts) and **product knowledge** (docs, notes, URLs). The platform returns a polished, on-brand product demo video with scripted narration, AI voiceover, auto-zoom on clicks, captions and intro/outro. The customer reviews and edits a storyboard before the final render.

One-line pitch: *"Upload your screen recording and brand kit. Get a demo video that looks like your brand made it and actually understands your product."*

## 2. Problem

SaaS founders and small teams need product demos for launches, landing pages and onboarding. Existing options fail them in four ways (confirmed by the founder's own search and attempts):

1. **Generic look.** Output does not match the brand.
2. **No product understanding.** Tools record clicks but cannot explain what the product does or why.
3. **Too much manual editing.** Zoom, trim, caption and timing are done by hand.
4. **Weak script and voiceover.** Narration is missing, robotic or off-message.

## 3. Target customer

**Primary:** SaaS founders and small teams (1-20 people) with no video editor and no design budget.

**Not targeting (for now):** enterprises, agencies producing for many clients, consumer apps, anyone needing live-action footage.

## 4. Goals and non-goals

### Goals (v1)
- G1. Produce a watchable, on-brand 30-90s marketing demo from one upload with minimal edits.
- G2. Produce a 2-5 min tutorial as a second output type.
- G3. Narration that is accurate to the product (uses the knowledge input, does not invent features).
- G4. Customer can fix mistakes in a storyboard editor without touching a video timeline.
- G5. Re-render from a new recording while keeping brand kit and knowledge (retention hook).

### Non-goals (v1)
- Live screen recorder or browser extension (upload only).
- Interactive click-through demos (Arcade/Supademo territory).
- Full timeline video editor.
- Multi-language dubbing, custom voice cloning, team workspaces, API access.
- Mobile app recordings (web app recordings first).

## 5. User journey

1. **Sign up** and create a **Workspace** (a product).
2. **Brand kit:** upload logo, pick colors (primary, secondary, background, accent), choose font and a template style. Saved to the workspace.
3. **Knowledge:** paste or upload product description, feature list, audience, tone, key messages, do/don't words. URLs optional.
4. **Upload recording** (MP4/MOV/WebM, up to a size and length limit) and choose output type (Marketing demo / Tutorial), aspect ratio (16:9 / 9:16) and voice.
5. **Analysis:** platform extracts steps, clicks and idle time. Shows progress.
6. **Storyboard review:** a list of scenes, each with a thumbnail, narration text, zoom target and duration. Customer edits text, reorders, deletes, adjusts zoom, swaps voice, regenerates a single line.
7. **Preview** a low-res draft render.
8. **Final render** and download (MP4) or share link.
9. **Later:** upload a new recording to refresh the demo with the same brand and knowledge.

## 6. Functional requirements

### 6.1 Inputs
| ID | Requirement | Priority |
|---|---|---|
| F1 | Upload video (MP4, MOV, WebM), resumable upload, size/length caps | P0 |
| F2 | Brand kit: logo, 4 colors, font, template choice | P0 |
| F3 | Knowledge: free text and file upload (PDF, MD, TXT); URL import | P0 text, P1 files/URL |
| F4 | Output type, aspect ratio, voice, tone selection | P0 |

### 6.2 Analysis
| ID | Requirement | Priority |
|---|---|---|
| F5 | Sample frames and label steps with a vision model | P0 |
| F6 | Detect cursor position and click moments locally (code, not the LLM) | P0 |
| F7 | Detect idle/loading segments for trimming or speed-up | P1 |
| F8 | Produce a structured timeline (see storyboard schema doc) | P0 |

### 6.3 Script and voice
| ID | Requirement | Priority |
|---|---|---|
| F9 | Generate narration per scene from knowledge plus observed steps, in the chosen tone | P0 |
| F10 | Guardrail: narration may only reference features present in knowledge or visible on screen; flag low-confidence lines | P0 |
| F11 | TTS voiceover through a provider-agnostic voice layer (Sarvam bulbul:v3 and ElevenLabs). Customer chooses a voice from a catalog, with the provider hidden behind the voice name | P0 |
| F11a | Voice preview: play any voice on the customer's own first narration line before committing; changing voice re-generates audio only, not the script | P0 |
| F11b | Narration language selectable per project (English and Hindi first, via Sarvam) | P1 |
| F12 | Word-level timings from the audio for captions and scene alignment | P0 |
| F13 | Per-line regenerate (script and voice) | P0 |

### 6.4 Storyboard editor
| ID | Requirement | Priority |
|---|---|---|
| F14 | Scene list with thumbnails, editable narration, duration, zoom target | P0 |
| F15 | Reorder, delete, split, merge scenes | P1 |
| F16 | Draft preview in browser before final render | P0 |
| F17 | Undo and version history of storyboard | P1 |

### 6.5 Render
| ID | Requirement | Priority |
|---|---|---|
| F18 | Branded composition: gradient background in brand colors, window frame, logo, intro/outro | P0 |
| F19 | Auto-zoom and pan to click areas, cursor highlight, click ripple | P0 |
| F20 | Burned-in captions styled in brand colors | P0 |
| F21 | Re-time footage to narration (speed-ramp, hold, trim) | P0 |
| F22 | Export 16:9 and 9:16 | P0 16:9, P1 9:16 |
| F23 | Background music bed (royalty-free), volume ducking under voice | P1 |

### 6.6 Account and billing
| ID | Requirement | Priority |
|---|---|---|
| F24 | Email/Google auth | P0 |
| F25 | Subscription with monthly credits (Stripe) | P0 |
| F26 | Credit rules: 1 credit = 1 final render; draft previews and a fixed number of regenerations free per project | P0 |
| F27 | Delete project and source recording on demand; auto-delete after retention window | P0 |

## 7. Non-functional requirements

- **Quality bar (the real acceptance test):** on a benchmark set of 10 recordings, at least 7 produce a demo the founder would publish after under 10 minutes of storyboard edits.
- **Turnaround:** draft preview within 5 minutes for a 2-minute recording; final render within 15 minutes. (Targets, to be measured.)
- **Cost ceiling:** blended cost per final video under $2.50 including regenerations (estimate, verify in Milestone 1).
- **Privacy:** recordings may show customer data. Encrypted storage, private by default, deletion on request, no training on customer content, clear terms.
- **Reliability:** failed jobs retry automatically and never consume a credit.
- **Dev machine:** the engine must run locally on the founder's laptop (i5-8250U, no GPU, about 3.7 fps render). Production rendering moves to a cloud worker.

## 8. Success metrics

| Stage | Metric | Target |
|---|---|---|
| Validation | Paid concierge demos | 2-3 of 5 founders pay |
| Quality | Share of drafts published with under 10 min edits | 70% |
| Activation | Upload to first exported video | 60% of signups |
| Retention | Customers who re-render within 60 days | 30% |
| Business | Paid conversion from free preview | 10% |

Targets are guesses to be replaced by real data.

## 9. Pricing hypothesis (unvalidated)

| Plan | Price | Credits | Notes |
|---|---|---|---|
| Free | $0 | 1 watermarked draft | acquisition |
| Starter | ~$29/mo | 5 renders | 1 brand kit |
| Pro | ~$79/mo | 20 renders | 3 brand kits, 9:16, no watermark |

Credit design assumes users regenerate 2-3 times per video. Validate with the concierge test before committing.

## 10. Risks

1. Crowded market (Arcade, Supademo, Guidde, Tella, Screen Studio, Descript, Loom AI). Differentiation must be one sentence: *on-brand and accurate to your product*.
2. Thin moat. Defensibility must come from persisted brand kit and knowledge, templates and the editing workflow.
3. Episodic demand and churn. Mitigation: re-render on UI change.
4. Unproven willingness to pay. Mitigation: concierge test.
5. Click and cursor accuracy from uploads only. Mitigation: local detection plus editor override.
6. Timing fit between narration and footage. Mitigation: re-timing engine plus manual zoom/duration controls.
7. Privacy of customer recordings. Mitigation: retention policy and terms before any outside user.
8. Distribution without paid ads. Mitigation: YouTube, Product Hunt, build-in-public.

## 11. Open questions

- Product name and domain.
- Which template styles ship first (2-3 max).
- Voice set and ElevenLabs plan limits vs margin.
- Maximum recording length at launch.
- Whether to offer a one-time "single video" purchase in addition to subscription.
- Legal: terms, DPA, music licensing.
