import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { BookOpenText, MessageSquareText, Search, TrendingUp } from "lucide-react";
import { conversationsApi, faqsApi } from "@/services/api";
import type { Conversation, FAQ } from "@/types";
import { cn, timeAgo } from "@/utils/format";

interface SearchDialogProps {
  open: boolean;
  onClose: () => void;
}

export function SearchDialog({ open, onClose }: SearchDialogProps) {
  const [query, setQuery] = useState("");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [faqs, setFaqs] = useState<FAQ[]>([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (open) {
      setQuery("");
      inputRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Debounced global search across conversations + FAQs.
  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (!q) {
      setConversations([]);
      setFaqs([]);
      return;
    }
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const [convList, faqList] = await Promise.all([
          conversationsApi.list(),
          faqsApi.list({ q }),
        ]);
        setConversations(convList.filter((c) => c.title.toLowerCase().includes(q.toLowerCase())));
        setFaqs(faqList);
      } catch {
        /* ignore */
      } finally {
        setLoading(false);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [query, open]);

  const hasQuery = query.trim().length > 0;
  const isEmpty = hasQuery && !loading && conversations.length === 0 && faqs.length === 0;

  const sections = useMemo(
    () => [
      {
        key: "conversations",
        label: "Conversations",
        icon: <MessageSquareText size={15} />,
        items: conversations.map((c) => ({
          id: `c-${c.id}`,
          title: c.title,
          sub: `${timeAgo(c.updated_at)} · ${c.message_count} messages`,
          onClick: () => {
            navigate(`/chat/${c.id}`);
            onClose();
          },
        })),
      },
      {
        key: "faqs",
        label: "Knowledge base",
        icon: <BookOpenText size={15} />,
        items: faqs.map((f) => ({
          id: `f-${f.id}`,
          title: f.question,
          sub: `${f.category}`,
          onClick: () => {
            navigate("/knowledge-base");
            onClose();
          },
        })),
      },
    ],
    [conversations, faqs, navigate, onClose],
  );

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[12vh]">
      <div className="animate-fade-in absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <div className="animate-scale-in relative w-full max-w-xl overflow-hidden rounded-2xl border border-surface-200 bg-white shadow-2xl dark:border-surface-700 dark:bg-surface-850">
        <div className="flex items-center gap-3 border-b border-surface-200 px-4 dark:border-surface-800">
          <Search size={18} className="text-slate-400" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search conversations and the knowledge base…"
            className="h-14 flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
          />
          <kbd className="rounded-md border border-surface-300 px-1.5 py-0.5 text-[10px] font-medium text-slate-400 dark:border-surface-700">
            ESC
          </kbd>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2">
          {loading && (
            <div className="space-y-2 p-2">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded-xl bg-surface-100 dark:bg-surface-800" />
              ))}
            </div>
          )}

          {isEmpty && (
            <div className="flex flex-col items-center gap-2 py-10 text-center">
              <Search size={28} className="text-slate-300 dark:text-slate-600" />
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">No results found</p>
              <p className="text-xs text-slate-400">Try different keywords.</p>
            </div>
          )}

          {!hasQuery && (
            <div className="flex items-center gap-2 px-3 py-2.5 text-xs text-slate-400 dark:text-slate-500">
              <TrendingUp size={14} />
              Search across your conversations and knowledge base
            </div>
          )}

          {sections.map(
            (section) =>
              section.items.length > 0 && (
                <div key={section.key} className="mb-1">
                  <p className="flex items-center gap-1.5 px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    {section.icon}
                    {section.label}
                  </p>
                  {section.items.map((item) => (
                    <button
                      key={item.id}
                      onClick={item.onClick}
                      className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-surface-100 dark:hover:bg-surface-800"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-slate-800 dark:text-slate-100">
                          {item.title}
                        </span>
                        <span className="block text-xs text-slate-400">{item.sub}</span>
                      </span>
                      <span className={cn("shrink-0 text-xs text-slate-400")}>↵</span>
                    </button>
                  ))}
                </div>
              ),
          )}
        </div>
      </div>
    </div>
  );
}
