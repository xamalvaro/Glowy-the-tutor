# 0003: Google sign-in with an allowlist, and limits checked before every session
Status: accepted
Context: The learner uses the app alone. Every minute costs money and the conversations are private.
Decision: The web app (Next.js on Vercel) uses Google sign-in and accepts only emails in `ALLOWED_EMAILS`. A server route checks the daily limit and monthly cap from the Usage tab before it mints a short-lived LiveKit token. The agent enforces the session limit and silence hang-up itself, and writes a Usage row when the session ends.
Consequences: No passwords. A leaked link is useless without an allowed account. Limits can't be bypassed from the browser. Estimated cost is minutes x $1.95/h (`agent/src/glowy_agent/cost.py`) and leaves out the after-session Haiku and profile Sonnet calls (a few cents a session), so it can drift from the real bills; check the providers' dashboards monthly.
