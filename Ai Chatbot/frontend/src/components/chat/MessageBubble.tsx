import { useEffect, useRef, useState } from "react";
import { Check, Copy, Sparkles, Pencil, RefreshCw, FileQuestion } from "lucide-react";
import { useSettings } from "@/contexts/SettingsContext";
import type { Message } from "@/types";
import { cn, copyText, formatSimilarity, formatTime } from "@/utils/format";
import { renderInlineMarkdown } from "@/utils/markdown";
import { LogoMark } from "@/components/ui/Logo";

interface MessageBubbleProps {
  message: Message;
  streaming?: boolean;
  onEdit?: (content: string) => void;
  onRegenerate?: () => void;
}

export function MessageBubble({ message, streaming, onEdit, onRegenerate }: MessageBubbleProps) {
  const isUser = message.role === "user";
  const { settings } = useSettings();
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const editRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (editing) {
      setDraft(message.content);
      editRef.current?.focus();
    }
  }, [editing, message.content]);

  const showMeta =
    !isUser &&
    !message.is_fallback &&
    message.matched_faq_question &&
    (settings.showSimilarity || settings.showSource);

  const handleCopy = async () => {
    const ok = await copyText(message.content);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  const handleEditSubmit = () => {
    const text = draft.trim();
    if (text && onEdit) onEdit(text);
    setEditing(false);
  };

  if (isUser) {
    return (
      <div className="group flex animate-fade-up justify-end gap-3">
        <div className="max-w-[85%] sm:max-w-[70%]">
          {editing ? (
            <div className="rounded-2xl rounded-tr-md border border-brand-300 bg-white p-3 shadow-sm dark:border-brand-500/40 dark:bg-surface-850">
              <textarea
                ref={editRef}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) handleEditSubmit();
                  if (e.key === "Escape") setEditing(false);
                }}
                className="w-full resize-none bg-transparent text-sm text-slate-900 focus:outline-none dark:text-slate-100"
                rows={Math.max(2, Math.min(8, draft.split("\n").length))}
              />
              <div className="mt-2 flex justify-end gap-2">
                <button
                  onClick={() => setEditing(false)}
                  className="rounded-lg px-2.5 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 dark:hover:bg-surface-800"
                >
                  Cancel
                </button>
                <button
                  onClick={handleEditSubmit}
                  className="rounded-lg bg-brand-500 px-2.5 py-1 text-xs font-semibold text-white hover:bg-brand-600"
                >
                  Save
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl rounded-tr-md bg-gradient-to-br from-brand-500 to-violet-600 px-4 py-3 text-sm leading-relaxed text-white shadow-md shadow-brand-500/20">
              {message.content}
            </div>
          )}
          <div className="mt-1 flex items-center justify-between px-1">
            <span className="text-[11px] text-slate-400">{formatTime(message.created_at)}</span>
            {!editing && onEdit && (
              <button
                onClick={() => setEditing(true)}
                className="hidden items-center gap-1 text-[11px] text-slate-400 transition hover:text-slate-600 group-hover:flex dark:hover:text-slate-200"
              >
                <Pencil size={11} /> Edit
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="group flex animate-fade-up gap-3">
      <div className="mt-0.5 shrink-0">
        <LogoMark size="sm" />
      </div>
      <div className="min-w-0 max-w-[85%] flex-1 sm:max-w-[75%]">
        <div className="rounded-2xl rounded-tl-md border border-surface-200 bg-white px-4 py-3 shadow-sm dark:border-surface-700 dark:bg-surface-850">
          <div className="prose-ai text-sm text-slate-800 dark:text-slate-200">
            {renderInlineMarkdown(message.content)}
          </div>

          {streaming && (
            <div className="mt-2 flex items-center gap-2 text-xs text-slate-400">
              <span className="flex gap-1">
                {[0, 1, 2].map((i) => (
                  <span
                    key={i}
                    className="size-1 animate-typing rounded-full bg-brand-500"
                    style={{ animationDelay: `${i * 0.18}s` }}
                  />
                ))}
              </span>
              AnswerIQ is thinking…
            </div>
          )}

          {/* Retrieval metadata card */}
          {showMeta && (
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl border border-brand-100 bg-brand-50/60 px-3 py-2.5 text-xs dark:border-brand-500/20 dark:bg-brand-500/10">
              {settings.showSource && (
                <span className="inline-flex items-center gap-1.5 font-medium text-brand-700 dark:text-brand-300">
                  <FileQuestion size={13} />
                  Matched: {message.matched_faq_question}
                </span>
              )}
              {settings.showSimilarity && message.similarity !== null && (
                <span
                  className={cn(
                    "inline-flex items-center gap-1 font-semibold",
                    message.similarity >= 0.6
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-amber-600 dark:text-amber-400",
                  )}
                >
                  Similarity: {formatSimilarity(message.similarity)}
                </span>
              )}
              {message.used_gemini && (
                <span className="inline-flex items-center gap-1 font-medium text-violet-600 dark:text-violet-300">
                  <Sparkles size={13} />
                  Gemini
                </span>
              )}
            </div>
          )}

          {message.is_fallback && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="rounded-full bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                No reliable match
              </span>
            </div>
          )}

          <div className="mt-2 flex items-center justify-between">
            <span className="text-[11px] text-slate-400">{formatTime(message.created_at)}</span>
            <div className="flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
              <button
                onClick={handleCopy}
                className="rounded-md p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-surface-800 dark:hover:text-slate-200"
                title="Copy answer"
                aria-label="Copy answer"
              >
                {copied ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
              </button>
              {onRegenerate && !message.is_fallback && (
                <button
                  onClick={onRegenerate}
                  className="rounded-md p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-surface-800 dark:hover:text-slate-200"
                  title="Regenerate answer"
                  aria-label="Regenerate answer"
                >
                  <RefreshCw size={14} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
