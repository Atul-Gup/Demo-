# Business Validation Plan

Status: Draft v0.1, 2026-11-27

## Hypotheses to test

| # | Hypothesis | Test | Pass condition |
|---|---|---|---|
| H1 | SaaS founders will pay for a polished, on-brand demo they did not have to edit | Concierge: 5 paid demos at $50-100 | 2+ pay without discounting |
| H2 | They would pay monthly, not once | Ask after delivery, offer a subscription | 2+ say yes and give a reason |
| H3 | Output quality is good enough with light edits | Time and count edits per demo | Under 10 min of edits on 7 of 10 benchmark videos |
| H4 | "On-brand and accurate to my product" is a strong enough differentiator | Ask what they used before and why it failed | 3+ cite brand or accuracy |
| H5 | Re-rendering after UI changes brings customers back | Ask when their UI next changes; offer a re-render | 2+ plan a re-render within 60 days |

## Concierge test script

1. Find 10 candidates: founders on X, Indie Hackers, Product Hunt makers, r/SaaS. Pitch with a sample demo, not a deck.
2. Offer one demo for a fixed price. Ask them to send: recording, logo and colors, product notes.
3. Produce it with the CLI engine. Track minutes of manual work and API cost.
4. Deliver, collect reactions, ask the H2, H4 and H5 questions in a 15-minute call.
5. Record everything in a simple sheet: candidate, source, price, paid, edit minutes, cost, quotes.

## Cost tracking template (per video)

| Item | Value |
|---|---|
| Frames analyzed | |
| Claude input/output tokens | |
| ElevenLabs characters | |
| Regenerations | |
| Render minutes | |
| Total API cost | |
| My manual minutes | |

Use this to replace the estimates in the PRD and set credit prices.

## Competitor snapshot to complete (not yet researched)

Fill from current official pricing pages before finalizing pricing. Do not rely on memory.

| Tool | Does AI script/voice? | Brand kit? | Understands product docs? | Price |
|---|---|---|---|---|
| Arcade | | | | |
| Supademo | | | | |
| Guidde | | | | |
| Tella | | | | |
| Screen Studio | | | | |
| Descript | | | | |
| Loom AI | | | | |

## Kill and pivot criteria

- Fewer than 2 of 5 pay: stop, or reposition (for example agencies or product marketers) and retest with 5 more.
- Edit time stays above 20 minutes per video after M3: invest in analysis quality before more sales.
- Cost per video above $4 with no path to reduce: reprice or reduce scope.
