# mapple-style-map-app

Bindu Maps: an India-only map app drawn as a dot matrix. Plain HTML, CSS and JavaScript, with no build step, API keys or tile server.

Run it: `python3 -m http.server 8000` in this folder, then open http://localhost:8000.

| Path | What it is |
| --- | --- |
| `js/map.js` | Dot-matrix renderer (WebGL, with a canvas fallback), labels, gestures |
| `js/router.js` | Directions: A* search in the browser |
| `js/data.js` | Unpacks the map files and builds the road graph |
| `js/geo.js` | Coordinates and DIGIPIN |
| `js/app.js` | Search, places, directions, layers, saved places |
| `js/icons.js` | 9 by 9 dot icons |
| `data/` | Packed map data (about 39 MB, loaded as needed) |
| `tools/` | Python scripts that built `data/` from the open datasets (see `tools/README.md`) |

Data: OpenStreetMap contributors (ODbL) and Overture Maps, December 2026 release; state outlines from DataMeet (CC BY 4.0); rivers from Natural Earth; DIGIPIN from India Post.
