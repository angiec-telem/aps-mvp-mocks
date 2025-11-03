# APS Admin UI (Mock)

This is a small mock admin configuration pane for the Academic Advising chatbot.

Files added:

- `login.html` — mock login page (no real auth)
- `index.html` — configuration pane UI
- `styles.css` — simple styles
- `src/main.ts` — TypeScript source (also compiled to `dist/main.js` so you can run without building)

How to run (quick):

1. From the workspace root (where the JSON config files live), run a simple static server so the browser can fetch the config files:

```bash
# using Python 3
python -m http.server 8000
```

2. Open http://localhost:8000/admin-ui/login.html in your browser.

Notes:
- The UI fetches the example JSON/JSONC files in the parent folder (e.g. `../AcademicStandingPathway.jsonc`).
- JSONC files with comments are supported: the client strips comments before parsing.
- This is a mock; login only stores a session flag in `sessionStorage`.
- If you want to rebuild the TypeScript, run `npm install` then `npm run build` in `admin-ui`.
