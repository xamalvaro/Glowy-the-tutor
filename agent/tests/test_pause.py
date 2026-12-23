"""Pause means silence until Resume, in a lesson and in the letter trial (real AgentSession)."""

import asyncio
from collections.abc import AsyncIterator

from livekit.agents import Agent, AgentSession

from glowy_agent.letter_trial import LetterTrial, questions
from glowy_agent.limits import LimitMonitor
from glowy_agent.sounds import Heard
from glowy_agent.tutor import BrowserControls
from test_placement import Recorder, ScriptedLLM

PAUSE = {"type": "pause", "on": True}
RESUME = {"type": "pause", "on": False}


def controls_for(session: AgentSession[None]) -> BrowserControls:
    controls = BrowserControls(session, LimitMonitor(lambda: 0.0), lambda: 0.0, lambda: None)
    session.on("speech_created", lambda event: controls.hold_if_paused(event.speech_handle))
    return controls


def said(session: AgentSession[None], role: str) -> list[str]:
    items = session.history.items
    return [i.text_content or "" for i in items if i.type == "message" and i.role == role]


def test_pause_stops_a_line_that_noise_cannot_interrupt() -> None:
    """The letter trial's lines. Pause used to raise an error here, and Glowy talked on."""

    async def endless() -> AsyncIterator[str]:
        while True:
            await asyncio.sleep(0.01)
            yield "sss "

    async def go() -> None:
        async with AgentSession[None](llm=ScriptedLLM([])) as session:
            await session.start(Agent(instructions="You are Glowy."))
            controls = controls_for(session)
            controls.on_pause = lambda _: None
            line = session.say(endless(), allow_interruptions=False)
            await asyncio.sleep(0.1)
            assert not line.done()
            controls.handle(PAUSE)
            await asyncio.wait_for(line.wait_for_playout(), 2)
            assert line.interrupted

    asyncio.run(go())


def test_her_last_words_before_a_pause_get_no_reply_until_resume() -> None:
    async def go() -> None:
        async with AgentSession[None](llm=ScriptedLLM(["No!", "No!", "Where were we?"])) as session:
            await session.start(Agent(instructions="You are Glowy."))
            controls = controls_for(session)
            controls.handle(PAUSE)
            await asyncio.wait_for(session.generate_reply(user_input="is it cat"), 2)
            await asyncio.wait_for(session.generate_reply(instructions="2 minutes left."), 2)
            assert said(session, "assistant") == []
            assert said(session, "user") == ["is it cat"]  # he still knows it when she's back
            controls.handle(RESUME)
            await asyncio.sleep(0.2)
            assert said(session, "assistant") == ["Where were we?"]

    asyncio.run(go())


class TrialRun:
    """A trial whose lines take until `finish_line`, or until a pause cuts them off."""

    def __init__(self) -> None:
        self.lines: list[str] = []
        self.finish_line = asyncio.Event()
        self.trial = LetterTrial(Recorder(), self.say, lambda *_: None, wait_s=5, read_s=0)

    async def say(self, text: str) -> None:
        self.lines.append(text)
        self.finish_line.clear()
        await self.finish_line.wait()

    def pause(self) -> None:
        self.trial.set_paused(True)
        self.finish_line.set()

    async def settle(self) -> None:
        await asyncio.sleep(0.01)


def test_the_trial_holds_during_a_pause_and_asks_the_same_question_again() -> None:
    async def go() -> None:
        run = TrialRun()
        testing = asyncio.create_task(run.trial.run())
        await run.settle()
        run.pause()  # during the hello
        await run.settle()
        assert len(run.lines) == 1
        run.trial.set_paused(False)
        await run.settle()
        assert len(run.lines) == 2 and run.lines[0] == run.lines[1]

        run.finish_line.set()
        await run.settle()
        question = run.lines[-1]
        run.pause()  # while he asks
        await run.settle()
        assert len(run.lines) == 3
        run.trial.set_paused(False)
        await run.settle()
        assert run.lines[3:] == [question]

        run.finish_line.set()
        await run.settle()
        run.pause()  # while he waits for the sound
        run.trial.set_paused(False)
        run.pause()  # and again before he could start
        await run.settle()
        assert len(run.lines) == 4
        run.trial.set_paused(False)
        await run.settle()
        assert run.lines[4:] == [question]

        run.finish_line.set()
        await run.settle()
        run.trial.on_heard(Heard(("long airy",), *questions()[0], "asked"))
        await run.settle()
        assert run.lines[-1] != question
        assert run.trial.win() == "Right on 1 of 1 sounds."  # the pauses cost her nothing
        testing.cancel()

    asyncio.run(go())
