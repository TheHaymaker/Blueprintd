// Starter scaffolds. Each template is an ordered list of canonical-language
// ops applied over an empty blueprint via the same OPS used everywhere else —
// so a template is just "a blueprint someone already described in chat".

import { emptyBlueprint, OPS } from "./schema.js";

export const TEMPLATES = [
  {
    id: "hotel_checkin",
    name: "Hotel check-in",
    description: "Guest arrival across front and back of house.",
    ops: [
      { op: "set_context", args: { persona: "Business traveler arriving late", scenario: "Books online, then checks in at the front desk" } },
      { op: "add_phase", args: { name: "Discover" } },
      { op: "add_phase", args: { name: "Book" } },
      { op: "add_phase", args: { name: "Arrive" } },
      { op: "add_phase", args: { name: "Stay" } },
      { op: "add_step", args: { phase: "Book", lane: "customer_actions", label: "Reserve room online", emotion: "happy", duration: "~5 min" } },
      { op: "add_step", args: { phase: "Book", lane: "frontstage", label: "Send confirmation email", owner: "Reservations" } },
      { op: "add_step", args: { phase: "Book", lane: "support_processes", label: "Store reservation", systems: ["Opera PMS"] } },
      { op: "add_step", args: { phase: "Arrive", lane: "customer_actions", label: "Approach front desk", emotion: "unhappy", markers: ["wait", "moment_of_truth"], duration: "5–15 min queue" } },
      { op: "add_step", args: { phase: "Arrive", lane: "frontstage", label: "Greet guest, verify ID", owner: "Front Desk", markers: ["fail_point"], duration: "~3 min" } },
      { op: "add_step", args: { phase: "Arrive", lane: "backstage", label: "Assign clean room", owner: "Housekeeping" } },
      { op: "add_step", args: { phase: "Arrive", lane: "support_processes", label: "Room status lookup", systems: ["Opera PMS", "Housekeeping"] } },
    ],
  },
  {
    id: "claims_intake",
    name: "Claims intake",
    description: "Insurance claim from submission to decision.",
    ops: [
      { op: "add_phase", args: { name: "Report" } },
      { op: "add_phase", args: { name: "Review" } },
      { op: "add_phase", args: { name: "Decision" } },
      { op: "add_step", args: { phase: "Report", lane: "customer_actions", label: "Submit claim" } },
      { op: "add_step", args: { phase: "Report", lane: "physical_evidence", label: "Claim receipt" } },
      { op: "add_step", args: { phase: "Report", lane: "support_processes", label: "Create claim record", systems: ["Claims DB"] } },
      { op: "add_step", args: { phase: "Review", lane: "backstage", label: "Adjuster assesses damage" } },
      { op: "add_step", args: { phase: "Review", lane: "support_processes", label: "Fraud check", systems: ["Fraud engine"] } },
      { op: "add_step", args: { phase: "Decision", lane: "frontstage", label: "Notify customer of outcome" } },
    ],
  },
  {
    id: "saas_onboarding",
    name: "SaaS onboarding",
    description: "New user from sign-up to first value.",
    ops: [
      { op: "add_phase", args: { name: "Sign up" } },
      { op: "add_phase", args: { name: "Set up" } },
      { op: "add_phase", args: { name: "Activate" } },
      { op: "add_step", args: { phase: "Sign up", lane: "customer_actions", label: "Create account" } },
      { op: "add_step", args: { phase: "Sign up", lane: "frontstage", label: "Send welcome email" } },
      { op: "add_step", args: { phase: "Sign up", lane: "support_processes", label: "Provision tenant", systems: ["Auth service"] } },
      { op: "add_step", args: { phase: "Set up", lane: "customer_actions", label: "Complete setup wizard" } },
      { op: "add_step", args: { phase: "Set up", lane: "backstage", label: "Import initial data" } },
      { op: "add_step", args: { phase: "Activate", lane: "customer_actions", label: "Reach first milestone" } },
    ],
  },
];

export function templateById(id) {
  return TEMPLATES.find((t) => t.id === id) || null;
}

// Public metadata for the picker (no ops payload).
export function templateList() {
  return TEMPLATES.map(({ id, name, description }) => ({ id, name, description }));
}

export function buildFromTemplate(id, { blueprintId, title }) {
  const tpl = templateById(id);
  const bp = emptyBlueprint({ id: blueprintId, title: title || tpl?.name || "Untitled service" });
  if (!tpl) return bp;
  for (const { op, args } of tpl.ops) OPS[op](bp, args);
  return bp;
}
