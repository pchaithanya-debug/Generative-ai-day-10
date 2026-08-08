import { BookOpenText, LifeBuoy, MessagesSquare, ShieldCheck } from "lucide-react";
import { SUGGESTED_QUESTIONS } from "@/utils/constants";
import { categoryColor } from "@/utils/constants";
import { LogoMark } from "@/components/ui/Logo";
import { cn } from "@/utils/format";

interface WelcomeScreenProps {
  onAsk: (question: string) => void;
}

const SUGGESTION_ICONS = [
  <ShieldCheck key="shield" size={20} />,
  <MessagesSquare key="msgs" size={20} />,
  <LifeBuoy key="life" size={20} />,
  <BookOpenText key="book" size={20} />,
];

export function WelcomeScreen({ onAsk }: WelcomeScreenProps) {

  return (
    <div className="flex h-full flex-col items-center justify-center px-6">
      <div className="animate-fade-up flex w-full max-w-2xl flex-col items-center text-center">
        <div className="mb-6 grid place-items-center rounded-3xl bg-gradient-to-br from-brand-500/15 to-violet-500/15 p-6">
          <LogoMark size="xl" />
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl dark:text-white">
          How can I <span className="text-gradient">help</span> you today?
        </h1>
        <p className="mt-3 max-w-lg text-sm text-slate-500 sm:text-base dark:text-slate-400">
          Ask any question — AnswerIQ answers directly using your knowledge base
          when relevant and general AI knowledge otherwise.
        </p>

        <div className="mt-10 grid w-full gap-3 sm:grid-cols-2">
          {SUGGESTED_QUESTIONS.map((item, i) => (
            <button
              key={item.question}
              onClick={() => onAsk(item.question)}
              className={cn(
                "group animate-fade-up flex items-start gap-3 rounded-2xl border border-surface-200 bg-white p-4 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-lg hover:shadow-brand-500/10 dark:border-surface-700 dark:bg-surface-850 dark:hover:border-brand-500/40",
              )}
              style={{ animationDelay: `${0.05 * (i + 1)}s` }}
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-100 text-slate-500 transition group-hover:bg-brand-50 group-hover:text-brand-500 dark:bg-surface-800 dark:text-slate-400 dark:group-hover:bg-brand-500/15 dark:group-hover:text-brand-300">
                {SUGGESTION_ICONS[i]}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium text-slate-800 dark:text-slate-100">
                  {item.question}
                </span>
                <span className="mt-1 flex items-center gap-2">
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                      categoryColor(item.category),
                    )}
                  >
                    {item.category}
                  </span>
                  <span className="text-[11px] text-slate-400">{item.hint}</span>
                </span>
              </span>
            </button>
          ))}
        </div>

        <p className="mt-8 text-xs text-slate-400 dark:text-slate-500">
          AnswerIQ · your AI support assistant
        </p>
      </div>
    </div>
  );
}
