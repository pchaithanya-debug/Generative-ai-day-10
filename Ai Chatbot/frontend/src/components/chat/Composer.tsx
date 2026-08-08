import { useRef, useState } from "react";
import { ArrowUp, Square } from "lucide-react";
import { useSettings } from "@/contexts/SettingsContext";
import { cn } from "@/utils/format";

interface ComposerProps {
  onSend: (message: string) => void;
  disabled?: boolean;
  streaming?: boolean;
  onStop: () => void;
}

export function Composer({ onSend, disabled, streaming, onStop }: ComposerProps) {
  const { settings } = useSettings();
  const [value, setValue] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const canSend = value.trim().length > 0 && !disabled && !streaming;

  const submit = () => {
    const text = value.trim();
    if (!text || !canSend) return;
    onSend(text);
    setValue("");
    if (textareaRef.current) textareaRef.current.style.height = "auto";
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && settings.enterToSend) {
      e.preventDefault();
      submit();
    }
  };

  const autoResize = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  };

  return (
    <div className="px-4 pb-4 pt-2 sm:px-6">
      <div className="mx-auto max-w-3xl">
        <div className="relative flex items-end gap-2 rounded-2xl border border-surface-300 bg-white p-2 shadow-lg shadow-black/5 transition focus-within:border-brand-400 focus-within:ring-2 focus-within:ring-brand-500/20 dark:border-surface-700 dark:bg-surface-850">
          <textarea
            ref={textareaRef}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              autoResize();
            }}
            onKeyDown={handleKeyDown}
            placeholder="Ask anything…"
            rows={1}
            className="max-h-40 min-h-[2.75rem] flex-1 resize-none bg-transparent px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
          />
          {streaming ? (
            <button
              onClick={onStop}
              className="grid size-9 shrink-0 place-items-center rounded-xl bg-slate-200 text-slate-700 transition hover:bg-slate-300 dark:bg-surface-700 dark:text-slate-200"
              aria-label="Stop generating"
              title="Stop generating"
            >
              <Square size={14} fill="currentColor" />
            </button>
          ) : (
            <button
              onClick={submit}
              disabled={!canSend}
              className={cn(
                "grid size-9 shrink-0 place-items-center rounded-xl transition-all",
                canSend
                  ? "bg-gradient-to-br from-brand-500 to-violet-600 text-white shadow-md shadow-brand-500/30 hover:from-brand-600 hover:to-violet-700"
                  : "cursor-not-allowed bg-slate-200 text-slate-400 dark:bg-surface-700 dark:text-slate-500",
              )}
              aria-label="Send message"
            >
              <ArrowUp size={18} />
            </button>
          )}
        </div>
        <p className="mt-2 text-center text-[11px] text-slate-400 dark:text-slate-500">
          AnswerIQ retrieves answers from your knowledge base using TF-IDF + cosine similarity
          {settings.enterToSend ? " · Enter to send, Shift+Enter for a new line" : ""}
        </p>
      </div>
    </div>
  );
}
