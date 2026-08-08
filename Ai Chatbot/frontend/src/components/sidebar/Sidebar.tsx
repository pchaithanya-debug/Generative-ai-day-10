import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  BarChart3,
  BookOpenText,
  LogOut,
  MessageSquareText,
  Plus,
  Search,
  Settings as SettingsIcon,
  X,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { conversationsApi } from "@/services/api";
import type { Conversation } from "@/types";
import { cn, timeAgo } from "@/utils/format";
import { Logo } from "@/components/ui/Logo";
import { Avatar } from "@/components/ui/Avatar";

interface SidebarProps {
  open: boolean;
  onClose: () => void;
  activeConversationId?: number | null;
  onConversationSelected: (id: number) => void;
}

interface NavItem {
  label: string;
  icon: React.ReactNode;
  to: string;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { label: "Knowledge Base", icon: <BookOpenText size={17} />, to: "/knowledge-base", adminOnly: true },
  { label: "Analytics", icon: <BarChart3 size={17} />, to: "/analytics" },
  { label: "Settings", icon: <SettingsIcon size={17} />, to: "/settings" },
];

export function Sidebar({
  open,
  onClose,
  activeConversationId,
  onConversationSelected,
}: SidebarProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const requestSeq = useRef(0);

  const loadConversations = useCallback(async () => {
    try {
      const list = await conversationsApi.list();
      setConversations(list);
    } catch {
      /* keep stale list */
    } finally {
      setLoading(false);
    }
  }, []);

  // Reload when the drawer opens so titles stay fresh.
  useEffect(() => {
    if (open) void loadConversations();
  }, [open, loadConversations]);

  // Refresh whenever a chat finishes (conversation created/renamed).
  useEffect(() => {
    const handler = () => void loadConversations();
    window.addEventListener("answeriq:conversations-changed", handler);
    return () => window.removeEventListener("answeriq:conversations-changed", handler);
  }, [loadConversations]);

  // Debounced search over conversations.
  useEffect(() => {
    const seq = ++requestSeq.current;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const list = await conversationsApi.list();
          if (seq === requestSeq.current) setConversations(list);
        } catch {
          /* ignore */
        }
      })();
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => c.title.toLowerCase().includes(q));
  }, [conversations, query]);

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  return (
    <>
      {open && (
        <div
          className="animate-fade-in fixed inset-0 z-30 bg-black/50 backdrop-blur-sm lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-surface-200 bg-white transition-transform duration-300 dark:border-surface-800 dark:bg-surface-900 lg:static lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex items-center justify-between px-5 pt-5 pb-3">
          <Logo size="md" />
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-surface-800 dark:hover:text-slate-200 lg:hidden"
            aria-label="Close sidebar"
          >
            <X size={18} />
          </button>
        </div>

        <div className="px-4">
          <button
            onClick={() => {
              onClose();
              navigate("/chat");
            }}
            className="group flex w-full items-center gap-2 rounded-xl border border-surface-200 bg-surface-50 px-3.5 py-2.5 text-sm font-medium text-slate-700 transition hover:border-brand-300 hover:bg-brand-50/50 dark:border-surface-800 dark:bg-surface-850 dark:text-slate-200 dark:hover:border-brand-500/40 dark:hover:bg-surface-800"
          >
            <span className="grid size-6 place-items-center rounded-lg bg-gradient-to-br from-brand-500 to-violet-500 text-white transition group-hover:scale-105">
              <Plus size={14} />
            </span>
            New chat
          </button>
        </div>

        <nav className="mt-3 flex flex-col px-4">
          {NAV_ITEMS.map((item) =>
            item.adminOnly && !user?.is_admin ? null : (
              <NavLinkButton
                key={item.to}
                item={item}
                onClick={onClose}
              />
            ),
          )}
        </nav>

        {/* Conversation history */}
        <div className="mt-4 flex min-h-0 flex-1 flex-col">
          <div className="px-5">
            <div className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search conversations"
                className="w-full rounded-lg border border-transparent bg-surface-100 py-2 pl-9 pr-3 text-xs text-slate-700 placeholder:text-slate-400 transition focus:border-brand-300 focus:bg-white focus:outline-none dark:bg-surface-850 dark:text-slate-200 dark:focus:border-brand-500/40 dark:focus:bg-surface-800"
              />
            </div>
          </div>

          <div className="mt-3 flex-1 space-y-0.5 overflow-y-auto px-3 pb-3">
            <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Conversations
            </p>
            {loading && (
              <div className="space-y-2 px-2 py-1">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-8 animate-pulse rounded-lg bg-surface-100 dark:bg-surface-800" />
                ))}
              </div>
            )}
            {!loading && filtered.length === 0 && (
              <p className="px-2 py-3 text-xs text-slate-400 dark:text-slate-500">
                {query ? "No conversations match your search." : "No conversations yet. Start a new chat!"}
              </p>
            )}
            {filtered.map((conv) => (
              <button
                key={conv.id}
                onClick={() => {
                  onConversationSelected(conv.id);
                  onClose();
                }}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition",
                  conv.id === activeConversationId
                    ? "bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-200"
                    : "text-slate-600 hover:bg-surface-100 dark:text-slate-300 dark:hover:bg-surface-800",
                )}
              >
                <MessageSquareText size={15} className="shrink-0 opacity-60" />
                <span className="flex-1 truncate font-medium">{conv.title}</span>
                <span className="shrink-0 text-[10px] text-slate-400">{timeAgo(conv.updated_at)}</span>
              </button>
            ))}
          </div>
        </div>

        {/* User profile / logout */}
        <div className="border-t border-surface-200 p-4 dark:border-surface-800">
          <div className="flex items-center gap-3 rounded-xl px-2 py-1.5">
            <Avatar name={user?.full_name ?? "User"} size="md" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
                {user?.full_name}
              </p>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">{user?.email}</p>
            </div>
            <button
              onClick={handleLogout}
              className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"
              title="Log out"
              aria-label="Log out"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}

function NavLinkButton({ item, onClick }: { item: NavItem; onClick: () => void }) {
  const navigate = useNavigate();
  const location = useLocation();
  const isActive = location.pathname.startsWith(item.to);
  return (
    <button
      onClick={() => {
        navigate(item.to);
        onClick();
      }}
      className={cn(
        "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition",
        isActive
          ? "bg-surface-100 text-slate-900 dark:bg-surface-800 dark:text-white"
          : "text-slate-600 hover:bg-surface-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-surface-800 dark:hover:text-white",
      )}
    >
      <span className={cn(isActive ? "text-brand-500" : "opacity-60")}>{item.icon}</span>
      {item.label}
    </button>
  );
}
