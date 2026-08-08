import { cn } from "@/utils/format";

const SIZES = {
  sm: "size-8",
  md: "size-10",
  lg: "size-16",
  xl: "size-24",
} as const;

interface LogoProps {
  size?: keyof typeof SIZES;
  withWordmark?: boolean;
  className?: string;
}

export function LogoMark({ size = "md", className }: { size?: keyof typeof SIZES; className?: string }) {
  return (
    <div
      className={cn(
        "grid place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-violet-500 shadow-lg shadow-brand-500/25",
        SIZES[size],
        className,
      )}
    >
      <svg viewBox="0 0 24 24" className="size-[55%]" fill="none" aria-hidden="true">
        <path
          d="M12 2 L14.4 9.6 L22 12 L14.4 14.4 L12 22 L9.6 14.4 L2 12 L9.6 9.6 Z"
          fill="#fff"
        />
      </svg>
    </div>
  );
}

export function Logo({ size = "md", withWordmark = true, className }: LogoProps) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <LogoMark size={size} />
      {withWordmark && (
        <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
          Answer<span className="text-gradient">IQ</span>
        </span>
      )}
    </div>
  );
}
