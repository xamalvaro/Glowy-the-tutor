"""Rough cost of a session, in integer cents (docs/adr/0003: an estimate, not the bill)."""

from typing import Final

# ADR 0001: about $1.95 an hour for the self-built pipeline.
CENTS_PER_HOUR: Final = 195


def estimate_cost_cents(minutes: int) -> int:
    """Round up so the monthly cap errs on the safe side."""
    return -(-max(0, minutes) * CENTS_PER_HOUR // 60)
