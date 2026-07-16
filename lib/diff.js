// Structural diff between two blueprint revisions, keyed by the stable ids the
// ops assign. Powers per-commit change highlighting in the History panel. A
// null `prev` (e.g. the create commit) means every element in `next` is new.

function stepChanged(a, b) {
  return (
    a.label !== b.label ||
    (a.description || "") !== (b.description || "") ||
    JSON.stringify(a.systems || []) !== JSON.stringify(b.systems || []) ||
    JSON.stringify(a.markers || []) !== JSON.stringify(b.markers || []) ||
    (a.emotion || "") !== (b.emotion || "") ||
    (a.owner || "") !== (b.owner || "") ||
    (a.duration || "") !== (b.duration || "")
  );
}

function stepMoved(a, b) {
  return a.lane !== b.lane || a.phaseId !== b.phaseId;
}

export function diffBlueprints(prev, next) {
  const prevSteps = new Map((prev?.steps || []).map((s) => [s.id, s]));
  const nextSteps = new Map((next?.steps || []).map((s) => [s.id, s]));
  const prevPhases = new Map((prev?.phases || []).map((p) => [p.id, p]));
  const nextPhases = new Map((next?.phases || []).map((p) => [p.id, p]));
  const prevLinks = new Set((prev?.links || []).map((l) => l.id));
  const nextLinks = new Set((next?.links || []).map((l) => l.id));

  const steps = { added: [], removed: [], updated: [], moved: [] };
  for (const [id, s] of nextSteps) {
    const before = prevSteps.get(id);
    if (!before) {
      steps.added.push(id);
      continue;
    }
    if (stepMoved(before, s)) steps.moved.push(id);
    if (stepChanged(before, s)) steps.updated.push(id);
  }
  for (const id of prevSteps.keys()) if (!nextSteps.has(id)) steps.removed.push(id);

  const phases = { added: [], removed: [], updated: [] };
  for (const [id, p] of nextPhases) {
    const before = prevPhases.get(id);
    if (!before) phases.added.push(id);
    else if (before.name !== p.name) phases.updated.push(id);
  }
  for (const id of prevPhases.keys()) if (!nextPhases.has(id)) phases.removed.push(id);

  const links = { added: [], removed: [] };
  for (const id of nextLinks) if (!prevLinks.has(id)) links.added.push(id);
  for (const id of prevLinks) if (!nextLinks.has(id)) links.removed.push(id);

  const count =
    steps.added.length +
    steps.removed.length +
    steps.updated.length +
    steps.moved.length +
    phases.added.length +
    phases.removed.length +
    phases.updated.length +
    links.added.length +
    links.removed.length;

  return { steps, phases, links, count };
}
