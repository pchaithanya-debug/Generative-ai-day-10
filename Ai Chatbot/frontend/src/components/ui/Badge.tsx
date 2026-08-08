import { cn } from "@/utils/format";

type BadgeTone = "default" | "success" | "warning" | "danger" | "info";

const TONES: Record<BadgeTone, string> = {
  default: "bg-slate-500/10 text-slate-600 dark:text-slate-300",
  success: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-300",
  warning: "bg-amber-500/12 text-amber-600 dark:text-amber-300",
  danger: "bg-rose-500/12 text-rose-600 dark:text-rose-300",
  info: "bg-sky-500/12 text-sky-600 dark:text-sky-300",
};

interface BadgeProps {
  children: React.ReactNode;
  tone?: BadgeTone;
  className?: string;
}

export function Badge({ children, tone = "default", className }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium",
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
