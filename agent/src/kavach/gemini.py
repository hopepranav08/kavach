"""Gemini adapter (native google-genai SDK) with manual function calling.

Each model turn is appended to the history exactly as returned, so Gemini 3 thought signatures travel
back with the next request, as the API requires for multi-step tool use."""

import time

from google import genai
from google.genai import errors, types

from .llm import LLMTurn, ToolCall, ToolResult, ToolSpec

RETRYABLE = {429, 500, 503, 504}
REQUEST_TIMEOUT_MS = 60_000  # fail fast instead of hanging when a model is overloaded


class GeminiLLM:
    def __init__(self, api_key: str, model: str, max_retries: int = 3, client=None):
        self.client = client or genai.Client(
            api_key=api_key, http_options=types.HttpOptions(timeout=REQUEST_TIMEOUT_MS)
        )
        self.model = model
        self.max_retries = max_retries

    def open(self, system: str, user: str, tools: list[ToolSpec]) -> "GeminiSession":
        return GeminiSession(self, system, user, tools)


class GeminiSession:
    def __init__(self, llm: GeminiLLM, system: str, user: str, tools: list[ToolSpec]):
        self.llm = llm
        self.contents: list[types.Content] = [types.Content(role="user", parts=[types.Part(text=user)])]
        declarations = [
            types.FunctionDeclaration(name=t.name, description=t.description, parameters_json_schema=t.parameters)
            for t in tools
        ]
        self.config = types.GenerateContentConfig(
            system_instruction=system,
            tools=[types.Tool(function_declarations=declarations)],
            automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True),
        )

    def next(self, results: list[ToolResult] | None = None) -> LLMTurn:
        if results:
            parts = [
                types.Part(
                    function_response=types.FunctionResponse(
                        id=r.call.id or None, name=r.call.name, response=r.output
                    )
                )
                for r in results
            ]
            self.contents.append(types.Content(role="user", parts=parts))

        response = self._generate()
        content = response.candidates[0].content if response.candidates else None
        if content is not None:
            self.contents.append(content)

        calls = [
            ToolCall(id=fc.id or "", name=fc.name, args=dict(fc.args or {})) for fc in response.function_calls or []
        ]
        text = None
        if content is not None and not calls:
            text = "".join(p.text for p in content.parts or [] if p.text and not p.thought) or None
        return LLMTurn(text=text, tool_calls=calls)

    def _generate(self) -> types.GenerateContentResponse:
        for attempt in range(self.llm.max_retries + 1):
            try:
                return self.llm.client.models.generate_content(
                    model=self.llm.model, contents=self.contents, config=self.config
                )
            except errors.APIError as exc:
                if exc.code not in RETRYABLE or attempt == self.llm.max_retries:
                    raise
                time.sleep(2 * 2**attempt)
        raise AssertionError("unreachable")
