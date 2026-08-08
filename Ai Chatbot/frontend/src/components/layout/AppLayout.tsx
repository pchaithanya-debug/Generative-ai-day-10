import { useEffect, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import { SearchDialog } from "@/components/sidebar/SearchDialog";
import { Sidebar } from "@/components/sidebar/Sidebar";

export function AppLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  // Active conversation id derived from the URL (/chat/:id) so the sidebar
  // highlights the conversation currently being viewed.
  const match = location.pathname.match(/^\/chat\/(\d+)$/);
  const activeConversationId = match ? Number(match[1]) : null;

  // Global keyboard shortcut for search.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const selectConversation = (id: number) => {
    setSidebarOpen(false);
    navigate(`/chat/${id}`);
  };

  return (
    <div className="flex h-dvh overflow-hidden bg-surface-50 dark:bg-surface-950">
      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        activeConversationId={activeConversationId}
        onConversationSelected={selectConversation}
      />

      <main className="flex min-w-0 flex-1 flex-col">
        {/* Compact mobile toolbar */}
        <div className="flex items-center gap-2 px-4 pt-4 lg:hidden">
          <button
            onClick={() => setSearchOpen(true)}
            className="flex h-9 flex-1 items-center gap-2 rounded-xl border border-surface-200 bg-white px-3 text-xs text-slate-400 dark:border-surface-700 dark:bg-surface-900"
          >
            <Search size={14} />
            Search…
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-hidden">
          <Outlet
            context={{
              openSidebar: () => setSidebarOpen(true),
              openSearch: () => setSearchOpen(true),
            }}
          />
        </div>
      </main>

      <SearchDialog open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
