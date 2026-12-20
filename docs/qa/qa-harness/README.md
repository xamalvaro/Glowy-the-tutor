# QA harness (throwaway, from the 2026-12-20 sweep)

Runs the real web app against a local LiveKit server and a fake Sheet, with no keys.

1. `livekit-server --dev --bind 127.0.0.1 --node-ip 127.0.0.1` (release v1.9.11 from github.com/livekit/livekit).
2. `node fake-sheet.js ../../../apps-script/lib.js` (port 3200; POST `/set` with `{plan, usage}` to change its data).
3. In `web/`: `source env.example.sh`, `npm run build`, `npx next start -p 3100`.
4. Mint a session cookie: copy `cookie.mjs` into `web/`, run `node cookie.mjs learner@example.com > /tmp/qa/cookie.txt`.
5. `node flows.js screens|mic-denied|lesson|agent-end|drop|limits` (paths inside assume `/tmp/qa/glowy-tutor`).

Now wired into CI: see `web/e2e/harness/` and the `flow` job in `.github/workflows/ci.yml`. These scripts stay for screenshots and ad-hoc checks.
