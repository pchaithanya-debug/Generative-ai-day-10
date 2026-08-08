import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Eye, MessageSquarePlus, RotateCcw, Trash2 } from "lucide-react";
import { useToast } from "@/contexts/ToastContext";
import { faqsApi } from "@/services/api";
import type { UnansweredQuestion } from "@/types";
import { formatSimilarity, timeAgo } from "@/utils/format";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";

const STATUS_TONE = {
  open: "warning" as const,
  answered: "success" as const,
  dismissed: "default" as const,
};

export function UnansweredPage() {
  const { toast } = useToast();
  const [items, setItems] = useState<UnansweredQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>("open");
  const [selected, setSelected] = useState<UnansweredQuestion | null>(null);
  const [answer, setAnswer] = useState("");
  const [category, setCategory] = useState("General");
  const [tags, setTags] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const all = await faqsApi.unanswered();
      const filtered = filter === "all" ? all : all.filter((i) => i.status === filter);
      setItems(filtered);
    } catch {
      toast("Could not load unanswered questions.", "error");
    } finally {
      setLoading(false);
    }
  }, [filter, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const openConvert = (item: UnansweredQuestion) => {
    setSelected(item);
    setAnswer("");
    setCategory("General");
    setTags("");
  };

  const convertToFaq = async () => {
    if (!selected) return;
    if (!answer.trim()) {
      toast("Please write an answer for the FAQ.", "error");
      return;
    }
    setSaving(true);
    try {
      await faqsApi.updateUnanswered(selected.id, {
        status: "answered",
        answer: answer.trim(),
        category: category.trim() || "General",
        tags: tags.trim(),
      });
      toast("Added to the knowledge base. Index rebuilt.", "success");
      setSelected(null);
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not convert the question.", "error");
    } finally {
      setSaving(false);
    }
  };

  const setStatus = async (item: UnansweredQuestion, status: string) => {
    try {
      await faqsApi.updateUnanswered(item.id, { status });
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not update the status.", "error");
    }
  };

  return (
    <div className="mx-auto flex h-full max-w-5xl flex-col px-4 py-6 sm:px-6">
      <div className="animate-fade-up mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Unanswered Questions
        </h1>
        <p className="mt-1 max-w-xl text-sm text-slate-500 dark:text-slate-400">
          Questions the retriever could not match above the similarity threshold. Review them
          and convert the valuable ones into knowledge-base FAQs.
        </p>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {(["open", "answered", "dismissed", "all"] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
              filter === f
                ? "bg-brand-500 text-white shadow-sm shadow-brand-500/30"
                : "bg-surface-100 text-slate-600 hover:bg-surface-200 dark:bg-surface-800 dark:text-slate-300"
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pb-4">
        {loading ? (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-20 animate-pulse rounded-2xl bg-surface-100 dark:bg-surface-800" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<MessageSquarePlus size={28} />}
            title="Nothing here"
            description="No questions match this filter. Unanswered questions appear here automatically when the retriever falls below the similarity threshold."
          />
        ) : (
          <div className="space-y-3">
            {items.map((item) => (
              <div
                key={item.id}
                className="animate-fade-up rounded-2xl border border-surface-200 bg-white p-4 dark:border-surface-700 dark:bg-surface-850"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={STATUS_TONE[item.status]}>{item.status}</Badge>
                      {item.best_similarity !== null && (
                        <span className="rounded-full bg-amber-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                          Best match: {formatSimilarity(item.best_similarity)}
                        </span>
                      )}
                      <span className="text-[11px] text-slate-400">{timeAgo(item.created_at)}</span>
                    </div>
                    <p className="mt-2 text-sm font-medium text-slate-900 dark:text-white">{item.question}</p>
                    {item.status === "answered" && item.resolved_faq_id && (
                      <p className="mt-1 text-xs text-emerald-600 dark:text-emerald-400">
                        Converted to FAQ #{item.resolved_faq_id}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 gap-1">
                    {item.status === "open" && (
                      <>
                        <Button size="sm" variant="secondary" onClick={() => openConvert(item)}>
                          <MessageSquarePlus size={14} /> Add answer
                        </Button>
                        <button
                          onClick={() => void setStatus(item, "dismissed")}
                          className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-surface-800"
                          title="Dismiss"
                          aria-label="Dismiss question"
                        >
                          <Trash2 size={15} />
                        </button>
                      </>
                    )}
                    {item.status === "dismissed" && (
                      <button
                        onClick={() => void setStatus(item, "open")}
                        className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-brand-500 dark:hover:bg-surface-800"
                        title="Reopen"
                        aria-label="Reopen question"
                      >
                        <RotateCcw size={15} />
                      </button>
                    )}
                    {item.status === "answered" && (
                      <button
                        onClick={() => openConvert(item)}
                        className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-brand-500 dark:hover:bg-surface-800"
                        title="View"
                        aria-label="View question"
                      >
                        <Eye size={15} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal
        open={selected !== null}
        onClose={() => setSelected(null)}
        title="Convert to FAQ"
        description="Add an answer and this question becomes part of the knowledge base."
        maxWidth="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setSelected(null)}>
              Cancel
            </Button>
            <Button loading={saving} onClick={convertToFaq}>
              <CheckCircle2 size={15} /> Save to knowledge base
            </Button>
          </>
        }
      >
        {selected && (
          <div className="space-y-4">
            <div className="rounded-xl bg-surface-100 p-3.5 dark:bg-surface-800">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Question</p>
              <p className="mt-1 text-sm font-medium text-slate-800 dark:text-slate-100">{selected.question}</p>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Answer
              </label>
              <Textarea
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                placeholder="Write the definitive answer…"
                rows={4}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Category
                </label>
                <Input value={category} onChange={(e) => setCategory(e.target.value)} />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Tags
                </label>
                <Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="comma, separated" />
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
