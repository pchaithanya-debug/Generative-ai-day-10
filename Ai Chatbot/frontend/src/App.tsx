import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { LogoMark } from "@/components/ui/Logo";
import { AppLayout } from "@/components/layout/AppLayout";
import { AnalyticsPage } from "@/pages/AnalyticsPage";
import { ForgotPasswordPage, LoginPage, RegisterPage } from "@/pages/AuthPages";
import { ChatPage } from "@/pages/ChatPage";
import { KnowledgeBasePage } from "@/pages/KnowledgeBasePage";
import { SettingsPage } from "@/pages/SettingsPage";
import { UnansweredPage } from "@/pages/UnansweredPage";

function FullScreenLoader() {
  return (
    <div className="grid h-dvh place-items-center bg-surface-50 dark:bg-surface-950">
      <div className="flex flex-col items-center gap-3">
        <div className="animate-pulse">
          <LogoMark size="lg" />
        </div>
        <p className="text-sm text-slate-400">Loading AnswerIQ…</p>
      </div>
    </div>
  );
}

function ProtectedLayout() {
  const { user, initializing } = useAuth();
  if (initializing) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace />;
  return <AppLayout />;
}

function AdminRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user?.is_admin) return <Navigate to="/chat" replace />;
  return <>{children}</>;
}

function PublicOnly({ children }: { children: React.ReactNode }) {
  const { user, initializing } = useAuth();
  if (initializing) return <FullScreenLoader />;
  if (user) return <Navigate to="/chat" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/chat" replace />} />

      <Route
        path="/login"
        element={
          <PublicOnly>
            <LoginPage />
          </PublicOnly>
        }
      />
      <Route
        path="/register"
        element={
          <PublicOnly>
            <RegisterPage />
          </PublicOnly>
        }
      />
      <Route
        path="/forgot-password"
        element={
          <PublicOnly>
            <ForgotPasswordPage />
          </PublicOnly>
        }
      />

      <Route element={<ProtectedLayout />}>
        <Route path="/chat" element={<ChatPage />} />
        <Route path="/chat/:id" element={<ChatPage />} />
        <Route path="/analytics" element={<AnalyticsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route
          path="/knowledge-base"
          element={
            <AdminRoute>
              <KnowledgeBasePage />
            </AdminRoute>
          }
        />
        <Route
          path="/unanswered"
          element={
            <AdminRoute>
              <UnansweredPage />
            </AdminRoute>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/chat" replace />} />
    </Routes>
  );
}
