# 0005: The learner profile is short checked notes, never recordings or transcripts
Status: accepted (2026-12-20)
Context: Alvaro wants Glowy to learn her habits and speech patterns. She is a minor, and transcripts may hold private things. Models can't be retrained here anyway.
Decision: Glowy "learns" through a learner profile: at most 30 one-sentence notes about learning only, rewritten after each session by Claude Sonnet as proposed ops that code validates. Sessions with any flag never update it. The guardian can edit and lock notes. Metrics come from structured attempt rows, not text.
Consequences: Private and readable, cheap (one Sonnet call a session, a few cents). It adapts slowly and coarsely compared with a trained model, and note quality depends on the updater prompt, so the guardian should skim the Profile tab weekly at first.
