# Built by LiveKit Cloud. Without this file LiveKit generates one that runs agent.py, which Glowy doesn't have.
FROM ghcr.io/astral-sh/uv:python3.13-bookworm-slim

ENV PYTHONUNBUFFERED=1 UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy

RUN useradd --create-home --uid 10001 appuser
WORKDIR /app
RUN chown appuser:appuser /app
USER appuser

COPY --chown=appuser:appuser pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev --no-install-project

# prompts/ must sit next to src/: prompt.py finds it from its own path, so the install stays editable.
COPY --chown=appuser:appuser src ./src
COPY --chown=appuser:appuser prompts ./prompts
RUN uv sync --locked --no-dev

CMD ["/app/.venv/bin/python", "-m", "glowy_agent.tutor", "start"]
