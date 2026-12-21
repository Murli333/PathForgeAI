"""
Provider-independent LLM access.

Agents depend on the small LLMClient protocol, not on Gemini directly, so a
different provider (or a fake one in tests) can be swapped in without
touching agent code. The API key is read from the environment at call time
and never placed in prompts, responses or logs.
"""

from __future__ import annotations

import logging
import time
from dataclasses import dataclass, field
from typing import Any, Callable, Protocol

from core import config
from core.exceptions import ServiceUnavailableError

logger = logging.getLogger("pathforge.llm")


@dataclass
class ToolSpec:
    """A tool the model may call: name, what it does, JSON-schema parameters."""

    name: str
    description: str
    parameters: dict = field(default_factory=lambda: {"type": "object", "properties": {}})


@dataclass
class ToolRun:
    """Result of a tool-calling conversation turn."""

    text: str
    calls: list[dict] = field(default_factory=list)  # [{name, args, status, duration_ms}]


ToolExecutor = Callable[[str, dict], Any]


class LLMClient(Protocol):
    name: str

    def generate(self, system_instruction: str, prompt: str) -> str: ...

    def run_tools(
        self,
        system_instruction: str,
        messages: list[dict],
        tools: list[ToolSpec],
        executor: ToolExecutor,
        max_steps: int = 4,
        temperature: float | None = None,
    ) -> ToolRun:
        """
        messages: [{"role": "user"|"assistant", "content": str}], oldest first.
        The model may request tools; the executor runs them (our code, validated)
        and the results go back to the model until it answers in text or
        max_steps rounds of tool calls have been used.
        """
        ...


class GeminiClient:
    def __init__(self, model: str = config.LLM_MODEL):
        try:
            from google import genai
            from google.genai import types
        except ImportError as exc:
            raise ServiceUnavailableError("google-genai is not installed.") from exc
        api_key = config.get_gemini_api_key()
        if not api_key:
            raise ServiceUnavailableError("GEMINI_API_KEY is not set.")
        self._types = types
        self._client = genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(
                timeout=int(config.LLM_TIMEOUT_SECONDS * 1000),
                retry_options=types.HttpRetryOptions(
                    attempts=config.LLM_RETRY_ATTEMPTS, initial_delay=1.0, max_delay=6.0,
                    http_status_codes=[408, 429, 500, 502, 503, 504],
                ),
            ),
        )
        self.model = model
        self.name = f"gemini:{model}"

    def _call(self, **kwargs):
        """generate_content with one extra retry on client-side timeouts
        (HTTP-status retries are handled by the SDK's retry_options)."""
        for attempt in range(2):
            try:
                return self._client.models.generate_content(**kwargs)
            except Exception as exc:
                if attempt == 0 and "timeout" in type(exc).__name__.lower():
                    logger.info("LLM call timed out; retrying once.")
                    continue
                raise

    def generate(self, system_instruction: str, prompt: str) -> str:
        try:
            response = self._call(
                model=self.model,
                contents=prompt,
                config=self._types.GenerateContentConfig(
                    system_instruction=system_instruction,
                    temperature=config.LLM_TEMPERATURE,
                    max_output_tokens=config.LLM_MAX_OUTPUT_TOKENS,
                    automatic_function_calling=self._types.AutomaticFunctionCallingConfig(disable=True),
                ),
            )
        except Exception as exc:  # network, quota, invalid model ...
            # Log the type only: provider messages can echo request content.
            logger.warning("LLM call failed: %s", type(exc).__name__)
            raise ServiceUnavailableError(f"LLM provider error ({type(exc).__name__}).") from exc
        text = (response.text or "").strip()
        if not text:
            raise ServiceUnavailableError("LLM returned an empty response.")
        return text

    def run_tools(self, system_instruction, messages, tools, executor, max_steps=4, temperature=None) -> ToolRun:
        t = self._types
        contents = [
            t.Content(role="model" if m["role"] == "assistant" else "user", parts=[t.Part.from_text(text=m["content"])])
            for m in messages
        ]
        declarations = [
            t.FunctionDeclaration(name=spec.name, description=spec.description, parameters_json_schema=spec.parameters)
            for spec in tools
        ]
        calls: list[dict] = []
        for step in range(max_steps + 1):
            allow_tools = step < max_steps
            config_ = t.GenerateContentConfig(
                system_instruction=system_instruction,
                temperature=config.LLM_TEMPERATURE if temperature is None else temperature,
                max_output_tokens=config.LLM_MAX_OUTPUT_TOKENS,
                tools=[t.Tool(function_declarations=declarations)],
                # We run the tools ourselves (validated, logged), never the SDK.
                automatic_function_calling=t.AutomaticFunctionCallingConfig(disable=True),
                tool_config=t.ToolConfig(function_calling_config=t.FunctionCallingConfig(
                    mode="AUTO" if allow_tools else "NONE")),
            )
            try:
                response = self._call(model=self.model, contents=contents, config=config_)
            except Exception as exc:
                logger.warning("LLM tool call failed: %s", type(exc).__name__)
                raise ServiceUnavailableError(f"LLM provider error ({type(exc).__name__}).") from exc

            function_calls = response.function_calls or []
            if not function_calls or not allow_tools:
                text = (response.text or "").strip()
                if not text:
                    raise ServiceUnavailableError("LLM returned an empty response.")
                return ToolRun(text=text, calls=calls)

            # Keep the model's own turn verbatim (Gemini 3 needs its thought signatures back).
            contents.append(response.candidates[0].content)
            parts = []
            for fc in function_calls:
                args = dict(fc.args or {})
                start = time.perf_counter()
                result = executor(fc.name, args)
                calls.append({
                    "name": fc.name, "args": args,
                    "status": "error" if isinstance(result, dict) and "error" in result else "ok",
                    "duration_ms": round((time.perf_counter() - start) * 1000, 1),
                })
                parts.append(t.Part.from_function_response(name=fc.name, response={"result": result}))
            contents.append(t.Content(role="user", parts=parts))
        raise ServiceUnavailableError("Tool loop ended without an answer.")


def get_llm_client() -> LLMClient | None:
    """Return the configured client, or None when no LLM is configured."""
    if config.LLM_PROVIDER in ("", "none", "off"):
        return None
    if config.LLM_PROVIDER != "gemini":
        logger.warning("Unknown LLM_PROVIDER %r; LLM features disabled.", config.LLM_PROVIDER)
        return None
    try:
        return GeminiClient()
    except ServiceUnavailableError as exc:
        logger.info("LLM disabled: %s", exc.message)
        return None
