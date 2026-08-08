import { useState } from "react";
import {
  KeyRound,
  Moon,
  Palette,
  RotateCcw,
  Send,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Monitor,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useSettings } from "@/contexts/SettingsContext";
import { useToast } from "@/contexts/ToastContext";
import { ApiError, authApi } from "@/services/api";
import { cn } from "@/utils/format";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

type Tab = "appearance" | "chat" | "ai" | "retrieval" | "security";

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: "appearance", label: "Appearance", icon: <Palette size={16} /> },
  { id: "chat", label: "Chat", icon: <Send size={16} /> },
  { id: "ai", label: "AI & Gemini", icon: <Sparkles size={16} /> },
  { id: "retrieval", label: "Retrieval", icon: <SlidersHorizontal size={16} /> },
  { id: "security", label: "Security", icon: <KeyRound size={16} /> },
];

export function SettingsPage() {
  const { reset } = useSettings();
  const { toast } = useToast();
  const [tab, setTab] = useState<Tab>("appearance");

  return (
    <div className="mx-auto flex h-full max-w-4xl flex-col px-4 py-6 sm:px-6">
      <div className="animate-fade-up mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Settings</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Customize how AnswerIQ looks and answers. Settings are stored locally on this device.
        </p>
      </div>

      <div className="flex min-h-0 flex-1 gap-6">
        {/* Tab rail */}
        <nav className="hidden w-52 shrink-0 flex-col gap-1 sm:flex">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                "flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition",
                tab === t.id
                  ? "bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-200"
                  : "text-slate-600 hover:bg-surface-100 dark:text-slate-300 dark:hover:bg-surface-800",
              )}
            >
              <span className={tab === t.id ? "text-brand-500" : "opacity-60"}>{t.icon}</span>
              {t.label}
            </button>
          ))}
        </nav>

        {/* Mobile tabs */}
        <div className="mb-4 flex gap-1.5 overflow-x-auto pb-1 sm:hidden">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                "flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition",
                tab === t.id
                  ? "bg-brand-500 text-white"
                  : "bg-surface-100 text-slate-600 dark:bg-surface-800 dark:text-slate-300",
              )}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>

        <div className="min-w-0 flex-1 overflow-y-auto pb-6">
          {tab === "appearance" && <AppearanceTab />}
          {tab === "chat" && <ChatTab />}
          {tab === "ai" && <AiTab />}
          {tab === "retrieval" && <RetrievalTab />}
          {tab === "security" && <SecurityTab />}

          <div className="mt-8 flex items-center justify-between rounded-2xl border border-surface-200 bg-white p-4 dark:border-surface-700 dark:bg-surface-850">
            <div className="flex items-center gap-3">
              <span className="grid size-9 place-items-center rounded-xl bg-surface-100 text-slate-500 dark:bg-surface-800">
                <Settings2 size={16} />
              </span>
              <div>
                <p className="text-sm font-medium text-slate-800 dark:text-slate-100">Reset preferences</p>
                <p className="text-xs text-slate-400">Restore all defaults.</p>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                reset();
                toast("Settings reset to defaults.", "success");
              }}
            >
              <RotateCcw size={13} /> Reset
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="animate-fade-up mb-4 rounded-2xl border border-surface-200 bg-white p-5 dark:border-surface-700 dark:bg-surface-850">
      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h3>
      {description && <p className="mt-1 mb-4 text-xs text-slate-400">{description}</p>}
      {children}
    </section>
  );
}

function ThemeOption({
  label,
  icon,
  active,
  onClick,
}: {
  label: string;
  icon: React.ReactNode;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex flex-col items-center gap-2 rounded-2xl border-2 px-4 py-4 text-xs font-medium transition",
        active
          ? "border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-200"
          : "border-surface-200 text-slate-500 hover:border-surface-300 dark:border-surface-700 dark:text-slate-400",
      )}
    >
      <span className={cn("grid size-9 place-items-center rounded-xl", active ? "bg-brand-500 text-white" : "bg-surface-100 dark:bg-surface-800")}>
        {icon}
      </span>
      {label}
    </button>
  );
}

function Toggle({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <div>
        <p className="text-sm font-medium text-slate-800 dark:text-slate-100">{label}</p>
        {description && <p className="text-xs text-slate-400">{description}</p>}
      </div>
      <button
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative h-6 w-11 shrink-0 rounded-full transition-colors",
          checked ? "bg-brand-500" : "bg-slate-300 dark:bg-surface-700",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 size-5 rounded-full bg-white shadow transition-transform",
            checked ? "translate-x-[22px]" : "translate-x-0.5",
          )}
        />
      </button>
    </div>
  );
}

function AppearanceTab() {
  const { settings, update } = useSettings();
  return (
    <Section title="Theme" description="Choose how AnswerIQ appears on this device.">
      <div className="grid grid-cols-3 gap-3">
        <ThemeOption label="Light" icon={<Sun size={18} />} active={settings.theme === "light"} onClick={() => update("theme", "light")} />
        <ThemeOption label="Dark" icon={<Moon size={18} />} active={settings.theme === "dark"} onClick={() => update("theme", "dark")} />
        <ThemeOption label="System" icon={<Monitor size={18} />} active={settings.theme === "system"} onClick={() => update("theme", "system")} />
      </div>
    </Section>
  );
}

function ChatTab() {
  const { settings, update } = useSettings();
  return (
    <Section title="Chat preferences" description="How messages are sent and what is shown.">
      <div className="divide-y divide-surface-200 dark:divide-surface-800">
        <Toggle checked={settings.enterToSend} onChange={(v) => update("enterToSend", v)} label="Enter to send" description="Press Enter to send, Shift+Enter for a new line." />
        <Toggle checked={settings.showSimilarity} onChange={(v) => update("showSimilarity", v)} label="Show similarity score" description="Display the cosine similarity for every retrieved answer." />
        <Toggle checked={settings.showSource} onChange={(v) => update("showSource", v)} label="Show source FAQ" description="Display which knowledge-base FAQ was matched." />
      </div>
    </Section>
  );
}

function AiTab() {
  const { settings, update } = useSettings();
  const { toast } = useToast();
  return (
    <>
      <Section
        title="Gemini integration"
        description="With an API key, Gemini answers every question conversationally like a real AI chatbot, grounded on the top knowledge-base matches."
      >
        <Toggle checked={settings.geminiEnabled} onChange={(v) => update("geminiEnabled", v)} label="Enable Gemini responses" description="Uses the GEMINI_API_KEY configured on the backend." />
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">Model</label>
            <Input
              value={settings.geminiModel}
              onChange={(e) => update("geminiModel", e.target.value)}
              placeholder="gemini-3.6-flash"
              onBlur={() => toast("Model preference saved.", "success")}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Temperature <span className="font-normal text-slate-400">({settings.temperature})</span>
            </label>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.temperature}
              onChange={(e) => update("temperature", Number(e.target.value))}
              className="mt-3 w-full accent-brand-500"
            />
          </div>
        </div>
      </Section>
      <p className="rounded-xl bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-700 dark:text-amber-300">
        <Sparkles size={13} className="mr-1 inline" />
        Gemini answers using the top knowledge-base matches as grounding context when they
        answer the question, and general knowledge otherwise. If the key is missing or a call
        fails, AnswerIQ gracefully falls back to retrieval-only answers.
      </p>
    </>
  );
}

function RetrievalTab() {
  const { settings, update } = useSettings();
  const { toast } = useToast();
  return (
    <Section title="Retrieval engine" description="Controls the TF-IDF + cosine similarity matcher.">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
            Similarity threshold <span className="font-normal text-slate-400">(minimum score)</span>
          </label>
          <Input
            type="number"
            min={0}
            max={1}
            step={0.01}
            value={settings.similarityThreshold}
            onChange={(e) => {
              const v = Math.max(0, Math.min(1, Number(e.target.value)));
              update("similarityThreshold", v);
            }}
            onBlur={() => toast("Threshold saved. The backend reads its threshold from .env.", "info")}
          />
          <p className="mt-1.5 text-[11px] text-slate-400">
            Below this score, the KB match is treated as low-confidence; with Gemini enabled
            the answer still comes from the AI, otherwise a safe fallback is returned.
          </p>
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
            Top-K candidates
          </label>
          <Input
            type="number"
            min={1}
            max={10}
            step={1}
            value={settings.topK}
            onChange={(e) => update("topK", Math.max(1, Math.min(10, Number(e.target.value))))}
          />
          <p className="mt-1.5 text-[11px] text-slate-400">How many candidate FAQs are retrieved per question.</p>
        </div>
      </div>
      <p className="mt-4 rounded-xl bg-surface-100 p-3 text-xs leading-relaxed text-slate-500 dark:bg-surface-800 dark:text-slate-400">
        Note: the effective threshold used by the backend is read from <code className="font-mono">SIMILARITY_THRESHOLD</code> in
        the backend <code className="font-mono">.env</code>. These UI values persist your display/retrieval preferences.
      </p>
    </Section>
  );
}

function SecurityTab() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);

  const changePassword = async () => {
    if (next.length < 8) {
      toast("New password must be at least 8 characters.", "error");
      return;
    }
    if (next !== confirm) {
      toast("New passwords do not match.", "error");
      return;
    }
    setLoading(true);
    try {
      await authApi.changePassword({ current_password: current, new_password: next });
      toast("Password updated.", "success");
      setCurrent("");
      setNext("");
      setConfirm("");
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Could not change the password.", "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Section title="Account" description={`Signed in as ${user?.email}`}>
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-violet-500 text-sm font-bold text-white">
            {user?.full_name.slice(0, 2).toUpperCase()}
          </span>
          <div>
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{user?.full_name}</p>
            <p className="text-xs text-slate-400">
              {user?.is_admin ? "Administrator" : "Standard user"} · Joined{" "}
              {new Date(user?.created_at ?? "").toLocaleDateString()}
            </p>
          </div>
        </div>
      </Section>

      <Section title="Change password" description="Passwords are hashed with bcrypt and never stored in plaintext.">
        <div className="grid gap-4 sm:grid-cols-3">
          <Input type="password" placeholder="Current password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          <Input type="password" placeholder="New password" value={next} onChange={(e) => setNext(e.target.value)} />
          <Input type="password" placeholder="Confirm new password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </div>
        <Button className="mt-4" loading={loading} onClick={changePassword}>
          <KeyRound size={15} /> Update password
        </Button>
      </Section>
    </>
  );
}
