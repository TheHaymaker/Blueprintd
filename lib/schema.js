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

export function emptyBlueprint({ id, title }) {
  return {
    id,
    title: title || "Untitled service",
    createdAt: new Date().toISOString(),
    phases: [], // ordered journey stages (columns): { id, name }
    steps: [],  // { id, phaseId, lane, label, description, systems: [] }
    links: [],  // { id, fromStepId, toStepId, type: "flow" | "dependency", label }
  };
}

// --- Validation --------------------------------------------------------------

export function validateBlueprint(bp) {
  const errors = [];
  if (!bp || typeof bp !== "object") return ["Blueprint is not an object."];
  if (!bp.id) errors.push("Missing id.");
  if (typeof bp.title !== "string" || !bp.title.trim()) errors.push("Missing title.");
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

  add_step(bp, { phase, lane, label, description, systems }) {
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
    };
    bp.steps.push(step);
    return `Added “${step.label}” to ${laneId} / ${p.name}`;
  },

  update_step(bp, { step, label, description, systems, lane, phase }) {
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
      },
      required: ["phase", "lane", "label"],
    },
  },
  {
    name: "update_step",
    description: "Edit a step's label, description, systems, lane, or phase. Reference by id or label.",
    input_schema: {
      type: "object",
      properties: {
        step: { type: "string" },
        label: { type: "string" },
        description: { type: "string" },
        systems: { type: "array", items: { type: "string" } },
        lane: { type: "string" },
        phase: { type: "string" },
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
  return `LANES (top to bottom):\n${lanes}\n\nLINES:\n${lines}\n\nSTRUCTURE: phases are ordered journey stages (columns). Steps belong to exactly one phase and one lane. Links of type "flow" express sequence; links of type "dependency" express that one step relies on another (typically a support_processes system).`;
}
