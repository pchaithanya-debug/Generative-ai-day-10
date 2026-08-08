import type {
  ChatResponse,
  Conversation,
  ConversationDetail,
  FAQ,
  ImportResult,
  IndexStatus,
  LowestSimilarity,
  Message,
  Overview,
  ChartPoint,
  TokenResponse,
  UnansweredQuestion,
  User,
  TopFAQ,
} from "@/types";

const API_BASE = import.meta.env.VITE_API_BASE ?? "";

const TOKEN_KEY = "answeriq_token";

export const authStore = {
  getToken: (): string | null => localStorage.getItem(TOKEN_KEY),
  setToken: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  clearToken: () => localStorage.removeItem(TOKEN_KEY),
};

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = authStore.getToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });

  if (res.status === 401) {
    authStore.clearToken();
    window.dispatchEvent(new CustomEvent("answeriq:unauthorized"));
    throw new ApiError("Session expired. Please sign in again.", 401);
  }

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (typeof body?.detail === "string") detail = body.detail;
      else if (Array.isArray(body?.detail)) {
        detail = body.detail
          .map((d: { msg?: string }) => d.msg ?? "")
          .filter(Boolean)
          .join("; ");
      }
    } catch {
      /* keep default message */
    }
    throw new ApiError(detail, res.status);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------
export const authApi = {
  register: (payload: { email: string; full_name: string; password: string }) =>
    request<TokenResponse>("/api/auth/register", { method: "POST", body: JSON.stringify(payload) }),
  login: (payload: { email: string; password: string }) =>
    request<TokenResponse>("/api/auth/login", { method: "POST", body: JSON.stringify(payload) }),
  logout: () => request<void>("/api/auth/logout", { method: "POST" }),
  me: () => request<User>("/api/auth/me"),
  changePassword: (payload: { current_password: string; new_password: string }) =>
    request<User>("/api/auth/change-password", { method: "POST", body: JSON.stringify(payload) }),
  forgotPassword: (email: string) =>
    request<{ detail: string }>("/api/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
};

// ---------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------
export const chatApi = {
  send: (message: string, conversationId?: number) =>
    request<ChatResponse>("/api/chat", {
      method: "POST",
      body: JSON.stringify({ message, conversation_id: conversationId ?? null }),
    }),
};

export interface StreamEvents {
  onMeta: (meta: Omit<ChatResponse, "answer">) => void;
  onChunk: (text: string) => void;
  onDone: () => void;
  onError: (message: string) => void;
}

export function streamChat(message: string, conversationId: number | undefined, events: StreamEvents): () => void {
  const controller = new AbortController();
  const token = authStore.getToken();

  (async () => {
    try {
      const res = await fetch(`${API_BASE}/api/chat/stream`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ message, conversation_id: conversationId ?? null }),
        signal: controller.signal,
      });

      if (!res.ok) {
        let detail = `Request failed (${res.status})`;
        try {
          const body = await res.json();
          if (typeof body?.detail === "string") detail = body.detail;
        } catch {
          /* ignore */
        }
        events.onError(detail);
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) {
        events.onError("Streaming is not supported by this browser.");
        return;
      }

      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n\n");
        buffer = lines.pop() ?? "";
        for (const block of lines) {
          const line = block.trim();
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload) continue;
          let data: Record<string, unknown>;
          try {
            data = JSON.parse(payload);
          } catch {
            continue;
          }
          if (data.type === "meta") events.onMeta(data as unknown as Omit<ChatResponse, "answer">);
          else if (data.type === "chunk") events.onChunk(String(data.text ?? ""));
          else if (data.type === "done") events.onDone();
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") events.onError("Network error while streaming.");
    }
  })();

  return () => controller.abort();
}

// ---------------------------------------------------------------------------
// Conversations
// ---------------------------------------------------------------------------
export const conversationsApi = {
  list: () => request<Conversation[]>("/api/conversations"),
  get: (id: number) => request<ConversationDetail>(`/api/conversations/${id}`),
  create: (title?: string) =>
    request<Conversation>("/api/conversations", { method: "POST", body: JSON.stringify({ title }) }),
  rename: (id: number, title: string) =>
    request<Conversation>(`/api/conversations/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ title }),
    }),
  remove: (id: number) => request<void>(`/api/conversations/${id}`, { method: "DELETE" }),
};

// ---------------------------------------------------------------------------
// Knowledge base
// ---------------------------------------------------------------------------
export const faqsApi = {
  list: (params?: { q?: string; category?: string }) => {
    const query = new URLSearchParams();
    if (params?.q) query.set("q", params.q);
    if (params?.category) query.set("category", params.category);
    const qs = query.toString();
    return request<FAQ[]>(`/api/faqs${qs ? `?${qs}` : ""}`);
  },
  categories: () => request<string[]>("/api/faqs/categories"),
  create: (payload: Omit<FAQ, "id" | "created_at" | "updated_at">) =>
    request<FAQ>("/api/faqs", { method: "POST", body: JSON.stringify(payload) }),
  update: (id: number, payload: Partial<Omit<FAQ, "id" | "created_at" | "updated_at">>) =>
    request<FAQ>(`/api/faqs/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  remove: (id: number) => request<void>(`/api/faqs/${id}`, { method: "DELETE" }),
  importFile: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<ImportResult>("/api/faqs/import", { method: "POST", body: form });
  },
  exportCsv: async () => {
    const token = authStore.getToken();
    const res = await fetch(`${API_BASE}/api/faqs/export`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new ApiError("Export failed", res.status);
    return await res.text();
  },
  rebuildIndex: () => request<IndexStatus>("/api/faqs/rebuild-index", { method: "POST" }),
  indexStatus: () => request<IndexStatus>("/api/index/status"),
  unanswered: () => request<UnansweredQuestion[]>("/api/unanswered"),
  updateUnanswered: (id: number, payload: Record<string, unknown>) =>
    request<UnansweredQuestion>(`/api/unanswered/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
};

// ---------------------------------------------------------------------------
// Analytics
// ---------------------------------------------------------------------------
export const analyticsApi = {
  overview: () => request<Overview>("/api/analytics/overview"),
  questionsOverTime: (days = 14) =>
    request<{ period: ChartPoint[] }>(`/api/analytics/questions?days=${days}`),
  answeredVsUnanswered: () => request<ChartPoint[]>("/api/analytics/answered-vs-unanswered"),
  similarityDistribution: () => request<ChartPoint[]>("/api/analytics/similarity-distribution"),
  topCategories: () => request<ChartPoint[]>("/api/analytics/top-categories"),
  topFaqs: () => request<TopFAQ[]>("/api/analytics/top-faqs"),
  lowestSimilarity: () => request<LowestSimilarity[]>("/api/analytics/lowest-similarity"),
};

// Re-export commonly used types so pages can import from one module.
export type { Message };
