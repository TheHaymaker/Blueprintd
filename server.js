import express from "express";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  initStore,
  listBlueprints,
  readBlueprint,
  writeBlueprint,
  history,
  readBlueprintAt,
} from "./lib/store.js";
import { emptyBlueprint, LANES, LINES } from "./lib/schema.js";
import { runChatEdit } from "./lib/ai.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

// --- Pages -------------------------------------------------------------------

app.get("/", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.get("/b/:id", (_req, res) => res.sendFile(path.join(__dirname, "public", "blueprint.html")));

// --- API ----------------------------------------------------------------------

app.get("/api/meta", (_req, res) => res.json({ lanes: LANES, lines: LINES }));

app.get("/api/blueprints", async (_req, res) => {
  res.json(await listBlueprints());
});

app.post("/api/blueprints", async (req, res) => {
  const { title, author } = req.body || {};
  const bp = emptyBlueprint({ id: `bp_${randomUUID().slice(0, 10)}`, title });
  await writeBlueprint(bp, {
    author: { name: author },
    message: `Create blueprint “${bp.title}”`,
  });
  res.status(201).json(bp);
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

app.post("/api/blueprints/:id/chat", async (req, res) => {
  const { message, author } = req.body || {};
  if (!message || !String(message).trim())
    return res.status(400).json({ error: "message is required." });
  const bp = await readBlueprint(req.params.id);
  if (!bp) return res.status(404).json({ error: "Blueprint not found." });

  try {
    const { blueprint, changes, reply } = await runChatEdit(bp, String(message), author);
    let sha = null;
    if (changes.length) {
      const subject = changes.length === 1 ? changes[0] : `${changes.length} changes via chat`;
      const body = [`Prompt: ${String(message).trim()}`, "", ...changes.map((c) => `- ${c}`)].join("\n");
      sha = await writeBlueprint(blueprint, {
        author: { name: author },
        message: `${subject}\n\n${body}`,
      });
    }
    res.json({ blueprint, changes, reply, sha });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

// --- Boot ---------------------------------------------------------------------

const PORT = process.env.PORT || 3000;
await initStore();
app.listen(PORT, "0.0.0.0", () => {
  console.log(`blueprintd listening on :${PORT}`);
});
