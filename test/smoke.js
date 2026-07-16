// Smoke test: canonical-language ops + git store round-trip, no AI required.
process.env.DATA_DIR = "/tmp/blueprintd-test-" + Date.now();

const { emptyBlueprint, OPS, validateBlueprint, laneFromText, markerFromText, emotionFromText } = await import("../lib/schema.js");
const store = await import("../lib/store.js");
const { diffBlueprints } = await import("../lib/diff.js");
const { buildFromTemplate, templateList, TEMPLATES } = await import("../lib/templates.js");

let failures = 0;
function ok(cond, name) {
  console.log((cond ? "PASS" : "FAIL") + "  " + name);
  if (!cond) failures++;
}

// --- schema / ops ---
ok(laneFromText("front of house") === "frontstage", "alias: front of house → frontstage");
ok(laneFromText("BOH") === "backstage", "alias: BOH → backstage");
ok(laneFromText("touchpoints") === "customer_actions", "alias: touchpoints → customer_actions");

const bp = emptyBlueprint({ id: "bp_test", title: "Hotel check-in" });
OPS.add_phase(bp, { name: "Arrive" });
OPS.add_phase(bp, { name: "Discover", position: 0 });
ok(bp.phases[0].name === "Discover" && bp.phases[1].name === "Arrive", "phase insert at position");

OPS.add_step(bp, { phase: "Arrive", lane: "front of house", label: "Greet guest at desk" });
OPS.add_step(bp, { phase: "Arrive", lane: "support_processes", label: "Opera PMS lookup", systems: ["Opera PMS"] });
ok(bp.steps.length === 2 && bp.steps[0].lane === "frontstage", "add_step maps alias lane");

OPS.link_steps(bp, { from: "Greet guest at desk", to: "Opera PMS lookup", type: "dependency" });
ok(bp.links.length === 1 && bp.links[0].type === "dependency", "link by label");

let threw = false;
try { OPS.add_step(bp, { phase: "Nope", lane: "frontstage", label: "x" }); } catch { threw = true; }
ok(threw, "add_step to missing phase throws");

OPS.update_step(bp, { step: "Greet guest at desk", lane: "backstage" });
ok(bp.steps[0].lane === "backstage", "update_step moves lane");

OPS.remove_step(bp, { step: "Opera PMS lookup" });
ok(bp.steps.length === 1 && bp.links.length === 0, "remove_step cascades links");

ok(validateBlueprint(bp).length === 0, "blueprint validates");
bp.steps[0].lane = "bogus";
ok(validateBlueprint(bp).length > 0, "validator catches bad lane");
bp.steps[0].lane = "backstage";

// --- analytical layer: markers, emotion, owner, duration, context ---
ok(markerFromText("failure") === "fail_point", "alias: failure → fail_point");
ok(markerFromText("bottleneck") === "wait", "alias: bottleneck → wait");
ok(emotionFromText("angry") === "frustrated", "alias: angry → frustrated");
ok(emotionFromText("") === "", "empty emotion resolves to cleared");
ok(emotionFromText("furious???") === null, "unresolvable emotion → null");

OPS.set_context(bp, { persona: "Late traveler", scenario: "Front-desk check-in" });
ok(bp.persona === "Late traveler" && bp.scenario === "Front-desk check-in", "set_context sets persona and scenario");

OPS.update_step(bp, { step: bp.steps[0].id, markers: ["wait", "fail_point", "wait"], emotion: "unhappy", owner: "Front Desk", duration: "~3 min" });
ok(bp.steps[0].markers.length === 2, "update_step dedupes markers");
ok(bp.steps[0].emotion === "unhappy" && bp.steps[0].owner === "Front Desk" && bp.steps[0].duration === "~3 min", "update_step sets emotion/owner/duration");

let threwMarker = false;
try { OPS.update_step(bp, { step: bp.steps[0].id, markers: ["nope"] }); } catch { threwMarker = true; }
ok(threwMarker, "unknown marker is rejected by the op");

ok(validateBlueprint(bp).length === 0, "blueprint with analytical fields validates");

const badEmotion = structuredClone(bp);
badEmotion.steps[0].emotion = "furious";
ok(validateBlueprint(badEmotion).length > 0, "validator catches bad emotion");

// backward compat: a pre-analytical blueprint (no new fields) still validates
const legacy = {
  id: "leg", title: "Legacy", createdAt: "2024-01-01",
  phases: [{ id: "p1", name: "P" }],
  steps: [{ id: "s1", phaseId: "p1", lane: "frontstage", label: "Legacy step" }],
  links: [],
};
ok(validateBlueprint(legacy).length === 0, "legacy blueprint (no analytical fields) still validates");

// --- git store ---
await store.initStore();
await store.writeBlueprint(bp, { author: { name: "Alice" }, message: "Create blueprint" });
OPS.set_title(bp, { title: "Hotel check-in v2" });
await store.writeBlueprint(bp, { author: { name: "Bob" }, message: "Rename blueprint" });

const read = await store.readBlueprint("bp_test");
ok(read.title === "Hotel check-in v2", "read latest from store");

const hist = await store.history("bp_test");
ok(hist.length === 2, `history has 2 commits (got ${hist.length})`);
ok(hist[0].author === "Bob" && hist[1].author === "Alice", "commits attributed to authors");

const old = await store.readBlueprintAt("bp_test", hist[1].sha);
ok(old.title === "Hotel check-in", "read blueprint at past revision");

const list = await store.listBlueprints();
ok(list.length === 1 && list[0].id === "bp_test", "listBlueprints");

// --- diff ---
const prev = emptyBlueprint({ id: "d", title: "d" });
OPS.add_phase(prev, { name: "P" });
OPS.add_step(prev, { phase: "P", lane: "frontstage", label: "Keep" });
OPS.add_step(prev, { phase: "P", lane: "frontstage", label: "Gone" });
const next = structuredClone(prev);
OPS.update_step(next, { step: "Keep", description: "edited" });
OPS.remove_step(next, { step: "Gone" });
OPS.add_step(next, { phase: "P", lane: "backstage", label: "Fresh" });
const d = diffBlueprints(prev, next);
ok(d.steps.updated.length === 1, "diff detects updated step");
ok(d.steps.removed.length === 1, "diff detects removed step");
ok(d.steps.added.length === 1, "diff detects added step");
ok(diffBlueprints(null, next).steps.added.length === next.steps.length, "diff vs null = all added");

const em1 = structuredClone(prev);
const em2 = structuredClone(prev);
OPS.update_step(em2, { step: "Keep", emotion: "delighted" });
ok(diffBlueprints(em1, em2).steps.updated.length === 1, "diff detects an emotion-only change");

// --- templates ---
ok(templateList().length === TEMPLATES.length, "templateList mirrors TEMPLATES");
const tpl = buildFromTemplate("hotel_checkin", { blueprintId: "bp_tpl", title: "From template" });
ok(tpl.phases.length > 0 && tpl.steps.length > 0, "buildFromTemplate scaffolds a board");
ok(validateBlueprint(tpl).length === 0, "template blueprint validates");

// --- archive ---
await store.writeBlueprint(emptyBlueprint({ id: "bp_archive", title: "Temp" }), { author: { name: "Alice" }, message: "Create" });
await store.deleteBlueprint("bp_archive", { author: { name: "Alice" } });
ok((await store.readBlueprint("bp_archive")) === null, "deleteBlueprint archives the file");
const parentOfHead = await store.commitParent((await store.history("bp_test"))[0].sha);
ok(typeof parentOfHead === "string" && parentOfHead.length > 0, "commitParent resolves a parent sha");

console.log(failures ? `\n${failures} failure(s)` : "\nAll green.");
process.exit(failures ? 1 : 0);
