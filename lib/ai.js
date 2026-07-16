// AI editing layer. Each chat turn sends the current blueprint plus the
// canonical language to the Anthropic API with the schema's tools. Tool calls
// are applied to a working copy; the caller commits only if everything
// validated. No SDK dependency — plain fetch against /v1/messages.

import {
  TOOL_DEFINITIONS,
  OPS,
  validateBlueprint,
  canonicalLanguageReference,
} from "./schema.js";

const API_URL = "https://api.anthropic.com/v1/messages";
const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-4-6";
const MAX_TOOL_ROUNDS = 8;

function systemPrompt(bp) {
  return [
    "You are the editing engine for a collaborative service blueprint. Stakeholders describe changes in natural language; you translate them into tool calls. You never edit freeform text — the tools are the only way the blueprint changes.",
    "",
    "CANONICAL LANGUAGE:",
    canonicalLanguageReference(),
    "",
    "RULES:",
    "- Map vocabulary faithfully: 'front of house' → frontstage, 'back of house' → backstage, 'touchpoint' → customer_actions, 'system' → support_processes.",
    "- Prefer referencing steps and phases by their ids from the JSON below.",
    "- If a requested phase doesn't exist yet, create it before adding steps to it.",
    "- When a stakeholder describes a whole flow, decompose it into steps across the correct lanes and link the sequence with flow links; link systems with dependency links.",
    "- If a request is ambiguous or destructive beyond what was asked (e.g. 'clean this up'), make the smallest reasonable change and say what you did.",
    "- If a tool errors, read the error and correct your call.",
    "- After your tool calls, reply to the stakeholder in 1–3 plain sentences summarizing what changed. No markdown headers or bullet lists.",
    "",
    "CURRENT BLUEPRINT JSON:",
    JSON.stringify(bp, null, 2),
  ].join("\n");
}

async function callAnthropic(body) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("ANTHROPIC_API_KEY is not set on the server.");
  const res = await fetch(API_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Anthropic API ${res.status}: ${text.slice(0, 300)}`);
  }
  return res.json();
}

// Returns { blueprint, changes: [summary], reply }. `onChange`, if given, is
// invoked with each op summary as it is applied — used to stream progress.
export async function runChatEdit(blueprint, userMessage, authorName, onChange) {
  const working = structuredClone(blueprint);
  const changes = [];

  const messages = [
    {
      role: "user",
      content: `${authorName ? `[Stakeholder: ${authorName}] ` : ""}${userMessage}`,
    },
  ];

  let reply = "";
  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const data = await callAnthropic({
      model: MODEL,
      max_tokens: 2000,
      system: systemPrompt(working),
      tools: TOOL_DEFINITIONS,
      messages,
    });

    const toolUses = data.content.filter((c) => c.type === "tool_use");
    const texts = data.content.filter((c) => c.type === "text").map((c) => c.text);
    if (texts.length) reply = texts.join("\n").trim();

    if (data.stop_reason !== "tool_use" || toolUses.length === 0) break;

    messages.push({ role: "assistant", content: data.content });
    const results = [];
    for (const tu of toolUses) {
      let result;
      try {
        const op = OPS[tu.name];
        if (!op) throw new Error(`Unknown tool ${tu.name}`);
        const summary = op(working, tu.input || {});
        const errs = validateBlueprint(working);
        if (errs.length) throw new Error(`Validation failed: ${errs.join("; ")}`);
        changes.push(summary);
        if (onChange) onChange(summary);
        result = `OK: ${summary}`;
      } catch (err) {
        result = `ERROR: ${err.message}`;
      }
      results.push({
        type: "tool_result",
        tool_use_id: tu.id,
        content: result,
      });
    }
    messages.push({ role: "user", content: results });
  }

  const errs = validateBlueprint(working);
  if (errs.length) throw new Error(`Blueprint failed validation: ${errs.join("; ")}`);

  return { blueprint: working, changes, reply: reply || (changes.length ? changes.join(". ") : "No changes made.") };
}
