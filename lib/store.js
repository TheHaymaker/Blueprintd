// Git-backed blueprint store. One repo holds every blueprint as
// blueprints/<id>.json. Every accepted edit is a commit attributed to the
// stakeholder who asked for it, so history and diffs come from git itself.

import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import git from "isomorphic-git";

const DATA_DIR = process.env.DATA_DIR || path.resolve("./data");
const REPO_DIR = path.join(DATA_DIR, "repo");

function bpPath(id) {
  return `blueprints/${id}.json`;
}

// Serialize all writes so concurrent chat commits never interleave.
let queue = Promise.resolve();
function serialized(fn) {
  const next = queue.then(fn, fn);
  queue = next.catch(() => {});
  return next;
}

export async function initStore() {
  await fsp.mkdir(path.join(REPO_DIR, "blueprints"), { recursive: true });
  const gitdir = path.join(REPO_DIR, ".git");
  if (!fs.existsSync(gitdir)) {
    await git.init({ fs, dir: REPO_DIR, defaultBranch: "main" });
    await fsp.writeFile(
      path.join(REPO_DIR, "README.md"),
      "# blueprintd data\nEach service blueprint lives at blueprints/<id>.json. Every edit is a commit.\n"
    );
    await git.add({ fs, dir: REPO_DIR, filepath: "README.md" });
    await git.commit({
      fs,
      dir: REPO_DIR,
      message: "Initialize blueprint repository",
      author: { name: "blueprintd", email: "system@blueprintd.local" },
    });
  }
}

export async function listBlueprints() {
  const dir = path.join(REPO_DIR, "blueprints");
  const files = (await fsp.readdir(dir)).filter((f) => f.endsWith(".json"));
  const out = [];
  for (const f of files) {
    try {
      const bp = JSON.parse(await fsp.readFile(path.join(dir, f), "utf8"));
      out.push({
        id: bp.id,
        title: bp.title,
        createdAt: bp.createdAt,
        phases: (bp.phases || []).length,
        steps: (bp.steps || []).length,
      });
    } catch {
      // skip unreadable files rather than failing the whole listing
    }
  }
  out.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return out;
}

export async function readBlueprint(id) {
  const p = path.join(REPO_DIR, bpPath(id));
  try {
    return JSON.parse(await fsp.readFile(p, "utf8"));
  } catch {
    return null;
  }
}

export async function writeBlueprint(bp, { author, message }) {
  return serialized(async () => {
    const rel = bpPath(bp.id);
    await fsp.writeFile(path.join(REPO_DIR, rel), JSON.stringify(bp, null, 2) + "\n");
    await git.add({ fs, dir: REPO_DIR, filepath: rel });
    const sha = await git.commit({
      fs,
      dir: REPO_DIR,
      message,
      author: {
        name: author?.name?.trim() || "Anonymous stakeholder",
        email: author?.email?.trim() || "stakeholder@blueprintd.local",
      },
    });
    return sha;
  });
}

// Archive a blueprint by removing its file. The history stays in git, so the
// deletion is itself a reversible commit attributed to whoever asked for it.
export async function deleteBlueprint(id, { author } = {}) {
  return serialized(async () => {
    const rel = bpPath(id);
    const abs = path.join(REPO_DIR, rel);
    if (!fs.existsSync(abs)) return null;
    await fsp.rm(abs);
    await git.remove({ fs, dir: REPO_DIR, filepath: rel });
    return git.commit({
      fs,
      dir: REPO_DIR,
      message: `Archive blueprint ${id}`,
      author: {
        name: author?.name?.trim() || "Anonymous stakeholder",
        email: author?.email?.trim() || "stakeholder@blueprintd.local",
      },
    });
  });
}

// Resolve the first parent of a commit (or null for a root commit), used to
// diff a revision against the state immediately before it.
export async function commitParent(sha) {
  try {
    const { commit } = await git.readCommit({ fs, dir: REPO_DIR, oid: sha });
    return commit.parent?.[0] || null;
  } catch {
    return null;
  }
}

export async function history(id, limit = 100) {
  const commits = await git.log({ fs, dir: REPO_DIR, depth: 500 });
  const rel = bpPath(id);
  const touched = [];
  for (const c of commits) {
    if (touched.length >= limit) break;
    let inThis = null;
    try {
      inThis = (await git.readBlob({ fs, dir: REPO_DIR, oid: c.oid, filepath: rel })).oid;
    } catch {
      inThis = null;
    }
    let inParent = null;
    if (c.commit.parent?.length) {
      try {
        inParent = (
          await git.readBlob({ fs, dir: REPO_DIR, oid: c.commit.parent[0], filepath: rel })
        ).oid;
      } catch {
        inParent = null;
      }
    }
    if (inThis && inThis !== inParent) {
      touched.push({
        sha: c.oid,
        parent: c.commit.parent?.[0] || null,
        message: c.commit.message.trim(),
        author: c.commit.author.name,
        when: new Date(c.commit.author.timestamp * 1000).toISOString(),
      });
    }
  }
  return touched;
}

export async function readBlueprintAt(id, sha) {
  try {
    const { blob } = await git.readBlob({ fs, dir: REPO_DIR, oid: sha, filepath: bpPath(id) });
    return JSON.parse(new TextDecoder().decode(blob));
  } catch {
    return null;
  }
}
