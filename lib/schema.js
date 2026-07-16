// ---------------------------------------------------------------------------
// The canonical service-blueprint language.
//
// This file is the single source of truth for the domain vocabulary. It is
// used three ways:
//   1. As the data model + validator for blueprint JSON stored in git.
//   2. As the tool definitions handed to the AI, so natural language maps
//      onto a fixed set of structural operations.
//   3. As the reference text embedded in the AI system prompt, so users can
//      invoke terms like "front of house" or "line of visibility" directly.
// ---------------------------------------------------------------------------

import { randomUUID } from "node:crypto";

export const LANES = [
  {
    id: "physical_evidence",
    name: "Physical Evidence",
    aliases: ["evidence", "artifacts", "props"],
    description:
      "Tangible or digital artifacts the customer encounters: receipts, emails, signage, screens, packaging.",
  },
  {
    id: "customer_actions",
    name: "Customer Actions",
    aliases: ["customer", "customer journey", "touchpoints"],
    description:
      "Steps the customer performs. Every customer touchpoint lives in this lane.",
  },
  {
    id: "frontstage",
    name: "Frontstage",
    aliases: ["front of house", "foh", "front-of-house", "visible actions"],
    description:
      "Employee or interface actions the customer can see: staff interactions, UI responses, notifications.",
  },
  {
    id: "backstage",
    name: "Backstage",
    aliases: ["back of house", "boh", "back-of-house", "invisible actions"],
    description:
      "Employee actions invisible to the customer: prep work, approvals, manual processing.",
  },
  {
    id: "support_processes",
    name: "Support Processes",
    aliases: ["systems", "system dependencies", "infrastructure", "backend"],
    description:
      "Internal systems and third parties that support the service: databases, CRMs, payment processors, vendors.",
  },
];

export const LANE_IDS = LANES.map((l) => l.id);

// The three lines of a classic service blueprint, drawn between lanes.
export const LINES = [
  { id: "line_of_interaction", name: "Line of Interaction", between: ["customer_actions", "frontstage"] },
  { id: "line_of_visibility", name: "Line of Visibility", between: ["frontstage", "backstage"] },
  { id: "line_of_internal_interaction", name: "Line of Internal Interaction", between: ["backstage", "support_processes"] },
];

export function laneFromText(text) {
  if (!text) return null;
  const t = String(text).toLowerCase().trim();
  for (const lane of LANES) {
    if (lane.id === t || lane.name.toLowerCase() === t) return lane.id;
    if (lane.aliases.some((a) => a === t)) return lane.id;
  }
  return null;
}

// The analytical layer. Markers flag *what a step means for the experience* —
// the notation service designers actually reason with. fail_point and wait
// come straight from Lynn Shostack's original blueprint; pain_point and
// moment_of_truth are the standard modern additions (NN/g, TiSDD).
export const MARKERS = [
  {
    id: "fail_point",
    name: "Fail point",
    symbol: "F",
    aliases: ["fail", "failure", "failure point", "breakpoint", "break point"],
    description: "A step where the service commonly fails or breaks down.",
  },
  {
    id: "wait",
    name: "Wait",
    symbol: "W",
    aliases: ["waiting", "delay", "queue", "wait time", "bottleneck"],
    description: "A step where the customer waits or the process stalls.",
  },
  {
    id: "pain_point",
    name: "Pain point",
    symbol: "!",
    aliases: ["pain", "friction", "frustration point", "problem"],
    description: "A step that causes customer frustration or excess effort.",
  },
  {
    id: "moment_of_truth",
    name: "Moment of truth",
    symbol: "★",
    aliases: ["mot", "moment", "key moment", "make or break", "make-or-break"],
    description:
      "A make-or-break interaction that disproportionately shapes how the customer judges the whole service.",
  },
];

export const MARKER_IDS = MARKERS.map((m) => m.id);

export function markerFromText(text) {
  if (!text) return null;
  const raw = String(text).toLowerCase().trim();
  const underscored = raw.replace(/\s+/g, "_");
  for (const m of MARKERS) {
    if (m.id === raw || m.id === underscored) return m.id;
    if (m.name.toLowerCase() === raw) return m.id;
    if (m.aliases.some((a) => a === raw)) return m.id;
  }
  return null;
}

// Customer sentiment at a step, as a small ordered enum mapped to a score so a
// future emotion curve is derivable. Most meaningful on customer_actions.
export const EMOTIONS = [
  { id: "frustrated", score: -2, emoji: "😠", label: "Frustrated" },
  { id: "unhappy", score: -1, emoji: "🙁", label: "Unhappy" },
  { id: "neutral", score: 0, emoji: "😐", label: "Neutral" },
  { id: "happy", score: 1, emoji: "🙂", label: "Happy" },
  { id: "delighted", score: 2, emoji: "😀", label: "Delighted" },
];

export const EMOTION_IDS = EMOTIONS.map((e) => e.id);

const EMOTION_ALIASES = {
  angry: "frustrated", furious: "frustrated", frustration: "frustrated",
  annoyed: "unhappy", sad: "unhappy", unhappy: "unhappy",
  ok: "neutral", okay: "neutral", fine: "neutral", indifferent: "neutral",
  satisfied: "happy", pleased: "happy", glad: "happy", positive: "happy",
  delight: "delighted", excited: "delighted", thrilled: "delighted",
};

// Returns "" for an explicit clear (empty/null), a valid id, or null if the
// value cannot be resolved (so callers can reject it).
export function emotionFromText(value) {
  if (value === undefined || value === null || value === "") return "";
  const raw = String(value).toLowerCase().trim();
  if (raw === "") return "";
  if (EMOTION_IDS.includes(raw)) return raw;
  if (EMOTION_ALIASES[raw]) return EMOTION_ALIASES[raw];
  const n = Number(raw);
  if (!Number.isNaN(n)) {
    const found = EMOTIONS.find((e) => e.score === n);
    if (found) return found.id;
  }
  return null;
}

export function emptyBlueprint({ id, title }) {
  return {
    id,
    title: title || "Untitled service",
    createdAt: new Date().toISOString(),
    persona: "",   // whose experience this blueprint depicts
    scenario: "",  // the specific journey/scenario being blueprinted
    phases: [], // ordered journey stages (columns): { id, name }
    // { id, phaseId, lane, label, description, systems: [], markers: [], emotion, owner, duration }
    steps: [],
    links: [],  // { id, fromStepId, toStepId, type: "flow" | "dependency", label }
  };
}

// --- Validation --------------------------------------------------------------

export function validateBlueprint(bp) {
  const errors = [];
  if (!bp || typeof bp !== "object") return ["Blueprint is not an object."];
  if (!bp.id) errors.push("Missing id.");
  if (typeof bp.title !== "string" || !bp.title.trim()) errors.push("Missing title.");
  if (bp.persona !== undefined && typeof bp.persona !== "string") errors.push("persona must be a string.");
  if (bp.scenario !== undefined && typeof bp.scenario !== "string") errors.push("scenario must be a string.");
  const phaseIds = new Set();
  for (const p of bp.phases || []) {
    if (!p.id || !p.name) errors.push(`Phase missing id or name: ${JSON.stringify(p)}`);
    if (phaseIds.has(p.id)) errors.push(`Duplicate phase id ${p.id}`);
    phaseIds.add(p.id);
  }
  const stepIds = new Set();
  for (const s of bp.steps || []) {
    if (!s.id || !s.label) errors.push(`Step missing id or label: ${JSON.stringify(s)}`);
    if (stepIds.has(s.id)) errors.push(`Duplicate step id ${s.id}`);
    stepIds.add(s.id);
    if (!LANE_IDS.includes(s.lane)) errors.push(`Step "${s.label}" has unknown lane "${s.lane}".`);
    if (!phaseIds.has(s.phaseId)) errors.push(`Step "${s.label}" references unknown phase "${s.phaseId}".`);
    if (s.emotion && !EMOTION_IDS.includes(s.emotion))
      errors.push(`Step "${s.label}" has unknown emotion "${s.emotion}".`);
    if (s.markers !== undefined) {
      if (!Array.isArray(s.markers)) errors.push(`Step "${s.label}" markers must be an array.`);
      else for (const m of s.markers)
        if (!MARKER_IDS.includes(m)) errors.push(`Step "${s.label}" has unknown marker "${m}".`);
    }
  }
  for (const l of bp.links || []) {
    if (!stepIds.has(l.fromStepId) || !stepIds.has(l.toStepId))
      errors.push(`Link ${l.id || "?"} references a missing step.`);
    if (!["flow", "dependency"].includes(l.type))
      errors.push(`Link ${l.id || "?"} has unknown type "${l.type}".`);
  }
  return errors;
}

// --- Operations (the verbs of the canonical language) ------------------------

function findPhase(bp, ref) {
  if (!ref) return null;
  return (
    bp.phases.find((p) => p.id === ref) ||
    bp.phases.find((p) => p.name.toLowerCase() === String(ref).toLowerCase()) ||
    null
  );
}

function findStep(bp, ref) {
  if (!ref) return null;
  return (
    bp.steps.find((s) => s.id === ref) ||
    bp.steps.find((s) => s.label.toLowerCase() === String(ref).toLowerCase()) ||
    null
  );
}

function clampPosition(pos, len) {
  if (pos === undefined || pos === null) return len;
  return Math.max(0, Math.min(len, Number(pos)));
}

// Coerce a caller-supplied markers array into deduped canonical ids, throwing
// on anything unrecognized. Returns undefined when the caller omitted markers.
function normalizeMarkers(markers) {
  if (markers === undefined) return undefined;
  if (!Array.isArray(markers)) throw new Error("markers must be an array.");
  const out = [];
  for (const m of markers) {
    const id = markerFromText(m);
    if (!id) throw new Error(`Unknown marker "${m}". Valid markers: ${MARKER_IDS.join(", ")}.`);
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

// Returns undefined (omitted), "" (cleared), or a valid id; throws otherwise.
function normalizeEmotion(value) {
  if (value === undefined) return undefined;
  const id = emotionFromText(value);
  if (id === null) throw new Error(`Unknown emotion "${value}". Valid emotions: ${EMOTION_IDS.join(", ")}.`);
  return id;
}

// Each op mutates a deep copy owned by the caller and returns a short summary
// string, or throws with a human-readable error the AI can react to.
export const OPS = {
  set_title(bp, { title }) {
    if (!title || !String(title).trim()) throw new Error("title is required");
    bp.title = String(title).trim();
    return `Renamed blueprint to “${bp.title}”`;
  },

  add_phase(bp, { name, position }) {
    if (!name) throw new Error("name is required");
    if (findPhase(bp, name)) throw new Error(`A phase named "${name}" already exists.`);
    const phase = { id: `ph_${randomUUID().slice(0, 8)}`, name: String(name).trim() };
    bp.phases.splice(clampPosition(position, bp.phases.length), 0, phase);
    return `Added phase “${phase.name}”`;
  },

  rename_phase(bp, { phase, name }) {
    const p = findPhase(bp, phase);
    if (!p) throw new Error(`Phase "${phase}" not found.`);
    if (!name) throw new Error("name is required");
    const old = p.name;
    p.name = String(name).trim();
    return `Renamed phase “${old}” to “${p.name}”`;
  },

  move_phase(bp, { phase, position }) {
    const p = findPhase(bp, phase);
    if (!p) throw new Error(`Phase "${phase}" not found.`);
    bp.phases = bp.phases.filter((x) => x.id !== p.id);
    bp.phases.splice(clampPosition(position, bp.phases.length), 0, p);
    return `Moved phase “${p.name}”`;
  },

  remove_phase(bp, { phase }) {
    const p = findPhase(bp, phase);
    if (!p) throw new Error(`Phase "${phase}" not found.`);
    const removedSteps = bp.steps.filter((s) => s.phaseId === p.id);
    const removedIds = new Set(removedSteps.map((s) => s.id));
    bp.phases = bp.phases.filter((x) => x.id !== p.id);
    bp.steps = bp.steps.filter((s) => s.phaseId !== p.id);
    bp.links = bp.links.filter((l) => !removedIds.has(l.fromStepId) && !removedIds.has(l.toStepId));
    return `Removed phase “${p.name}” and ${removedSteps.length} step(s)`;
  },

  set_context(bp, { persona, scenario }) {
    const changed = [];
    if (persona !== undefined) { bp.persona = String(persona).trim(); changed.push("persona"); }
    if (scenario !== undefined) { bp.scenario = String(scenario).trim(); changed.push("scenario"); }
    if (!changed.length) throw new Error("Provide persona and/or scenario.");
    return `Set blueprint ${changed.join(" and ")}`;
  },

  add_step(bp, { phase, lane, label, description, systems, markers, emotion, owner, duration }) {
    const p = findPhase(bp, phase);
    if (!p) throw new Error(`Phase "${phase}" not found. Add it first with add_phase.`);
    const laneId = laneFromText(lane);
    if (!laneId) throw new Error(`Unknown lane "${lane}". Valid lanes: ${LANE_IDS.join(", ")}.`);
    if (!label) throw new Error("label is required");
    const step = {
      id: `st_${randomUUID().slice(0, 8)}`,
      phaseId: p.id,
      lane: laneId,
      label: String(label).trim(),
      description: description ? String(description).trim() : "",
      systems: Array.isArray(systems) ? systems.map(String) : [],
      markers: normalizeMarkers(markers) || [],
      emotion: normalizeEmotion(emotion) || "",
      owner: owner ? String(owner).trim() : "",
      duration: duration ? String(duration).trim() : "",
    };
    bp.steps.push(step);
    return `Added “${step.label}” to ${laneId} / ${p.name}`;
  },

  update_step(bp, { step, label, description, systems, lane, phase, markers, emotion, owner, duration }) {
    const s = findStep(bp, step);
    if (!s) throw new Error(`Step "${step}" not found.`);
    if (label) s.label = String(label).trim();
    if (description !== undefined) s.description = String(description).trim();
    if (systems !== undefined) s.systems = Array.isArray(systems) ? systems.map(String) : s.systems;
    if (lane) {
      const laneId = laneFromText(lane);
      if (!laneId) throw new Error(`Unknown lane "${lane}".`);
      s.lane = laneId;
    }
    if (phase) {
      const p = findPhase(bp, phase);
      if (!p) throw new Error(`Phase "${phase}" not found.`);
      s.phaseId = p.id;
    }
    if (markers !== undefined) s.markers = normalizeMarkers(markers);
    if (emotion !== undefined) s.emotion = normalizeEmotion(emotion);
    if (owner !== undefined) s.owner = String(owner).trim();
    if (duration !== undefined) s.duration = String(duration).trim();
    return `Updated step “${s.label}”`;
  },

  remove_step(bp, { step }) {
    const s = findStep(bp, step);
    if (!s) throw new Error(`Step "${step}" not found.`);
    bp.steps = bp.steps.filter((x) => x.id !== s.id);
    bp.links = bp.links.filter((l) => l.fromStepId !== s.id && l.toStepId !== s.id);
    return `Removed step “${s.label}”`;
  },

  link_steps(bp, { from, to, type, label }) {
    const a = findStep(bp, from);
    const b = findStep(bp, to);
    if (!a) throw new Error(`Step "${from}" not found.`);
    if (!b) throw new Error(`Step "${to}" not found.`);
    const t = type === "dependency" ? "dependency" : "flow";
    if (bp.links.some((l) => l.fromStepId === a.id && l.toStepId === b.id && l.type === t))
      return `Link already exists between “${a.label}” and “${b.label}”`;
    bp.links.push({
      id: `ln_${randomUUID().slice(0, 8)}`,
      fromStepId: a.id,
      toStepId: b.id,
      type: t,
      label: label ? String(label).trim() : "",
    });
    return `Linked “${a.label}” → “${b.label}” (${t})`;
  },

  unlink_steps(bp, { from, to }) {
    const a = findStep(bp, from);
    const b = findStep(bp, to);
    if (!a || !b) throw new Error("One of the steps was not found.");
    const before = bp.links.length;
    bp.links = bp.links.filter((l) => !(l.fromStepId === a.id && l.toStepId === b.id));
    if (bp.links.length === before) throw new Error("No link exists between those steps.");
    return `Unlinked “${a.label}” → “${b.label}”`;
  },
};

// --- Tool definitions handed to the AI ---------------------------------------

const laneEnumDesc = `One of: ${LANES.map((l) => `${l.id} (${l.name}; aliases: ${l.aliases.join(", ")})`).join("; ")}`;

export const TOOL_DEFINITIONS = [
  {
    name: "set_title",
    description: "Rename the whole blueprint.",
    input_schema: {
      type: "object",
      properties: { title: { type: "string" } },
      required: ["title"],
    },
  },
  {
    name: "add_phase",
    description:
      "Add a journey phase (a column, e.g. 'Discover', 'Book', 'Arrive'). Use position 0 to insert first.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string" },
        position: { type: "integer", description: "0-based index; omit to append" },
      },
      required: ["name"],
    },
  },
  {
    name: "rename_phase",
    description: "Rename a phase. Reference by id or current name.",
    input_schema: {
      type: "object",
      properties: { phase: { type: "string" }, name: { type: "string" } },
      required: ["phase", "name"],
    },
  },
  {
    name: "move_phase",
    description: "Reorder a phase to a new 0-based position.",
    input_schema: {
      type: "object",
      properties: { phase: { type: "string" }, position: { type: "integer" } },
      required: ["phase", "position"],
    },
  },
  {
    name: "remove_phase",
    description: "Delete a phase and all steps in it. Reference by id or name.",
    input_schema: {
      type: "object",
      properties: { phase: { type: "string" } },
      required: ["phase"],
    },
  },
  {
    name: "set_context",
    description:
      "Set the blueprint's persona (whose experience) and/or scenario (the specific journey this blueprint depicts). A blueprint should describe one persona living one scenario; use this when a stakeholder names them.",
    input_schema: {
      type: "object",
      properties: {
        persona: { type: "string", description: "e.g. 'Business traveler arriving late'" },
        scenario: { type: "string", description: "e.g. 'Books online, checks in at the front desk'" },
      },
    },
  },
  {
    name: "add_step",
    description: `Add a step to a lane within a phase. Lane: ${laneEnumDesc}. Customer touchpoints go in customer_actions; front of house goes in frontstage; back of house goes in backstage; systems go in support_processes.`,
    input_schema: {
      type: "object",
      properties: {
        phase: { type: "string", description: "Phase id or name" },
        lane: { type: "string" },
        label: { type: "string", description: "Short verb-first label" },
        description: { type: "string" },
        systems: { type: "array", items: { type: "string" }, description: "Named systems this step touches" },
        markers: {
          type: "array",
          items: { type: "string", enum: MARKER_IDS },
          description: "Analytical flags: fail_point (breaks down), wait (customer waits), pain_point (friction), moment_of_truth (make-or-break).",
        },
        emotion: {
          type: "string",
          enum: EMOTION_IDS,
          description: "Customer sentiment at this step; use mainly on customer_actions.",
        },
        owner: { type: "string", description: "Role or team accountable for the step, e.g. 'Front Desk'." },
        duration: { type: "string", description: "Human-readable duration, e.g. '~2 min', '24 h SLA'." },
      },
      required: ["phase", "lane", "label"],
    },
  },
  {
    name: "update_step",
    description:
      "Edit a step's label, description, systems, lane, phase, markers, emotion, owner, or duration. Reference by id or label. Pass an empty markers array or empty emotion string to clear them.",
    input_schema: {
      type: "object",
      properties: {
        step: { type: "string" },
        label: { type: "string" },
        description: { type: "string" },
        systems: { type: "array", items: { type: "string" } },
        lane: { type: "string" },
        phase: { type: "string" },
        markers: { type: "array", items: { type: "string", enum: MARKER_IDS } },
        emotion: { type: "string", enum: EMOTION_IDS },
        owner: { type: "string" },
        duration: { type: "string" },
      },
      required: ["step"],
    },
  },
  {
    name: "remove_step",
    description: "Delete a step (and any links touching it). Reference by id or label.",
    input_schema: {
      type: "object",
      properties: { step: { type: "string" } },
      required: ["step"],
    },
  },
  {
    name: "link_steps",
    description:
      "Connect two steps. type 'flow' = sequence; type 'dependency' = system dependency across the lines (e.g. frontstage step depends on a support_processes system).",
    input_schema: {
      type: "object",
      properties: {
        from: { type: "string" },
        to: { type: "string" },
        type: { type: "string", enum: ["flow", "dependency"] },
        label: { type: "string" },
      },
      required: ["from", "to"],
    },
  },
  {
    name: "unlink_steps",
    description: "Remove the link between two steps.",
    input_schema: {
      type: "object",
      properties: { from: { type: "string" }, to: { type: "string" } },
      required: ["from", "to"],
    },
  },
];

// Reference text embedded in the AI system prompt.
export function canonicalLanguageReference() {
  const lanes = LANES.map(
    (l) => `- ${l.id} — “${l.name}”. ${l.description} Aliases users may say: ${l.aliases.join(", ")}.`
  ).join("\n");
  const lines = LINES.map((l) => `- ${l.name}: between ${l.between[0]} and ${l.between[1]}.`).join("\n");
  const markers = MARKERS.map((m) => `- ${m.id} (${m.name}): ${m.description}`).join("\n");
  const emotions = EMOTIONS.map((e) => `${e.id}(${e.score})`).join(", ");
  return `LANES (top to bottom):\n${lanes}\n\nLINES:\n${lines}\n\nSTRUCTURE: phases are ordered journey stages (columns). Steps belong to exactly one phase and one lane. Links of type "flow" express sequence; links of type "dependency" express that one step relies on another (typically a support_processes system).\n\nMARKERS (analytical flags on a step, via add_step/update_step 'markers'):\n${markers}\nMap phrases like "customers get stuck here" → pain_point, "they wait for approval" → wait, "this is where it breaks" → fail_point, "make-or-break moment" → moment_of_truth.\n\nEMOTION (customer sentiment on a step, mainly customer_actions): one of ${emotions}. Map "frustrated/angry" → frustrated, "annoyed" → unhappy, "satisfied" → happy, "delighted" → delighted.\n\nOWNER & DURATION: a step may carry an 'owner' (accountable role/team) and a human-readable 'duration'.\n\nCONTEXT: the blueprint has a persona (whose experience) and a scenario (which journey). Use set_context when a stakeholder names them; a blueprint should depict one persona living one scenario.`;
}
