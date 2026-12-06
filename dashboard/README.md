# Shadow Sentinel — UI (dummy data)

Clean, animated front-end for Shadow Sentinel. Everything runs on **dummy data**, so the
team can build and polish the look and motion before the backend is ready.

## Run it (VS Code)

1. Install **Node.js 18+**.
2. Open this folder in VS Code → Terminal → New Terminal.
3. Run:
   ```bash
   npm install
   npm run dev
   ```
4. Open the link it prints (usually http://localhost:5173) in Chrome, full screen on a laptop.

## The flow

| # | Screen | File | What happens |
|---|---|---|---|
| 1 | Paste repo | `components/Landing.tsx` | Paste any **public GitHub repo** (or use the built-in demo) |
| 2 | Analysing | `components/Analysing.tsx` | Really fetches the repo while the site splits into 5 glass layers in 3D |
| 3 | Layers | `components/Report.tsx` | Big layer card (website at true 16:10), layer list, this layer's graph and every layer at a glance. **View full report →** bottom-right |
| 3b | Full report | `components/FullReport.tsx` | Whole report on one page; ends by asking to **Create Shadow Box** |
| 4 | Creating Shadow Box | `components/Creating.tsx` | Each layer is scanned and copied across one by one, with data flowing between the two stacks |
| 5 | Workspace | `components/Workspace.tsx`, `RecCard.tsx` | Fixes **for the selected layer only** (why, score explained, options, steps). Testing flips the big centre card to the Shadow Box. One small Original vs Shadow graph |
| 6 | Compare | `components/CompareView.tsx` | Original vs Shadow Box at 1440×900, as big as the screen allows; the one behind shrinks. Swipe or side by side; ↑ ↓ changes layer on both |
| 7 | Review & apply | `components/ReviewSheet.tsx` | PIN → swap → 60 s check → pull request card |

## What is real and what is simulated

- **Real:** reading the repo (file tree, languages, Dockerfile, compose file, package.json /
  requirements.txt, route and model files), sorting files into layers, and the code checks
  (large images, oversized components, missing cache / rate limit, committed `.env`,
  missing Dockerfile / health check / memory cap / lock file, missing migrations).
- **Website preview:** the repo's homepage, its GitHub Pages site, or its `index.html` if one
  exists. Some sites refuse to be shown inside another page — then you'll see a blank frame.
- **Simulated (until the Sentinel backend runs the app):** speed and memory numbers, graph
  lines, and the result of testing a fix. They're labelled as simulated in the UI.

GitHub allows **60 API calls per hour** without a login (each analysis uses 3). For more,
create a `.env` file in this folder with `VITE_GITHUB_TOKEN=your_token` and restart `npm run dev`.
If GitHub can't be reached, the app falls back to the built-in demo and says so.

## Tech

React 18 · TypeScript · Vite · Framer Motion. No other UI libraries.
Animations only move/scale/fade (transform + opacity), so they stay smooth; the app follows the
computer's "reduce motion" setting.
