# blueprintd — Plan

A working plan for **blueprintd**: collaborative, git-versioned service blueprints edited through an AI chat interface. This document captures the vision, the current state of the initial commit, and the roadmap.

## Vision

Service blueprinting is normally a facilitated workshop exercise: one person drives a whiteboard while stakeholders call out changes. blueprintd turns that into **async, natural-language collaboration**. Anyone in the org opens a blueprint URL, describes a change in plain English ("add a refund step in backstage after the return is scanned"), and the AI translates it into a validated structural edit. Every accepted change is a git commit attributed to its author — so the blueprint carries its own review history.

Three principles:

1. **The model never writes freeform text into the artifact.** It can only call a fixed set of tools (`add_phase`, `add_step`, `link_steps`, …). Structure stays valid; vocabulary stays canonical.
2. **Every change is a commit.** History is `git log`, attribution is git author, and any past revision is viewable read-only.
3. **One canonical language, defined once.** `lib/schema.js` is the single source of truth for the data model, the validator, the AI tool definitions, and the system-prompt reference.

## Current state (initial commit)

The initial commit is a complete, test-passing MVP:

| Area | File | Status |
|---|---|---|
| Canonical language (lanes, lines, ops, tool defs, validation) | `lib/schema.js` | ✅ Done |
| isomorphic-git store (commit, history, read-at-revision) | `lib/store.js` | ✅ Done |
| Anthropic tool-use loop | `lib/ai.js` | ✅ Done |
| Express app: pages + JSON API | `server.js` | ✅ Done |
| Frontend (index + blueprint canvas, chat, history) | `public/` | ✅ Done |
| Smoke test (ops + git store, no API key needed) | `test/smoke.js` | ✅ Passing |
| Deployment (Docker + Fly volume) | `Dockerfile`, `fly.toml` | ✅ Done |

The canonical language ships with the five standard blueprint lanes (physical evidence, customer actions, frontstage, backstage, support processes), the three classic lines (interaction / visibility / internal interaction), phases as journey columns, and `flow` / `dependency` links.

## Architecture at a glance

```
Browser (vanilla JS, no build step)
   │  fetch /api/blueprints/:id/chat  { message, author }
   ▼
server.js (Express)
   │  runChatEdit(blueprint, message, author)
   ▼
lib/ai.js ──► Anthropic API (tool use loop) ──► ops
   │  validate + apply ops (lib/schema.js)
   ▼
lib/store.js ──► isomorphic-git repo on DATA_DIR/repo
                 one commit per accepted edit, git author = stakeholder
```

## Roadmap

See `EVALUATION.md` for a critique against service-design practice (Shostack, Bitner, NN/g, TiSDD) and a tiered roadmap. The **analytical layer is now shipped**: step markers (fail point, wait, pain point, moment of truth), customer emotion, step owner and duration, and blueprint-level persona + scenario — all backward-compatible and understood by the AI.

Near-term, in rough priority order:

- **Per-step metrics/KPI values** (cost, drop-off, CSAT) plus a metrics/issues summary panel.
- **Blueprint export (PNG).** Rich canvas render in addition to print-to-PDF, for putting blueprints into decks.
- **`git push` mirroring.** Back the on-volume repo up to the org's remote.

Later / exploratory:

- Extend the canonical vocabulary further — the schema is designed so everything downstream picks it up from one edit (`LANES`/`MARKERS`/`EMOTIONS`/`OPS`).
- Comment threads on individual steps; per-step git blame.
- Structured image evidence, channels per touchpoint, explicit persona/journey-map objects.
- SSO integration guidance baked into deploy docs.
- Multi-blueprint linking (shared support-process lanes across journeys).

## Non-goals (for now)

- Real-time / websocket co-editing. Async-via-commit is deliberate; it keeps the model simple and the history clean.
- A build pipeline for the frontend. Vanilla JS with no bundler is a feature, not a limitation.
- Horizontal scaling. The git repo lives on a single volume; the machine count stays at 1.

## How to extend the language

Edit `LANES` / `OPS` / `TOOL_DEFINITIONS` in `lib/schema.js`. Validation, AI tool definitions, the system prompt, and rendering labels all read from these, so a single edit propagates everywhere.
