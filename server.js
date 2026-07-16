import express from "express";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  initStore,
  listBlueprints,
  readBlueprint,
  writeBlueprint,
  deleteBlueprint,
  history,
  readBlueprintAt,
  commitParent,
} from "./lib/store.js";
import { emptyBlueprint, LANES, LINES, MARKERS, EMOTIONS, OPS, validateBlueprint } from "./lib/schema.js";
import { diffBlueprints } from "./lib/diff.js";
import { templateById, templateList, buildFromTemplate } from "./lib/templates.js";
import { runChatEdit } from "./lib/ai.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

// --- Pages -------------------------------------------------------------------

app.get("/", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.get("/b/:id", (_req, res) => res.sendFile(path.join(__dirname, "public", "blueprint.html")));

// --- API ----------------------------------------------------------------------

app.get("/api/meta", (_req, res) => res.json({ lanes: LANES, lines: LINES, markers: MARKERS, emotions: EMOTIONS }));

app.get("/api/templates", (_req, res) => res.json(templateList()));

app.get("/api/blueprints", async (_req, res) => {
  res.json(await listBlueprints());
});

app.post("/api/blueprints", async (req, res) => {
  const { title, author, template } = req.body || {};
  const id = `bp_${randomUUID().slice(0, 10)}`;
  let bp, message;
  if (template) {
    const tpl = templateById(template);
    if (!tpl) return res.status(400).json({ error: `Unknown template "${template}".` });
    bp = buildFromTemplate(template, { blueprintId: id, title });
    message = `Create blueprint “${bp.title}” from ${tpl.name} template`;
  } else {
    bp = emptyBlueprint({ id, title });
    message = `Create blueprint “${bp.title}”`;
  }
  const errs = validateBlueprint(bp);
  if (errs.length) return res.status(400).json({ error: errs.join("; ") });
  await writeBlueprint(bp, { author: { name: author }, message });
  res.status(201).json(bp);
});

app.delete("/api/blueprints/:id", async (req, res) => {
  const bp = await readBlueprint(req.params.id);
  if (!bp) return res.status(404).json({ error: "Blueprint not found." });
  const author = req.body?.author || req.query.author;
  await deleteBlueprint(req.params.id, { author: { name: author } });
  res.json({ ok: true });
});

app.get("/api/blueprints/:id", async (req, res) => {
  const bp = await readBlueprint(req.params.id);
  if (!bp) return res.status(404).json({ error: "Blueprint not found." });
  res.json(bp);
});

app.get("/api/blueprints/:id/history", async (req, res) => {
  const bp = await readBlueprint(req.params.id);
  if (!bp) return res.status(404).json({ error: "Blueprint not found." });
  res.json(await history(req.params.id));
});

app.get("/api/blueprints/:id/at/:sha", async (req, res) => {
  const bp = await readBlueprintAt(req.params.id, req.params.sha);
  if (!bp) return res.status(404).json({ error: "Revision not found." });
  res.json(bp);
});

// What changed in a revision, versus the state immediately before it.
app.get("/api/blueprints/:id/diff/:sha", async (req, res) => {
  const next = await readBlueprintAt(req.params.id, req.params.sha);
  if (!next) return res.status(404).json({ error: "Revision not found." });
  const parent = await commitParent(req.params.sha);
  const prev = parent ? await readBlueprintAt(req.params.id, parent) : null;
  res.json(diffBlueprints(prev, next));
});

// Direct manipulation: apply a single canonical op with no AI in the loop.
// Reuses the exact apply → validate → commit path the chat tool loop uses, so
// attribution and history guarantees are identical.
app.post("/api/blueprints/:id/op", async (req, res) => {
  const { op, args, author } = req.body || {};
  if (!op || !Object.prototype.hasOwnProperty.call(OPS, op))
    return res.status(400).json({ error: `Unknown operation "${op}".` });
  const bp = await readBlueprint(req.params.id);
  if (!bp) return res.status(404).json({ error: "Blueprint not found." });
  try {
    const working = structuredClone(bp);
    const summary = OPS[op](working, args || {});
    const errs = validateBlueprint(working);
    if (errs.length) throw new Error(`Validation failed: ${errs.join("; ")}`);
    const sha = await writeBlueprint(working, { author: { name: author }, message: summary });
    res.json({ blueprint: working, summary, sha });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Restore a past revision as a new commit (undo / revert).
app.post("/api/blueprints/:id/restore/:sha", async (req, res) => {
  const { author } = req.body || {};
  const restored = await readBlueprintAt(req.params.id, req.params.sha);
  if (!restored) return res.status(404).json({ error: "Revision not found." });
  const errs = validateBlueprint(restored);
  if (errs.length) return res.status(400).json({ error: `Revision failed validation: ${errs.join("; ")}` });
  const sha = await writeBlueprint(restored, {
    author: { name: author },
    message: `Restore revision ${req.params.sha.slice(0, 8)}`,
  });
  res.json({ blueprint: restored, sha });
});

// Commit the result of a chat turn (if anything changed) and return the sha.
async function commitChatTurn(blueprint, changes, message, author) {
  if (!changes.length) return null;
  const subject = changes.length === 1 ? changes[0] : `${changes.length} changes via chat`;
  const body = [`Prompt: ${String(message).trim()}`, "", ...changes.map((c) => `- ${c}`)].join("\n");
  return writeBlueprint(blueprint, { author: { name: author }, message: `${subject}\n\n${body}` });
}

app.post("/api/blueprints/:id/chat", async (req, res) => {
  const { message, author } = req.body || {};
  if (!message || !String(message).trim())
    return res.status(400).json({ error: "message is required." });
  const bp = await readBlueprint(req.params.id);
  if (!bp) return res.status(404).json({ error: "Blueprint not found." });

  const wantsStream = String(req.headers.accept || "").includes("text/event-stream");

  if (!wantsStream) {
    try {
      const { blueprint, changes, reply } = await runChatEdit(bp, String(message), author);
      const sha = await commitChatTurn(blueprint, changes, message, author);
      res.json({ blueprint, changes, reply, sha });
    } catch (err) {
      res.status(502).json({ error: err.message });
    }
    return;
  }

  // Server-Sent Events: stream each applied op, then the final reply.
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();
  const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  try {
    const { blueprint, changes, reply } = await runChatEdit(bp, String(message), author, (summary) =>
      send("progress", { summary })
    );
    const sha = await commitChatTurn(blueprint, changes, message, author);
    send("done", { blueprint, changes, reply, sha });
  } catch (err) {
    send("error", { error: err.message });
  } finally {
    res.end();
  }
});

// --- Boot ---------------------------------------------------------------------

const PORT = process.env.PORT || 3000;
await initStore();
app.listen(PORT, "0.0.0.0", () => {
  console.log(`blueprintd listening on :${PORT}`);
});
