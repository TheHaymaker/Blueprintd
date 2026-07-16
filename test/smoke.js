// Smoke test: canonical-language ops + git store round-trip, no AI required.
process.env.DATA_DIR = "/tmp/blueprintd-test-" + Date.now();

const { emptyBlueprint, OPS, validateBlueprint, laneFromText } = await import("../lib/schema.js");
const store = await import("../lib/store.js");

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

console.log(failures ? `\n${failures} failure(s)` : "\nAll green.");
process.exit(failures ? 1 : 0);
