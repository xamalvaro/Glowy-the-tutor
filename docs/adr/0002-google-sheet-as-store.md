# 0002: Google Sheet plus Apps Script is the only data store
Status: accepted
Context: The guardian already uses a Sheet for the progress tracker skill, data is tiny (a few rows a day), and he wants no extra services to run.
Decision: One Google Sheet with tabs Results, Plan, Flags, Skills, Usage. One Apps Script web app is the only thing that reads or writes it, with endpoints `getPlan`, `logResult`, `raiseFlag`, `logUsage`, `getUsage`. Callers send a shared secret (`SHEET_SECRET`). Apps Script sends flag emails with MailApp.
Consequences: No database to host and the guardian can read everything in Sheets. Apps Script is slow (about 1 s a call) and has daily quotas, so calls happen at session start, after quick checks, and at session end, never per turn. Transcripts are never stored in the Sheet.
