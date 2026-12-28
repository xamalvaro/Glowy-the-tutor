# 0001: Self-built voice pipeline on LiveKit Agents
Status: accepted (Alvaro picked option B on 2026-12-20). The tutor model changed in 0011.
Context: The learner talks freely and needs natural turn-taking and interruptions. Managed agents (ElevenLabs Agents, about $5.60/h) cost about three times more than a self-built pipeline (about $1.95/h).
Decision: A LiveKit Agents worker (Python) hosted on LiveKit Cloud runs Deepgram Flux (speech-to-text and turn detection), Claude Opus 5.5 (tutor), and ElevenLabs Flash (voice from their library, never a clone of a real singer). The browser joins a LiveKit room over WebRTC.
Consequences: Full control over prompts, tools, timers and logging. More tuning work than a managed agent. If Opus feels slow, try its fast mode or Sonnet 5.5 (a one-line model setting). The agent is the only place that holds the Claude, Deepgram and ElevenLabs keys.
