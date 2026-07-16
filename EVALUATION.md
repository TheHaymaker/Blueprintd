# Blueprintd — a critical evaluation for service-design practitioners

*What this tool is worth to someone who blueprints services for a living, measured
against the canon (Shostack, Bitner, Nielsen Norman Group, *This Is Service Design
Doing*) and the best-in-class tools — and where it should go next.*

---

## 1. What Blueprintd is

Blueprintd turns service blueprinting — normally a facilitated whiteboard workshop —
into **asynchronous, natural-language collaboration across an organization.** A
practitioner creates a blueprint, sends its URL to stakeholders, and each one amends
it in plain English. Under the hood it is a git-backed store (one JSON file per
blueprint), an AI editing loop constrained to a fixed set of typed operations, and a
single canonical vocabulary (`lib/schema.js`) that serves simultaneously as the data
model, the validator, the AI tool definitions, and the system-prompt reference.

## 2. Where it is genuinely strong

Three things here are ahead of the market, not behind it:

- **It enforces the method instead of offering a blank canvas.** Miro, Mural, and
  FigJam let you draw *anything* and call it a blueprint; fidelity depends entirely on
  the facilitator. Blueprintd ships the five canonical lanes (incl. Physical Evidence),
  the three lines in their correct adjacencies, and an **alias vocabulary** so
  "front of house" → frontstage, "touchpoint" → customer actions, "BOH" → backstage.
  A stakeholder can't accidentally invent a sixth lane. For teaching and for keeping
  distributed contributors on-method, this is a real asset.

- **AI editing that can't corrupt the artifact.** The model *only* calls typed tools
  (`add_step`, `link_steps`, `set_context`, …); it never writes freeform text into the
  board (`lib/ai.js` `runChatEdit`). Every op is applied to a working copy and
  re-validated, and validation failures are fed back for self-correction. That is a far
  safer AI-authoring pattern than "LLM edits a document."

- **Git-attributed change history is the standout innovation.** Every accepted edit —
  from chat *or* direct manipulation — is a real commit attributed to the stakeholder,
  browsable in the History panel, diffable, and restorable (`lib/store.js`,
  `lib/diff.js`). No mainstream blueprinting tool gives you *"who changed this lane,
  when, and what did it look like before"* as first-class, revertable history. For a
  cross-functional artifact that many hands touch, this directly serves the real
  collaboration problem.

## 3. The best-in-class bar

What a working blueprint is *for*, per the people who defined the practice:

- **Lynn Shostack (1984, HBR "Designing Services That Deliver").** The blueprint was
  invented to expose **fail points** and **time/wait** in a process — not to draw lanes.
  Identifying where the service *breaks* and where the customer *waits* is the original
  point of the diagram.
- **Bitner, Ostrom & Morgan (2008).** Codified the five components (customer actions,
  onstage/frontstage, backstage, support processes, physical evidence) and the emphasis
  on **physical evidence** at every touchpoint.
- **Nielsen Norman Group.** A blueprint always depicts **one scenario for one
  persona/journey**; it is the "behind the scenes" companion to a journey map. NN/g also
  stresses **arrows as the line of interaction complexity**, and secondary lanes for
  **metrics, emotion, and time**.
- **Stickdorn et al., *This Is Service Design Doing*.** Blueprints are living,
  evidence-based artifacts used to locate **pain points**, ownership gaps, and
  redundancies — a decision tool, not documentation.

Best-in-class tools reflect this. **Smaply, TheyDo, Custellence, UXPressia** offer
linked personas and journey maps, an **emotion/experience curve**, **KPI/metrics
lanes**, **opportunity and pain flags**, image evidence, and stakeholder-friendly
exports. **Miro/Mural/FigJam** are weaker on method but strong on facilitation, sticky
notes, voting, and embedding photos.

## 4. Critical gap analysis

Blueprintd (before this change) modelled the **structural skeleton** faithfully but
omitted the **analytical/experiential layers** that turn a swimlane diagram into a
decision-making blueprint.

| Capability | In Blueprintd? | Why practitioners need it | Cost to add here |
|---|---|---|---|
| Fail points / wait points | **Added (Tier 1)** | Shostack's original purpose: find where the service breaks/stalls | Low — step attribute |
| Customer emotion / sentiment | **Added (Tier 1)** | Locate where experience degrades; the emotion curve | Low — step attribute |
| Pain points / moments of truth | **Added (Tier 1)** | Prioritize what to fix; NN/g + TiSDD staple | Low — step attribute |
| Ownership / accountable role | **Added (Tier 1)** | Turn findings into action; expose ownership gaps | Low — step attribute |
| Duration / time | **Added (Tier 1, textual)** | Shostack's time axis; SLAs, wait analysis | Low — step attribute |
| Persona + scenario binding | **Added (Tier 1)** | A blueprint depicts *one persona, one scenario* (NN/g) | Low — blueprint metadata |
| Metrics / KPIs (values) | No (Tier 2) | Cost, drop-off, CSAT per step → prioritization | Medium — typed values + summary |
| Marker-based "issues" overview | No (Tier 2) | See every fail/pain point at a glance across the board | Low–medium — derived view |
| Rich image / PNG export | No (Tier 2) | Share with execs who won't open the app | Medium |
| Per-step comments / discussion | No (Tier 2) | Async critique without editing the artifact | Medium |
| Structured physical evidence (images) | No (Tier 3) | Evidence is a *thing you can see*, not a text label | Larger — uploads/storage |
| Channels (phone/web/in-person) | No (Tier 3) | Omnichannel services need channel per touchpoint | Medium |
| Linked persona/journey-map objects | No (Tier 3) | Blueprint ↔ journey ↔ persona as first-class links | Larger |
| Drag-and-drop reordering | No (Tier 3) | Table-stakes canvas ergonomics | Medium |

## 5. Prioritized roadmap

**Tier 1 — the analytical layer (shipped in this change).** Step markers
(`fail_point`, `wait`, `pain_point`, `moment_of_truth`), customer `emotion`, step
`owner` and `duration`, and blueprint-level `persona` + `scenario`. High practitioner
impact at low cost, because the single-source-of-truth architecture makes new
attributes flow automatically into the model, validator, AI tools, prompt, and history
diff. The AI speaks all of them in natural language, and the hotel template now
demonstrates them.

**Tier 2 — from "flag" to "prioritize."** Per-step metric *values* (cost, drop-off,
CSAT) with a metrics/issues summary panel; a derived "issues" overview listing every
marked step; PNG/canvas export; per-step comment threads (already on the repo roadmap).

**Tier 3 — from "diagram" to "system of record."** Structured image evidence,
channels per touchpoint, explicit persona and journey-map objects with cross-blueprint
linkage (shared support-process lanes across journeys), and drag-and-drop.

## 6. Bottom line

**Blueprintd's delivery model is ahead of the market; its content model was behind
it.** The git-attributed, AI-mediated, method-enforcing collaboration layer is
genuinely novel and solves the real problem of getting many stakeholders to co-own one
blueprint. But until this change the artifact they co-owned was a *correct swimlane
diagram*, not a *decision tool* — it drew the service faithfully without capturing
where it fails, where it hurts, who owns it, or whose journey it even depicts.

The Tier-1 analytical layer closes that gap directly and cheaply, moving the tool from
"draws a blueprint correctly" to "helps a team decide what to fix." Tiers 2–3 are about
turning those decisions into tracked, shareable, cross-linked work — the difference
between a good blueprinting tool and a service-design system of record.
