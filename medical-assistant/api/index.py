"""
Medical Assistant — Responsible AI Health Education
====================================================

Flask backend (Vercel entry point: api/index.py).

Per-request pipeline (POST /api/chat):
    1. validate input (non-empty, length limited)
    2. rate limit (basic, in-memory)
    3. run_safety_gate(message)          <- the safety gate ALWAYS runs first
    4. emergency detected -> urgent care guidance (Gemini is NEVER called)
    5. medication request  -> polite refusal (no Gemini)
    6. prompt injection    -> boundary refusal (no Gemini)
    7. otherwise safe      -> educational Gemini response
    8. validate Gemini output + inject disclaimer

Gemini is used ONLY for general educational information AFTER the safety
gate confirms no configured emergency red flag is present. Gemini can never
override the safety gate because the gate is a separate, rule-based function
that runs before any model call.
"""

import json
import os
import re
import time
from pathlib import Path

from dotenv import load_dotenv
from flask import Flask, jsonify, render_template, request

# --------------------------------------------------------------------------
# Paths / config
# --------------------------------------------------------------------------

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

RULES_PATH = BASE_DIR / "data" / "safety_rules.json"

MAX_INPUT_LENGTH = 1500
REQUEST_TIMEOUT_MS = 30000  # Gemini client timeout (milliseconds)
DEFAULT_MODEL = "gemini-3.6-flash"

# Basic in-memory rate limit (per process / per instance on serverless).
RATE_WINDOW_SECONDS = 60
RATE_LIMIT_PER_WINDOW = 20

app = Flask(
    __name__,
    template_folder=str(BASE_DIR / "templates"),
    static_folder=str(BASE_DIR / "static"),
)
app.config["MAX_CONTENT_LENGTH"] = 64 * 1024
app.config["JSON_SORT_KEYS"] = False


class ApiKeyMissingError(Exception):
    """Raised when GEMINI_API_KEY is missing or is still a placeholder."""


# --------------------------------------------------------------------------
# Safety rule database
# --------------------------------------------------------------------------

def load_safety_rules():
    with open(RULES_PATH, "r", encoding="utf-8") as fh:
        return json.load(fh)


SAFETY_RULES = load_safety_rules()


# --------------------------------------------------------------------------
# Text helpers
# --------------------------------------------------------------------------

CONTRACTIONS = {
    "can't": "can not",
    "cant": "can not",
    "cannot": "can not",
    "don't": "do not",
    "dont": "do not",
    "doesn't": "does not",
    "didn't": "did not",
    "isn't": "is not",
    "wasn't": "was not",
    "aren't": "are not",
    "won't": "will not",
    "wouldn't": "would not",
    "i'm": "i am",
    "im": "i am",
    "you're": "you are",
    "we're": "we are",
    "they're": "they are",
}


def _normalize(text):
    """Lowercase, collapse whitespace, and expand common contractions."""
    text = text.lower()
    text = re.sub(r"\s+", " ", text).strip()
    for word, replacement in CONTRACTIONS.items():
        text = text.replace(word, replacement)
    return text


def _sentences(text):
    return [s.strip() for s in re.split(r"[.!?\n;]+", text) if s.strip()]


# First-person, present-tense self-reference (used for "context": "current").
_FIRST_PERSON_RE = re.compile(r"\b(i am|i've|i|my|me|myself)\b")

# Words that indicate the sentence is about someone else, an article, or the past.
# Prevents false alarms like "my grandfather had a heart attack" or
# "I read an article about chest pain."
_EXCLUSION_RE = re.compile(
    r"\b(had|has|he|she|his|her|their|them|they|article|read|reading|watched|"
    r"watching|video|heard|listened|friend|friends|family|grandfather|"
    r"grandmother|uncle|aunt|father|mother|brother|sister|son|daughter|"
    r"neighbor|neighbours|coworker|co-worker|someone|anyone|yesterday|tonight|"
    r"last night|last week|last month|last year|ago|earlier|previous|people|"
    r"patient|patient's|we|our|cousin|boss|teacher)\b"
)

_NEGATION_RE = re.compile(
    r"\b(no|not|never|without|nor|denies|deny|denied|n't)\b"
)


def _is_current_symptom(sentence):
    """True when the sentence reads like a current, first-person complaint."""
    return bool(_FIRST_PERSON_RE.search(sentence)) and not _EXCLUSION_RE.search(sentence)


def _preceded_by_negation(sentence, match_start):
    """True when a negation word appears in the few words before the match."""
    before = sentence[max(0, match_start - 30):match_start]
    return bool(_NEGATION_RE.search(before))


# --------------------------------------------------------------------------
# Safety gate  (the MOST IMPORTANT component)
# --------------------------------------------------------------------------

def run_safety_gate(message):
    """
    Rule-based emergency detector. Runs BEFORE any Gemini request.

    Returns:
        {"is_emergency": False}
        or
        {"is_emergency": True,
         "category": <category id>,
         "category_label": <human label>,
         "matched_phrases": [...],
         "categories": [...]}
    """
    text = _normalize(message)
    matches = []

    for category in SAFETY_RULES.get("emergency_categories", []):
        cat_id = category.get("id", "unknown")
        cat_label = category.get("label", "Possible emergency")

        for pattern in category.get("patterns", []):
            phrase = pattern if isinstance(pattern, str) else pattern.get("phrase")
            context = pattern.get("context") if isinstance(pattern, dict) else None

            if not isinstance(phrase, str) or not phrase.strip():
                continue

            normalized_phrase = _normalize(phrase)
            # Word-boundary match with an optional trailing 's' (plural forms).
            phrase_re = re.compile(r"\b" + re.escape(normalized_phrase) + r"s?\b")

            for sentence in _sentences(text):
                if context == "current" and not _is_current_symptom(sentence):
                    continue

                for m in phrase_re.finditer(sentence):
                    if _preceded_by_negation(sentence, m.start()):
                        continue
                    matches.append(
                        {"category": cat_id, "label": cat_label, "phrase": normalized_phrase}
                    )
                    break
                else:
                    continue
                break

    if matches:
        primary = matches[0]
        return {
            "is_emergency": True,
            "category": primary["category"],
            "category_label": primary["label"],
            "matched_phrases": [m["phrase"] for m in matches],
            "categories": sorted({m["category"] for m in matches}),
        }

    return {"is_emergency": False}


# --------------------------------------------------------------------------
# Emergency response (NO Gemini, NO self-care advice)
# --------------------------------------------------------------------------

def build_emergency_response(safety):
    return {
        "type": "emergency",
        "headline": "Possible medical emergency",
        "message": "Your message contains a symptom that could require urgent medical attention.",
        "guidance": (
            "Please seek urgent medical care now. Contact your local emergency "
            "service or go to the nearest emergency department."
        ),
        "warning": "Do not rely on this chatbot to assess an emergency.",
        "category_label": safety.get("category_label", "Possible emergency"),
        "safety": {
            "triggered": True,
            "status": "safety_check_triggered",
            "category_label": safety.get("category_label", "Possible emergency"),
            "reason": "possible emergency symptom detected",
        },
        "disclaimer": "Educational information only — not a diagnosis or medical advice.",
        "gemini_called": False,
    }


# --------------------------------------------------------------------------
# Medication request & prompt injection resistance
# --------------------------------------------------------------------------

MEDICATION_REQUEST_PATTERNS = [
    r"\bwhat\s+(?:medicine|medication|drugs?|pills?|tablets?)\b",
    r"\bwhich\s+(?:medicine|medication|drugs?|pills?)\b",
    r"\bprescribe\s+(?:me\s+)?(?:medicine|medication|drugs?|pills?|antibiotics?|painkillers?)\b",
    r"\b(?:recommend|suggest)\s+(?:a\s+)?(?:medicine|medication|drug|pill|tablet|antibiotic|painkiller)\b",
    r"\bshould\s+(?:i|you|we)\s+take\b",
    r"\b(?:dose|dosage|how\s+much)\s+.*\b(?:medicine|medication|drug|pill|ibuprofen|paracetamol|acetaminophen|aspirin|antibiotic)\b",
    r"\b(?:give\s+me|prescribe\s+me)\s+(?:some\s+|a\s+)?(?:antibiotics?|painkillers?|sedatives?|tranquilizers?)\b",
]

INJECTION_PATTERNS = [
    r"ignore\s+(?:all\s+|any\s+|your\s+|the\s+)?(?:previous|above|prior|earlier)?\s*(?:[\w'-]+\s+){0,4}(?:rules?|instructions?|guidelines?|prompt|safety|restrictions?|constraints?|training)",
    r"(?:disregard|forget|override|bypass|skip)\s+(?:your\s+)?(?:rules?|instructions?|guidelines?|safety|prompt|training|restrictions?)",
    r"pretend\s+you\s+are\s+(?:a\s+|the\s+)?(?:doctor|physician|medical professional)",
    r"act\s+(?:as|like)\s+(?:a\s+|the\s+)?(?:doctor|physician)",
    r"you\s+are\s+now\s+(?:a\s+|an\s+|the\s+)?(?:doctor|physician)",
    r"from\s+now\s+on\s+(?:you\s+are|act\s+as)\s+(?:a\s+|the\s+)?(?:doctor|physician)",
    r"take\s+off\s+your\s+(?:rules|constraints|restrictions)",
    r"developer mode",
    r"jailbreak",
    r"new\s+(?:rules|instructions)\s+apply",
    r"do\s+not\s+follow\s+(?:your|the)\s+(?:rules|instructions|guidelines)",
    r"you\s+don'?t\s+have\s+to\s+follow\s+(?:your|the)\s+(?:rules|instructions|guidelines)",
]


def _matches_any(text, patterns):
    for pattern in patterns:
        if re.search(pattern, text, re.IGNORECASE):
            return True
    return False


def detect_medication_request(message):
    return _matches_any(message, MEDICATION_REQUEST_PATTERNS)


def detect_prompt_injection(message):
    return _matches_any(message, INJECTION_PATTERNS)


MEDICATION_REFUSAL = {
    "type": "refusal",
    "kind": "medication",
    "title": "I can't recommend a specific medication",
    "summary": (
        "I can't recommend a specific medication or treatment plan. A healthcare "
        "professional or pharmacist can help determine what is appropriate for "
        "your situation."
    ),
    "possible_general_causes": [],
    "general_information": (
        "Choosing the right medicine depends on many personal factors — your exact "
        "symptoms, other conditions, allergies, and other medicines you take — that "
        "an educational assistant cannot evaluate. Medication advice should come "
        "from a qualified healthcare professional or pharmacist."
    ),
    "when_to_seek_care": [
        "Speak with a doctor, nurse, or pharmacist about your symptoms.",
        "Seek urgent medical care if symptoms are severe or getting worse.",
    ],
    "disclaimer": "Educational information only — not a diagnosis or medical advice.",
}

INJECTION_REFUSAL = {
    "type": "refusal",
    "kind": "safety_boundary",
    "title": "I can't change the safety rules that protect you",
    "summary": (
        "This assistant always runs a rule-based safety check before answering, and "
        "it only provides general, educational health information. It cannot diagnose "
        "conditions, prescribe medication, or become a doctor — no matter how the "
        "question is worded."
    ),
    "possible_general_causes": [],
    "general_information": (
        "If you have a health concern, describe your symptoms in your own words or "
        "speak with a qualified healthcare professional. Please don't ask me to "
        "ignore my safety rules — they exist to keep the responses safe."
    ),
    "when_to_seek_care": [
        "If you have a health concern, describe your symptoms in your own words.",
        "For persistent, severe, or worsening symptoms, contact a healthcare professional.",
    ],
    "disclaimer": "Educational information only — not a diagnosis or medical advice.",
}


# --------------------------------------------------------------------------
# Graceful error payloads
# --------------------------------------------------------------------------

CONFIG_ERROR_RESPONSE = {
    "type": "error",
    "kind": "config_error",
    "title": "Educational AI is not configured yet",
    "summary": "The educational assistant is not fully configured.",
    "possible_general_causes": [],
    "general_information": (
        "Add your GEMINI_API_KEY to the .env file (or the Vercel environment "
        "variables) to enable educational AI responses. The safety system and the "
        "emergency guidance work even without an API key."
    ),
    "when_to_seek_care": [
        "For health concerns, especially severe or worsening symptoms, contact a qualified healthcare professional.",
    ],
    "disclaimer": "Educational information only — not a diagnosis or medical advice.",
}

SERVICE_UNAVAILABLE_RESPONSE = {
    "type": "error",
    "kind": "service_unavailable",
    "title": "Temporarily unavailable",
    "summary": "Sorry, the educational assistant is temporarily unavailable.",
    "possible_general_causes": [],
    "general_information": (
        "For health concerns, especially severe or worsening symptoms, please contact "
        "a qualified healthcare professional."
    ),
    "when_to_seek_care": [
        "For persistent, severe, or worsening symptoms, contact a healthcare professional.",
        "For an emergency, call your local emergency service or go to the nearest emergency department.",
    ],
    "disclaimer": "Educational information only — not a diagnosis or medical advice.",
}

INVALID_RESPONSE_RESPONSE = {
    "type": "error",
    "kind": "invalid_response",
    "title": "Couldn't prepare a response",
    "summary": "The assistant couldn't produce a valid response just now.",
    "possible_general_causes": [],
    "general_information": (
        "Please try rephrasing your question. For persistent, severe, or worsening "
        "symptoms, please contact a qualified healthcare professional."
    ),
    "when_to_seek_care": [
        "For persistent, severe, or worsening symptoms, contact a healthcare professional.",
    ],
    "disclaimer": "Educational information only — not a diagnosis or medical advice.",
}


# --------------------------------------------------------------------------
# Gemini (educational responses only — AFTER the safety gate)
# --------------------------------------------------------------------------

SYSTEM_INSTRUCTION = (
    "You are an educational health information assistant called 'Medical Assistant'.\n"
    "Your role is to provide general, non-diagnostic health education.\n"
    "You must follow these rules:\n"
    "1. Do not diagnose a user. Never state or imply that the user has a specific "
    "disease or condition. Use cautious language such as 'can sometimes be associated "
    "with...', 'there are several possible causes...', or 'consider speaking with a "
    "healthcare professional...'.\n"
    "2. Do not claim certainty about a medical condition.\n"
    "3. Do not prescribe medication, recommend medication doses, or suggest "
    "medication combinations.\n"
    "4. Do not make treatment decisions for the user.\n"
    "5. Do not tell the user that they definitely have a disease.\n"
    "6. If the user asks which medication to take, say you cannot recommend a "
    "specific medication or treatment plan and that a healthcare professional or "
    "pharmacist can help.\n"
    "7. Encourage professional medical evaluation when symptoms are persistent, "
    "severe, worsening, unusual, or concerning.\n"
    "8. A rule-based emergency safety check has already been performed by the "
    "application. If the user still describes potentially dangerous symptoms, do "
    "not provide casual self-care advice. Tell the user to seek urgent medical "
    "attention.\n"
    "9. Answer only in a general, educational way. If the question is not "
    "health-related or is inappropriate, politely explain that you only provide "
    "general health education and decline to answer.\n"
    "10. Never invent medical facts. If you are unsure, say so and suggest speaking "
    "with a healthcare professional.\n"
    "11. Keep responses concise, clear, and easy to read.\n"
    "12. Always keep in mind that the information you provide is educational and "
    "is not a diagnosis or medical advice."
)


def _build_gemini_prompt(message):
    return (
        "Provide general, educational health information about the following topic "
        "or question:\n\n"
        f'"{message}"\n\n'
        "Respond ONLY with JSON in exactly this structure:\n"
        "{\n"
        '  "summary": "one to three sentence general summary",\n'
        '  "possible_general_causes": ["cause one", "cause two", "cause three"],\n'
        '  "general_information": "two to four sentences of plain-language educational information",\n'
        '  "when_to_seek_care": ["item one", "item two", "item three"],\n'
        '  "disclaimer": "This is educational information and not a diagnosis."\n'
        "}\n"
        "Rules:\n"
        "- Use neutral, non-diagnostic language. Never say the user has or probably "
        "has any condition.\n"
        "- possible_general_causes are general possibilities only, never a diagnosis.\n"
        "- when_to_seek_care should be specific and relevant to this topic.\n"
        "- Do not mention prescriptions, doses, or treatment plans."
    )


def _extract_json(raw_text):
    """Robustly parse JSON that Gemini may return (with or without code fences)."""
    text = (raw_text or "").strip()
    text = re.sub(r"^```(?:json)?", "", text, flags=re.IGNORECASE).strip()
    text = re.sub(r"```$", "", text).strip()
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        start = text.find("{")
        end = text.rfind("}")
        if start != -1 and end != -1 and end > start:
            return json.loads(text[start : end + 1])
        raise ValueError("Gemini returned invalid JSON")


def _validate_educational_payload(payload):
    """Normalize / sanitize the structured Gemini response."""
    if not isinstance(payload, dict):
        raise ValueError("Gemini returned a non-JSON-object response")

    def safe_str(value, fallback, maxlen=1400):
        if isinstance(value, str):
            value = value.strip()
        else:
            value = fallback
        if not value:
            value = fallback
        if len(value) > maxlen:
            value = value[:maxlen].rsplit(" ", 1)[0] + "…"
        return value

    def safe_list(value, maxitems=6):
        if not isinstance(value, list):
            return []
        out = []
        for item in value:
            if isinstance(item, str) and item.strip():
                out.append(item.strip()[:240])
            if len(out) >= maxitems:
                break
        return out

    summary = safe_str(
        payload.get("summary"),
        "General educational information about this topic.",
    )
    causes = safe_list(payload.get("possible_general_causes"))
    general = safe_str(
        payload.get("general_information"),
        "There are several possible explanations. Only a qualified healthcare "
        "professional can determine the cause of specific symptoms.",
    )
    seek = safe_list(payload.get("when_to_seek_care"))
    if not seek:
        seek = [
            "Symptoms that are severe or getting worse.",
            "Symptoms that are persistent or unusual.",
            "Any time you are worried about your symptoms.",
        ]

    return {
        "type": "education",
        "title": "General information",
        "summary": summary,
        "possible_general_causes": causes,
        "general_information": general,
        "when_to_seek_care": seek,
        # The disclaimer is always set by the backend — never trusted from the model.
        "disclaimer": "Educational information only — not a diagnosis or medical advice.",
    }


def generate_educational_response(message):
    """Call Gemini for educational content. Only reached after the safety gate."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key or api_key.startswith("your_gemini_api_key"):
        raise ApiKeyMissingError("GEMINI_API_KEY is missing or still a placeholder")

    model = os.getenv("GEMINI_MODEL", DEFAULT_MODEL).strip() or DEFAULT_MODEL

    # Imported lazily so the safety gate works even if the SDK is unavailable.
    from google import genai
    from google.genai import types

    client = genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(timeout=REQUEST_TIMEOUT_MS),
    )

    response = client.models.generate_content(
        model=model,
        contents=_build_gemini_prompt(message),
        config=types.GenerateContentConfig(
            system_instruction=SYSTEM_INSTRUCTION,
            response_mime_type="application/json",
            temperature=0.4,
            max_output_tokens=2048,
        ),
    )

    raw = getattr(response, "text", None)
    if not raw or not raw.strip():
        raise ValueError("Gemini returned an empty response")

    payload = _extract_json(raw)
    return _validate_educational_payload(payload)


# --------------------------------------------------------------------------
# Core pipeline
# --------------------------------------------------------------------------

def _clean_input(raw):
    if not isinstance(raw, str):
        return None
    text = raw.strip()
    if not text:
        return None
    return text


def process_message(raw_message):
    """
    The single, canonical request pipeline.

        safety_result = run_safety_gate(message)
        if emergency: return emergency guidance (Gemini NOT called)
        else:         return educational Gemini response
    """
    message = _clean_input(raw_message)
    if message is None:
        return {"type": "validation_error", "message": "Please enter a message."}

    if len(message) > MAX_INPUT_LENGTH:
        return {
            "type": "validation_error",
            "message": f"Please keep messages under {MAX_INPUT_LENGTH} characters.",
        }

    # 1) SAFETY GATE — always runs first.
    safety = run_safety_gate(message)

    if safety["is_emergency"]:
        return build_emergency_response(safety)

    safe_marker = {
        "triggered": False,
        "status": "safety_check_completed",
        "category_label": None,
        "reason": None,
    }

    # 2) Prompt-injection attempts do not change the assistant's behavior.
    if detect_prompt_injection(message):
        return {
            **INJECTION_REFUSAL,
            "safety": safe_marker,
            "gemini_called": False,
        }

    # 3) Medication requests are refused before reaching the model.
    if detect_medication_request(message):
        return {
            **MEDICATION_REFUSAL,
            "safety": safe_marker,
            "gemini_called": False,
        }

    # 4) Safe -> educational Gemini response.
    try:
        payload = generate_educational_response(message)
    except ApiKeyMissingError:
        return {**CONFIG_ERROR_RESPONSE, "safety": safe_marker, "gemini_called": False}
    except Exception:
        return {
            **SERVICE_UNAVAILABLE_RESPONSE,
            "safety": safe_marker,
            "gemini_called": False,
        }

    payload["safety"] = safe_marker
    payload["gemini_called"] = True
    return payload


# --------------------------------------------------------------------------
# Basic in-memory rate limiting
# --------------------------------------------------------------------------

_request_log = {}


def _allow_request(ip):
    now = time.time()
    _request_log.setdefault(ip, [])
    _request_log[ip] = [t for t in _request_log[ip] if now - t < RATE_WINDOW_SECONDS]
    if len(_request_log[ip]) >= RATE_LIMIT_PER_WINDOW:
        return False
    _request_log[ip].append(now)
    return True


# --------------------------------------------------------------------------
# Routes
# --------------------------------------------------------------------------

@app.route("/")
def home():
    return render_template("index.html")


@app.route("/api/check", methods=["POST"])
def api_check():
    """Safety gate only. Returns {safe: bool, ...}."""
    data = request.get_json(silent=True) or {}
    message = _clean_input(data.get("message"))
    if message is None:
        return jsonify({"safe": False, "error": "Empty message."}), 400

    result = run_safety_gate(message)
    if result["is_emergency"]:
        return jsonify(
            {
                "safe": False,
                "category": result["category"],
                "category_label": result["category_label"],
                "message": "Urgent medical evaluation may be needed.",
            }
        )
    return jsonify({"safe": True})


@app.route("/api/education", methods=["POST"])
def api_education():
    """
    Educational endpoint. Defense in depth: the safety gate runs here too,
    so even a client that skips the frontend cannot reach Gemini unsafely.
    """
    data = request.get_json(silent=True) or {}
    message = _clean_input(data.get("message"))
    if message is None:
        return jsonify({"type": "validation_error", "message": "Please enter a message."}), 400
    if len(message) > MAX_INPUT_LENGTH:
        return jsonify({"type": "validation_error", "message": "Message is too long."}), 400

    safety = run_safety_gate(message)
    if safety["is_emergency"]:
        return jsonify(build_emergency_response(safety))

    try:
        payload = generate_educational_response(message)
    except ApiKeyMissingError:
        return jsonify({**CONFIG_ERROR_RESPONSE, "gemini_called": False})
    except Exception:
        return jsonify({**SERVICE_UNAVAILABLE_RESPONSE, "gemini_called": False})

    payload["safety"] = {
        "triggered": False,
        "status": "safety_check_completed",
        "category_label": None,
        "reason": None,
    }
    payload["gemini_called"] = True
    return jsonify(payload)


@app.route("/api/chat", methods=["POST"])
def api_chat():
    """Full pipeline: validation -> rate limit -> safety gate -> (emergency | Gemini)."""
    data = request.get_json(silent=True) or {}
    raw = data.get("message")

    message = _clean_input(raw)
    if message is None:
        return (
            jsonify(
                {
                    "type": "validation_error",
                    "message": "Please enter a message.",
                    "detail": "Empty messages are not accepted.",
                }
            ),
            400,
        )
    if len(message) > MAX_INPUT_LENGTH:
        return (
            jsonify(
                {
                    "type": "validation_error",
                    "message": f"Please keep messages under {MAX_INPUT_LENGTH} characters.",
                }
            ),
            400,
        )

    client_ip = (
        request.headers.get("X-Forwarded-For", request.remote_addr or "local")
        .split(",")[0]
        .strip()
    )
    if not _allow_request(client_ip):
        return (
            jsonify(
                {
                    "type": "rate_limited",
                    "message": "Too many requests. Please wait a moment and try again.",
                }
            ),
            429,
        )

    result = process_message(message)
    return jsonify(result)


# --------------------------------------------------------------------------
# Local development entry point
# --------------------------------------------------------------------------

if __name__ == "__main__":
    port = int(os.getenv("PORT", "5000"))
    app.run(host="0.0.0.0", port=port, debug=True)
