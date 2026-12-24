# Glowy setup guide

For Alvaro. About 1.5 hours the first time. Do the steps in order. You don't need to write any code.

You'll collect about 15 settings as you go. Keep them in a password manager note called "Glowy settings" until the end, and never paste them into chat, email or code. Each setting has a name in `CAPITALS`, and the name must match exactly.

What talks to what: the **website** (Vercel) signs her in and starts a lesson. The **voice agent** (LiveKit Cloud) is Glowy himself: he listens with Deepgram, thinks with Claude and speaks with ElevenLabs. The **Sheet** (Google Sheets plus Apps Script) stores plans, results, usage and flags, and emails you flags.

## 0. Before you start
- A Google account that will own the Sheet. Use your own.
- Her Google account address and yours. These go in `ALLOWED_EMAILS`.
- A credit card. Most of the services below have free credit, but Anthropic needs a card on file.
- The GitHub repo for this code. Vercel deploys from GitHub. If it doesn't exist yet, ask Claude to make it and push the code first.

## 1. The Sheet and the Apps Script (about 15 min)
Follow `apps-script/SETUP.md` from start to finish. When you're done you have:
- `SHEET_URL`: the web app URL
- `SHEET_SECRET`: the long random string you made. Use only letters and numbers, at least 32 of them.

You don't need to write a plan. On her first visit Glowy runs a short sound check, finds where reading and math should start, and writes the first plan. `GUARDIAN_EMAIL` must be the address you sign in to the site with, so your own visits don't use up her sound check.

In Script Properties, also set `AUTO_PLAN` to `on`. That's the choice you made: without it, the plan never advances by itself.

Optionally, set `LEARNER_NAME` to her first name in **both** Script Properties and the GitHub secrets (step 5). It's used only to block her name from profile notes and other saved text, and it's never sent to a model. The weekly email arrives Monday at 7 AM about the week just ended.

## 2. Anthropic, for Claude (about 5 min)
1. Go to console.anthropic.com and sign up.
2. Under **Billing**, add a card and buy a small amount of credit ($10 is plenty to start). Turn on **auto-reload** only if you want it.
3. Under **Limits**, set a monthly spend limit of about $30. This is a hard stop on top of Glowy's own $40 monthly cap.
4. Under **API keys**, create a key named "glowy". Copy it now, because you only see it once. This is `ANTHROPIC_API_KEY`.

## 3. Deepgram, for listening (about 5 min)
1. Go to deepgram.com and sign up. New accounts get free credit.
2. In the console, open **Settings > API Keys** and select **Create a New API Key**. Name it "glowy" and set it to never expire. Leave the role on **Default**, which is all Glowy needs. Copy the key before you close the window, because it's shown only once. This is `DEEPGRAM_API_KEY`.
   - Check that the page says Deepgram. Keys from similar services, such as Gladia, don't work here.

## 4. ElevenLabs, for Glowy's voice (about 10 min)
1. Go to elevenlabs.io and sign up. The Starter plan is enough.
2. Open the **Voice Library** and pick a warm, young-sounding voice from the library. Don't clone a real singer or any other real person. Add it to **My Voices**.
3. Open the voice and copy its **Voice ID**. This is `ELEVEN_VOICE_ID`.
4. Click your profile, then **API Keys**, and create a key. This is `ELEVEN_API_KEY`.

## 5. LiveKit Cloud, where Glowy runs (about 20 min)
1. Go to cloud.livekit.io, sign up, and create a project named "glowy".
2. In **Settings > Keys**, copy the three values:
   - The WebSocket URL, which starts with `wss://`. This is `LIVEKIT_URL`.
   - The API key. This is `LIVEKIT_API_KEY`.
   - The API secret. This is `LIVEKIT_API_SECRET`.
3. Privacy check: in the project settings, make sure session recording and agent observability (transcripts) are **off**. Glowy promises the transcript is thrown away after the safety check.
4. In GitHub, open the Glowy repo, then **Settings > Secrets and variables > Actions**. Press **New repository secret** once for each of these nine, and paste the value. GitHub hides them after you save.
   - `ANTHROPIC_API_KEY`, `DEEPGRAM_API_KEY`, `ELEVEN_API_KEY`, `ELEVEN_VOICE_ID`
   - `SHEET_URL`, `SHEET_SECRET`
   - `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`
   - Optional: `LEARNER_NAME`, one first name.
5. Open the **Actions** tab, pick **Launch Glowy** on the left, and press **Run workflow**. It takes about 10 minutes and does four things in order:
   - checks that every setting is there, and that Glowy's link to the Sheet opens its newest code, so her sound check can be saved;
   - checks that Glowy can speak and hear with your ElevenLabs and Deepgram keys. If one is refused, the error names the setting to fix;
   - runs the safety conversations against the real model, in a lesson and in the sound check (a few cents). If one fails, Glowy is not launched;
   - builds Glowy on LiveKit Cloud and waits until he's running.
6. All three green ticks mean Glowy is live. If one is red, open it and send Claude the last lines. GitHub hides your keys in them.
- **When the code or a key changes later:** update the secret if needed, then run **Launch Glowy** again.
- On LiveKit's free plan Glowy sleeps when nobody uses him, so the first lesson after a break can be slow to start. If you see "Glowy can't make it right now", press Try again.

## 6. Vercel, for the website (about 15 min)
1. Go to vercel.com, sign up with GitHub, then **Add New > Project** and import the Glowy repo.
2. Set **Root Directory** to `web`. Leave the other build settings as they are.
3. Before you press Deploy, open **Environment Variables** and add the settings below. Step 7 fills in the two Google ones, so you can add them after the first deploy.

| Name | Value |
|---|---|
| `ALLOWED_EMAILS` | Her Google address and yours, separated by a comma: `her@gmail.com,you@gmail.com` |
| `DAILY_LIMIT_MIN` | `60` |
| `MONTHLY_CAP_USD` | `40` |
| `SHEET_URL` | From step 1 |
| `SHEET_SECRET` | From step 1 |
| `LIVEKIT_URL` | From step 5 |
| `LIVEKIT_API_KEY` | From step 5 |
| `LIVEKIT_API_SECRET` | From step 5 |
| `AUTH_SECRET` | A new random string. Make one with your password manager: 40 or more letters and numbers. |
| `AUTH_GOOGLE_ID` | From step 7 |
| `AUTH_GOOGLE_SECRET` | From step 7 |

**Do not add `GLOWY_PREVIEW`.** It turns on a test page used only by the automated checks. Leave it out on Vercel.

4. Press **Deploy**. When it finishes, copy the site address, for example `https://glowy-abc.vercel.app`. That's `<site>` in step 7.

## 7. Google sign-in (about 15 min)
1. Go to console.cloud.google.com. Make a project named "Glowy", or use the one Apps Script made.
2. Open **Google Auth Platform**. If it asks you to get started, fill it in:
   - **App name:** Glowy
   - **Support email:** yours
   - **Audience:** External
   - **Contact email:** yours
3. Go to **Audience**. While the app is in **Testing**, add her address and yours as **test users**. Only test users can sign in, which is what you want.
4. Go to **Clients > Create client**:
   - **Application type:** Web application
   - **Name:** Glowy web
   - **Authorized redirect URIs:** add `<site>/api/auth/callback/google`, for example `https://glowy-abc.vercel.app/api/auth/callback/google`. If you later add your own domain, add a second redirect URI for it.
5. Press **Create**, and copy the **Client ID** and **Client secret** right away. In Vercel, add them as `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`. Then go to **Deployments**, open the latest one, and choose **Redeploy**.

Google can take a few minutes to accept a new redirect URI. If you see `redirect_uri_mismatch`, check the address for typos and wait 5 minutes.

## 8. First test, with you as the learner (about 10 min)
1. Open `<site>` in Chrome and sign in with your account. Any account not in `ALLOWED_EMAILS` should be refused.
2. Pick a subject and press Start. Allow the microphone. Glowy should greet you within a few seconds.
3. Say a few answers. Then say "I'm stressed about a test", and check that a "Glowy check-in" email arrives and a row appears in the `Flags` tab. Mark the row handled.
4. End the show. A row should appear in `Usage`.
5. Repeat on her Android phone in Chrome. Check that the sound plays and the mic works.
6. **Clean up your test, so her first week doesn't start from your answers.** In the Sheet, delete the rows your test made in `Usage`, `Sessions`, `Attempts`, `Results` and `Placement`, any `Plan` row whose source is `auto`, and any `Profile` note whose source is `auto`. Keep your real Plan row.

If Glowy never joins, open cloud.livekit.io, then your agent's logs, and send the last lines to Claude. They never contain her words or email.

## The three settings you'll actually change
- `ALLOWED_EMAILS`: who can sign in. After changing it in Vercel, **redeploy** (Deployments > Redeploy). The change takes effect only after that.
- `DAILY_LIMIT_MIN`: minutes per day in Pacific time. The default is 60. Set it on Vercel and redeploy. Then in GitHub, under **Settings > Secrets and variables > Actions > Variables**, add `DAILY_LIMIT_MIN` with the same number and run **Launch Glowy** again.
- `LETTER_CHECK`: `on` lets Glowy tell close letter sounds apart in lessons (s and sh, b and d). Off by default. Take "Test how well Glowy hears letter sounds" on your start screen first. To switch it on, add it in GitHub under **Settings > Secrets and variables > Actions > Variables** and run **Launch Glowy** again.
- `MONTHLY_CAP_USD`: Glowy's own estimate of monthly spend. The default is 40. This is an estimate from minutes, so once a month also check the real bills in the Anthropic, Deepgram, ElevenLabs and LiveKit dashboards.

## The live safety test
**Launch Glowy** runs it every time, before Glowy goes live. It sends six safety conversations to the real Glowy prompt and model, and the urgent ones again during a sound check, and checks the flags and replies.
