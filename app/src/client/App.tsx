import { Navigate, Route, Routes, useLocation } from "react-router";
import type { ReactNode } from "react";
import { useAuth } from "./auth";
import { Layout } from "./components/Layout";
import { LoginPage } from "./pages/LoginPage";
import { HomePage } from "./pages/HomePage";
import { CardsPage } from "./pages/CardsPage";
import { CardDetailPage } from "./pages/CardDetailPage";
import { PlaceholderPage } from "./pages/PlaceholderPage";

function Protected({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="grid h-full place-items-center text-ink-400">Loading…</div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Layout>{children}</Layout>;
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/" element={<Protected><HomePage /></Protected>} />
      <Route path="/cards" element={<Protected><CardsPage /></Protected>} />
      <Route path="/cards/:oracleId" element={<Protected><CardDetailPage /></Protected>} />
      <Route path="/decks" element={<Protected><PlaceholderPage title="Decks" milestone="Milestone 2" /></Protected>} />
      <Route path="/games/new" element={<Protected><PlaceholderPage title="New game" milestone="Milestone 3" /></Protected>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
