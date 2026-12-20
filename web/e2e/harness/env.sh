# Test-only settings for the flow e2e (web/e2e/flow.spec.ts). Not secrets: they only work against
# the local LiveKit dev server and the fake Sheet. Source this file, do not execute it.
export GLOWY_PREVIEW=1
export AUTH_SECRET=qa-test-auth-secret-0123456789abcdef
export AUTH_TRUST_HOST=true
export AUTH_GOOGLE_ID=x AUTH_GOOGLE_SECRET=y
export ALLOWED_EMAILS=learner@example.com
export SHEET_URL=http://127.0.0.1:3200 SHEET_SECRET=qa-sheet-secret-1234567890
export LIVEKIT_URL=ws://127.0.0.1:7880 LIVEKIT_API_KEY=devkey LIVEKIT_API_SECRET=secret
export FLOW_E2E=1
