"""Simple in-memory rate limiter middleware.

Production note: for multi-process deployments use a shared store (Redis).
In-memory is sufficient for the capstone/local deployment.
"""

import time
from collections import defaultdict, deque

from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse

from ..config import get_settings

settings = get_settings()


class RateLimitMiddleware(BaseHTTPMiddleware):
    def __init__(self, app, limit: int | None = None, window: int = 60):
        super().__init__(app)
        self.limit = limit if limit is not None else settings.RATE_LIMIT_PER_MINUTE
        self.window = window
        self._hits: dict[str, deque] = defaultdict(deque)

    async def dispatch(self, request: Request, call_next):
        path = request.url.path
        if path.startswith("/api/chat") and request.method == "POST":
            client = request.client.host if request.client else "unknown"
            now = time.monotonic()
            hits = self._hits[client]
            while hits and hits[0] <= now - self.window:
                hits.popleft()
            if len(hits) >= self.limit:
                return JSONResponse(
                    status_code=429,
                    content={
                        "detail": "Too many requests. Please slow down and try again shortly."
                    },
                    headers={"Retry-After": str(self.window)},
                )
            hits.append(now)
        return await call_next(request)
