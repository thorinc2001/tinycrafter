# TinyCrafter

A tiny home designer that runs in a Docker container. You open it in a browser on your Mac (Safari or Chrome).

- **13 starter models** based on popular tiny home types: Classic Gable 20, Modern Shed-Roof 24, Double-Loft Gable 26, Gooseneck 32, Main-Floor Bedroom 28, Farmhouse Dormer 24, A-Frame Cabin, Park Model 34, Micro Cabin 16, Backyard Cottage 28, plus three farmhouse park models: Farmhouse Bunk Loft 33, Porch & Loft Park Model 37 and Window Ranch 33. These are original designs, not copies of any builder's plans.
- **Import your own models** from `.tcmodel.json` files (see [docs/MODEL_FORMAT.md](docs/MODEL_FORMAT.md) and `examples/`). You can also save any adjusted design as a new model and export it to share.
- **On wheels or on a foundation** for every model. Road-legal checks cover the 13'6" height limit, 8'6" width and axle count from the estimated weight.
- **Foundation entry option:** replace the existing entry with a roof-clearance-sized sliding glass front door. Porch railings and steps are included when the design has a porch.
- **Power:** shore / mobile-home style hookup (30 A, 50 A or a 100 A pedestal feeder), off-grid solar + LiFePO4 battery, or a hybrid of both. Solar panels, battery and inverter are sized automatically from the appliances you choose.
- **Heat & appliances:** propane or electric (mini-split or resistance) heat, propane or electric water heater, propane or induction cooktop, 12 V DC or 120 V fridge, city water and/or a tank with pump, composting or flush toilet.
- **Plans:** floor plan, loft plan, all four elevations, wall framing with rough openings, an openings schedule, an electrical plan with one-line diagram and panel schedule, and a plumbing & gas schematic.
- **Materials list** with quantities from the geometry and editable prices. Price changes are saved on the server. You can export to CSV.
- **Step-by-step build guide** tailored to the options you chose, with a checklist that saves your progress.
- **Interactive 3D exterior preview** on the Overview tab, with orbit and zoom controls; window trim and more detailed interior furnishings bring the model to life.
- **3D walkthrough** with Minecraft-style controls (see below).
- **Print plan set** button: print it, or save it as a PDF from the print dialog.

## Run it

On your Ubuntu Docker server, copy this folder over and run:

```bash
docker compose up -d --build
```

Then open `http://<server-ip>:8088` on your Mac.

Without compose:

```bash
docker build -t tinycrafter .
docker run -d --name tinycrafter -p 8088:8080 -v tinycrafter-data:/data --restart unless-stopped tinycrafter
```

Saved designs, custom models and your custom prices live in the `tinycrafter-data` volume (`/data` inside the container), so they survive rebuilds.

**Tip — make it feel like a Mac app:** in Safari choose **File → Add to Dock**, or in Chrome choose **⋮ → Cast, Save and Share → Install page as app**. It then opens in its own window from the Dock.

The image has no outside dependencies: Python's standard library on the server, plain JavaScript and a small built-in WebGL renderer in the browser. It runs fully offline on your LAN.

## GitHub Pages

The GitHub Actions workflow tests the app and deploys the static frontend from `web/` whenever changes are pushed to `main`. GitHub Pages serves the designer without a Python server. When the API is unavailable, saved designs, custom models and price overrides use browser storage and are available only in that browser. For shared, server-backed data, run the Docker setup above instead.

## 3D walkthrough controls

| Key | Action |
|---|---|
| Click | Capture the mouse (Esc releases it) |
| Mouse | Look around |
| W A S D | Move |
| Space | Jump (and fly up) |
| Ctrl | Sprint |
| Shift | Sneak (and fly down) |
| F | Toggle fly mode |
| Ladder | Walk into it and hold W or Space to climb |
| R | Respawn at the door |

The **Inside / Outside / Aerial** buttons jump the camera to preset views. Storage stairs climb by walking up them, the same as Minecraft stairs.

## Project layout

```
server/server.py     web server + JSON API (prices, saved projects)
web/index.html       app shell
web/js/models.js     the 10 models and all option choices
web/js/prices.js     default prices (edit in the app, or here to change the defaults)
web/js/engine.js     geometry, loads, solar/shore sizing, circuits, materials, checks, build steps
web/js/drawings.js   SVG drawings
web/js/walkthrough.js 3D exterior preview + walkthrough renderer
docs/MODEL_FORMAT.md how to write a model file
examples/            example + template model files to import
tests/               node tests: test_engine.js, test_drawings.js, test_clipping.js (nothing passes through a window in 3D)
```

### Adding your own model

The easiest way is to import a `.tcmodel.json` file with **Import model…** in the app (see [docs/MODEL_FORMAT.md](docs/MODEL_FORMAT.md)). To make a model built-in instead, add an entry to `MODELS` in `web/js/models.js`. Give it the dimensions for each foundation type, a roof type (`gable`, `shed` or `aframe`), a pitch, the layout segments (rear → front, with one `flex` segment that absorbs the leftover length), lofts, and the door location. Everything else (plans, materials, 3D, instructions) is generated from that.

## API

| Method | Path | |
|---|---|---|
| GET | `/api/health` | health check |
| GET / PUT | `/api/prices` | `{ "prices": { key: number } }` (overrides only) |
| GET / POST | `/api/projects` | list / create `{ name, design, progress }` |
| GET / PUT / DELETE | `/api/projects/<id>` | read / update / delete |
| GET / POST | `/api/models` | list / save custom models `{ model }` |
| DELETE | `/api/models/<id>` | delete a custom model |

There's no login. Run it on your LAN, or put it behind a reverse proxy with auth if you expose it.

## Important

TinyCrafter produces **planning-level** drawings, quantities and sizing. Rafter and joist sizes assume light snow loads. Electrical, gas and solar designs are schematic. Before building, especially homes you plan to sell, have the structure checked against your local codes and snow and wind loads. Use licensed trades or inspection for electrical (NEC 551/690/706) and propane (NFPA 58/1192). Decide on certification early: RVIA or NOAH for homes on wheels, IRC Appendix AQ or local permits for foundation homes.
