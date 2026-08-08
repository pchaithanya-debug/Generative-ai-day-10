import { cn, initials } from "@/utils/format";

interface AvatarProps {
  name: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZES = {
  sm: "size-7 text-[10px]",
  md: "size-9 text-xs",
  lg: "size-12 text-sm",
};

export function Avatar({ name, size = "md", className }: AvatarProps) {
  return (
    <div
      className={cn(
        "grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-brand-500/80 to-violet-500/80 font-semibold text-white ring-2 ring-white/60 dark:ring-white/10",
        SIZES[size],
        className,
      )}
    >
      {initials(name)}
    </div>
  );
}
