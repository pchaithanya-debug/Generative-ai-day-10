import { cn } from "@/utils/format";

interface TypingIndicatorProps {
  label?: string;
  className?: string;
}

export function TypingIndicator({ label = "AnswerIQ is thinking", className }: TypingIndicatorProps) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <span className="flex items-center gap-1">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="size-1.5 animate-typing rounded-full bg-brand-500"
            style={{ animationDelay: `${i * 0.18}s` }}
          />
        ))}
      </span>
      <span className="text-xs font-medium text-slate-400 dark:text-slate-500">{label}</span>
    </div>
  );
}

export function ProgressBar({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cn("h-1.5 w-40 overflow-hidden rounded-full bg-slate-200 dark:bg-surface-800", className)}>
      <div
        className="h-full rounded-full bg-gradient-to-r from-brand-500 to-violet-500 transition-all duration-300"
        style={{ width: `${Math.min(100, Math.max(4, value))}%` }}
      />
    </div>
  );
}
