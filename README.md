# Rajasthan City Route Finder (BFS Visualizer)

An interactive, browser-based **Breadth-First Search (BFS)** visualizer built on a real-coordinate graph of 15 Rajasthan cities. It animates how BFS explores the road network level by level and finds **all shortest (minimum-hop) paths** between any two cities.

## Features
- **Step-by-step BFS animation:** Records snapshots of every `start`, `dequeue`, `examine`, `discover`, `skip`, `finish-node`, `found`, and `no-path` event, complete with queue, visited, explored, and level states.
- **All shortest paths:** Tracks a `predecessors` DAG alongside the standard `parent` map and backtracks via `findAllShortestPaths()` (plus a memoized path counter) to display every minimum-edge route, each styled with a distinct color/dash pattern and lane offset.
- **Real-world map projection:** Projects approximate latitude/longitude coordinates (plus a simplified Rajasthan border outline) onto an SVG canvas using uniform aspect-ratio scaling.
- **Road closures & disconnected testing:** Skips closed roads during BFS traversal; includes *Dungarpur* as an isolated city to test the "No path" case.
- **Road distances:** Displays approximate road lengths in km (using Haversine × 1.25 fallback when no distance is stored).
- **Zero dependencies:** Pure vanilla HTML, CSS, JavaScript, and inline SVG—no build step required.

## Getting Started
1. Clone or download this repository.
2. Open `index.html` directly in any modern web browser (or run it via **Live Server** in VS Code).
3. Click any two cities on the map (or use the dropdowns) to set **Source (S)** and **Destination (D)**, then click **SEARCH**.

## Project Structure
```text
├── index.html      # Main application markup
├── style.css       # Styling and layout
├── script.js       # Graph model, BFS engine, all-shortest-paths logic & SVG rendering
└── test_paths.js   # Path logic tests
