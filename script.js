// =====================================================================
// Rajasthan City Route Finder - Iteration 8 (adds ALL shortest paths)
// =====================================================================

// 1. DATA & GRAPH MODEL
// ---------------------------------------------------------------------

// Returns the default cities (approximate real lat/lon) and the road list.
function buildDefaultGraph() {
  const cities = [
    { name: "Jaipur", lat: 26.912, lon: 75.787 },   { name: "Jodhpur", lat: 26.239, lon: 73.024 },
    { name: "Udaipur", lat: 24.585, lon: 73.712 },  { name: "Kota", lat: 25.213, lon: 75.864 },
    { name: "Ajmer", lat: 26.449, lon: 74.639 },    { name: "Bikaner", lat: 28.022, lon: 73.312 },
    { name: "Jaisalmer", lat: 26.916, lon: 70.908 },{ name: "Alwar", lat: 27.566, lon: 76.610 },
    { name: "Bharatpur", lat: 27.217, lon: 77.490 },{ name: "Sikar", lat: 27.612, lon: 75.139 },
    { name: "Barmer", lat: 25.753, lon: 71.419 },
    { name: "Chittorgarh", lat: 24.879, lon: 74.629 },
    { name: "Sri Ganganagar", lat: 29.909, lon: 73.877 },{ name: "Nagaur", lat: 27.202, lon: 73.734 },
    { name: "Dungarpur", lat: 23.843, lon: 73.714 }
  ];
  // [from, to, approximate road km]. Undirected.
  const pairs = [
    ["Jaipur","Ajmer",135],["Jaipur","Sikar",115],["Jaipur","Alwar",150],["Jaipur","Bharatpur",185],
    ["Jaipur","Kota",250],["Jaipur","Jodhpur",340],
    ["Ajmer","Nagaur",135],["Ajmer","Jodhpur",200],
    ["Chittorgarh","Udaipur",115],["Chittorgarh","Kota",175],
    ["Jodhpur","Barmer",215],["Jodhpur","Jaisalmer",285],["Jodhpur","Nagaur",135],["Jodhpur","Bikaner",250],
    ["Barmer","Jaisalmer",155],["Bikaner","Nagaur",110],["Bikaner","Sikar",215],["Bikaner","Jaisalmer",330],
    ["Bikaner","Sri Ganganagar",275],["Sikar","Nagaur",140],["Alwar","Bharatpur",90]
    // Dungarpur has no roads on purpose: use it to test "No path".
  ];
  return { cities, roads: pairs.map(([from, to, km]) => ({ from, to, km, closed: false })) };
}

// Road length: stored km, or ~1.25 x straight-line distance when none is given.
function estimateKm(a, b) {
  const A = cities.find(c => c.name === a), B = cities.find(c => c.name === b);
  if (!A || !B) return 0;
  const r = x => x * Math.PI / 180, dLa = r(B.lat - A.lat), dLo = r(B.lon - A.lon);
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(r(A.lat)) * Math.cos(r(B.lat)) * Math.sin(dLo / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)) * 1.25);
}
function roadKm(road) { return typeof road.km === "number" ? road.km : estimateKm(road.from, road.to); }
function pathKm(path) {
  let t = 0;
  for (let i = 0; i < path.length - 1; i++) { const r = findRoad(path[i], path[i + 1]); if (r) t += roadKm(r); }
  return t;
}

// Simplified Rajasthan border [lat, lon] (approximate, for context only).
const RAJ_OUTLINE = [[30.1,74.1],[29.7,74.7],[29.2,75.1],[28.6,75.5],[28.2,76.0],[28.1,76.9],[27.7,77.3],[27.4,77.7],
  [26.8,78.2],[26.2,77.9],[25.9,77.2],[25.2,77.0],[24.6,76.8],[24.1,76.5],[23.9,76.0],[23.9,75.2],[23.6,74.8],[23.1,74.3],
  [23.2,73.6],[23.9,73.0],[24.3,72.8],[24.6,72.1],[24.7,71.2],[25.3,70.6],[26.0,70.0],[27.0,69.5],[27.9,70.1],[28.4,71.2],
  [28.9,72.2],[29.4,73.0],[29.9,73.5]];
function isRajasthanGraph() {
  return cities.length > 0 && cities.every(c => c.lat >= 23 && c.lat <= 30.3 && c.lon >= 69.3 && c.lon <= 78.3);
}

// Builds Map<city, Set<neighbour>> from the road list.
// Closed roads are skipped here (they are drawn but BFS cannot use them).
function buildAdjacency(cityList, roadList) {
  const adjacency = new Map();
  cityList.forEach(city => adjacency.set(city.name, new Set()));
  roadList.forEach(road => {
    if (road.closed) return;
    if (!adjacency.has(road.from) || !adjacency.has(road.to)) return;
    adjacency.get(road.from).add(road.to);
    adjacency.get(road.to).add(road.from);   // undirected: add both ways
  });
  return adjacency;
}

// Current graph (filled in by init)
let cities = [];            // [{ name, lat, lon }]
let roads = [];             // [{ from, to, closed }]
let graph = new Map();      // Map<city, Set<neighbour>>

// --- Map projection: lat/lon -> SVG coordinates -------------------------
const SVG_WIDTH = 900;
const SVG_HEIGHT = 640;
const PADDING = { left: 100, right: 90, top: 55, bottom: 60 };
let projection = null;      // cached scale/offset, see updateProjection()

// Works out one uniform scale so the map keeps its real shape.
// Safe for 0 cities, 1 city, or cities in a straight line.
function updateProjection() {
  if (cities.length === 0) {
    projection = { minLon: 0, maxLat: 0, lonFactor: 1, scale: 1, offsetX: SVG_WIDTH / 2, offsetY: SVG_HEIGHT / 2 };
    return;
  }
  const lats = cities.map(c => c.lat);
  const lons = cities.map(c => c.lon);
  if (isRajasthanGraph()) RAJ_OUTLINE.forEach(([la, lo]) => { lats.push(la); lons.push(lo); });
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLon = Math.min(...lons), maxLon = Math.max(...lons);

  // Shrink longitude a little because degrees get narrower away from the equator
  const lonFactor = Math.max(0.05, Math.cos(((minLat + maxLat) / 2) * Math.PI / 180));
  const lonSpan = (maxLon - minLon) * lonFactor;
  const latSpan = maxLat - minLat;

  const availW = SVG_WIDTH - PADDING.left - PADDING.right;
  const availH = SVG_HEIGHT - PADDING.top - PADDING.bottom;
  const EPS = 1e-6;   // a single city or a straight line has a zero span
  const scale = Math.min(availW / Math.max(lonSpan, EPS), availH / Math.max(latSpan, EPS));

  // Centre the map inside the padded area
  const offsetX = PADDING.left + (availW - lonSpan * scale) / 2;
  const offsetY = PADDING.top + (availH - latSpan * scale) / 2;

  projection = { minLon, maxLat, lonFactor, scale, offsetX, offsetY };
}

// North is up (bigger lat = smaller y), east is right (bigger lon = bigger x).
function projectToSvg(lat, lon) {
  if (!projection) updateProjection();
  const p = projection;
  return {
    x: p.offsetX + (lon - p.minLon) * p.lonFactor * p.scale,
    y: p.offsetY + (p.maxLat - lat) * p.scale
  };
}

// Hand-tuned label positions so nearby cities (Mumbai/Thane/Panvel) do not overlap.
// dy = vertical offset of the city name; the level label sits 12px below it.
// Cities added by the user are not listed here and use the default layout.
const LABEL_LAYOUT = {};
["Sikar","Alwar","Nagaur","Bikaner","Sri Ganganagar","Jaisalmer","Bharatpur"].forEach(n => { LABEL_LAYOUT[n] = { dx: 0, dy: -28, anchor: "middle" }; });

// 2. BFS LOGIC (pure, never touches the DOM)
// ---------------------------------------------------------------------

const SAME_CITY_MESSAGE =
  "Source and destination are the same city. Please select two different cities to search for a route.";

// Builds Map<city, alphabetically sorted array of OPEN neighbours>
// straight from the road list. Closed roads (closed: true) are skipped.
function buildOpenNeighbours(cityList, roadList) {
  const sets = new Map();
  cityList.forEach(city => sets.set(city.name, new Set()));
  roadList.forEach(road => {
    if (road.closed) return;                       // closed road: BFS cannot use it
    if (!sets.has(road.from) || !sets.has(road.to)) return;
    sets.get(road.from).add(road.to);              // undirected: add both ways
    sets.get(road.to).add(road.from);
  });
  const sorted = new Map();
  sets.forEach((set, city) => {
    sorted.set(city, [...set].sort((a, b) => a.localeCompare(b))); // deterministic order
  });
  return sorted;
}

// Follows parents backwards from the destination, then reverses the list.
// Returns null if the destination was never reached (never builds a fake path).
function reconstructPath(parent, destination) {
  if (!parent.has(destination)) return null;
  const path = [];
  let node = destination;
  while (node !== null) {          // the source has parent null, which ends the loop
    path.push(node);
    node = parent.get(node);
  }
  return path.reverse();           // we walked destination -> source, so flip it
}

// Copies the predecessors Map into a plain object of arrays (safe to store in a snapshot).
function predecessorsToObject(predecessors) {
  const out = {};
  predecessors.forEach((list, city) => { out[city] = list.slice(); });
  return out;
}

// Backtracks from the destination through the predecessors map and returns every
// shortest path from source to destination.
//   predecessors : Map<city, array> (or a plain object of arrays).
//                  predecessors[city] only holds nodes exactly ONE level closer to
//                  the source, so every path found here has the minimum length.
//                  Longer paths can never appear.
//   limit        : stop after this many paths (default 50).
// Returns { paths, totalCountIfKnown, limitReached }.
//   paths             : arrays of cities, each ordered source -> destination
//   totalCountIfKnown : the real number of shortest paths (counted without listing
//                       them), or null if it could not be worked out
//   limitReached      : true only when MORE than `limit` paths exist
function findAllShortestPaths(predecessors, source, destination, limit = 50) {
  const getPreds = node => {
    const list = predecessors instanceof Map ? predecessors.get(node) : predecessors[node];
    return Array.isArray(list) ? list : [];
  };
  const hasNode = node =>
    predecessors instanceof Map ? predecessors.has(node)
                                : Object.prototype.hasOwnProperty.call(predecessors, node);

  if (!hasNode(destination)) {
    return { paths: [], totalCountIfKnown: 0, limitReached: false };   // never reached
  }

  const paths = [];
  const seen = new Set();            // path keys, so the same path is never added twice
  const onPath = new Set();          // visited-path guard: nodes on the path being built
  const walk = [];                   // destination -> ... (built backwards)
  let limitReached = false;

  function backtrack(node) {
    if (limitReached) return;
    if (onPath.has(node)) return;    // guard: never revisit a node on the current path
    onPath.add(node);
    walk.push(node);

    if (node === source) {
      const path = walk.slice().reverse();          // we walked destination -> source
      const key = path.join("\u0000");
      if (!seen.has(key)) {
        if (paths.length >= limit) {
          limitReached = true;                      // a (limit+1)-th path exists
        } else {
          seen.add(key);
          paths.push(path);
        }
      }
    } else {
      for (const pred of getPreds(node)) {
        backtrack(pred);
        if (limitReached) break;
      }
    }

    walk.pop();
    onPath.delete(node);
  }
  backtrack(destination);

  // Count the shortest paths without listing them (memoised walk over the predecessor DAG).
  const memo = new Map();
  const inProgress = new Set();
  let countable = true;
  function count(node) {
    if (node === source) return 1;
    if (memo.has(node)) return memo.get(node);
    if (inProgress.has(node)) { countable = false; return 0; }   // cycle: should never happen
    inProgress.add(node);
    let total = 0;
    for (const pred of getPreds(node)) total += count(pred);
    inProgress.delete(node);
    memo.set(node, total);
    return total;
  }
  const total = count(destination);

  return { paths: paths, totalCountIfKnown: countable ? total : null, limitReached: limitReached };
}

// Runs BFS and records a snapshot after every meaningful event.
// graphData = { cities, roads }.
// Returns { ok:false, error } for invalid input, otherwise
// { ok:true, found, path, allShortestPaths, predecessors, steps, source, destination }.
//
// STOPPING RULE: BFS stops IMMEDIATELY when the destination is DISCOVERED
// (the moment it is marked visited and enqueued), not when it is dequeued.
// Because BFS discovers nodes level by level, that first discovery is
// already along a minimum-edge path. A final "found" event is recorded.
//
// ALL SHORTEST PATHS (Iteration 8): besides the single `parent` map (used for the
// primary path) BFS keeps a `predecessors` map:
//   predecessors[city] = every neighbour C, joined by an OPEN road, with
//                        level(C) + 1 === level(city).
// While animating, a visited neighbour N of C with level(N) === level(C) + 1 adds C to
// predecessors[N] (no duplicates). Because the animation stops at discovery, a silent
// pass then finishes the nodes that were left over (see "Silent pass" below).
function runBFS(graphData, source, destination) {
  // ---- Validation ----
  const cityNames = graphData.cities.map(c => c.name);
  if (!source || !destination) {
    return { ok: false, error: "Please select both a source city and a destination city." };
  }
  if (!cityNames.includes(source)) {
    return { ok: false, error: "\u201C" + source + "\u201D is not a city in the current graph." };
  }
  if (!cityNames.includes(destination)) {
    return { ok: false, error: "\u201C" + destination + "\u201D is not a city in the current graph." };
  }
  if (source === destination) {
    return {
      ok: false,
      error: SAME_CITY_MESSAGE
    };
  }

  // ---- BFS data structures ----
  const neighbours = buildOpenNeighbours(graphData.cities, graphData.roads);
  const queue = [];            // FIFO queue stored as an array...
  let head = 0;                // ...with a head index (dequeue = read queue[head], head++)
  const visited = new Set();   // cities already discovered (marked when ENQUEUED)
  const explored = new Set();  // cities whose neighbours are all processed
  const parent = new Map();    // city -> the city we came from (source -> null)
  const levels = new Map();    // city -> number of edges from the source
  const predecessors = new Map(); // city -> ALL open-road neighbours one level closer to the source
  const steps = [];            // the snapshots
  let found = false;
  let path = null;
  let foundFrom = null;        // the city being processed when the destination was discovered

  // Adds `from` to predecessors[city] once (no duplicates). Returns true if it was new.
  function addPredecessor(city, from) {
    const list = predecessors.get(city);
    if (list.includes(from)) return false;
    list.push(from);
    return true;
  }

  // Saves a deep copy of the current state. Later changes cannot alter it.
  function recordSnapshot(eventType, currentNode, examinedEdge, finalPath, explanation) {
    const waiting = queue.slice(head);            // cities still in the queue
    steps.push({
      stepNumber: steps.length,                   // 0-based, same as the array index
      eventType: eventType,
      currentNode: currentNode,
      queue: waiting,
      visited: [...visited],
      explored: [...explored],
      frontier: waiting.slice(),                  // frontier = cities currently in the queue
      parent: Object.fromEntries(parent),
      predecessors: predecessorsToObject(predecessors),
      levels: Object.fromEntries(levels),
      examinedEdge: examinedEdge ? [examinedEdge[0], examinedEdge[1]] : null,
      finalPath: finalPath ? finalPath.slice() : null,
      allShortestPaths: null,                     // only the "found" snapshot gets this (see below)
      explanation: explanation
    });
  }

  // ---- Start: enqueue the source ----
  visited.add(source);         // visited marking happens when a city is enqueued
  parent.set(source, null);    // the source has no parent
  levels.set(source, 0);
  predecessors.set(source, []);   // the source has no predecessors
  queue.push(source);
  recordSnapshot("start", null, null, null,
    "Started at " + source + ". Added it to the queue at level 0.");

  // ---- Main loop ----
  while (head < queue.length && !found) {
    const current = queue[head];   // dequeue the oldest city in the queue
    head++;
    recordSnapshot("dequeue", current, null, null,
      "Dequeued " + current + ". Checking its open-road neighbours.");

    for (const next of neighbours.get(current)) {
      recordSnapshot("examine", current, [current, next], null,
        "Examining the road " + current + " \u2013 " + next + ".");

      if (visited.has(next)) {
        // Already discovered earlier, so it is NOT queued again. But if it sits exactly one
        // level below "current", then "current" is another shortest-route predecessor.
        if (levels.get(next) === levels.get(current) + 1) {
          addPredecessor(next, current);
          recordSnapshot("skip", current, [current, next], null,
            next + " is already visited, so BFS does not queue it again. It is at level " +
            levels.get(next) + ", so " + current + " is recorded as another shortest-path predecessor of " + next + ".");
        } else {
          recordSnapshot("skip", current, [current, next], null,
            next + " is already visited, so BFS skips it.");
        }
        continue;
      }

      // New city: mark visited NOW, remember its parent, level and predecessor, then enqueue
      visited.add(next);
      parent.set(next, current);
      levels.set(next, levels.get(current) + 1);
      predecessors.set(next, [current]);
      queue.push(next);
      recordSnapshot("discover", current, [current, next], null,
        "Discovered " + next + ". Added it to the queue at level " + levels.get(next) + ".");

      if (next === destination) {
        // Stopping rule: destination discovered, so stop immediately
        found = true;
        foundFrom = current;
        path = reconstructPath(parent, destination);
        recordSnapshot("found", current, [current, next], path,
          "Destination reached. Reconstructing the shortest path: " + path.join(" -> ") + ".");
        break;
      }
    }

    if (!found) {
      // All neighbours of "current" have been processed
      explored.add(current);
      recordSnapshot("finish-node", current, null, null,
        "Finished " + current + ". All its neighbours are processed, so it is now explored.");
    }
  }

  // ---- Queue emptied without finding the destination ----
  if (!found) {
    recordSnapshot("no-path", null, null, null,
      "No path found. These cities are disconnected in the current road network.");
    return { ok: true, found: false, path: null, allShortestPaths: { paths: [], totalCountIfKnown: 0, limitReached: false },
             predecessors: predecessorsToObject(predecessors), steps: steps,
             source: source, destination: destination };
  }

  // ---- Silent pass: complete the predecessors of the destination (NO animated steps) ----
  // The animation stopped the moment the destination was discovered, so some nodes at
  // level (destinationLevel - 1) were never examined: the REST of the neighbours of
  // `foundFrom`, and every node still waiting in the queue at that level. Any of them may
  // be a second parent of the destination. So, without recording a single snapshot, we:
  //   1. finish the neighbours of `foundFrom`, then
  //   2. keep taking nodes from the queue while their level <= destinationLevel - 1.
  // This pass only ADDS predecessors for cities that are already visited. It discovers
  // nothing new, enqueues nothing and changes no level, so the animation is not affected.
  // (Every level destinationLevel - 1 city is already discovered at this point, because
  // all level destinationLevel - 2 cities were fully processed before.)
  const destinationLevel = levels.get(destination);
  function collectPredecessorsFrom(node) {
    for (const next of neighbours.get(node)) {
      if (visited.has(next) && levels.get(next) === levels.get(node) + 1) {
        addPredecessor(next, node);
      }
    }
  }
  collectPredecessorsFrom(foundFrom);
  for (let i = head; i < queue.length && levels.get(queue[i]) <= destinationLevel - 1; i++) {
    collectPredecessorsFrom(queue[i]);
  }

  const allShortestPaths = findAllShortestPaths(predecessors, source, destination, 50);

  // Complete the "found" snapshot (the last one) with the silent pass results. Only these
  // two fields change; its queue, visited set and levels stay exactly as animated.
  const foundSnapshot = steps[steps.length - 1];
  foundSnapshot.predecessors = predecessorsToObject(predecessors);
  foundSnapshot.allShortestPaths = allShortestPaths;

  return { ok: true, found: true, path: path, allShortestPaths: allShortestPaths,
           predecessors: predecessorsToObject(predecessors), steps: steps,
           source: source, destination: destination };
}

// 3. STATE (steps, currentIndex, selection)
// ---------------------------------------------------------------------
let steps = [];                              // BFS snapshots (filled later)
let currentIndex = -1;                       // which snapshot is shown
let selection = { source: null, destination: null }; // chosen cities
let autoPlayTimer = null;                    // the ONE Auto Play timer (null = none pending)
let isPlaying = false;                       // true while Auto Play is running
let showAllPaths = true;                     // true = draw every shortest path, false = only the selected one
let selectedPathIndex = 0;                   // which shortest path is emphasised (index into allShortestPaths.paths)

// ---- Selection (the single source of truth for source / destination) ----
// The dropdowns, the map clicks, the S / D badges and the "Source -> Destination"
// line are all drawn from this one object by renderSelection().

// Changes the selection once, invalidates any old search, and redraws.
function applySelection(source, destination) {
  const hadSearch = steps.length > 0;
  stopAutoPlayTimer();                    // never keep playing an outdated search
  selection.source = source;
  selection.destination = destination;
  if (hadSearch) {                        // old results no longer match the cities
    steps = [];
    currentIndex = -1;
  }
  if (source && source === destination) {
    showTempResults(SAME_CITY_MESSAGE);   // friendly warning, nothing is run
  } else {
    showTempResults(hadSearch ? "Selection changed. Press SEARCH again." : "");
  }
  renderCurrentStep();
}

// Click on a city: 1st click = source, 2nd = destination, 3rd starts over.
function handleNodeClick(city) {
  if (selection.source === null) {
    applySelection(city, selection.destination);
  } else if (selection.destination === null) {
    applySelection(selection.source, city);
  } else {
    applySelection(city, null);           // both already chosen: start over
  }
}

// Clears both cities, the search, results and any messages.
function clearSelection() {
  stopAutoPlayTimer();
  selection.source = null;
  selection.destination = null;
  steps = [];
  currentIndex = -1;
  showTempResults("");
  setFieldError("source", "");
  setFieldError("destination", "");
  renderCurrentStep();
}

// 4. RENDERING
// ---------------------------------------------------------------------
const SVG_NS = "http://www.w3.org/2000/svg";

// Small helper: create an SVG element with attributes
function svgEl(tag, attrs) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const key in attrs) el.setAttribute(key, attrs[key]);
  return el;
}

// ---- All shortest paths: styles and helpers ---------------------------
// Each shortest path gets its own green shade AND dash pattern, so paths stay
// distinguishable even without colour. The selected path is drawn thicker and darker.
const PATH_STYLES = [
  { color: "#22c55e", dash: "" },
  { color: "#0d9488", dash: "12 6" },
  { color: "#65a30d", dash: "3 6" },
  { color: "#10b981", dash: "16 5 3 5" },
  { color: "#4ade80", dash: "8 4" },
  { color: "#15803d", dash: "2 4" }
];
const SELECTED_PATH_STYLE = { color: "#14532d", width: 8 };
const OTHER_PATH_WIDTH = 4;
const PATH_LANE_GAP = 6;     // sideways gap when several paths share one road

function getPathStyle(index) { return PATH_STYLES[index % PATH_STYLES.length]; }

// The all-paths result, but only on the "found" snapshot (null otherwise).
function getPathData(snap) {
  if (snap && snap.eventType === "found" && snap.allShortestPaths && snap.allShortestPaths.paths.length > 0) {
    return snap.allShortestPaths;
  }
  return null;
}

function getSelectedPathIndex(data) {
  return Math.max(0, Math.min(data.paths.length - 1, selectedPathIndex));
}

// Paths to draw right now: [{ path, index, selected }]. "Show selected only" keeps one.
function getDisplayedPaths(snap) {
  const data = getPathData(snap);
  if (!data) {
    // Safety net: still draw the primary path if the all-paths data is missing
    return snap && snap.finalPath ? [{ path: snap.finalPath, index: 0, selected: true }] : [];
  }
  const selected = getSelectedPathIndex(data);
  const all = data.paths.map((path, index) => ({ path: path, index: index, selected: index === selected }));
  return showAllPaths ? all : all.filter(p => p.selected);
}

function selectPath(index) {
  selectedPathIndex = index;
  renderCurrentStep();
  const button = document.querySelector('#results-panel [data-path-index="' + index + '"]');
  if (button) button.focus();          // the panel was rebuilt, so put the focus back
}

function togglePathView() {
  showAllPaths = !showAllPaths;
  renderCurrentStep();
}

// Draws roads first (so they sit underneath), then click targets, then cities on top.
function renderGraph() {
  const svg = document.getElementById("graph-svg");
  svg.innerHTML = "";
  if (isRajasthanGraph()) svg.appendChild(svgEl("polygon", { class: "raj-outline", points:
    RAJ_OUTLINE.map(([la, lo]) => { const q = projectToSvg(la, lo); return q.x.toFixed(1) + "," + q.y.toFixed(1); }).join(" ") }));

  // Quick lookup: city name -> projected position
  const pos = new Map();
  cities.forEach(c => pos.set(c.name, projectToSvg(c.lat, c.lon)));

  // --- Roads ---
  const roadLayer = svgEl("g", { id: "roads-layer" });
  roads.forEach(road => {
    const a = pos.get(road.from);
    const b = pos.get(road.to);
    if (!a || !b) return;                         // safety: skip a road with a missing city
    const line = svgEl("line", {
      x1: a.x, y1: a.y, x2: b.x, y2: b.y,
      class: road.closed ? "road road-closed" : "road",
      "data-from": road.from,
      "data-to": road.to,
      "data-closed": road.closed ? "true" : "false"
    });
    roadLayer.appendChild(line);
  });
  svg.appendChild(roadLayer);

  // Shortest-path overlay (filled by renderRoadStates; never receives clicks)
  svg.appendChild(svgEl("g", { id: "paths-layer" }));

  // Click targets for roads (separate layer, so renderRoadStates never touches them)
  const hitLayer = svgEl("g", { id: "road-hits-layer" });
  roads.forEach(road => {
    const a = pos.get(road.from), b = pos.get(road.to);
    if (!a || !b) return;
    const hit = svgEl("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: "road-hit",
      "data-from": road.from, "data-to": road.to });
    const tip = svgEl("title", {});
    tip.textContent = road.from + " - " + road.to + (road.closed ? " (closed)" : " (open)") + ". Click to select.";
    hit.appendChild(tip);
    hitLayer.appendChild(hit);
  });
  svg.appendChild(hitLayer);

  // Kilometre labels (one per road, drawn above roads, below cities)
  const kmLayer = svgEl("g", { id: "km-layer" });
  roads.forEach(road => {
    const a = pos.get(road.from), b = pos.get(road.to);
    if (!a || !b) return;
    const t = svgEl("text", { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + 3, "text-anchor": "middle",
      class: "km-label", "data-from": road.from, "data-to": road.to });
    t.textContent = roadKm(road) + " km";
    kmLayer.appendChild(t);
  });
  svg.appendChild(kmLayer);

  // --- Cities ---
  const nodeLayer = svgEl("g", { id: "nodes-layer" });
  cities.forEach(city => {
    const p = pos.get(city.name);
    const lay = LABEL_LAYOUT[city.name] || { dx: 0, dy: 26, anchor: "middle" };

    const g = svgEl("g", {
      class: "node node-unvisited", "data-city": city.name,
      tabindex: "0", role: "button",
      "aria-label": city.name + ". Press Enter to select as source or destination."
    });
    const tip = svgEl("title", {});                  // native hover tooltip
    tip.textContent = city.name + " (click to select)";
    g.appendChild(tip);
    g.appendChild(svgEl("circle", { cx: p.x, cy: p.y, r: 11, class: "node-body" }));
    g.appendChild(svgEl("text", { x: p.x, y: p.y + 4, "text-anchor": "middle", class: "node-level-num" }));

    // Source/destination marker (hidden by CSS until the city has a role)
    g.appendChild(svgEl("circle", { cx: p.x, cy: p.y, r: 15, class: "role-ring" }));
    const badgeX = p.x + 12;
    const badgeY = p.y + (lay.dy < 0 ? 12 : -12);
    g.appendChild(svgEl("circle", { cx: badgeX, cy: badgeY, r: 7.5, class: "role-badge" }));
    g.appendChild(svgEl("text", { x: badgeX, y: badgeY + 3.5, "text-anchor": "middle", class: "role-badge-text" }));

    const name = svgEl("text", {
      x: p.x + lay.dx, y: p.y + lay.dy,
      "text-anchor": lay.anchor, class: "city-name"
    });
    name.textContent = city.name;
    g.appendChild(name);

    const level = svgEl("text", {
      x: p.x + lay.dx, y: p.y + lay.dy + 12,
      "text-anchor": lay.anchor, class: "city-level"
    });
    level.textContent = "Level: \u2014";
    g.appendChild(level);

    nodeLayer.appendChild(g);
  });
  svg.appendChild(nodeLayer);

  if (cities.length === 0) {
    const t = svgEl("text", { x: SVG_WIDTH / 2, y: SVG_HEIGHT / 2, "text-anchor": "middle", class: "empty-map-text" });
    t.textContent = "No cities. Use Edit Road Network to add one.";
    svg.appendChild(t);
  }
  highlightSelectedRoad();
}

// ---- Rendering from a snapshot -------------------------------------
// Everything below is a pure function of steps[currentIndex] (plus the chosen
// source/destination in "selection"). We never "undo" a change by hand: each
// call re-computes every class and label from the snapshot.

// The orange "current" highlight only makes sense while BFS is working on a
// node. On finish-node / found / no-path the node is shown by its result colour
// (blue explored, or green when it is on the final path).
const CURRENT_EVENTS = ["dequeue", "examine", "discover", "skip"];

const INITIAL_STEP_TEXT = "Choose a source and destination, then press SEARCH.";

// Returns the snapshot being shown, or null before any search / after Reset.
function getCurrentSnapshot() {
  if (currentIndex >= 0 && currentIndex < steps.length) return steps[currentIndex];
  return null;
}

// Same key for A-B and B-A, so an edge matches in either direction.
function edgeKey(a, b) {
  return [a, b].sort().join("|");
}

// Colours every city and updates its level label and S/D marker.
function renderNodeStates(snap) {
  // Cities on any path that is currently drawn count as "path" cities
  const pathCities = new Set();
  getDisplayedPaths(snap).forEach(p => p.path.forEach(city => pathCities.add(city)));

  document.querySelectorAll("#nodes-layer .node").forEach(group => {
    const city = group.getAttribute("data-city");

    // Priority: current > final path > explored > frontier > unvisited
    let state = "unvisited";
    if (snap) {
      if (CURRENT_EVENTS.includes(snap.eventType) && snap.currentNode === city) state = "current";
      else if (pathCities.has(city)) state = "path";
      else if (snap.explored.includes(city)) state = "explored";
      else if (snap.frontier.includes(city)) state = "frontier";
    }

    // Source / destination marker (ring + badge), shown as soon as a city is chosen
    const isSource = city === selection.source;
    const isDestination = city === selection.destination;
    let role = "";
    let badge = "";
    if (isSource) { role += " role-source"; badge = "S"; }
    if (isDestination) { role += " role-goal"; badge = isSource ? "S/D" : "D"; }

    group.setAttribute("class", "node node-" + state + role);
    const badgeText = group.querySelector(".role-badge-text");
    badgeText.textContent = badge;
    badgeText.style.fontSize = badge.length > 1 ? "7px" : "";

    // Level label: only discovered cities have a level
    const hasLevel = snap && Object.prototype.hasOwnProperty.call(snap.levels, city);
    group.querySelector(".city-level").textContent =
      "Level: " + (hasLevel ? snap.levels[city] : "\u2014");
    const lv = hasLevel ? snap.levels[city] : null;
    group.querySelector(".node-body").style.fill = (byId("level-mode").checked && lv !== null) ? LEVEL_COLORS[lv % LEVEL_COLORS.length] : "";
    group.querySelector(".node-level-num").textContent = lv === null ? "" : lv;
  });
}

// Highlights the examined edge and draws the shortest path(s) as an overlay.
// Closed roads keep their red dashed style because that comes from the road data.
function renderRoadStates(snap) {
  const examined = snap && snap.examinedEdge ? edgeKey(snap.examinedEdge[0], snap.examinedEdge[1]) : null;

  document.querySelectorAll("#roads-layer line").forEach(line => {
    const key = edgeKey(line.getAttribute("data-from"), line.getAttribute("data-to"));
    let cls = "road";
    if (line.getAttribute("data-closed") === "true") cls += " road-closed";
    if (key === examined) cls += " road-examined";
    line.setAttribute("class", cls);
    // Move the examined road to the end so it is drawn on top of grey ones
    if (key === examined) line.parentNode.appendChild(line);
  });

  renderPathOverlay(snap);
  const onPath = new Set();
  getDisplayedPaths(snap).forEach(p => { for (let i = 0; i < p.path.length - 1; i++) onPath.add(edgeKey(p.path[i], p.path[i + 1])); });
  document.querySelectorAll("#km-layer .km-label").forEach(t =>
    t.classList.toggle("km-on-path", onPath.has(edgeKey(t.getAttribute("data-from"), t.getAttribute("data-to")))));
}

// ---- Level colours, metrics, km line, pseudocode ----------------------
const LEVEL_COLORS = ["#2563eb","#0891b2","#059669","#65a30d","#ca8a04","#ea580c","#dc2626","#9333ea"];

// Nodes explored = cities taken from the queue and expanded (including the one being expanded now).
function expandedCount(snap) {
  if (!snap) return 0;
  return snap.explored.length + (snap.currentNode && !snap.explored.includes(snap.currentNode) ? 1 : 0);
}
function selectedPathOf(snap) {
  const data = getPathData(snap);
  return data ? data.paths[getSelectedPathIndex(data)] : (snap && snap.finalPath) || null;
}
function renderMetrics(snap) {
  const path = selectedPathOf(snap);
  byId("m-explored").textContent = expandedCount(snap);
  byId("m-depth").textContent = path ? path.length - 1 : "\u2014";
  byId("m-km").textContent = path ? pathKm(path) : "\u2014";
  let line = "";
  if (path) {
    line = "Total distance of the found path: " + pathKm(path) + " km (" + path.join(" \u2192 ") + "), " + (path.length - 1) + " roads.";
    const data = getPathData(snap);
    if (data && data.paths.length > 1) {
      const kms = data.paths.map(pathKm), lo = Math.min(...kms), hi = Math.max(...kms);
      if (lo !== hi) line += " The " + data.paths.length + " equal-edge paths range from " + lo + " to " + hi + " km: BFS ignores distance.";
    }
  }
  byId("km-line").textContent = line;
  byId("km-line").hidden = !line;
}
function renderLevelLegend(snap) {
  const box = byId("level-legend");
  box.textContent = "";
  box.hidden = !(byId("level-mode").checked && snap);
  if (box.hidden) return;
  const max = Math.max(...Object.values(snap.levels));
  for (let l = 0; l <= max; l++) {
    const c = document.createElement("span");
    c.className = "level-chip";
    c.style.background = LEVEL_COLORS[l % LEVEL_COLORS.length];
    c.textContent = "Level " + l;
    box.appendChild(c);
  }
}
const PSEUDO = [[0,"BFS(graph, source, destination):"],[1,"queue \u2190 [source]; visited \u2190 {source}; level[source] \u2190 0"],
  [1,"while queue is not empty:"],[2,"current \u2190 dequeue(queue)"],[2,"for each open-road neighbour of current (A\u2013Z):"],
  [3,"if neighbour not in visited:"],[4,"visited \u2190 visited \u222a {neighbour}; parent[neighbour] \u2190 current"],
  [4,"level[neighbour] \u2190 level[current] + 1; enqueue(neighbour)"],[4,"if neighbour = destination: return path via parents"],
  [3,"else if level[neighbour] = level[current] + 1: add current to predecessors[neighbour]"],
  [2,"mark current as explored"],[1,"return \"no path\""]];
function pseudoLines(snap) {
  switch (snap.eventType) {
    case "start": return [2];
    case "dequeue": return [3, 4];
    case "examine": return [5];
    case "discover": return [6, 7, 8];
    case "found": return [9];
    case "finish-node": return [11];
    case "no-path": return [12];
    case "skip": { const [c, n] = snap.examinedEdge; return snap.levels[n] === snap.levels[c] + 1 ? [6, 10] : [6]; }
  }
  return [];
}
function renderPseudo(snap) {
  const ol = byId("pseudo");
  if (!ol.children.length) PSEUDO.forEach(([ind, text], i) => {
    const li = document.createElement("li");
    li.style.paddingLeft = (ind * 18 + 8) + "px";
    li.textContent = text;
    ol.appendChild(li);
  });
  const on = snap ? pseudoLines(snap) : [];
  [...ol.children].forEach((li, i) => li.classList.toggle("pseudo-on", on.includes(i + 1)));
}

// Draws every displayed shortest path on top of the grey roads. Unselected paths first,
// the selected one last (so it sits on top). A road used by several paths is split into
// parallel lanes so each path stays visible there.
function renderPathOverlay(snap) {
  const layer = document.getElementById("paths-layer");
  if (!layer) return;
  layer.textContent = "";
  const displayed = getDisplayedPaths(snap);
  if (displayed.length === 0) return;

  const pos = new Map();
  cities.forEach(c => pos.set(c.name, projectToSvg(c.lat, c.lon)));

  // Which displayed paths use each road?
  const users = new Map();
  displayed.forEach(p => {
    for (let i = 0; i < p.path.length - 1; i++) {
      const key = edgeKey(p.path[i], p.path[i + 1]);
      if (!users.has(key)) users.set(key, []);
      users.get(key).push(p.index);
    }
  });

  const drawOrder = displayed.slice().sort((x, y) => Number(x.selected) - Number(y.selected));
  drawOrder.forEach(p => {
    const style = getPathStyle(p.index);
    for (let i = 0; i < p.path.length - 1; i++) {
      const from = p.path[i], to = p.path[i + 1];
      const a = pos.get(from), b = pos.get(to);
      if (!a || !b) continue;

      // Sideways shift for roads shared with other paths (same side for every path: use A-Z order)
      const key = edgeKey(from, to);
      const sharedBy = users.get(key);
      let ox = 0, oy = 0;
      if (sharedBy.length > 1) {
        const [first, second] = key.split("|");
        const p1 = pos.get(first), p2 = pos.get(second);
        const len = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
        const nx = -(p2.y - p1.y) / len, ny = (p2.x - p1.x) / len;
        const lane = (sharedBy.indexOf(p.index) - (sharedBy.length - 1) / 2) * PATH_LANE_GAP;
        ox = nx * lane; oy = ny * lane;
      }

      const line = svgEl("line", {
        x1: a.x + ox, y1: a.y + oy, x2: b.x + ox, y2: b.y + oy,
        class: "path-line" + (p.selected ? " path-line-selected" : ""),
        stroke: p.selected ? SELECTED_PATH_STYLE.color : style.color,
        "stroke-width": p.selected ? SELECTED_PATH_STYLE.width : OTHER_PATH_WIDTH
      });
      if (style.dash && !p.selected) line.setAttribute("stroke-dasharray", style.dash);
      layer.appendChild(line);
    }
  });
}

// "Step X of N" plus the explanation text above the graph.
function renderStepInfo(snap) {
  const box = document.getElementById("step-info");
  document.getElementById("step-counter").textContent =
    snap ? "Step " + (currentIndex + 1) + " of " + steps.length : "No search yet";
  document.getElementById("step-explanation").textContent =
    snap ? snap.explanation : INITIAL_STEP_TEXT;

  let cls = "step-info";
  if (snap && snap.eventType === "found") cls += " final-found";
  if (snap && snap.eventType === "no-path") cls += " final-none";
  box.setAttribute("class", cls);
}

// Header badge: Graph ready / BFS running / Route found / No route exists
function renderStatusBadge(snap) {
  const badge = document.getElementById("status-badge");
  let text = "Graph ready";
  let cls = "status-badge";
  if (snap) {
    if (snap.eventType === "found") { text = "Route found"; cls += " status-found"; }
    else if (snap.eventType === "no-path") { text = "No route exists"; cls += " status-none"; }
    else { text = "BFS running"; cls += " status-running"; }
  }
  badge.textContent = text;
  badge.setAttribute("class", cls);
}

// Previous / Next are only enabled when there is a snapshot to move to.
function updateControlButtons() {
  const hasSteps = steps.length > 0;
  document.getElementById("prev-step-btn").disabled = !(hasSteps && currentIndex > 0);
  document.getElementById("next-step-btn").disabled = !(hasSteps && currentIndex < steps.length - 1);
  // Auto Play needs a search that is not at its last step, and is not already playing
  document.getElementById("autoplay-btn").disabled = !(hasSteps && currentIndex < steps.length - 1) || isPlaying;
  document.getElementById("pause-btn").disabled = !isPlaying;
  renderPathControls();
}

// "Show all / Show selected only" toggle under the map (visible only when paths are shown).
function renderPathControls() {
  const snap = getCurrentSnapshot();
  const data = getPathData(snap);
  const bar = document.getElementById("path-toolbar");
  bar.hidden = !data;
  if (!data) return;
  const n = data.paths.length;
  const selected = getSelectedPathIndex(data);
  document.getElementById("path-toolbar-label").textContent = showAllPaths
    ? "Showing all " + n + " shortest path" + (n === 1 ? "" : "s") + "."
    : "Showing selected path only: path " + (selected + 1) + " of " + n + ".";
  const button = document.getElementById("path-view-toggle");
  button.textContent = showAllPaths ? "Show selected only" : "Show all";
  button.disabled = n < 2;
  button.title = n < 2 ? "There is only one shortest path" : "Switch between all shortest paths and the selected one";
}

// Single entry point: redraw everything from the current state.
function renderCurrentStep() {
  const snap = getCurrentSnapshot();
  renderNodeStates(snap);
  renderRoadStates(snap);
  renderStepInfo(snap);
  renderStatusBadge(snap);
  renderMetrics(snap);
  renderLevelLegend(snap);
  renderPseudo(snap);
  renderInspector();
  renderStatistics();
  renderGraphSummary();
  renderSelection();
  updateControlButtons();
}

// ---- Selection display ----------------------------------------------
// Inline error text beside a dropdown ("" clears it).
function setFieldError(role, text) {
  document.getElementById(role + "-error").textContent = text;
  const select = document.getElementById(role + "-select");
  select.classList.toggle("has-error", text !== "");
  select.setAttribute("aria-invalid", text !== "" ? "true" : "false");
}

// Keeps the dropdowns and the "Source -> Destination" line in step with `selection`.
function renderSelection() {
  ["source", "destination"].forEach(role => {
    document.getElementById(role + "-select").value = selection[role] || "";
    if (selection[role]) setFieldError(role, "");     // a filled field has no error
  });
  const indicator = document.getElementById("selection-indicator");
  indicator.textContent = "Source: " + (selection.source || "\u2014") +
    " -> Destination: " + (selection.destination || "\u2014");
  indicator.classList.toggle("selection-warning",
    Boolean(selection.source) && selection.source === selection.destination);
}

// ---- Map view (zoom and pan by changing the SVG viewBox) -------------
const MIN_ZOOM = 1;          // 1 = whole map visible
const MAX_ZOOM = 4;
const ZOOM_STEP = 1.25;
let view = { zoom: 1, x: 0, y: 0 };   // x, y = top-left corner of the visible area

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

// Writes the viewBox from `view` and updates the zoom text and buttons.
function applyView() {
  const w = SVG_WIDTH / view.zoom;
  const h = SVG_HEIGHT / view.zoom;
  view.x = clamp(view.x, 0, SVG_WIDTH - w);       // never pan outside the map
  view.y = clamp(view.y, 0, SVG_HEIGHT - h);
  const svg = document.getElementById("graph-svg");
  svg.setAttribute("viewBox", view.x + " " + view.y + " " + w + " " + h);
  svg.classList.toggle("zoomed", view.zoom > 1);
  document.getElementById("zoom-label").textContent = view.zoom > 1
    ? "Zoom " + Math.round(view.zoom * 100) + "%. Drag the map to move it."
    : "Zoom 100% (whole map). Zoom in, then drag the map to move it.";
  document.getElementById("zoom-in-btn").disabled = view.zoom >= MAX_ZOOM;
  document.getElementById("zoom-out-btn").disabled = view.zoom <= MIN_ZOOM;
}

// Zooms around the centre of the part of the map that is visible now.
function zoomBy(factor) {
  const centerX = view.x + SVG_WIDTH / view.zoom / 2;
  const centerY = view.y + SVG_HEIGHT / view.zoom / 2;
  view.zoom = clamp(view.zoom * factor, MIN_ZOOM, MAX_ZOOM);
  view.x = centerX - SVG_WIDTH / view.zoom / 2;
  view.y = centerY - SVG_HEIGHT / view.zoom / 2;
  applyView();
}
function zoomIn()  { zoomBy(ZOOM_STEP); }
function zoomOut() { zoomBy(1 / ZOOM_STEP); }
function resetView() {
  view = { zoom: 1, x: 0, y: 0 };
  applyView();
}

// ---- Inspector panel (right column) ---------------------------------
// Fills a container with one "chip" per city, keeping the given order.
function fillChips(container, items, emptyText, markFirst) {
  container.textContent = "";
  if (items.length === 0) {
    if (emptyText) {
      const note = document.createElement("span");
      note.className = "chip-empty";
      note.textContent = emptyText;
      container.appendChild(note);
    }
    return;
  }
  items.forEach((name, i) => {
    const chip = document.createElement("span");
    chip.className = "chip" + (markFirst && i === 0 ? " chip-front" : "");
    chip.textContent = name;
    container.appendChild(chip);
  });
}

// Short event name for the "Current Step" block, built from the snapshot.
function getEventTitle(snap) {
  const edge = snap.examinedEdge;
  switch (snap.eventType) {
    case "start":       return "Starting at " + snap.queue[0];
    case "dequeue":     return "Dequeuing " + snap.currentNode;
    case "examine":     return "Examining road " + edge[0] + " \u2013 " + edge[1];
    case "discover":    return "Discovering " + edge[1];
    case "skip":        return "Skipping " + edge[1] + " (already visited)";
    case "finish-node": return "Finishing " + snap.currentNode;
    case "found":       return "Destination found: " + snap.finalPath[snap.finalPath.length - 1];
    case "no-path":     return "Search ended: no path";
    default:            return snap.eventType;
  }
}

// Shows every field of steps[currentIndex]. Nothing is remembered between calls.
function renderInspector() {
  const snap = getCurrentSnapshot();
  const card = document.getElementById("inspector-card");
  card.classList.toggle("inspector-empty", snap === null);
  if (!snap) return;                         // empty state is handled by CSS

  const el = id => document.getElementById(id);

  // Current Step
  el("insp-step").textContent = "Step " + (currentIndex + 1) + " of " + steps.length;
  el("insp-event").textContent = getEventTitle(snap);
  el("insp-node").textContent = snap.currentNode === null ? "\u2014" : snap.currentNode;

  // Queue (front is the first item, rear is the last)
  el("insp-queue-count").textContent = "(" + snap.queue.length + ")";
  el("insp-queue-line").textContent = snap.queue.length === 0
    ? "Queue is empty"
    : "Front -> [" + snap.queue.join(", ") + "] <- Rear";
  fillChips(el("insp-queue-chips"), snap.queue, "", true);

  // Visited and explored sets
  el("insp-visited-count").textContent = "(" + snap.visited.length + ")";
  fillChips(el("insp-visited-chips"), snap.visited, "None yet", false);
  el("insp-explored-count").textContent = "(" + snap.explored.length + ")";
  fillChips(el("insp-explored-chips"), snap.explored, "None yet", false);

  // Parent map: one "city <- parent" line per discovered city
  const parentList = el("insp-parent-list");
  parentList.textContent = "";
  Object.entries(snap.parent).forEach(([city, parent]) => {
    const item = document.createElement("li");
    item.textContent = city + " <- " + (parent === null ? "null" : parent);
    parentList.appendChild(item);
  });

  // Predecessors: every city one level closer to the source that can lead to this city
  const predList = el("insp-pred-list");
  predList.textContent = "";
  Object.entries(snap.predecessors).forEach(([city, list]) => {
    if (list.length === 0) return;                  // the source has none
    const item = document.createElement("li");
    item.textContent = city + " <- [" + list.join(", ") + "]";
    predList.appendChild(item);
  });

  // Levels: "Mumbai: 0, Pune: 1 ..."
  el("insp-levels").textContent = Object.entries(snap.levels)
    .map(([city, level]) => city + ": " + level).join(", ");

  // Plain-English explanation (generated by runBFS, never hardcoded here)
  el("insp-explanation").textContent = snap.explanation;
}

// ---- Results panel (Controls & Statistics card) ----------------------
// Adds a label/value pair to a <dl>.
function addStatRow(list, label, value) {
  const dt = document.createElement("dt");
  dt.textContent = label;
  const dd = document.createElement("dd");
  dd.textContent = value;
  list.appendChild(dt);
  list.appendChild(dd);
}

// Before a search: empty state. During a search: live counts.
// On the last snapshot: the final result.
function renderStatistics() {
  const snap = getCurrentSnapshot();
  const panel = document.getElementById("results-panel");
  panel.textContent = "";
  panel.className = "results-panel";

  if (!snap) {
    const empty = document.createElement("p");
    empty.className = "results-empty";
    empty.textContent = "Run a search to see results.";
    panel.appendChild(empty);
    return;
  }

  const title = document.createElement("p");
  title.className = "results-title";
  const list = document.createElement("dl");
  list.className = "stat-grid";
  const isFinal = currentIndex === steps.length - 1;

  if (!isFinal) {
    // Live counts so far
    title.textContent = "Search in progress";
    addStatRow(list, "Step", (currentIndex + 1) + " of " + steps.length);
    addStatRow(list, "Nodes explored so far", expandedCount(snap));
    addStatRow(list, "Visited so far", snap.visited.length);
    addStatRow(list, "Explored so far", snap.explored.length);
    panel.appendChild(title);
    panel.appendChild(list);
    const hint = document.createElement("p");
    hint.className = "note";
    hint.textContent = "The final result appears on the last step.";
    panel.appendChild(hint);
    return;
  }

  // Final result
  const found = snap.eventType === "found";
  panel.classList.add(found ? "results-success" : "results-fail");
  title.textContent = found ? "Success" : "No Path";
  panel.appendChild(title);

  addStatRow(list, "Status", found ? "Success" : "No Path");
  addStatRow(list, "Source", selection.source);
  addStatRow(list, "Destination", selection.destination);
  if (found) {
    addStatRow(list, "Primary path", snap.finalPath.join(" -> "));
    addStatRow(list, "Path depth", snap.finalPath.length - 1);
    addStatRow(list, "Edges", snap.finalPath.length - 1);
    addStatRow(list, "Total distance", pathKm(selectedPathOf(snap)) + " km");
    addStatRow(list, "Cities in path", snap.finalPath.length);
  }
  addStatRow(list, "Visited", snap.visited.length);
  addStatRow(list, "Nodes explored", expandedCount(snap));
  addStatRow(list, "Finished (explored set)", snap.explored.length);
  addStatRow(list, "Graph nodes", cities.length);
  addStatRow(list, "Open roads", roads.filter(r => !r.closed).length);
  addStatRow(list, "Total steps", steps.length);

  if (!found) {
    const msg = document.createElement("p");
    msg.className = "results-message";
    msg.textContent = "No path found. These cities are disconnected in the current road network.";
    panel.appendChild(msg);
    const none = document.createElement("p");
    none.className = "paths-count";
    none.textContent = "Shortest paths found: 0";
    panel.appendChild(none);
  }
  const pathData = getPathData(snap);
  if (pathData) renderPathList(panel, pathData);
  panel.appendChild(list);
  const note = document.createElement("p");
  note.className = "note";
  note.textContent = "BFS guarantees the fewest edges (path depth), not the fewest kilometres.";
  panel.appendChild(note);
}

// "Shortest paths found: N" plus a clickable list. Clicking a path selects it for emphasis.
function renderPathList(panel, data) {
  const total = data.totalCountIfKnown !== null ? data.totalCountIfKnown : data.paths.length;
  const count = document.createElement("p");
  count.className = "paths-count";
  count.textContent = "Shortest paths found: " + total + (data.totalCountIfKnown === null && data.limitReached ? "+" : "");
  panel.appendChild(count);

  const selected = getSelectedPathIndex(data);
  const ol = document.createElement("ol");
  ol.className = "path-list";
  data.paths.forEach((path, index) => {
    const style = getPathStyle(index);
    const li = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "path-item" + (index === selected ? " path-item-selected" : "");
    button.setAttribute("data-path-index", String(index));
    button.setAttribute("aria-pressed", index === selected ? "true" : "false");
    button.title = "Select this path for emphasis";

    const sample = svgEl("svg", { width: 34, height: 10, viewBox: "0 0 34 10", class: "path-sample", "aria-hidden": "true" });
    const stroke = svgEl("line", { x1: 2, y1: 5, x2: 32, y2: 5, "stroke-linecap": "round",
      stroke: index === selected ? SELECTED_PATH_STYLE.color : style.color,
      "stroke-width": index === selected ? 6 : 4 });
    if (style.dash && index !== selected) stroke.setAttribute("stroke-dasharray", style.dash);
    sample.appendChild(stroke);
    button.appendChild(sample);

    const text = document.createElement("span");
    text.textContent = path.join(" -> ") + " (" + (path.length - 1) + " edges, " + pathKm(path) + " km)";
    button.appendChild(text);

    button.addEventListener("click", () => selectPath(index));
    li.appendChild(button);
    ol.appendChild(li);
  });
  panel.appendChild(ol);

  if (data.limitReached) {
    const limitMsg = document.createElement("p");
    limitMsg.className = "results-limit";
    limitMsg.textContent = "Display limit reached: showing the first " + data.paths.length + " shortest paths.";
    panel.appendChild(limitMsg);
  }
  const note = document.createElement("p");
  note.className = "note";
  note.textContent = "All shortest paths are computed after the destination is discovered. They all have the same, minimum number of edges.";
  panel.appendChild(note);
}

// Message line under the Run button (warnings only; empty text hides it).
const INITIAL_RESULTS_TEXT = "";

// Returns the warning text for an invalid run, or "" when the search started.
function formatBFSResult(result) {
  return result.ok ? "" : result.error;
}

function showTempResults(text) {
  const box = document.getElementById("run-message");
  box.textContent = text;
  box.hidden = (text === "");
}

// 5. PLAYBACK CONTROLS
// ---------------------------------------------------------------------

// Jumps to a snapshot. The index is clamped, so fast repeated clicks can
// never go out of range.
function goToStep(index) {
  if (steps.length === 0) return;
  currentIndex = Math.max(0, Math.min(steps.length - 1, index));
  renderCurrentStep();
}

// MANUAL STEPPING RULE: pressing Next or Previous while Auto Play is running
// PAUSES Auto Play first, then moves exactly one step. Auto Play never keeps
// running behind a manual click, so a click can never cause a double-advance.
function nextStep() { stopAutoPlayTimer(); goToStep(currentIndex + 1); }
function prevStep() { stopAutoPlayTimer(); goToStep(currentIndex - 1); }

// Clears the search (steps, colours, results) but keeps the chosen cities.
function resetSearch() {
  stopAutoPlayTimer();            // stop the timer FIRST, then reset everything
  steps = [];
  currentIndex = -1;
  showTempResults(INITIAL_RESULTS_TEXT);
  renderCurrentStep();
}

// ---- Auto Play ------------------------------------------------------
// Slider positions 1, 2, 3 map to these speeds.
const SPEED_LEVELS = [
  { label: "Slow",   delay: 1500 },
  { label: "Normal", delay: 800 },
  { label: "Fast",   delay: 250 }
];

function getSpeedLevel() {
  const position = Number(document.getElementById("speed-slider").value);
  return SPEED_LEVELS[position - 1] || SPEED_LEVELS[1];
}

// Read fresh before every tick, so a speed change only affects the NEXT tick.
function getAutoPlayDelay() {
  return getSpeedLevel().delay;
}

// Only updates the text. It never touches the timer.
function updateSpeedLabel() {
  const level = getSpeedLevel();
  document.getElementById("speed-label").textContent =
    "Animation Speed: " + level.label + " (" + level.delay + " ms)";
}

// Cancels the pending timer (if any) and marks playback as stopped.
// It does not redraw; callers that need a redraw call renderCurrentStep().
function stopAutoPlayTimer() {
  if (autoPlayTimer !== null) {
    clearTimeout(autoPlayTimer);
    autoPlayTimer = null;
  }
  isPlaying = false;
}

// Starts playing from the current step (or step 0 if none is shown yet).
function startAutoPlay() {
  if (steps.length === 0 || currentIndex >= steps.length - 1) return;
  stopAutoPlayTimer();            // clear any old timer so two never overlap
  if (currentIndex < 0) goToStep(0);
  isPlaying = true;
  renderCurrentStep();            // refresh button states
  scheduleAutoPlayTick();
}

// Chained setTimeout: each tick schedules the next one itself, so there is
// only ever ONE pending timer, stored in autoPlayTimer.
function scheduleAutoPlayTick() {
  autoPlayTimer = setTimeout(autoPlayTick, getAutoPlayDelay());
}

function autoPlayTick() {
  autoPlayTimer = null;           // this timer has just fired
  if (!isPlaying) return;
  goToStep(currentIndex + 1);
  if (currentIndex >= steps.length - 1) {
    pauseAutoPlay();              // last snapshot reached: stop automatically
  } else {
    scheduleAutoPlayTick();
  }
}

// Stops playback and keeps the current step shown.
function pauseAutoPlay() {
  stopAutoPlayTimer();
  renderCurrentStep();
}

// 6. GRAPH EDITING
// ---------------------------------------------------------------------
let selectedRoadKey = null;   // edgeKey of the road chosen in the road dropdown
const NUMBER_PATTERN = /^[+-]?(\d+\.?\d*|\.\d+)$/;

function byId(id) { return document.getElementById(id); }

// Message box inside the Edit panel (isError = red styling).
function setEditMessage(text, isError) {
  const box = byId("edit-message");
  box.textContent = text;
  box.hidden = (text === "");
  box.classList.toggle("edit-error", Boolean(isError));
}

// Inline error text beside an input ("" clears it).
function setInputError(id, text) {
  byId(id + "-error").textContent = text;
  const input = byId(id);
  input.classList.toggle("has-error", text !== "");
  input.setAttribute("aria-invalid", text !== "" ? "true" : "false");
}

// "A - B" label with the two names in A-Z order, so A-B and B-A look the same.
function roadLabel(r) {
  const pair = [r.from, r.to].sort((x, y) => x.localeCompare(y));
  return pair[0] + " - " + pair[1];
}

// Finds the road between two cities in either direction (or null).
function findRoad(a, b) {
  const key = edgeKey(a, b);
  return roads.find(r => edgeKey(r.from, r.to) === key) || null;
}

// "Cities: N | Roads: M (X open, Y closed)" in the Edit and Statistics panels.
function renderGraphSummary() {
  const open = roads.filter(r => !r.closed).length;
  const text = "Cities: " + cities.length + " | Roads: " + roads.length +
    " (" + open + " open, " + (roads.length - open) + " closed)";
  document.querySelectorAll(".graph-summary").forEach(el => { el.textContent = text; });
}

// Soft blue glow under the road chosen in the dropdown.
function highlightSelectedRoad() {
  document.querySelectorAll("#road-hits-layer .road-hit").forEach(line => {
    line.classList.toggle("road-hit-selected",
      edgeKey(line.getAttribute("data-from"), line.getAttribute("data-to")) === selectedRoadKey);
  });
}

// Stops autoplay, wipes steps/results/colours, and says why. Never leaves a stale path.
function invalidateSearch() {
  stopAutoPlayTimer();
  steps = [];
  currentIndex = -1;
  setFieldError("source", "");
  setFieldError("destination", "");
  showTempResults("Graph changed. Press SEARCH again.");
  renderCurrentStep();
}

// Fills one city dropdown (A-Z) and keeps its value if the city still exists.
function fillCitySelect(id, placeholder) {
  const select = byId(id);
  const previous = select.value;
  select.innerHTML = "";
  const first = document.createElement("option");
  first.value = "";
  first.textContent = placeholder;
  select.appendChild(first);
  cities.map(c => c.name).sort((a, b) => a.localeCompare(b)).forEach(name => {
    const o = document.createElement("option");
    o.value = name;
    o.textContent = name;
    select.appendChild(o);
  });
  select.value = cities.some(c => c.name === previous) ? previous : "";
}

// Refreshes every dropdown inside the Edit panel.
function populateEditDropdowns() {
  fillCitySelect("remove-city-select", "Select city");
  fillCitySelect("road-from-select", "From city");
  fillCitySelect("road-to-select", "To city");

  // Road dropdown: option value = index into the roads array
  const select = byId("road-select");
  select.innerHTML = "";
  const first = document.createElement("option");
  first.value = "";
  first.textContent = roads.length ? "Select road" : "No roads";
  select.appendChild(first);
  let restored = false;
  roads.map((r, i) => ({ r, i }))
    .sort((x, y) => roadLabel(x.r).localeCompare(roadLabel(y.r)))
    .forEach(({ r, i }) => {
      const o = document.createElement("option");
      o.value = String(i);
      o.textContent = roadLabel(r) + (r.closed ? " (closed)" : "");
      select.appendChild(o);
      if (edgeKey(r.from, r.to) === selectedRoadKey) { select.value = String(i); restored = true; }
    });
  if (!restored) { select.value = ""; selectedRoadKey = null; }
  highlightSelectedRoad();
}

// Runs after EVERY edit: rebuild data, redraw, refresh dropdowns, invalidate the search.
function afterGraphEdit() {
  graph = buildAdjacency(cities, roads);
  updateProjection();
  renderGraph();
  populateCityDropdowns();    // also drops a source/destination that no longer exists
  populateEditDropdowns();
  invalidateSearch();
}

function getSelectedRoad() {
  const value = byId("road-select").value;
  return value === "" ? null : (roads[Number(value)] || null);
}

// Selects a road (from a map click) in the dropdown and opens the panel.
function selectRoad(key) {
  selectedRoadKey = key;
  populateEditDropdowns();
  byId("edit-details").open = true;
  const road = getSelectedRoad();
  setEditMessage(road ? "Selected road: " + roadLabel(road) : "", false);
}

// Validates a numeric string. Returns { value } or { error }.
function parseCoord(text, min, max, label) {
  if (text === "") return { error: label + " is required." };
  if (!NUMBER_PATTERN.test(text)) return { error: label + " must be a number." };
  const value = Number(text);
  if (value < min || value > max) return { error: label + " must be between " + min + " and " + max + "." };
  return { value: value };
}

function addCity() {
  const name = byId("new-city-name").value.trim();
  let nameError = "";
  if (name === "") nameError = "Enter a city name.";
  else if (cities.some(c => c.name.toLowerCase() === name.toLowerCase())) nameError = "That city already exists.";
  const lat = parseCoord(byId("new-city-lat").value.trim(), -90, 90, "Latitude");
  const lon = parseCoord(byId("new-city-lon").value.trim(), -180, 180, "Longitude");
  setInputError("new-city-name", nameError);
  setInputError("new-city-lat", lat.error || "");
  setInputError("new-city-lon", lon.error || "");
  if (nameError || lat.error || lon.error) { setEditMessage("", false); return; }

  cities.push({ name: name, lat: lat.value, lon: lon.value });
  ["new-city-name", "new-city-lat", "new-city-lon"].forEach(id => { byId(id).value = ""; });
  afterGraphEdit();
  setEditMessage("Added " + name + ". It has no roads yet.", false);
  byId("new-city-name").focus();
}

function removeCity() {
  const name = byId("remove-city-select").value;
  if (!name || !cities.some(c => c.name === name)) { setEditMessage("Select a city to remove.", true); return; }
  const count = roads.filter(r => r.from === name || r.to === name).length;
  if (!confirm("Remove " + name + " and its " + count + " road(s)?")) return;

  cities = cities.filter(c => c.name !== name);
  roads = roads.filter(r => r.from !== name && r.to !== name);   // removes incident roads
  if (selection.source === name) selection.source = null;
  if (selection.destination === name) selection.destination = null;
  afterGraphEdit();                                              // adjacency is rebuilt from scratch
  setEditMessage("Removed " + name + " and " + count + " road(s).", false);
}

function addRoad() {
  const a = byId("road-from-select").value;
  const b = byId("road-to-select").value;
  if (!a || !b) { setEditMessage("Select two cities for the new road.", true); return; }
  if (!cities.some(c => c.name === a) || !cities.some(c => c.name === b)) { setEditMessage("Both cities must exist.", true); return; }
  if (a === b) { setEditMessage("A road cannot connect a city to itself.", true); return; }
  const existing = findRoad(a, b);
  if (existing) {
    setEditMessage("A road between " + a + " and " + b + " already exists" + (existing.closed ? " (closed)." : "."), true);
    return;
  }
  const kmText = byId("road-km").value.trim();
  if (kmText !== "" && (!NUMBER_PATTERN.test(kmText) || Number(kmText) <= 0)) { setEditMessage("Distance must be a positive number of km.", true); return; }
  roads.push({ from: a, to: b, km: kmText === "" ? estimateKm(a, b) : Number(kmText), closed: false });
  byId("road-km").value = "";
  selectedRoadKey = edgeKey(a, b);
  afterGraphEdit();
  setEditMessage("Added road " + a + " - " + b + ".", false);
}

function removeRoad() {
  const road = getSelectedRoad();
  if (!road) { setEditMessage("Select a road to remove.", true); return; }
  if (!confirm("Remove the road " + roadLabel(road) + "?")) return;
  const label = roadLabel(road);
  roads = roads.filter(r => r !== road);
  selectedRoadKey = null;
  afterGraphEdit();
  setEditMessage("Removed road " + label + ".", false);
}

function toggleRoadStatus() {
  const road = getSelectedRoad();
  if (!road) { setEditMessage("Select a road first.", true); return; }
  road.closed = !road.closed;
  selectedRoadKey = edgeKey(road.from, road.to);
  afterGraphEdit();
  setEditMessage(roadLabel(road) + " is now " + (road.closed ? "closed. BFS will ignore it." : "open again."), false);
}

// 7. TEST GRAPHS
// ---------------------------------------------------------------------
// Small graph with TWO equal shortest paths plus a longer route:
//   A - B - D   (2 edges)
//   A - C - D   (2 edges)
//   A - E - F - D (3 edges, longer, must NOT be listed)
function buildDiamondGraph() {
  const diamondCities = [
    { name: "A", lat: 19.0, lon: 73.0 },
    { name: "B", lat: 19.7, lon: 73.8 },
    { name: "C", lat: 18.5, lon: 73.8 },
    { name: "D", lat: 19.0, lon: 74.6 },
    { name: "E", lat: 17.7, lon: 73.2 },
    { name: "F", lat: 17.7, lon: 74.4 }
  ];
  const pairs = [["A", "B"], ["B", "D"], ["A", "C"], ["C", "D"], ["A", "E"], ["E", "F"], ["F", "D"]];
  return { cities: diamondCities, roads: pairs.map(([from, to]) => ({ from: from, to: to, closed: false })) };
}

// Replaces the current graph, optionally pre-selects two cities, and clears any old search.
function loadGraph(data, source, destination, message) {
  stopAutoPlayTimer();
  cities = data.cities;
  roads = data.roads;
  selectedRoadKey = null;
  selection.source = source;
  selection.destination = destination;
  selectedPathIndex = 0;
  afterGraphEdit();                       // rebuilds adjacency, redraws, invalidates the search
  showTempResults(message);
}

function loadDiamondGraph() {
  loadGraph(buildDiamondGraph(), "A", "D",
    "Diamond test graph loaded (A -> D selected). Press SEARCH: it should show 2 shortest paths.");
}

function loadDefaultGraph() {
  loadGraph(buildDefaultGraph(), null, null, "Default Rajasthan graph restored.");
}

// 7b. FILE IMPORT / EXPORT
// ---------------------------------------------------------------------
// (Added in a later iteration.)

// 8. EVENT WIRING & INIT
// ---------------------------------------------------------------------

// Fills both dropdowns from the CURRENT graph (cities A-Z) and keeps the selection.
function populateCityDropdowns() {
  const names = cities.map(c => c.name).sort((a, b) => a.localeCompare(b));
  ["source-select", "destination-select"].forEach(id => {
    const select = document.getElementById(id);
    select.innerHTML = "";
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Select city";
    select.appendChild(placeholder);
    names.forEach(name => {
      const option = document.createElement("option");
      option.value = name;
      option.textContent = name;
      select.appendChild(option);
    });
  });
  // A selected city that no longer exists in the graph is dropped
  if (!names.includes(selection.source)) selection.source = null;
  if (!names.includes(selection.destination)) selection.destination = null;
}

// Press SEARCH: validate the selection, then run and keep the snapshots in state.
function handleRunClick() {
  stopAutoPlayTimer();          // a new search must never inherit an old timer
  if (cities.length < 2) {
    steps = [];
    currentIndex = -1;
    showTempResults((cities.length === 0 ? "The graph has no cities. " : "The graph has only one city. ") +
      "Add at least two cities in Edit Road Network before pressing SEARCH.");
    renderCurrentStep();
    return;
  }
  setFieldError("source", selection.source ? "" : "Please select a source city.");
  setFieldError("destination", selection.destination ? "" : "Please select a destination city.");
  if (!selection.source || !selection.destination) {
    steps = [];
    currentIndex = -1;
    showTempResults("");
    renderCurrentStep();
    return;
  }

  const result = runBFS({ cities: cities, roads: roads }, selection.source, selection.destination);
  if (result.ok) {
    steps = result.steps;       // keep the snapshots in state
    currentIndex = 0;           // start at the first snapshot
    selectedPathIndex = 0;      // the first shortest path is emphasised by default
    console.log("BFS snapshots:", steps);
  } else {
    steps = [];                 // e.g. same city: no stale results
    currentIndex = -1;
  }
  showTempResults(formatBFSResult(result));
  renderCurrentStep();
}

// Drag-to-pan (only while zoomed in). dragMoved stops a drag from counting as a click.
let dragMoved = false;
function enableMapPanning() {
  const svg = document.getElementById("graph-svg");
  let drag = null;
  svg.addEventListener("mousedown", event => {
    dragMoved = false;
    if (event.button !== 0 || view.zoom <= 1) return;
    drag = { startX: event.clientX, startY: event.clientY, viewX: view.x, viewY: view.y };
  });
  window.addEventListener("mousemove", event => {
    if (!drag) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (Math.abs(dx) + Math.abs(dy) > 4) dragMoved = true;
    if (!dragMoved) return;
    const unitsPerPixel = (SVG_WIDTH / view.zoom) / svg.getBoundingClientRect().width;
    view.x = drag.viewX - dx * unitsPerPixel;
    view.y = drag.viewY - dy * unitsPerPixel;
    applyView();
  });
  window.addEventListener("mouseup", () => { drag = null; });
}

function init() {
  const data = buildDefaultGraph();
  cities = data.cities;
  roads = data.roads;
  graph = buildAdjacency(cities, roads);
  updateProjection();
  renderGraph();
  populateCityDropdowns();
  populateEditDropdowns();
  applyView();
  renderCurrentStep();

  const on = (id, eventName, handler) =>
    document.getElementById(id).addEventListener(eventName, handler);

  // Selection: dropdowns and Run / Clear / Reset
  on("source-select", "change", event => applySelection(event.target.value || null, selection.destination));
  on("destination-select", "change", event => applySelection(selection.source, event.target.value || null));
  on("run-bfs-btn", "click", handleRunClick);
  on("clear-selection-btn", "click", clearSelection);
  on("reset-btn", "click", resetSearch);

  // Stepping and Auto Play
  on("next-step-btn", "click", nextStep);
  on("prev-step-btn", "click", prevStep);
  on("autoplay-btn", "click", startAutoPlay);
  on("pause-btn", "click", pauseAutoPlay);
  on("speed-slider", "input", updateSpeedLabel);
  updateSpeedLabel();

  // Map view
  on("zoom-in-btn", "click", zoomIn);
  on("zoom-out-btn", "click", zoomOut);
  on("fit-view-btn", "click", resetView);

  // All shortest paths and test graphs
  on("path-view-toggle", "click", togglePathView);
  on("load-diamond-btn", "click", loadDiamondGraph);
  on("load-default-btn", "click", loadDefaultGraph);
  enableMapPanning();
  on("level-mode", "change", renderCurrentStep);
  on("km-mode", "change", () => byId("graph-svg").classList.toggle("hide-km", !byId("km-mode").checked));

  // Edit Road Network
  on("add-city-btn", "click", addCity);
  on("remove-city-btn", "click", removeCity);
  on("add-road-btn", "click", addRoad);
  on("remove-road-btn", "click", removeRoad);
  on("toggle-road-btn", "click", toggleRoadStatus);
  on("road-select", "change", () => {
    const road = getSelectedRoad();
    selectedRoadKey = road ? edgeKey(road.from, road.to) : null;
    highlightSelectedRoad();
  });

  // Map clicks: one listener on the SVG (works even after the map is redrawn)
  const svg = document.getElementById("graph-svg");
  svg.addEventListener("click", event => {
    if (dragMoved) { dragMoved = false; return; }     // that was a drag, not a click
    const hit = event.target.closest(".road-hit");
    if (hit) { selectRoad(edgeKey(hit.getAttribute("data-from"), hit.getAttribute("data-to"))); return; }
    const node = event.target.closest(".node");
    if (node) handleNodeClick(node.getAttribute("data-city"));
  });
  svg.addEventListener("keydown", event => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const node = event.target.closest(".node");
    if (node) {
      event.preventDefault();
      handleNodeClick(node.getAttribute("data-city"));
    }
  });
}

document.addEventListener("DOMContentLoaded", init);