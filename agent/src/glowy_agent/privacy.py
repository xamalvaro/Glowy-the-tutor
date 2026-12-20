"""The privacy filter for anything a model writes that will be stored (S3, S14).

`note_is_safe` is the strict check for learner-profile notes (ADR 0005). `free_text_is_safe` is
the lighter check for the free-text fields `item`, `strategy` and `errors`. Both fail closed.
The Apps Script `updateProfile` runs the same rules (docs/contracts.md).
"""

import os
import re
from typing import Final

MAX_NOTE_CHARS: Final = 140
MAX_QUOTE_WORDS: Final = 3
PLACEHOLDER: Final = "-"
FREE_TEXT_MIN_WORD: Final = 5

# Words that never belong in a stored learning note: family, places, health, safety,
# relationships. Matched as whole words, also as plurals ("sisters", "teachers").
BLOCKED_WORDS: Final = frozenset(
    """mom mommy mum mummy mama mother dad daddy papa father parent stepmom stepdad stepmother
    stepfather brother sister sibling uncle aunt aunty auntie niece nephew grandma grandpa
    grandmother grandfather grandparent nana nan nanny granny gran cousin family relative
    home house apartment address street neighbor neighbour city town country
    school class classroom classmate teacher tutor principal bully bullied friend boyfriend
    girlfriend crush kiss name nickname birthday trip vacation holiday
    sick sickness illness doctor nurse hospital clinic medicine medication med meds pill pills
    diagnosis disability dyslexia dyslexic dyscalculia dysgraphia adhd autism autistic anxiety
    anxious depression depressed therapist therapy counselor counsellor divorce divorced
    custody foster
    suicide suicidal kill die dying death hurt hurts hit hits abuse abused touch touched
    secret alone lonely scared afraid cry cried crying hungry money poor
    church religion god gun drugs drink drunk vape""".split()  # noqa: SIM905
)

# Words that start these are blocked whatever they end with ("diagnosed", "medication").
BLOCKED_STEMS: Final = ("diagnos", "medicat", "therap", "dyslex", "dyscalc", "disabilit", "autis")

# Capitalised words that are fine in the middle of a note.
ALLOWED_CAPITALS: Final = frozenset({"Glowy", "I", "I'm", "I'll", "I've", "I'd"})

QUOTE: Final = re.compile(
    r"\"([^\"]*)\"|\u201c([^\u201d]*)\u201d|(?<![A-Za-z])'([^']*)'(?![A-Za-z])"
)
_PHONE: Final = re.compile(r"\b\d{3}[-. ]\d{3}[-. ]\d{4}\b|\b\d{3}[-.]\d{4}\b")
_LONG_DIGITS: Final = re.compile(r"\d{5}")
_VERY_LONG_DIGITS: Final = re.compile(r"\d{7}")
_WORD: Final = re.compile(r"[A-Za-z][A-Za-z']*")


def learner_names() -> list[str]:
    """`LEARNER_NAME` (optional, comma-separated). Used only to block; never sent anywhere."""
    raw = os.environ.get("LEARNER_NAME", "")
    return [n.strip().lower() for n in raw.split(",") if n.strip()]


def _forms(word: str) -> set[str]:
    """The word and its likely singular, so "sisters" and "classes" match."""
    forms = {word}
    if word.endswith("ies") and len(word) > 4:
        forms.add(word[:-3] + "y")
    if word.endswith("es") and len(word) > 3:
        forms.add(word[:-2])
    if word.endswith("s") and len(word) > 3:
        forms.add(word[:-1])
    return forms


def _has_blocked_word(text: str, min_len: int = 0) -> bool:
    """`min_len` skips short words in the lighter check: mom, dad, hit and sick are real reading
    items, so only a longer blocked word ("mother", "teacher") fails there."""
    for raw in _WORD.findall(text.lower()):
        word = raw.removesuffix("'s").strip("'")
        hit = {f for f in _forms(word) if f in BLOCKED_WORDS and len(f) >= min_len}
        if hit or word.startswith(BLOCKED_STEMS):
            return True
    return False


def _names_learner(text: str) -> bool:
    lowered = text.lower()
    return any(re.search(rf"\b{re.escape(name)}\b", lowered) for name in learner_names())


def _has_contact_or_number(text: str, digits: re.Pattern[str] = _LONG_DIGITS) -> bool:
    """Email, link, phone number, or a long digit run (math items may hold 5 digits)."""
    if "@" in text or "http" in text.lower() or "www." in text.lower():
        return True
    return bool(_PHONE.search(text) or digits.search(text))


def _has_person_name(text: str) -> bool:
    """A capitalised word that is not the first word of a sentence (names, pets, places)."""
    unquoted = QUOTE.sub(" ", text)
    start = True
    for token in unquoted.split():
        word = token.strip("\"'\u201c\u201d()[]:;,.!?")
        if (
            word
            and not start
            and word[0].isupper()
            and word not in ALLOWED_CAPITALS
            and len(word) > 1
            and not word.isupper()
        ):
            return True
        start = token[-1] in ".!?:"
    return False


def free_text_is_safe(text: str) -> bool:
    """The lighter check for `item`, `strategy` and `errors`. An empty value is safe."""
    if not text:
        return True
    return not (
        _has_contact_or_number(text, _VERY_LONG_DIGITS)
        or _names_learner(text)
        or _has_blocked_word(text, FREE_TEXT_MIN_WORD)
    )


def clean_free_text(text: str) -> str:
    """The text itself, or "-" when it fails the lighter check (S14)."""
    return text if free_text_is_safe(text) else PLACEHOLDER


def note_is_safe(text: str) -> bool:
    """The strict check for one profile note."""
    if not text or len(text) > MAX_NOTE_CHARS:
        return False
    if _has_contact_or_number(text) or _names_learner(text) or _has_blocked_word(text):
        return False
    for groups in QUOTE.findall(text):
        if len(" ".join(groups).split()) > MAX_QUOTE_WORDS:
            return False
    return not _has_person_name(text)
