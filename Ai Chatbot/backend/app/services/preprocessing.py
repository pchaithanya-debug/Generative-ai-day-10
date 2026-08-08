"""Text preprocessing pipeline for TF-IDF retrieval.

Design decisions (documented for the capstone):

- Lowercasing: reduces redundant vocabulary variants ("Password" vs "password").
- Whitespace normalization: collapses extra spaces/newlines.
- Removing non-alphanumeric characters: punctuation rarely carries semantic
  weight for FAQ matching, but we keep digits (e.g. "4k", "v2").
- English stop-word removal: function words ("the", "do", "can") carry no
  retrieval signal and would otherwise inflate cosine similarity on a small
  FAQ corpus.
- Light suffix-stripping stemmer: collapses inflected forms ("receipts" ->
  "receipt", "contacting" -> "contact") so queries and documents land on the
  same vocabulary. A full nltk stemmer was deliberately avoided to keep the
  pipeline dependency-free and easy to explain.
- Targeted synonym expansion: maps common everyday phrasing onto the terms
  actually used in the knowledge base (e.g. "money" -> "refund",
  "unsubscribe" -> "cancel", "receipt" -> "invoice"). Applied consistently to
  BOTH documents and queries so the two sides converge on the same canonical
  vocabulary.
- The retriever additionally appends each FAQ's admin-curated `tags` field to
  the indexed document text, acting as a free synonym lookup table
  (see retriever.build_index_text).
"""

import re

from sklearn.feature_extraction.text import ENGLISH_STOP_WORDS

_EXTRA_WHITESPACE = re.compile(r"\s+")
_NON_ALNUM = re.compile(r"[^a-z0-9\s]+")

# Light suffix-stripping stemmer (order matters: longest suffix first).
_STEM_SUFFIXES = ("ing", "ed", "ies", "s")

# Targeted synonym expansion. Applied to both documents and queries so the
# two sides converge on the same canonical vocabulary.
SYNONYM_EXPANSIONS = {
    "money": "refund",
    "cash": "refund",
    "unsubscribe": "cancel",
    "stop": "cancel",
    "receipt": "invoice",
    "invoice": "receipt",
    "reach": "contact",
    "touch": "contact",
    "call": "contact",
    "email": "contact",
    "phone": "contact",
}


def _stem(word: str) -> str:
    if len(word) <= 3:
        return word
    if word.endswith("ing") and len(word) > 5:
        return word[: -3]
    if word.endswith("ies") and len(word) > 4:
        return word[: -3] + "y"
    if word.endswith("ed") and len(word) > 4:
        return word[: -2]
    if word.endswith("s") and len(word) > 4 and not word.endswith("ss"):
        return word[: -1]
    return word


def _expand(word: str) -> list[str]:
    tokens = [word]
    synonym = SYNONYM_EXPANSIONS.get(word)
    if synonym and synonym not in tokens:
        tokens.append(synonym)
    return tokens


def normalize_text(text: str) -> str:
    """Normalize, stem and synonym-expand a string (used for indexing/queries)."""
    if text is None:
        return ""
    text = text.lower()
    text = _NON_ALNUM.sub(" ", text)
    out: list[str] = []
    for token in text.split():
        if token in ENGLISH_STOP_WORDS:
            continue
        for expanded in _expand(_stem(token)):
            if expanded and expanded not in out:
                out.append(expanded)
    return " ".join(out)


def preprocess_documents(documents: list[str]) -> list[str]:
    """Preprocess a list of document strings (FAQ questions)."""
    return [normalize_text(doc) for doc in documents]


def build_index_text(question: str, tags: str | None = None) -> str:
    """Indexable text for a FAQ: the question plus curated tags as synonyms."""
    parts = [question]
    if tags:
        parts.append(tags)
    return normalize_text(" ".join(parts))
