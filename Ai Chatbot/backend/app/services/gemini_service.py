"""Google Gemini integration (conversational AI layer).

Gemini answers every user question like a real AI chatbot. The TF-IDF retriever
ranks the knowledge base and passes the top-K FAQs as grounding context; Gemini
uses that context when it answers the question, and answers from general
knowledge otherwise. Gemini never performs retrieval itself.

Uses the current google-genai SDK, with a fallback chain across model names so a
retired model never disables the layer.
"""

import logging

from ..config import get_settings

logger = logging.getLogger(__name__)

SYSTEM_INSTRUCTION_DIRECT = (
    "You are AnswerIQ, a helpful AI customer-support assistant. "
    "Answer the user's question conversationally and accurately. A short "
    "knowledge-base excerpt may be provided as context: use it when it answers "
    "the question, otherwise answer from general knowledge. If you genuinely "
    "do not know the answer, say so and suggest contacting support. "
    "Be concise, warm and professional. "
    "Formatting rules: use plain text and simple Markdown (**bold**, inline "
    "code, \"- \" lists). NEVER use LaTeX math delimiters or commands. Write "
    "math in readable Unicode/ASCII notation, e.g. \"sum(i=1..n) i = n(n+1)/2\", "
    "\"sqrt(x)\", \"x^2\", \"x_(1)\", \"5 * 10^8\", using symbols like =, +, -, "
    "*, /, ( ), <, >, <=, >=, and Greek/Unicode symbols (sum, square root, "
    "pi, infinity) when they make the text clearer."
)


class GeminiError(Exception):
    """Raised when Gemini cannot produce a response."""


# Fallback models tried when the configured GEMINI_MODEL is unavailable
# (e.g. retired). The chain keeps the optional layer resilient over time.
FALLBACK_MODELS = [
    "gemini-3.6-flash",
    "gemini-3.5-flash",
    "gemini-2.0-flash",
    "gemini-flash-latest",
]


def _generate(client, models_to_try: list[str], prompt: str, system_instruction: str, temperature: float) -> str:
    """Call Gemini across the model chain until one succeeds."""
    from google.genai import types

    last_exc: Exception | None = None
    for model in dict.fromkeys(models_to_try):
        try:
            response = client.models.generate_content(
                model=model,
                contents=prompt,
                config=types.GenerateContentConfig(
                    system_instruction=system_instruction,
                    temperature=temperature,
                ),
            )
            text = (response.text or "").strip()
            if text:
                return text
            last_exc = GeminiError("Gemini returned an empty response")
        except Exception as exc:  # network, rate limits, invalid key, retired model…
            last_exc = exc
            logger.warning("Gemini call failed for %s: %s", model, exc)
    raise GeminiError(f"Gemini call failed: {last_exc.__class__.__name__}") from last_exc


def _client() -> tuple:
    """Return (google-genai client, configured + fallback model list)."""
    from google import genai

    settings = get_settings()
    client = genai.Client(api_key=settings.GEMINI_API_KEY)
    models = [settings.GEMINI_MODEL, *FALLBACK_MODELS]
    return client, models, settings


def answer_question(question: str, context: list[tuple[str, str]] | None = None) -> str:
    """Answer a user question conversationally with Gemini.

    `context` is the top-K retrieved knowledge-base excerpts, used as grounding
    when relevant. Called for every question when a Gemini key is configured, so
    the assistant behaves like a real AI chatbot rather than a keyword matcher.
    """
    settings = get_settings()
    try:
        client, models, _ = _client()
    except ImportError as exc:  # pragma: no cover
        raise GeminiError("Gemini SDK is not installed") from exc

    if not settings.is_gemini_enabled:
        raise GeminiError("Gemini is not enabled (GEMINI_API_KEY is empty)")

    prompt = f"User question: {question}"
    if context:
        kb = "\n".join(f"- {q}  ->  {a}" for q, a in context)
        prompt = f"Knowledge-base context:\n{kb}\n\n{prompt}"
    return _generate(client, models, prompt, SYSTEM_INSTRUCTION_DIRECT, settings.GEMINI_TEMPERATURE)
