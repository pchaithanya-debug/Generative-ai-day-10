export const SUGGESTED_QUESTIONS = [
  {
    question: "How do I reset my password?",
    category: "Account",
    hint: "Password & security",
  },
  {
    question: "What are your working hours?",
    category: "General",
    hint: "Support availability",
  },
  {
    question: "How can I contact support?",
    category: "General",
    hint: "Get in touch",
  },
  {
    question: "What is your refund policy?",
    category: "Refunds",
    hint: "Money-back details",
  },
];

export const CATEGORY_COLORS: Record<string, string> = {
  Account: "bg-sky-500/12 text-sky-600 dark:text-sky-300",
  Billing: "bg-violet-500/12 text-violet-600 dark:text-violet-300",
  "Technical Support": "bg-amber-500/12 text-amber-600 dark:text-amber-300",
  Security: "bg-rose-500/12 text-rose-600 dark:text-rose-300",
  Orders: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-300",
  Refunds: "bg-teal-500/12 text-teal-600 dark:text-teal-300",
  General: "bg-slate-500/12 text-slate-600 dark:text-slate-300",
};

export function categoryColor(category: string): string {
  return CATEGORY_COLORS[category] ?? "bg-slate-500/12 text-slate-600 dark:text-slate-300";
}
