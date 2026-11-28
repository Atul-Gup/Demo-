# Storyboard Schema (v0.1)

The storyboard is the single contract between analysis, script, voice, editor and render. The editor edits it; the renderer only reads it.

## Example

```json
{
  "version": "0.1",
  "project": {
    "type": "marketing_demo",
    "aspect": "16:9",
    "target_duration_s": 60,
    "tone": "confident, friendly",
    "voice_id": "eleven_voice_xyz"
  },
  "brand": {
    "logo": "assets/logo.png",
    "colors": {
      "primary": "#4F46E5",
      "secondary": "#22D3EE",
      "background": "#0B1020",
      "accent": "#F59E0B"
    },
    "font": "Inter",
    "template": "gradient-window"
  },
  "source": {
    "file": "recording.mp4",
    "width": 1920,
    "height": 1080,
    "fps": 30,
    "duration_ms": 94000
  },
  "scenes": [
    {
      "id": "s1",
      "kind": "intro",
      "title": "Meet Acme Reports",
      "narration": "Acme Reports turns raw data into client-ready dashboards in minutes.",
      "audio": { "file": "audio/s1.mp3", "duration_ms": 4200, "words": [] }
    },
    {
      "id": "s2",
      "kind": "step",
      "source_range_ms": [3000, 11500],
      "narration": "Start by connecting your data source with one click.",
      "audio": {
        "file": "audio/s2.mp3",
        "duration_ms": 3900,
        "words": [{ "w": "Start", "t0": 0, "t1": 260 }]
      },
      "retime": { "mode": "speed", "factor": 1.6, "trim_idle": true },
      "zoom": { "rect": [0.62, 0.18, 0.3, 0.2], "at_ms": 600, "hold_ms": 1800 },
      "clicks": [{ "t_ms": 4800, "x": 0.71, "y": 0.27 }],
      "callout": { "text": "Connect source", "anchor": [0.71, 0.27] },
      "confidence": {
        "narration_grounded": true,
        "click_detected": true,
        "sources": ["knowledge:features[2]", "frame:12"]
      }
    },
    {
      "id": "s9",
      "kind": "outro",
      "title": "Try it free",
      "cta": "acme.example/start",
      "narration": "Start your free trial today.",
      "audio": { "file": "audio/s9.mp3", "duration_ms": 2600, "words": [] }
    }
  ]
}
```

## Field notes

- Coordinates are **normalized 0-1** relative to the source frame, so they survive resolution changes.
- `kind`: `intro` | `step` | `outro`.
- `source_range_ms`: the slice of the original recording used by the scene.
- `retime.mode`: `speed` | `trim` | `hold` | `none`. Renderer must obey the limits in the architecture doc (max 2x speed-up of idle, max 1.25x on cursor travel, max 1.5s hold).
- `zoom.rect`: `[x, y, w, h]` of the region to frame. Optional; absent means full frame.
- `clicks`: from local detection, user-editable.
- `confidence`: powers the editor's "review this line" flags. `narration_grounded=false` means the line makes a claim not found in knowledge or on screen.

## Validation rules

1. `sum(scene effective durations)` within 10% of `target_duration_s`.
2. Every non-intro/outro scene has a `source_range_ms` inside `source.duration_ms`.
3. Scene source ranges are ordered and non-overlapping unless explicitly marked.
4. All colors are valid hex and meet a minimum contrast ratio against caption background (checked at brand-kit save).
5. Narration words per second within 2-3.2 for the chosen voice, otherwise warn.

## Analysis output (stage 3-4, before scripting)

```json
{
  "observed_steps": [
    {
      "id": "o1",
      "range_ms": [3000, 11500],
      "screen": "Integrations page",
      "action": "Click 'Connect' on the Postgres card",
      "ui_elements": ["Integrations", "Postgres card", "Connect button"],
      "clicks": [{ "t_ms": 4800, "x": 0.71, "y": 0.27 }],
      "idle": [[7000, 9500]]
    }
  ]
}
```

The script stage consumes `observed_steps` and the knowledge doc, and emits scenes.
