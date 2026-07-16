# blueprintd

Collaborative, git-versioned service blueprints edited through an AI chat interface. Create a blueprint, send its URL to stakeholders across the org, and let each of them amend it in natural language. Every accepted change is a git commit — attributed to the stakeholder, browsable in the history panel, and viewable at any past revision.

## How it works

- **One repo, one file per blueprint.** An isomorphic-git repository lives on a mounted volume at `DATA_DIR/repo`. Each blueprint is `blueprints/<id>.json`.
- **Chat → tools → commit.** The chat endpoint sends the current blueprint plus the canonical language to the Anthropic API with a fixed set of tools (`add_phase`, `add_step`, `link_steps`, …). The model never edits freeform text; it can only call tools. Applied operations are validated, then committed with the stakeholder's name as git author.
- **Async collaboration.** No websockets. Each edit is a commit; other stakeholders see it on refresh. Commits are serialized server-side so concurrent chats never interleave.
- **History = git log.** The History tab lists every commit that touched the blueprint; clicking one renders that exact revision read-only.

## The canonical language

Defined once in `lib/schema.js` and used as the data model, the validator, the AI tool definitions, and the system-prompt reference — so vocabulary like "front of house" always lands in the right place.

| Lane id | Name | Aliases users can say |
|---|---|---|
| `physical_evidence` | Physical Evidence | evidence, artifacts, props |
| `customer_actions` | Customer Actions | customer, touchpoints, customer journey |
| `frontstage` | Frontstage | front of house, FOH, visible actions |
| `backstage` | Backstage | back of house, BOH, invisible actions |
| `support_processes` | Support Processes | systems, system dependencies, backend |

Plus the three classic lines (interaction / visibility / internal interaction), drawn and labeled on the canvas. Phases are journey stages (columns). Links are `flow` (sequence) or `dependency` (system dependency).

To extend the vocabulary, edit `LANES`/`OPS`/`TOOL_DEFINITIONS` in `lib/schema.js` — everything downstream (validation, AI tools, prompt, rendering labels) picks it up.

## Run locally

```bash
npm install
ANTHROPIC_API_KEY=sk-ant-... npm start
# → http://localhost:3000
npm test   # smoke test, no API key needed
```

## Deploy to Fly.io

isomorphic-git needs a persistent filesystem, which is why Fly (volume) beats Netlify (stateless functions) here.

```bash
fly launch --no-deploy        # accepts the provided Dockerfile + fly.toml
fly volumes create blueprint_data --size 1
fly secrets set ANTHROPIC_API_KEY=sk-ant-...
fly deploy
```

Notes:
- Keep the machine count at **1**. The git repo lives on one volume; multiple machines would each have their own copy.
- `auto_stop_machines` is on — the app sleeps when idle and wakes on request; the volume persists.
- Put your SSO in front of it however your org does (Fly supports this via a proxy, or front it with your existing gateway).
- Optional env: `ANTHROPIC_MODEL` (defaults to `claude-sonnet-4-6`), `PORT`, `DATA_DIR`.

## Project layout

```
server.js            Express app: pages + JSON API
lib/schema.js        Canonical language: lanes, lines, ops, tools, validation
lib/store.js         isomorphic-git store: commits, history, read-at-revision
lib/ai.js            Anthropic tool-use loop
public/              Index + blueprint pages (no build step, vanilla JS)
test/smoke.js        Ops + git store smoke test
Dockerfile, fly.toml Deployment
```

## Roadmap ideas

- SVG arrows between linked steps (links currently render as chips on cards)
- Per-commit visual diff (highlight added/removed steps between two revisions)
- Blueprint export (PNG/PDF) for decks
- `git push` mirroring to your org's remote for backup
