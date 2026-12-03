# Notes for AI agents working on this repo

1. Read `HANDOFF.md` first: current status, the open design decision, and how to talk with the owner. Then read
   `README.md` for the architecture.
2. Talk to the owner in **simple Hebrew**. Use short answers and no jargon.
3. A static site with no build step. Edit `index.html` / `main.js` / `styles.css` directly. After any change to them,
   bump `?v=N` in `index.html`.
4. Test before publishing:
   - Serve the repo with `python3 -m http.server 8765`.
   - Run `node tools/screens.js http://localhost:8765/ <out>` and look at the phone, wide and landscape screenshots.
   - Make sure there are no console errors except the harmless "RTL Text Plugin" one.
5. Publishing = pushing to `main` (GitHub Pages). The owner allows publishing without asking each time.
6. Never commit secrets. The Cloudflare token stays outside the repo.
