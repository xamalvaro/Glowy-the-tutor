"""The Glowy worker: Deepgram Flux -> Claude Sonnet 5.6 -> ElevenLabs Flash (ADR 0001, 0011)."""

import asyncio
import json
import logging
import os
import re
import uuid
from collections.abc import AsyncIterable, AsyncIterator, Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any, Protocol

from livekit import agents, rtc
from livekit.agents import (
    Agent,
    AgentServer,
    AgentSession,
    JobContext,
    RunContext,
    StopResponse,
    function_tool,
    llm,
    stt,
    utils,
)
from livekit.agents.types import FlushSentinel
from livekit.agents.voice import (
    AgentStateChangedEvent,
    CloseEvent,
    ModelSettings,
    SpeechCreatedEvent,
    SpeechHandle,
    UserInputTranscribedEvent,
    UserStateChangedEvent,
)
from livekit.plugins import anthropic, deepgram, elevenlabs, silero

from glowy_agent import after_check, messages, profile_update
from glowy_agent.cost import estimate_cost_cents
from glowy_agent.engagement import EngagementCounts, EngagementTracker
from glowy_agent.faces import Face, FaceTagFilter
from glowy_agent.letter_trial import LetterTrial
from glowy_agent.letters import load_model
from glowy_agent.limits import (
    DAILY_LIMIT_MIN_DEFAULT,
    End,
    EndReason,
    LimitMonitor,
    Warn,
    session_limit_s,
)
from glowy_agent.placement import PlacementRun
from glowy_agent.prompt import load_placement_prompt, load_prompt
from glowy_agent.sheet import Placement, Plan, SheetClient
from glowy_agent.sounds import Heard, SoundEars, is_note
from glowy_agent.tools import Attempt, Toolbox

log = logging.getLogger("glowy.tutor")
_SENTENCE_END = re.compile(r"(?<=[.!?])\s+")
REPEAT_GAP_S = 3.0
TUTOR_MODEL = "claude-sonnet-5-6"  # ADR 0011


@dataclass
class SessionSummary:
    """Handed to after-session hooks (after-session check, profile updater).

    The transcript lives only in memory and is discarded after the hooks run. Hooks must not
    log it.
    """

    session_id: str
    reason: EndReason
    minutes: int
    transcript: list[tuple[str, str]] = field(default_factory=list)  # (role, text)
    attempts: list[Attempt] = field(default_factory=list)
    engagement: EngagementCounts = field(default_factory=EngagementCounts)
    flagged: bool = False  # a live flag was raised (the after-session check has its own)


SessionEndHook = Callable[[SessionSummary], Awaitable[None]]
SESSION_END_HOOKS: list[SessionEndHook] = []
SESSION_END_HOOKS.append(after_check.run)  # ticket 6: Haiku transcript check
SESSION_END_HOOKS.append(profile_update.run)  # ticket 11: after the check, skips flagged


class GlowyVoice(Agent):
    """What Glowy does in every mode: faces, captions, safety flags and noticing moments."""

    def __init__(
        self, instructions: str, tools_box: Toolbox, publisher: messages.Publisher
    ) -> None:
        super().__init__(instructions=instructions)
        self._box = tools_box
        self._publisher = publisher

    @function_tool
    async def note_moment(self, context: RunContext[None], kind: str) -> str:
        """Note a moment: off_topic, frustrated, tired or breakthrough."""
        return await self._box.note_moment(kind)

    @function_tool
    async def flag_for_alvaro(self, context: RunContext[None], severity: str, summary: str) -> str:
        """Tell Alvaro about a safety worry. severity is urgent or check_in."""
        return await self._box.flag_for_alvaro(severity, summary)

    async def llm_node(
        self,
        chat_ctx: llm.ChatContext,
        tools: list[llm.Tool],
        model_settings: ModelSettings,
    ) -> AsyncIterable[llm.ChatChunk | str | FlushSentinel]:
        """Strip the face tag before speech and show that face (gentle once a flag is raised)."""
        tag = FaceTagFilter()
        async for chunk in Agent.default.llm_node(self, chat_ctx, tools, model_settings):
            if isinstance(chunk, llm.ChatChunk):
                if chunk.delta is not None and chunk.delta.content:
                    face, text = tag.feed(chunk.delta.content)
                    chunk.delta.content = text
                    await self._show_face(face)
                yield chunk
            elif isinstance(chunk, str):
                face, text = tag.feed(chunk)
                await self._show_face(face)
                if text:
                    yield text
            else:
                yield chunk  # flush sentinel
        rest = tag.flush()
        if rest:
            yield rest

    async def _show_face(self, face: Face | None) -> None:
        if face is not None and not self._box.flagged:
            await self._publisher.send(messages.face(face))

    async def transcription_node(
        self, text: AsyncIterable[Any], model_settings: ModelSettings
    ) -> AsyncIterable[Any]:
        """Send each finished sentence as a caption while passing the text through."""
        buffer = ""
        async for piece in text:
            yield piece
            buffer += str(piece)
            *sentences, buffer = _SENTENCE_END.split(buffer)
            for sentence in sentences:
                await self._publisher.send(messages.caption(sentence))
        if buffer.strip():
            await self._publisher.send(messages.caption(buffer.strip()))


class SoundVoice(GlowyVoice):
    """Glowy when he also hears lone letter sounds."""

    def __init__(
        self,
        instructions: str,
        tools_box: Toolbox,
        publisher: messages.Publisher,
        on_heard: Callable[[Heard], None] = lambda _: None,
    ) -> None:
        super().__init__(instructions, tools_box, publisher)
        self.sound_ears = SoundEars(lambda: self.session.agent_state == "listening", on_heard)

    async def stt_node(
        self, audio: AsyncIterable[rtc.AudioFrame], model_settings: ModelSettings
    ) -> AsyncIterator[stt.SpeechEvent | str]:
        """Words from the transcriber, plus a note for a letter sound it can't write down."""
        async for event in self.sound_ears.listen(
            audio, lambda heard: Agent.default.stt_node(self, heard, model_settings)
        ):
            yield event


class LetterTrialAgent(SoundVoice):
    """Glowy testing his ears with the guardian. `LetterTrial` leads, so the model never talks."""

    async def on_user_turn_completed(
        self, turn_ctx: llm.ChatContext, new_message: llm.ChatMessage
    ) -> None:
        raise StopResponse()


class GlowyAgent(SoundVoice):
    """Glowy in a lesson."""

    on_over: Callable[[], None] = staticmethod(lambda: None)
    check_letters = False  # on once the guardian has tested it: setting LETTER_CHECK

    @function_tool
    async def listen_for_sound(
        self, context: RunContext[None], sound: str = "", close_to: str = ""
    ) -> str:
        """Call right before you ask her to make a letter sound (like sss or t) instead of a
        word, every time. Without it a lone sound can't reach you. sound is the sound you ask for,
        written like s, sh or b. close_to is one other sound she could mix it up with."""
        asked, other = sound.strip().lower(), close_to.strip().lower()
        if self.check_letters and load_model().can_compare(asked, other):
            self.sound_ears.wait_for_sound(asked, other)
        else:
            self.sound_ears.wait_for_sound()
        return "Ready. Ask her for the sound now."

    @function_tool
    async def log_result(
        self,
        context: RunContext[None],
        skill_id: str,
        items_right: int,
        items_total: int,
        errors: str,
        strategy: str,
        mood: str,
        wcpm: int | None = None,
    ) -> str:
        """Save the score of a quick check. mood is easy, ok or frustrated."""
        return await self._box.log_result(
            skill_id, items_right, items_total, errors, strategy, mood, wcpm
        )

    @function_tool
    async def log_attempt(
        self,
        context: RunContext[None],
        item: str,
        correct: bool,
        first_try: bool,
        hints: int,
        hint_type: str,
        strategy: str,
        skill_id: str = "",
    ) -> str:
        """Note one item she answered. hint_type is sound_it_out, chunk, picture, number_line,
        make_ten, skip_count, count_on, other or none. skill_id only for a review skill."""
        return await self._box.log_attempt(
            item, correct, first_try, hints, hint_type, strategy, skill_id
        )

    @function_tool
    async def show_on_screen(
        self,
        context: RunContext[None],
        kind: str,
        text: str = "",
        sounds: list[str] | None = None,
        lit: int = 0,
        from_number: int | None = None,
        to_number: int | None = None,
        start: int | None = None,
        hops: list[int] | None = None,
        question: str = "",
        groups: int | None = None,
        each: int | None = None,
        working: bool = True,
    ) -> str:
        """Show a screen card. kind is word (text, sounds, lit), sentence (text),
        numberLine (from_number, to_number, start, hops, question, working) or groups
        (groups, each, question). working is false once she has finished the number line."""
        return await self._box.show_on_screen(
            kind,
            text,
            sounds,
            lit,
            from_number,
            to_number,
            start,
            hops,
            question,
            groups,
            each,
            working,
        )

    @function_tool
    async def change_subject(self, context: RunContext[None], subject: str) -> str:
        """She asked to do the other subject tonight. subject is reading or math. Her screen
        changes to it, and you get her plan for it."""
        return await self._box.change_subject(subject)

    @function_tool
    async def end_show(self, context: RunContext[None]) -> str | None:
        """She is done for tonight. Say nothing with it: the goodbye comes by itself, and then the
        show closes."""
        if self._box.flagged:
            return "The show stays open after a safety worry. Stay with her; she can tap End."
        self.on_over()
        return None  # nothing more from him: the goodbye is next


class PlacementAgent(GlowyVoice):
    """Glowy running the sound check. The questions and scoring live in placement.py."""

    def __init__(
        self,
        instructions: str,
        tools_box: Toolbox,
        publisher: messages.Publisher,
        run: PlacementRun,
    ) -> None:
        super().__init__(instructions, tools_box, publisher)
        self._run = run

    @function_tool
    async def show_question(self, context: RunContext[None]) -> str:
        """Put the current question on her screen and get the words to ask it."""
        return await self._run.show_question()

    @function_tool
    async def save_answer(
        self, context: RunContext[None], question_number: int, answer: int | None = None
    ) -> str | None:
        """Save the number she answered, and get the next question. Leave answer out if she
        doesn't know or wants to skip."""
        reply = await self._run.save_answer(question_number, answer)
        # After the last answer, returning nothing keeps him quiet: the session's goodbye is next.
        return None if self._run.done else reply

    @function_tool
    async def stop_sound_check(self, context: RunContext[None]) -> None:
        """She wants to stop now. It carries on from here on her next visit."""
        self._run.on_over()  # and return nothing: the goodbye is next


class _Voice(Protocol):
    def interrupt(self, *, force: bool = False) -> object: ...

    def generate_reply(self, *, instructions: str) -> object: ...


class BrowserControls:
    """What the browser's data messages do: Say it again, Pause (and Resume) and End."""

    def __init__(
        self,
        session: _Voice,
        monitor: LimitMonitor,
        now: Callable[[], float],
        on_end: Callable[[], None],
    ) -> None:
        self._session = session
        self._monitor = monitor
        self._now = now
        self._on_end = on_end
        # Set when a script leads instead of the model: it stops and carries on by itself.
        self.on_pause: Callable[[bool], None] | None = None
        self._last_repeat = -REPEAT_GAP_S
        self._paused = False

    def handle(self, data: object) -> None:
        kind = data.get("type") if isinstance(data, dict) else None
        if kind == "repeat":
            now = self._now()
            if now - self._last_repeat < REPEAT_GAP_S:
                return  # a stuck or spammed button must not run up model calls
            self._last_repeat = now
            self._session.generate_reply(instructions="Say your last line again, a little slower.")
        elif kind == "pause" and isinstance(data, dict):
            self._pause(bool(data.get("on")))
        elif kind == "end":
            self._on_end()

    def hold_if_paused(self, speech: SpeechHandle) -> None:
        """Nothing new is said during a pause: not a reply to her last words, not a time warning."""
        if self._paused:
            speech.interrupt(force=True)

    def _pause(self, on: bool) -> None:
        was_paused, self._paused = self._paused, on
        self._monitor.set_paused(on)
        if on == was_paused:
            return
        if self.on_pause is not None:
            self.on_pause(on)
        if on:
            # Stop mid-sentence: she asked for a second. Forced, because the letter trial's lines
            # can't be interrupted by a noise, and without it they refuse this too.
            self._session.interrupt(force=True)
        elif self.on_pause is None:
            self._session.generate_reply(
                instructions="She is back from a pause. Pick up gently in one short line, "
                "like 'Ready? Where were we...', and carry on from the step you were on."
            )


def best_win(box: Toolbox) -> str:
    """The same count as her lit Glowsticks, so the end screen can't seem to disagree with it."""
    if not box.right:
        return "You showed up and put in the work today."
    # The skill's name from the plan, never its id ("M-add-20").
    skill = f" You worked on: {box.focus_skill_name}." if box.focus_skill_name else ""
    return f"You got {box.right} right in this show!{skill}"


class NotALesson(Protocol):
    """The sound check or the letter trial: its own end line, and no row in the lesson history."""

    def win(self) -> str: ...

    async def finish_saving(self) -> None: ...


def session_win(box: Toolbox, other: NotALesson | None) -> str:
    return best_win(box) if other is None else other.win()


def parse_metadata(raw: str) -> tuple[str, str, str]:
    """(sessionId, subject, outfit) from participant metadata. Never keeps an email."""
    try:
        data = json.loads(raw or "{}")
    except json.JSONDecodeError:
        data = {}
    if not isinstance(data, dict):
        data = {}
    outfit = str(data.get("outfit", "stage"))
    subject = str(data.get("subject", "reading"))
    return (
        str(data.get("sessionId") or uuid.uuid4().hex[:12]),
        subject if subject in ("reading", "math") else "reading",
        outfit if outfit in messages.OUTFITS else "stage",
    )


def parse_mode(raw: str) -> str:
    """`mode` from participant metadata: lesson, sound_check, or for the guardian trying things out
    with nothing saved, sound_check_trial and letter_trial."""
    try:
        data = json.loads(raw or "{}")
    except json.JSONDecodeError:
        return "lesson"
    mode = data.get("mode") if isinstance(data, dict) else None
    return mode if mode in ("sound_check", "sound_check_trial", "letter_trial") else "lesson"


def subject_change(plan: Plan | None, ticket: str) -> str:
    """The plan's subject when it isn't the one on her ticket, else empty."""
    subject = plan.subject if plan and plan.focus_skill_id else ""
    return subject if subject in messages.OUTFIT_FOR and subject != ticket else ""


async def open_placement(
    mode: str, sheet: SheetClient, publisher: messages.Publisher, session_id: str
) -> PlacementRun | None:
    """The sound check for this session, or None for a normal lesson."""
    if mode == "sound_check_trial":
        return PlacementRun(Placement(), publisher, session_id, sheet=None)
    if mode != "sound_check":
        return None
    # If the Sheet can't be read, start from the top: it ignores parts it already has.
    run = PlacementRun(await sheet.get_placement() or Placement(), publisher, session_id, sheet)
    return None if run.done else run


def make_ears() -> deepgram.STTv2:
    return deepgram.STTv2(model="flux-general-en")


def make_voice() -> elevenlabs.TTS:
    return elevenlabs.TTS(voice_id=os.environ["ELEVEN_VOICE_ID"], model="eleven_flash_v2_5")


server = AgentServer()


@server.rtc_session(agent_name="glowy")
async def entrypoint(ctx: JobContext) -> None:
    await ctx.connect()
    participant = await ctx.wait_for_participant()
    session_id, subject, outfit = parse_metadata(participant.metadata)
    log.info("session %s starting", session_id)

    publisher = messages.RoomPublisher(ctx.room.local_participant)
    sheet = SheetClient(os.environ["SHEET_URL"], os.environ["SHEET_SECRET"])
    plan, usage, profile, placement = await asyncio.gather(
        sheet.get_plan(subject),
        sheet.get_usage(),
        sheet.get_profile(),
        open_placement(parse_mode(participant.metadata), sheet, publisher, session_id),
    )

    if usage is None:
        log.warning("session %s: usage unavailable, capping at one session", session_id)
    daily_limit = int(os.environ.get("DAILY_LIMIT_MIN", DAILY_LIMIT_MIN_DEFAULT))
    limit_s, limit_reason = session_limit_s(usage[0] if usage else 0.0, daily_limit)
    monitor = LimitMonitor(_monotonic, limit_s=limit_s, limit_reason=limit_reason)
    engagement = EngagementTracker(_monotonic)
    box = Toolbox(
        sheet=sheet,
        publisher=publisher,
        minutes_used=monitor.minutes_used,
        focus_skill_id=plan.focus_skill_id if plan else "",
        focus_skill_name=plan.focus_skill_name if plan else "",
        session_id=session_id,
        engagement=engagement,
    )

    session: AgentSession[None] = AgentSession(
        stt=make_ears(),
        llm=anthropic.LLM(model=TUTOR_MODEL, effort="low", caching="ephemeral"),
        tts=make_voice(),
        vad=silero.VAD.load(),
        turn_detection="stt",
    )
    done = asyncio.Event()
    reason_box: list[EndReason] = ["done"]

    def finish(reason: EndReason) -> None:
        if not done.is_set():
            reason_box[0] = reason
            done.set()

    @session.on("user_state_changed")
    def _on_user_state(event: UserStateChangedEvent) -> None:
        if event.new_state == "speaking":
            monitor.note_speech()
        engagement.learner_speaking(event.new_state == "speaking")

    pending_sends: set[asyncio.Task[None]] = set()

    @session.on("user_input_transcribed")
    def _on_transcript(event: UserInputTranscribedEvent) -> None:
        # Her final words go to her own screen so she can see what Glowy heard. Never logged.
        if not event.is_final:
            return
        if trial is not None and is_note(event.transcript):
            return  # the trial shows which letter it was instead
        message = messages.heard(event.transcript)
        if message is None:
            return
        task = asyncio.create_task(publisher.send(message))
        pending_sends.add(task)
        task.add_done_callback(pending_sends.discard)

    @session.on("agent_state_changed")
    def _on_agent_state(event: AgentStateChangedEvent) -> None:
        engagement.agent_speaking(event.new_state == "speaking")

    @ctx.room.on("participant_disconnected")
    def _on_left(left: rtc.RemoteParticipant) -> None:
        if left.identity == participant.identity:
            finish("done")  # closed tab or lost phone: stop paying for an empty room

    broken = [False]

    @session.on("close")
    def _on_close(event: CloseEvent) -> None:
        # Deepgram, Claude or ElevenLabs kept refusing, so Glowy can't go on. When he leaves the
        # room her screen says "Glowy can't make it right now", instead of showing him silent.
        if event.error is None:
            return
        log.error("session %s: voice stopped working (%s)", session_id, event.error.type)
        broken[0] = True
        finish("done")

    user_ended = [False]

    def end_by_learner() -> None:
        user_ended[0] = True
        finish("done")

    controls = BrowserControls(session, monitor, _monotonic, end_by_learner)

    @session.on("speech_created")
    def _on_speech(event: SpeechCreatedEvent) -> None:
        controls.hold_if_paused(event.speech_handle)

    def _on_data(packet: rtc.DataPacket) -> None:
        if packet.topic != messages.TOPIC:
            return
        try:
            data = json.loads(packet.data)
        except (ValueError, TypeError):
            return
        controls.handle(data)

    ctx.room.on("data_received", _on_data)

    agent: GlowyVoice
    changed_to = ""
    trial: LetterTrial | None = None
    testing: asyncio.Task[None] | None = None
    if parse_mode(participant.metadata) == "letter_trial":

        async def say(text: str) -> None:
            await session.say(text, allow_interruptions=False)

        def wait_for_sound(asked: str, other: str) -> None:
            listener.sound_ears.wait_for_sound(asked, other)

        trial = LetterTrial(publisher, say, wait_for_sound)
        controls.on_pause = trial.set_paused
        listener = LetterTrialAgent("You are Glowy.", box, publisher, trial.on_heard)
        agent = listener
    elif placement is not None:
        placement.on_over = lambda: finish("done")
        prompt = load_placement_prompt(trial=placement.sheet is None)
        agent = PlacementAgent(prompt, box, publisher, placement)
        greeting, goodbye = placement.greeting(), placement.goodbye
    else:
        lesson = GlowyAgent(load_prompt(plan, profile, subject=subject), box, publisher)
        lesson.on_over = lambda: finish("done")
        lesson.check_letters = os.environ.get("LETTER_CHECK") == "on"
        agent = lesson
        changed_to = subject_change(plan, subject)
        greeting = "Greet her warmly and say today's plan in one sentence."

        def goodbye() -> str:
            return "Say a short, kind goodbye with one thing she did well."

    not_a_lesson: NotALesson | None = trial or placement

    try:
        await session.start(agent=agent, room=ctx.room)
        if changed_to:
            await publisher.send(messages.night(changed_to))
            outfit = messages.OUTFIT_FOR[changed_to]
        await publisher.send(messages.outfit(outfit))  # type: ignore[arg-type]
        if trial is not None:
            testing = asyncio.create_task(trial.run())
            testing.add_done_callback(lambda _: finish("done"))
        else:
            session.generate_reply(instructions=greeting)
        await _run_until_done(session, monitor, publisher, done, finish)
        if testing is not None:
            await utils.aio.cancel_and_wait(testing)  # he left, or time ran out
        if user_ended[0]:
            # She tapped End: show her win at once, with no spoken goodbye to an empty room.
            session.interrupt(force=True)
            await publisher.send(messages.end(reason_box[0], session_win(box, not_a_lesson)))
        elif trial is None and reason_box[0] != "silence" and not broken[0]:
            try:
                await session.generate_reply(instructions=goodbye())
            except Exception as exc:
                log.warning("goodbye failed: %s", type(exc).__name__)
    finally:
        # Runs on any error too, so minutes always count toward the daily limit and monthly cap,
        # and a live flag that failed is sent again before the after-session check.
        await _wrap_up(
            session,
            session_id,
            reason_box[0],
            monitor,
            box,
            publisher,
            sheet,
            plan,
            end_sent=user_ended[0] or broken[0],  # no "That's a wrap!" for a broken show
            not_a_lesson=not_a_lesson,
        )
    await session.aclose()
    ctx.shutdown()


async def _run_until_done(
    session: AgentSession[None],
    monitor: LimitMonitor,
    publisher: messages.Publisher,
    done: asyncio.Event,
    finish: Callable[[EndReason], None],
) -> None:
    async def watch() -> None:
        while not done.is_set():
            action = monitor.check()
            if isinstance(action, Warn):
                await publisher.send(messages.warning(action.minutes_left))
                session.generate_reply(
                    instructions=f"About {action.minutes_left} minutes are left. "
                    "Start wrapping up kindly and finish the step you are on."
                )
            elif isinstance(action, End):
                finish(action.reason)
            await asyncio.sleep(1.0)

    watcher = asyncio.create_task(watch())
    try:
        await done.wait()
    finally:
        watcher.cancel()


async def _wrap_up(
    session: AgentSession[None],
    session_id: str,
    reason: EndReason,
    monitor: LimitMonitor,
    box: Toolbox,
    publisher: messages.Publisher,
    sheet: SheetClient,
    plan: Plan | None = None,
    end_sent: bool = False,
    not_a_lesson: NotALesson | None = None,
) -> None:
    transcript = [
        (str(item.role), item.text_content or "")
        for item in session.history.items
        if item.type == "message"
    ]
    minutes = monitor.minutes_used()
    if not end_sent:
        await publisher.send(messages.end(reason, session_win(box, not_a_lesson)))
    if not await sheet.log_usage(session_id, minutes, estimate_cost_cents(minutes)):
        log.error("session %s: usage row not saved (%d min)", session_id, minutes)
    await box.resend_unsent_flags()
    summary = SessionSummary(
        session_id,
        reason,
        minutes,
        transcript,
        attempts=list(box.attempts),
        engagement=box.engagement.counts(),
        flagged=box.flagged,
    )
    if not_a_lesson is None:
        await save_session(sheet, summary, session_skill_id(box, plan))
    else:  # not a lesson: a Sessions row would count toward the plan's rules
        await not_a_lesson.finish_saving()
    for hook in SESSION_END_HOOKS:
        try:
            await hook(summary)
        except Exception as exc:  # a failed check must not block shutdown
            log.error("session-end hook failed: %s", type(exc).__name__)
            summary.flagged = True  # fail closed: nothing is learned from an unchecked session
    summary.transcript.clear()
    log.info("session %s ended (%s, %d min)", session_id, reason, minutes)


def session_skill_id(box: Toolbox, plan: Plan | None) -> str:
    """The session's skill: the focus skill (of the subject she changed to, if she did), else the
    plan's, else the last one she was scored on."""
    if box.focus_skill_id:
        return box.focus_skill_id
    if plan is not None and plan.focus_skill_id:
        return plan.focus_skill_id
    if box.last_scored_skill:
        return box.last_scored_skill
    return next((a.skill_id for a in box.attempts if a.skill_id), "")


async def save_session(sheet: SheetClient, summary: SessionSummary, skill_id: str) -> None:
    """`logSession`: attempts and engagement counts only, never the transcript. Never raises."""
    if not skill_id:
        log.warning("session %s: no skill known, session row not saved", summary.session_id)
        return
    saved = await sheet.log_session(
        summary.session_id,
        skill_id,
        summary.minutes,
        summary.reason,
        [a.to_body(skill_id) for a in summary.attempts],
        summary.engagement.to_body(),
        estimate_cost_cents(summary.minutes),
    )
    if not saved:
        log.error(
            "session %s: session row not saved (%d attempts)",
            summary.session_id,
            len(summary.attempts),
        )


def _monotonic() -> float:
    return asyncio.get_running_loop().time()


def main() -> None:
    agents.cli.run_app(server)


if __name__ == "__main__":
    main()
