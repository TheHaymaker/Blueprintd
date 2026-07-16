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

### The analytical layer

Structure alone is a swimlane diagram; these attributes make it a decision tool. All are optional and backward-compatible.

- **Markers** on a step — the notation practitioners reason with: `fail_point` and `wait` (from Shostack's original blueprint), plus `pain_point` and `moment_of_truth`. Rendered as colored badges; filterable from the toolbar.
- **Emotion** — customer sentiment per step (`frustrated`→`delighted`, scored −2…+2), mainly on customer actions. Rendered as an emoji.
- **Owner** and **duration** — the accountable role/team and a human-readable time on any step.
- **Persona** and **scenario** — set via `set_context`; a blueprint should depict *one persona living one scenario*. Shown in the context bar under the title.

The AI understands all of these in natural language ("mark the queue as a wait and a pain point", "customers are frustrated here", "owned by Front Desk", "set the persona to a late business traveler").

To extend the vocabulary, edit `LANES`/`MARKERS`/`EMOTIONS`/`OPS`/`TOOL_DEFINITIONS` in `lib/schema.js` — everything downstream (validation, AI tools, prompt, rendering labels) picks it up.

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

## Quality-of-life features

Beyond chat editing, the UI supports:

- **Direct editing.** Click any step to edit/move/delete it, click a phase header to
  rename/reorder/remove it, and use the per-cell **+ step** button — every action commits
  through the same canonical ops (no AI), so attribution and history are unchanged.
- **Undo & restore.** *Undo last change* in the header, or open History and *Restore this
  revision* to roll back — each is a new commit, nothing is lost.
- **Per-commit diff.** Selecting a revision highlights the steps it added / edited / moved and
  summarizes the change count.
- **SVG connectors.** Linked steps are drawn as arrows on the canvas (flow solid, dependency
  dashed).
- **Zoom & filter.** Fit-to-width / zoom controls for large boards, plus filter-by-lane,
  filter-by-system, and free-text dimming.
- **Templates & onboarding.** Start a blueprint from a scaffold (Hotel check-in, Claims intake,
  SaaS onboarding), set your name once via the identity chip, and tap starter prompt chips on a
  blank board.
- **Streaming chat.** Chat edits stream each applied op live, then the reply (one commit per turn).
- **Export.** *Export* prints the board (Save as PDF) with the app chrome stripped out.
- **Home management.** Search, rename, and archive blueprints from the index.

## Roadmap ideas

See `EVALUATION.md` for a full critique of the tool against service-design practice and a tiered roadmap. Near-term:

- Per-step metrics/KPI values (cost, drop-off, CSAT) and a metrics/issues summary
- Rich PNG export (canvas render) in addition to print-to-PDF
- Comment threads on individual steps; per-step git blame (who added each step)
- Structured image evidence, channels, and explicit persona/journey-map objects with cross-blueprint linkage
- `git push` mirroring to your org's remote for backup
