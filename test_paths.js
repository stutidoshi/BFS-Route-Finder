// Run with: node test_paths.js   (logic tests only, no browser needed)
const fs = require("fs"), vm = require("vm");
const ctx = { document: { addEventListener() {} }, console, Math, Object, Set, Map, Array, Number, String, JSON };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname + "/script.js", "utf8") +
  "\nthis.api={runBFS,findAllShortestPaths,buildDefaultGraph,buildDiamondGraph,buildOpenNeighbours,pathKm,roadKm};", ctx);
const { runBFS, findAllShortestPaths, buildDefaultGraph, buildDiamondGraph, buildOpenNeighbours, pathKm } = ctx.api;

let pass = 0, fail = 0;
const check = (name, ok, extra) => { ok ? pass++ : fail++; console.log((ok ? "PASS " : "FAIL ") + name + (extra ? "  " + extra : "")); };

// Independent brute force: every simple path source->dest, keep the minimum length ones
function brute(g, s, d) {
  const nb = buildOpenNeighbours(g.cities, g.roads), all = [];
  (function dfs(n, p) { if (n === d) { all.push(p.slice()); return; }
    for (const x of nb.get(n)) if (!p.includes(x)) { p.push(x); dfs(x, p); p.pop(); } })(s, [s]);
  if (!all.length) return [];
  const min = Math.min(...all.map(p => p.length));
  return all.filter(p => p.length === min).map(p => p.join(">")).sort();
}
function validate(g, r, s, d) {
  const nb = buildOpenNeighbours(g.cities, g.roads);
  const got = r.allShortestPaths.paths, minEdges = r.path ? r.path.length - 1 : null;
  const edgesOk = got.every(p => p[0] === s && p[p.length - 1] === d && p.every((c, i) => i === 0 || nb.get(p[i - 1]).includes(c)));
  const noLonger = got.every(p => p.length - 1 === minEdges);
  const noDup = new Set(got.map(p => p.join(">"))).size === got.length;
  return { edgesOk, noLonger, noDup };
}

// 1. Diamond
let g = buildDiamondGraph(), r = runBFS(g, "A", "D");
console.log("Diamond paths:", r.allShortestPaths.paths.map(p => p.join("->")));
check("diamond shows 2 paths", r.allShortestPaths.paths.length === 2 && r.allShortestPaths.totalCountIfKnown === 2);
check("diamond: longer route A-E-F-D excluded", !r.allShortestPaths.paths.some(p => p.includes("E")));
check("diamond: primary path is one of the 2", r.allShortestPaths.paths.some(p => p.join() === r.path.join()));
let v = validate(g, r, "A", "D");
check("diamond: valid, no longer, no duplicates", v.edgesOk && v.noLonger && v.noDup);
check("diamond: matches brute force", JSON.stringify(r.allShortestPaths.paths.map(p => p.join(">")).sort()) === JSON.stringify(brute(g, "A", "D")));
// animation unchanged: last step is "found" and its queue/visited are untouched by the silent pass
const last = r.steps[r.steps.length - 1];
check("diamond: last step is found, carries allShortestPaths", last.eventType === "found" && last.allShortestPaths.paths.length === 2);
check("diamond: predecessors[D] = [B, C]", JSON.stringify(r.predecessors.D.slice().sort()) === '["B","C"]');
check("silent pass adds no steps (no step after 'found')", r.steps.filter(s => s.eventType === "found").length === 1 && last.eventType === "found");

// 2. Default graph, Jaipur -> Udaipur
g = buildDefaultGraph(); r = runBFS(g, "Jaipur", "Udaipur");
console.log("Jaipur->Udaipur:", r.allShortestPaths.paths.map(p => p.join(" -> ")), "count", r.allShortestPaths.totalCountIfKnown);
check("Jaipur->Udaipur matches brute force", JSON.stringify(r.allShortestPaths.paths.map(p => p.join(">")).sort()) === JSON.stringify(brute(g, "Jaipur", "Udaipur")));
check("Jaipur->Udaipur count is 1 (via Kota and Chittorgarh)", r.allShortestPaths.paths.length === 1 && r.path.length === 4);
v = validate(g, r, "Jaipur", "Udaipur"); check("Jaipur->Udaipur valid/no longer/no dup", v.edgesOk && v.noLonger && v.noDup);

// Bonus: Jaipur->Nagaur has equal alternates (via Pune and via Ahmednagar)
r = runBFS(g, "Jaipur", "Nagaur");
console.log("Jaipur->Nagaur:", r.allShortestPaths.paths.map(p => p.join(" -> ")));
check("Jaipur->Nagaur shows 3 paths", r.allShortestPaths.paths.length === 3);

r = runBFS(g, "Jaipur", "Nagaur");
check("Jaipur->Nagaur: 3 equal-edge paths with 255, 270 and 475 km", JSON.stringify(r.allShortestPaths.paths.map(p => p.slice(1).reduce((s, c, i) => s + g.roads.find(x => [x.from, x.to].sort().join() === [p[i], c].sort().join()).km, 0)).sort()) === "[255,270,475]");
// 3. No path
r = runBFS(g, "Jaipur", "Dungarpur");
check("no-path case: found=false, 0 paths, count 0", !r.found && r.allShortestPaths.paths.length === 0 && r.allShortestPaths.totalCountIfKnown === 0 && r.steps[r.steps.length - 1].eventType === "no-path");
// closed roads respected
const g2 = JSON.parse(JSON.stringify(buildDiamondGraph())); g2.roads.find(x => x.from === "B" && x.to === "D").closed = true;
r = runBFS(g2, "A", "D"); check("closed road B-D removes a path (1 left via C)", r.allShortestPaths.paths.length === 1 && r.allShortestPaths.paths[0].join() === "A,C,D");

// 4. Exhaustive: every ordered pair in the default graph vs brute force
let badPairs = 0, pairs = 0;
for (const a of g.cities) for (const b of g.cities) { if (a.name === b.name) continue; pairs++;
  const rr = runBFS(g, a.name, b.name), exp = brute(g, a.name, b.name);
  const got = rr.allShortestPaths.paths.map(p => p.join(">")).sort();
  if (JSON.stringify(got) !== JSON.stringify(exp)) { badPairs++; console.log("  mismatch", a.name, b.name); } }
check("all " + pairs + " ordered pairs in default graph match brute force", badPairs === 0);

// 5. Random fuzz (random graphs, random closed roads)
let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
let fuzzBad = 0, fuzzRuns = 0;
for (let t = 0; t < 300; t++) {
  const n = 4 + Math.floor(rnd() * 6), cs = [...Array(n)].map((_, i) => ({ name: "N" + i, lat: i, lon: i })), rs = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (rnd() < 0.4) rs.push({ from: "N" + i, to: "N" + j, closed: rnd() < 0.15 });
  const gg = { cities: cs, roads: rs };
  for (let k = 0; k < 5; k++) { const s = "N" + Math.floor(rnd() * n), d = "N" + Math.floor(rnd() * n); if (s === d) continue; fuzzRuns++;
    const rr = runBFS(gg, s, d), got = rr.allShortestPaths.paths.map(p => p.join(">")).sort();
    if (JSON.stringify(got) !== JSON.stringify(brute(gg, s, d)) || rr.allShortestPaths.totalCountIfKnown !== got.length) fuzzBad++; }
}
check("fuzz: " + fuzzRuns + " random runs match brute force (paths + count)", fuzzBad === 0);

// 6. Limit: 8 layers of 2 nodes => 2^8 = 256 equal paths
const L = 8, lc = [{ name: "S", lat: 0, lon: 0 }], lr = [];
for (let i = 0; i < L; i++) ["a", "b"].forEach(x => lc.push({ name: x + i, lat: 0, lon: 0 }));
lc.push({ name: "T", lat: 0, lon: 0 });
["a0", "b0"].forEach(x => lr.push({ from: "S", to: x, closed: false }));
for (let i = 0; i < L - 1; i++) for (const x of ["a", "b"]) for (const y of ["a", "b"]) lr.push({ from: x + i, to: y + (i + 1), closed: false });
["a" + (L - 1), "b" + (L - 1)].forEach(x => lr.push({ from: x, to: "T", closed: false }));
r = runBFS({ cities: lc, roads: lr }, "S", "T");
check("limit: 256 paths exist -> 50 shown, limitReached, total 256",
  r.allShortestPaths.paths.length === 50 && r.allShortestPaths.limitReached && r.allShortestPaths.totalCountIfKnown === 256);
check("limit: all 50 have the minimum length and are unique", new Set(r.allShortestPaths.paths.map(p => p.join())).size === 50 && r.allShortestPaths.paths.every(p => p.length === L + 2));
// exactly-at-limit must NOT flag limitReached (2^5=32 paths, limit 32)
const preds = new Map([["S", []], ["x", ["S"]], ["y", ["S"]], ["T", ["x", "y"]]]);
let f = findAllShortestPaths(preds, "S", "T", 2); check("limit exactly equal to path count: limitReached=false", f.paths.length === 2 && !f.limitReached);
f = findAllShortestPaths(preds, "S", "T", 1); check("limit 1 of 2 paths: limitReached=true", f.paths.length === 1 && f.limitReached && f.totalCountIfKnown === 2);
// cycle guard
const cyc = new Map([["S", []], ["a", ["S", "b"]], ["b", ["a"]], ["T", ["a"]]]);
f = findAllShortestPaths(cyc, "S", "T"); check("cycle guard: terminates, path S-a-T only", f.paths.length === 1 && f.paths[0].join() === "S,a,T");

console.log("\n" + pass + " passed, " + fail + " failed"); process.exit(fail ? 1 : 0);