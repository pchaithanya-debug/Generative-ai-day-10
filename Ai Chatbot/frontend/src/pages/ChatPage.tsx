import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useOutletContext, useParams } from "react-router-dom";
import { Menu, Search } from "lucide-react";
import { useToast } from "@/contexts/ToastContext";
import { conversationsApi, streamChat } from "@/services/api";
import type { Message } from "@/types";
import { cn } from "@/utils/format";
import { Composer } from "@/components/chat/Composer";
import { MessageBubble } from "@/components/chat/MessageBubble";
import { WelcomeScreen } from "@/components/chat/WelcomeScreen";

interface ChatPageProps {}

export function ChatPage(_: ChatPageProps) {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();
  const outlet = useOutletContext<{ openSidebar: () => void; openSearch: () => void }>();
  const onOpenSidebar = outlet?.openSidebar ?? (() => undefined);
  const onOpenSearch = outlet?.openSearch ?? (() => undefined);

  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [streamText, setStreamText] = useState("");
  const [title, setTitle] = useState("New chat");
  const scrollRef = useRef<HTMLDivElement>(null);
  const requestSeq = useRef(0);
  const lastConvId = useRef<number | null>(null);
  const streamNav = useRef<number | null>(null);
  const streamCleanupRef = useRef<(() => void) | null>(null);

  const conversationId = useMemo(() => (id ? Number(id) : null), [id]);

  // Load conversation when the URL id changes.
  useEffect(() => {
    if (!conversationId) {
      setMessages([]);
      setTitle("New chat");
      return;
    }
    if (streamNav.current === conversationId) {
      // This id change is our own stream's navigation (first message of a new
      // chat) — the streaming request must keep running.
      streamNav.current = null;
    } else {
      // Manual switch to a different conversation — invalidate any in-flight
      // stream so stale chunks/done-handlers cannot clobber the new view.
      requestSeq.current += 1;
      streamCleanupRef.current?.();
      streamCleanupRef.current = null;
      setStreaming(false);
      setStreamText("");
    }
    let cancelled = false;
    setLoading(true);
    conversationsApi
      .get(conversationId)
      .then((conv) => {
        if (cancelled) return;
        setMessages(conv.messages);
        setTitle(conv.title);
      })
      .catch(() => {
        if (!cancelled) {
          toast("Could not load this conversation.", "error");
          navigate("/chat");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [conversationId, navigate, toast]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, streaming, streamText]);

  const stopStreaming = useCallback(() => {
    setStreaming(false);
    setStreamText("");
  }, []);

  const sendMessage = useCallback(
    (text: string, targetId: number | null, mode: "send" | "regenerate" = "send") => {
      if (streaming) return;
      const seq = ++requestSeq.current;

      if (mode === "send") {
        setMessages((prev) => [
          ...prev,
          {
            id: Date.now(),
            conversation_id: targetId ?? 0,
            role: "user",
            content: text,
            matched_faq_id: null,
            matched_faq_question: null,
            similarity: null,
            used_gemini: false,
            is_fallback: false,
            created_at: new Date().toISOString(),
          },
        ]);
      }

      setStreaming(true);
      setStreamText("");

      const cleanup = streamChat(
        text,
        targetId ?? undefined,
        {
          onMeta: (meta) => {
            if (seq !== requestSeq.current) return;
            const convId = meta.conversation_id;
            if (convId) lastConvId.current = convId;
            if (convId && targetId !== convId) {
              streamNav.current = convId;
              navigate(`/chat/${convId}`, { replace: true });
            }
          },
          onChunk: (chunk) => {
            if (seq !== requestSeq.current) return;
            setStreamText((prev) => prev + chunk);
          },
          onDone: () => {
            if (seq !== requestSeq.current) return;
            setStreaming(false);
            setStreamText("");
            streamCleanupRef.current = null;
            // Reload the conversation so the persisted bot reply (which the
            // backend stores before streaming starts) appears in the list.
            const convId = lastConvId.current;
            if (convId) {
              conversationsApi
                .get(convId)
                .then((conv) => {
                  if (seq !== requestSeq.current) return;
                  setMessages(conv.messages);
                  setTitle(conv.title);
                })
                .catch(() => undefined);
            }
            window.dispatchEvent(new CustomEvent("answeriq:conversations-changed"));
          },
          onError: (msg) => {
            if (seq !== requestSeq.current) return;
            setStreaming(false);
            setStreamText("");
            streamCleanupRef.current = null;
            toast(msg || "Something went wrong while getting an answer.", "error");
          },
        },
      );

      streamCleanupRef.current = cleanup;

      // Safety timeout: never let the UI hang forever.
      const timeout = window.setTimeout(() => {
        setStreaming(false);
        setStreamText("");
        toast("The response took too long. Please try again.", "info");
      }, 120000);
      const guard = () => {
        window.clearTimeout(timeout);
      };
      return () => {
        cleanup();
        guard();
      };
    },
    [streaming, navigate, toast],
  );

  const handleSend = useCallback(
    (text: string) => {
      // Determine the target conversation (current or create-new flow).
      let target = conversationId;
      if (messages.length > 0 && target === null) target = messages[0]?.conversation_id ?? null;
      sendMessage(text, target);
    },
    [conversationId, messages, sendMessage],
  );

  const handleRegenerate = useCallback(() => {
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (!lastUser) return;
    const convId = lastUser.conversation_id || conversationId;
    // Drop the previous assistant reply, if present.
    setMessages((prev) => {
      const idx = prev.findIndex((m) => m.role === "bot");
      return idx >= 0 ? prev.slice(0, idx) : prev;
    });
    sendMessage(lastUser.content, convId, "regenerate");
  }, [messages, conversationId, sendMessage]);

  const hasMessages = messages.length > 0 || streaming || streamText.length > 0;

  return (
    <div className="flex h-full flex-col">
      {/* Top bar */}
      <header className="flex items-center gap-3 border-b border-surface-200 bg-white/80 px-4 py-3 backdrop-blur-sm dark:border-surface-800 dark:bg-surface-900/70">
        <button
          onClick={onOpenSidebar}
          className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 dark:hover:bg-surface-800 lg:hidden"
          aria-label="Open sidebar"
        >
          <Menu size={20} />
        </button>
        <div className="min-w-0 flex-1">
          {hasMessages ? (
            <h1 className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{title}</h1>
          ) : (
            <h1 className="text-sm font-semibold text-slate-500 dark:text-slate-400">New chat</h1>
          )}
        </div>
        <button
          onClick={onOpenSearch}
          className="hidden items-center gap-2 rounded-lg border border-surface-200 px-2.5 py-1.5 text-xs text-slate-500 transition hover:bg-slate-50 sm:flex dark:border-surface-700 dark:text-slate-400 dark:hover:bg-surface-800"
          aria-label="Global search"
        >
          <Search size={14} />
          Search
          <kbd className="rounded border border-surface-300 px-1 text-[10px] dark:border-surface-600">⌘K</kbd>
        </button>
      </header>

      {/* Messages / welcome */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex h-full items-center justify-center">
            <div className="space-y-3">
              {[0, 1].map((i) => (
                <div
                  key={i}
                  className={cn(
                    "h-20 w-72 animate-pulse rounded-2xl bg-surface-100 dark:bg-surface-800",
                    i === 1 && "ml-auto",
                  )}
                />
              ))}
            </div>
          </div>
        ) : !hasMessages ? (
          <WelcomeScreen onAsk={handleSend} />
        ) : (
          <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6 sm:px-6">
            {messages.map((msg) => (
              <MessageBubble
                key={msg.id}
                message={msg}
                onEdit={(edited) => {
                  // Edit re-sends the edited question as a new message.
                  handleSend(edited);
                }}
                onRegenerate={handleRegenerate}
              />
            ))}

            {streaming && streamText.length > 0 && (
              <MessageBubble
                message={{
                  id: -1,
                  conversation_id: conversationId ?? 0,
                  role: "bot",
                  content: streamText,
                  matched_faq_id: null,
                  matched_faq_question: null,
                  similarity: null,
                  used_gemini: false,
                  is_fallback: false,
                  created_at: new Date().toISOString(),
                }}
                streaming
              />
            )}

            {streaming && streamText.length === 0 && (
              <div className="flex animate-fade-up items-center gap-3 pl-1">
                <div className="flex gap-1">
                  {[0, 1, 2].map((i) => (
                    <span
                      key={i}
                      className="size-1.5 animate-typing rounded-full bg-brand-500"
                      style={{ animationDelay: `${i * 0.18}s` }}
                    />
                  ))}
                </div>
                <span className="text-xs font-medium text-slate-400 dark:text-slate-500">
                  AnswerIQ is thinking…
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Composer */}
      <Composer onSend={handleSend} disabled={loading} streaming={streaming} onStop={stopStreaming} />
    </div>
  );
}
