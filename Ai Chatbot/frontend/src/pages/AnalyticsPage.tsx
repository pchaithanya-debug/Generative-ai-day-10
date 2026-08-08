import { useCallback, useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  BarChart3,
  BookOpenText,
  CheckCircle2,
  MessagesSquare,
  Target,
  TrendingUp,
  Users,
  XCircle,
} from "lucide-react";
import { useToast } from "@/contexts/ToastContext";
import { analyticsApi } from "@/services/api";
import type { ChartPoint, LowestSimilarity, Overview, TopFAQ } from "@/types";
import { formatSimilarity, timeAgo } from "@/utils/format";
import { EmptyState } from "@/components/ui/EmptyState";

const PIE_COLORS = ["#10b981", "#f43f5e"];
const CAT_COLORS = ["#6366f1", "#8b5cf6", "#ec4899", "#f59e0b", "#10b981", "#06b6d4", "#f43f5e", "#84cc16"];

interface TooltipPayload {
  payload?: Array<{ name?: string; value?: number | string }>;
}

function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: TooltipPayload["payload"]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-surface-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-surface-700 dark:bg-surface-850">
      {label && <p className="mb-0.5 font-semibold text-slate-700 dark:text-slate-200">{label}</p>}
      {payload.map((p, i) => (
        <p key={i} className="text-slate-500 dark:text-slate-400">
          {p.name ?? "value"}: <span className="font-semibold text-slate-800 dark:text-slate-100">{p.value}</span>
        </p>
      ))}
    </div>
  );
}

export function AnalyticsPage() {
  const { toast } = useToast();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [overTime, setOverTime] = useState<ChartPoint[]>([]);
  const [answered, setAnswered] = useState<ChartPoint[]>([]);
  const [simDist, setSimDist] = useState<ChartPoint[]>([]);
  const [categories, setCategories] = useState<ChartPoint[]>([]);
  const [topFaqs, setTopFaqs] = useState<TopFAQ[]>([]);
  const [lowest, setLowest] = useState<LowestSimilarity[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, ot, av, sd, cat, tf, low] = await Promise.all([
        analyticsApi.overview(),
        analyticsApi.questionsOverTime(),
        analyticsApi.answeredVsUnanswered(),
        analyticsApi.similarityDistribution(),
        analyticsApi.topCategories(),
        analyticsApi.topFaqs(),
        analyticsApi.lowestSimilarity(),
      ]);
      setOverview(ov);
      setOverTime(ot.period);
      setAnswered(av);
      setSimDist(sd);
      setCategories(cat);
      setTopFaqs(tf);
      setLowest(low);
    } catch {
      toast("Could not load analytics.", "error");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading || !overview) {
    return (
      <div className="grid gap-4 p-6 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-28 animate-pulse rounded-2xl bg-surface-100 dark:bg-surface-800" />
        ))}
      </div>
    );
  }

  const stats = [
    {
      label: "Total questions",
      value: overview.total_questions.toLocaleString(),
      icon: <MessagesSquare size={18} />,
      tone: "text-brand-500 bg-brand-50 dark:bg-brand-500/15 dark:text-brand-300",
    },
    {
      label: "Answer rate",
      value: `${(overview.answer_rate * 100).toFixed(0)}%`,
      icon: <CheckCircle2 size={18} />,
      tone: "text-emerald-500 bg-emerald-50 dark:bg-emerald-500/15 dark:text-emerald-300",
    },
    {
      label: "Avg similarity",
      value: formatSimilarity(overview.avg_similarity),
      icon: <Target size={18} />,
      tone: "text-violet-500 bg-violet-50 dark:bg-violet-500/15 dark:text-violet-300",
    },
    {
      label: "Knowledge base",
      value: overview.faq_count.toLocaleString(),
      icon: <BookOpenText size={18} />,
      tone: "text-amber-500 bg-amber-50 dark:bg-amber-500/15 dark:text-amber-300",
    },
  ];

  return (
    <div className="mx-auto h-full max-w-6xl overflow-y-auto px-4 py-6 sm:px-6">
      <div className="animate-fade-up mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Analytics</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Retrieval performance and knowledge-base insights.
        </p>
      </div>

      {/* Stat cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s, i) => (
          <div
            key={s.label}
            className="animate-fade-up rounded-2xl border border-surface-200 bg-white p-5 dark:border-surface-700 dark:bg-surface-850"
            style={{ animationDelay: `${i * 0.05}s` }}
          >
            <div className="flex items-center justify-between">
              <span className={`grid size-10 place-items-center rounded-xl ${s.tone}`}>{s.icon}</span>
              <TrendingUp size={16} className="text-slate-300 dark:text-slate-600" />
            </div>
            <p className="mt-4 text-2xl font-bold text-slate-900 dark:text-white">{s.value}</p>
            <p className="mt-0.5 text-xs text-slate-400">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Charts row 1 */}
      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <ChartCard title="Questions over time" subtitle="Last 14 days" className="lg:col-span-2">
          <ResponsiveContainer width="100%" height={240}>
            <AreaChart data={overTime} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
              <defs>
                <linearGradient id="gTime" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#6366f1" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="#6366f1" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#94a3b8" }} tickLine={false} axisLine={false} />
              <YAxis tick={{ fontSize: 10, fill: "#94a3b8" }} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip content={<ChartTooltip />} />
              <Area type="monotone" dataKey="value" name="Questions" stroke="#6366f1" strokeWidth={2} fill="url(#gTime)" />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Answered vs unanswered" subtitle="From retrieved bot replies">
          <ResponsiveContainer width="100%" height={240}>
            <PieChart>
              <Pie
                data={answered}
                dataKey="value"
                nameKey="label"
                innerRadius={55}
                outerRadius={85}
                paddingAngle={3}
              >
                {answered.map((entry, i) => (
                  <Cell key={entry.label} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip content={<ChartTooltip />} />
            </PieChart>
          </ResponsiveContainer>
          <div className="flex justify-center gap-5 text-xs">
            {answered.map((a) => (
              <span key={a.label} className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                <span
                  className="size-2.5 rounded-full"
                  style={{ background: PIE_COLORS[answered.indexOf(a)] }}
                />
                {a.label} ({a.value})
              </span>
            ))}
          </div>
        </ChartCard>
      </div>

      {/* Charts row 2 */}
      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <ChartCard title="Similarity distribution" subtitle="Cosine similarity of bot replies">
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={simDist} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 9, fill: "#94a3b8" }} tickLine={false} axisLine={false} />
              <YAxis tick={{ fontSize: 10, fill: "#94a3b8" }} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip content={<ChartTooltip />} />
              <Bar dataKey="value" name="Replies" radius={[6, 6, 0, 0]}>
                {simDist.map((_, i) => (
                  <Cell key={i} fill={CAT_COLORS[i % CAT_COLORS.length]} fillOpacity={0.85} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Top categories" subtitle="FAQ distribution">
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={categories} layout="vertical" margin={{ top: 4, right: 12, left: 8, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" horizontal={false} />
              <XAxis type="number" tick={{ fontSize: 10, fill: "#94a3b8" }} tickLine={false} axisLine={false} allowDecimals={false} />
              <YAxis
                type="category"
                dataKey="label"
                tick={{ fontSize: 10, fill: "#94a3b8" }}
                tickLine={false}
                axisLine={false}
                width={80}
              />
              <Tooltip content={<ChartTooltip />} />
              <Bar dataKey="value" name="FAQs" radius={[0, 6, 6, 0]}>
                {categories.map((_, i) => (
                  <Cell key={i} fill={CAT_COLORS[i % CAT_COLORS.length]} fillOpacity={0.85} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Top asked FAQs" subtitle="Most retrieved documents">
          <div className="space-y-2">
            {topFaqs.slice(0, 6).map((f, i) => (
              <div key={f.id} className="flex items-center gap-3">
                <span className="w-5 text-right text-xs font-bold text-slate-400">#{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-slate-700 dark:text-slate-200">{f.question}</p>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-100 dark:bg-surface-800">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-brand-500 to-violet-500"
                      style={{ width: `${(f.count / Math.max(topFaqs[0]?.count, 1)) * 100}%` }}
                    />
                  </div>
                </div>
                <span className="text-xs font-semibold text-slate-500">{f.count}</span>
              </div>
            ))}
          </div>
        </ChartCard>
      </div>

      {/* Lowest similarity */}
      <div className="mt-6">
        <ChartCard title="Lowest confidence answers" subtitle="Retrieved at or near the threshold">
          {lowest.length === 0 ? (
            <EmptyState icon={<Activity size={26} />} title="No data yet" className="py-8" />
          ) : (
            <div className="space-y-2">
              {lowest.map((l) => (
                <div key={`${l.question}-${l.answered_at}`} className="flex items-center justify-between gap-4 rounded-xl bg-surface-50 px-3 py-2 dark:bg-surface-900">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-700 dark:text-slate-200">{l.question}</p>
                    <p className="text-[11px] text-slate-400">{timeAgo(l.answered_at)}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-amber-500/12 px-2.5 py-0.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
                    {formatSimilarity(l.similarity)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </ChartCard>
      </div>

      <div className="mt-6 grid gap-3 text-center sm:grid-cols-3">
        <MiniStat label="Conversations" value={overview.conversation_count} icon={<MessagesSquare size={14} />} />
        <MiniStat label="Unanswered (fallback)" value={overview.unanswered_questions} icon={<XCircle size={14} />} />
        <MiniStat label="Users" value={overview.user_count} icon={<Users size={14} />} />
      </div>
    </div>
  );
}

function ChartCard({
  title,
  subtitle,
  children,
  className,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`animate-fade-up rounded-2xl border border-surface-200 bg-white p-5 dark:border-surface-700 dark:bg-surface-850 ${className ?? ""}`}>
      <div className="mb-4">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <BarChart3 size={15} className="text-brand-500" />
          {title}
        </h3>
        {subtitle && <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}

function MiniStat({ label, value, icon }: { label: string; value: number; icon: React.ReactNode }) {
  return (
    <div className="flex items-center justify-center gap-2 rounded-2xl border border-surface-200 bg-white py-3 text-sm dark:border-surface-700 dark:bg-surface-850">
      <span className="text-slate-400">{icon}</span>
      <span className="font-bold text-slate-900 dark:text-white">{value.toLocaleString()}</span>
      <span className="text-xs text-slate-400">{label}</span>
    </div>
  );
}
