"""The AI behind EVA, kept behind one small interface so it can be replaced (another model or provider) in one place.

`AnthropicModel` calls Claude through the Messages API: it streams the answer, runs EVA's read-only tools when
Claude asks for them, and stops after a few rounds. Nothing is stored at Anthropic's side by PEA (no sessions or
files); each question sends the conversation the browser still has.

`FakeModel` answers without calling anyone, for tests and for trying the panel without a key (ASSISTANT_FAKE)."""

import json
import logging
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from typing import Any, Protocol

log = logging.getLogger(__name__)

MAX_ROUNDS = 6  # tool calls and answers in one question
MAX_TOKENS = 4096


@dataclass
class Text:
    text: str


@dataclass
class ToolUse:
    name: str  # shown as "Looking at your publications…"


@dataclass
class Usage:
    input_tokens: int
    output_tokens: int


@dataclass
class Failure:
    code: str  # refused | unavailable | busy
    message: str


Event = Text | ToolUse | Usage | Failure
RunTool = Callable[[str, Any], tuple[str, bool]]  # name, input -> (JSON answer, failed)


class ChatModel(Protocol):
    def run(self, *, model: str, system: list[dict[str, Any]], messages: list[dict[str, Any]],
            tools: list[dict[str, Any]], run_tool: RunTool) -> Iterator[Event]: ...


class AnthropicModel:
    def __init__(self, api_key: str) -> None:
        import anthropic
        self._anthropic = anthropic
        self._client = anthropic.Anthropic(api_key=api_key, timeout=90, max_retries=2)

    def run(self, *, model, system, messages, tools, run_tool):
        anthropic = self._anthropic
        used = Usage(0, 0)
        try:
            yield from self._rounds(model, system, messages, tools, run_tool, used)
        except anthropic.RateLimitError:
            yield Failure("busy", "EVA is busy right now. Please try again in a minute.")
        except anthropic.APIConnectionError:
            yield Failure("unavailable", "EVA can't reach the AI service right now. Please try again later.")
        except anthropic.APIStatusError as error:
            log.warning("Anthropic API error %s: %s", error.status_code, getattr(error, "type", None))
            yield Failure("unavailable", "EVA had a problem answering. Please try again later.")
        yield used

    def _rounds(self, model, system, messages, tools, run_tool, used: Usage) -> Iterator[Event]:
        # Streaming with tools: inputs stream as they're generated, and are checked before running (run_tool)
        tools = [{**tool, "eager_input_streaming": True} for tool in tools]
        messages = list(messages)
        for _ in range(MAX_ROUNDS):
            retried = False
            while True:
                try:
                    with self._client.messages.stream(model=model, max_tokens=MAX_TOKENS, system=system,
                                                      tools=tools, messages=messages) as stream:
                        for event in stream:
                            if event.type == "text":
                                yield Text(event.text)
                            elif event.type == "content_block_start" and event.content_block.type == "tool_use":
                                yield ToolUse(event.content_block.name)
                        response = stream.get_final_message()
                    break
                except ValueError:
                    # A tool input the SDK couldn't parse at all: ask again once
                    if retried:
                        raise
                    retried = True
            usage = response.usage
            used.input_tokens += (usage.input_tokens + (usage.cache_creation_input_tokens or 0)
                                  + (usage.cache_read_input_tokens or 0))
            used.output_tokens += usage.output_tokens
            if response.stop_reason == "refusal":
                yield Failure("refused", "EVA can't help with that request.")
                return
            calls = [block for block in response.content if block.type == "tool_use"]
            if response.stop_reason != "tool_use" or not calls:
                return  # finished (or cut off at max_tokens: what was written stays)
            results = []
            for call in calls:
                answer, failed = run_tool(call.name, call.input)
                results.append({"type": "tool_result", "tool_use_id": call.id, "content": answer,
                                **({"is_error": True} if failed else {})})
            messages.append({"role": "assistant", "content": response.content})
            messages.append({"role": "user", "content": results})
        yield Text("\n\n(EVA stopped here: the question needed too many steps.)")


class FakeModel:
    """Looks at the person's profile with a real tool, then answers with a fixed text. No AI involved."""

    def run(self, *, model, system, messages, tools, run_tool):
        names = [tool["name"] for tool in tools]
        yield ToolUse("get_my_profile")
        answer, failed = run_tool("get_my_profile", {})
        profile = {} if failed else json.loads(answer)
        question = messages[-1]["content"] if isinstance(messages[-1]["content"], str) else ""
        yield Text(f"Hello {profile.get('name', '')}! ")
        yield Text(f"This is a test answer (no AI is connected). You asked: “{question[:200]}”. ")
        yield Text(f"I can use {len(names)} tools: {', '.join(names)}.")
        yield Usage(len(json.dumps(messages)) // 4, 50)


def chat_model(api_key: str, fake: bool) -> ChatModel | None:
    if fake:
        return FakeModel()
    return AnthropicModel(api_key) if api_key else None
