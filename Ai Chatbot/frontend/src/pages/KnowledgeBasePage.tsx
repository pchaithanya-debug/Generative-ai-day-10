import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpenText,
  DatabaseZap,
  Download,
  FileJson,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { faqsApi } from "@/services/api";
import type { FAQ, ImportResult, IndexStatus } from "@/types";
import { categoryColor } from "@/utils/constants";
import { cn, downloadText, timeAgo } from "@/utils/format";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { ProgressBar } from "@/components/ui/Spinner";

interface FaqFormState {
  question: string;
  answer: string;
  category: string;
  tags: string;
}

const EMPTY_FORM: FaqFormState = { question: "", answer: "", category: "General", tags: "" };

export function KnowledgeBasePage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const isAdmin = user?.is_admin ?? false;

  const [faqs, setFaqs] = useState<FAQ[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");

  const [editing, setEditing] = useState<FAQ | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<FaqFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [importing, setImporting] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const [indexStatus, setIndexStatus] = useState<IndexStatus | null>(null);
  const [rebuilding, setRebuilding] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState<FAQ | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadFaqs = useCallback(
    async (q?: string, cat?: string) => {
      setLoading(true);
      try {
        const [list, cats] = await Promise.all([faqsApi.list({ q, category: cat }), faqsApi.categories()]);
        setFaqs(list);
        setCategories(cats);
      } catch {
        toast("Could not load the knowledge base.", "error");
      } finally {
        setLoading(false);
      }
    },
    [toast],
  );

  const loadIndex = useCallback(async () => {
    try {
      setIndexStatus(await faqsApi.indexStatus());
    } catch {
      /* non-fatal */
    }
  }, []);

  useEffect(() => {
    void loadFaqs();
    void loadIndex();
  }, [loadFaqs, loadIndex]);

  // Debounced search.
  useEffect(() => {
    const timer = setTimeout(() => void loadFaqs(query, category), 250);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, category]);

  const filtered = useMemo(() => faqs, [faqs]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEdit = (faq: FAQ) => {
    setEditing(faq);
    setForm({
      question: faq.question,
      answer: faq.answer,
      category: faq.category,
      tags: faq.tags,
    });
    setFormOpen(true);
  };

  const saveFaq = async () => {
    if (!form.question.trim() || !form.answer.trim()) {
      toast("Question and answer are required.", "error");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        question: form.question.trim(),
        answer: form.answer.trim(),
        category: form.category.trim() || "General",
        tags: form.tags.trim(),
      };
      if (editing) {
        await faqsApi.update(editing.id, payload);
        toast("FAQ updated. Index rebuilt.", "success");
      } else {
        await faqsApi.create(payload);
        toast("FAQ created. Index rebuilt.", "success");
      }
      setFormOpen(false);
      await loadFaqs(query, category);
      await loadIndex();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not save the FAQ.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await faqsApi.remove(confirmDelete.id);
      toast("FAQ deleted. Index rebuilt.", "success");
      setConfirmDelete(null);
      await loadFaqs(query, category);
      await loadIndex();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not delete the FAQ.", "error");
    } finally {
      setDeleting(false);
    }
  };

  const handleRebuild = async () => {
    setRebuilding(true);
    try {
      const status = await faqsApi.rebuildIndex();
      setIndexStatus(status);
      toast(`Index rebuilt: ${status.documents_indexed} documents, ${status.vocabulary_size} terms.`, "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not rebuild the index.", "error");
    } finally {
      setRebuilding(false);
    }
  };

  const handleImport = async (file: File) => {
    setImporting(true);
    setImportResult(null);
    try {
      const result = await faqsApi.importFile(file);
      setImportResult(result);
      await loadFaqs(query, category);
      await loadIndex();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Import failed.", "error");
    } finally {
      setImporting(false);
    }
  };

  const handleExport = async () => {
    try {
      const csv = await faqsApi.exportCsv();
      downloadText("answeriq_faqs.csv", csv, "text/csv");
      toast("Knowledge base exported.", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Export failed.", "error");
    }
  };

  return (
    <div className="mx-auto flex h-full max-w-6xl flex-col px-4 py-6 sm:px-6">
      <div className="animate-fade-up mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Knowledge Base
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Manage the FAQ corpus used by the TF-IDF retriever.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isAdmin && (
            <Button variant="outline" onClick={() => setImportOpen(true)}>
              <Upload size={15} /> Import
            </Button>
          )}
          <Button variant="outline" onClick={handleExport}>
            <Download size={15} /> Export
          </Button>
          {isAdmin && (
            <Button onClick={openCreate}>
              <Plus size={15} /> Add FAQ
            </Button>
          )}
        </div>
      </div>

      {/* Index status card */}
      <div className="animate-fade-up mb-5 grid gap-3 sm:grid-cols-3">
        <StatusTile
          label="Documents indexed"
          value={indexStatus?.documents_indexed ?? "—"}
          icon={<BookOpenText size={16} />}
        />
        <StatusTile
          label="Vocabulary size"
          value={indexStatus?.vocabulary_size ?? "—"}
          icon={<DatabaseZap size={16} />}
        />
        <div className="flex flex-col justify-between rounded-2xl border border-surface-200 bg-white p-4 dark:border-surface-700 dark:bg-surface-850">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Last indexed
            </p>
            <span className="text-slate-500 dark:text-slate-300">
              {indexStatus?.last_indexed_at ? timeAgo(new Date(indexStatus.last_indexed_at * 1000).toISOString()) : "—"}
            </span>
          </div>
          {isAdmin ? (
            <Button variant="secondary" size="sm" loading={rebuilding} onClick={handleRebuild} className="mt-2 self-start">
              <RefreshCw size={13} /> Rebuild index
            </Button>
          ) : (
            <p className="mt-2 text-xs text-slate-400">Auto-rebuilt after FAQ changes</p>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search questions and answers…"
            className="pl-9"
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="h-10 rounded-xl border border-surface-300 bg-white px-3 text-sm text-slate-700 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20 dark:border-surface-700 dark:bg-surface-850 dark:text-slate-200"
        >
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {/* FAQ list */}
      <div className="min-h-0 flex-1 overflow-y-auto pb-4">
        {loading ? (
          <div className="space-y-3">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-20 animate-pulse rounded-2xl bg-surface-100 dark:bg-surface-800" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<BookOpenText size={28} />}
            title="No FAQs found"
            description={query ? "Try a different search." : "Add your first FAQ to get started."}
            action={
              isAdmin && !query ? (
                <Button size="sm" onClick={openCreate}>
                  <Plus size={14} /> Add FAQ
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="space-y-3">
            {filtered.map((faq) => (
              <div
                key={faq.id}
                className="group animate-fade-up rounded-2xl border border-surface-200 bg-white p-4 transition hover:border-brand-200 hover:shadow-md hover:shadow-brand-500/5 dark:border-surface-700 dark:bg-surface-850 dark:hover:border-brand-500/30"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                          categoryColor(faq.category),
                        )}
                      >
                        {faq.category}
                      </span>
                      {faq.tags &&
                        faq.tags
                          .split(",")
                          .map((t) => t.trim())
                          .filter(Boolean)
                          .slice(0, 3)
                          .map((t) => (
                            <span
                              key={t}
                              className="rounded-full bg-surface-100 px-2 py-0.5 text-[10px] text-slate-500 dark:bg-surface-800 dark:text-slate-400"
                            >
                              #{t}
                            </span>
                          ))}
                    </div>
                    <h3 className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
                      {faq.question}
                    </h3>
                    <p className="mt-1 line-clamp-2 text-sm text-slate-500 dark:text-slate-400">
                      {faq.answer}
                    </p>
                  </div>
                  {isAdmin && (
                    <div className="flex shrink-0 gap-1 opacity-0 transition group-hover:opacity-100">
                      <button
                        onClick={() => openEdit(faq)}
                        className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-brand-500 dark:hover:bg-surface-800"
                        aria-label={`Edit ${faq.question}`}
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        onClick={() => setConfirmDelete(faq)}
                        className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-500 dark:hover:bg-rose-500/10"
                        aria-label={`Delete ${faq.question}`}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create / edit modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? "Edit FAQ" : "Add FAQ"}
        description="Changes automatically rebuild the TF-IDF index."
        maxWidth="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button loading={saving} onClick={saveFaq}>
              {editing ? "Save changes" : "Create FAQ"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Question
            </label>
            <Textarea
              value={form.question}
              onChange={(e) => setForm((f) => ({ ...f, question: e.target.value }))}
              placeholder="How do I reset my password?"
              rows={2}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Answer
            </label>
            <Textarea
              value={form.answer}
              onChange={(e) => setForm((f) => ({ ...f, answer: e.target.value }))}
              placeholder="Go to Settings → Security → Reset Password."
              rows={5}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Category
              </label>
              <Input
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                placeholder="Account"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Tags <span className="font-normal text-slate-400">(comma-separated)</span>
              </label>
              <Input
                value={form.tags}
                onChange={(e) => setForm((f) => ({ ...f, tags: e.target.value }))}
                placeholder="password, security, reset"
              />
            </div>
          </div>
        </div>
      </Modal>

      {/* Import modal */}
      <Modal
        open={importOpen}
        onClose={() => {
          setImportOpen(false);
          setImportResult(null);
        }}
        title="Import knowledge base"
        description="Upload a CSV or JSON file with question, answer, category, and optional tags."
      >
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const file = e.dataTransfer.files?.[0];
            if (file) void handleImport(file);
          }}
          className={cn(
            "flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-6 py-12 text-center transition",
            dragOver
              ? "border-brand-400 bg-brand-50 dark:bg-brand-500/10"
              : "border-surface-300 bg-surface-50 dark:border-surface-700 dark:bg-surface-900",
          )}
        >
          <div className="grid size-12 place-items-center rounded-2xl bg-white text-brand-500 shadow-sm dark:bg-surface-800 dark:text-brand-300">
            <FileJson size={22} />
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              Drop your file here or click to browse
            </p>
            <p className="mt-1 text-xs text-slate-400">.csv or .json — supports UTF-8</p>
          </div>
          <input
            type="file"
            accept=".csv,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleImport(file);
              e.target.value = "";
            }}
          />
        </label>

        {importing && (
          <div className="mt-4 flex flex-col items-center gap-2">
            <ProgressBar value={70} />
            <p className="text-xs text-slate-400">Validating and importing…</p>
          </div>
        )}

        {importResult && (
          <div className="animate-fade-up mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-500/30 dark:bg-emerald-500/10">
            <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
              Import complete
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <ImportStat label="Total" value={importResult.total} tone="slate" />
              <ImportStat label="Imported" value={importResult.imported} tone="emerald" />
              <ImportStat label="Duplicates" value={importResult.duplicates} tone="amber" />
              <ImportStat label="Invalid" value={importResult.invalid} tone="rose" />
            </div>
            {importResult.errors.length > 0 && (
              <details className="mt-3">
                <summary className="cursor-pointer text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  View issues ({importResult.errors.length})
                </summary>
                <ul className="mt-2 space-y-1 text-xs text-emerald-800 dark:text-emerald-200">
                  {importResult.errors.slice(0, 10).map((err, i) => (
                    <li key={i}>• {err}</li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        )}

        <p className="mt-4 rounded-xl bg-surface-100 p-3 text-xs leading-relaxed text-slate-500 dark:bg-surface-800 dark:text-slate-400">
          <span className="font-semibold">CSV format:</span> question,answer,category,tags
          <br />
          Duplicate questions are skipped automatically.
        </p>
      </Modal>

      {/* Delete confirmation */}
      <Modal
        open={confirmDelete !== null}
        onClose={() => setConfirmDelete(null)}
        title="Delete FAQ"
        description="This permanently removes the FAQ and rebuilds the retrieval index."
        maxWidth="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmDelete(null)}>
              Cancel
            </Button>
            <Button variant="danger" loading={deleting} onClick={handleDelete}>
              <Trash2 size={15} /> Delete
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Are you sure you want to delete{" "}
          <span className="font-semibold text-slate-900 dark:text-white">
            "{confirmDelete?.question}"
          </span>
          ?
        </p>
      </Modal>
    </div>
  );
}

function StatusTile({ label, value, icon }: { label: string; value: number | string; icon: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-surface-200 bg-white p-4 dark:border-surface-700 dark:bg-surface-850">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-500 dark:bg-brand-500/15 dark:text-brand-300">
        {icon}
      </span>
      <div>
        <p className="text-xl font-bold text-slate-900 dark:text-white">{value}</p>
        <p className="text-xs text-slate-400">{label}</p>
      </div>
    </div>
  );
}

function ImportStat({ label, value, tone }: { label: string; value: number; tone: string }) {
  const colors: Record<string, string> = {
    slate: "text-slate-700 dark:text-slate-200",
    emerald: "text-emerald-700 dark:text-emerald-300",
    amber: "text-amber-700 dark:text-amber-300",
    rose: "text-rose-700 dark:text-rose-300",
  };
  return (
    <div className="rounded-xl bg-white/70 p-3 text-center dark:bg-surface-900/60">
      <p className={cn("text-xl font-bold", colors[tone])}>{value}</p>
      <p className="text-[11px] text-slate-500">{label}</p>
    </div>
  );
}
