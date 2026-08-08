"""TF-IDF + cosine similarity retriever service.

This is the actual ML/IR engine of the application.

Design:
- FAQ questions are the "documents".
- A scikit-learn TfidfVectorizer is fit ONCE on the full corpus and kept in
  memory. The vectorizer and the document-term matrix are reused for every
  user query, so we never re-fit on each request.
- Rebuilds happen only when the knowledge base changes (FAQ CRUD or the
  "Rebuild index" button).
- A query is preprocessed, vectorized with the SAME fitted vectorizer, and
  compared to all documents using cosine similarity.
- The top-K candidates are returned; the caller applies the similarity
  threshold to decide match vs no-match.
"""

import threading
import time
from dataclasses import dataclass

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from ..config import get_settings
from ..models import FAQ
from .preprocessing import build_index_text, normalize_text

settings = get_settings()


@dataclass
class Match:
    faq_id: int
    question: str
    answer: str
    category: str
    tags: str
    score: float


@dataclass
class IndexMeta:
    documents: int
    vocabulary: int
    last_indexed: float | None = None
    duration_ms: float = 0.0


class RetrieverService:
    """In-memory TF-IDF index over the FAQ knowledge base."""

    def __init__(self, threshold: float | None = None, top_k: int | None = None):
        self.threshold = settings.SIMILARITY_THRESHOLD if threshold is None else threshold
        self.top_k = settings.TOP_K if top_k is None else top_k
        self._vectorizer: TfidfVectorizer | None = None
        self._matrix: np.ndarray | None = None
        self._documents: list[FAQ] = []
        self._meta = IndexMeta(documents=0, vocabulary=0)
        self._lock = threading.Lock()
        self._fitted = False

    # ------------------------------------------------------------------
    # Index lifecycle
    # ------------------------------------------------------------------
    def rebuild(self, faqs: list[FAQ]) -> IndexMeta:
        """Fit the vectorizer over the FAQ corpus. Thread-safe."""
        with self._lock:
            start = time.monotonic()
            self._documents = list(faqs)
            if not self._documents:
                self._vectorizer = None
                self._matrix = None
                self._meta = IndexMeta(documents=0, vocabulary=0)
                self._fitted = False
                return self._meta

            texts = [build_index_text(faq.question, faq.tags) for faq in self._documents]
            vectorizer = TfidfVectorizer(
                lowercase=True,
                token_pattern=r"(?u)\b\w[\w']*\b",
                stop_words="english",
                min_df=1,
                sublinear_tf=True,
                norm="l2",
            )
            matrix = vectorizer.fit_transform(texts)

            self._vectorizer = vectorizer
            self._matrix = matrix
            self._meta = IndexMeta(
                documents=len(texts),
                vocabulary=len(vectorizer.vocabulary_),
                last_indexed=time.time(),
                duration_ms=round((time.monotonic() - start) * 1000, 2),
            )
            self._fitted = True
            return self._meta

    def status(self) -> dict:
        return {
            "documents_indexed": self._meta.documents,
            "vocabulary_size": self._meta.vocabulary,
            "last_indexed_at": self._meta.last_indexed,
            "duration_ms": self._meta.duration_ms,
            "fitted": self._fitted,
        }

    def invalidate(self) -> None:
        """Mark the index stale (used after FAQ changes until rebuild)."""
        self._fitted = False

    # ------------------------------------------------------------------
    # Query
    # ------------------------------------------------------------------
    def search(self, query: str, top_k: int | None = None) -> list[Match]:
        """Return the top-k matching FAQs sorted by descending similarity."""
        if not self._fitted or self._vectorizer is None or self._matrix is None:
            return []

        k = self.top_k if top_k is None else max(1, top_k)
        normalized = normalize_text(query)
        if not normalized:
            return []

        query_vec = self._vectorizer.transform([normalized])
        scores = cosine_similarity(query_vec, self._matrix).flatten()

        # Exact zero-score rows mean no shared vocabulary — short-circuit.
        if scores.max() == 0.0:
            return []

        # Partition top-k (faster than a full argsort for large corpora).
        top_indices = np.argpartition(-scores, min(k, len(scores)) - 1)[:k]
        top_indices = top_indices[np.argsort(-scores[top_indices])]

        matches: list[Match] = []
        for idx in top_indices:
            faq = self._documents[idx]
            matches.append(
                Match(
                    faq_id=faq.id,
                    question=faq.question,
                    answer=faq.answer,
                    category=faq.category,
                    tags=faq.tags,
                    score=float(scores[idx]),
                )
            )
        return matches

    def best_match(self, query: str) -> Match | None:
        """Highest-scoring match regardless of threshold."""
        matches = self.search(query, top_k=1)
        return matches[0] if matches else None

    def decide(self, query: str) -> tuple[Match | None, list[Match]]:
        """Apply the similarity threshold. Returns (accepted, top_k_candidates)."""
        candidates = self.search(query)
        if not candidates:
            return None, []
        best = candidates[0]
        accepted = best if best.score >= self.threshold else None
        return accepted, candidates


# Module-level singleton reused across requests.
retriever = RetrieverService()
