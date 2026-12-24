# Glowy voice tutor

A private voice tutor for one learner, led by Glowy. Read these first: `PROGRESS.md`, `GLOSSARY.md`, `docs/spec.md`, `docs/contracts.md`, `standards.md`, `coding-standards.md`, `docs/adr/`.

| Folder | What | Checks (run inside the folder) |
|---|---|---|
| `web/` | Next.js site on Vercel: sign-in, start, lesson and end screens | `npm run check`, then `PW_CHROME_PATH=/usr/bin/google-chrome npm run e2e` where Playwright can't download browsers |
| `agent/` | Python LiveKit Agents worker on LiveKit Cloud | `uv run ruff format --check . && uv run ruff check . && uv run mypy && uv run pytest -q` |
| `apps-script/` | Google Sheet web app (the only data store) | `npm run check` |

CI runs all three on every push (`.github/workflows/ci.yml`).

Until the GitHub repo exists, the code lives in the project files folder. Each parallel thread edits only its own folder; `docs/contracts.md`, `GLOSSARY.md` and the PROGRESS "Now" section are changed only by the planner thread. Each thread adds its own dated entry to the PROGRESS log.
