# Flow e2e harness

`web/e2e/flow.spec.ts` runs the real app against a local LiveKit dev server and a fake Sheet. No keys.
CI does this in the `flow` job. To run it by hand, from `web/`:

```
source e2e/harness/env.sh
bash e2e/harness/start-services.sh      # needs livekit-server v1.9.11 on PATH
npx playwright test e2e/flow.spec.ts --workers=1 --project=macbook
```

The app is built and started by `playwright.config.ts` with the settings in `env.sh`. The spec mints its
own session cookie and plays Glowy from a second browser page, so nothing else is needed.
The older throwaway scripts are in `docs/qa/qa-harness/`.
