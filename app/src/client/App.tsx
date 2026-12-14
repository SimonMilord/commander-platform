import { Navigate, Route, Routes, useLocation } from "react-router";
import type { ReactNode } from "react";
import { useAuth } from "./auth";
import { Layout } from "./components/Layout";
import { LoginPage } from "./pages/LoginPage";
import { HomePage } from "./pages/HomePage";
import { CardsPage } from "./pages/CardsPage";
import { CardDetailPage } from "./pages/CardDetailPage";
import { DecksPage } from "./pages/DecksPage";
import { ImportDeckPage } from "./pages/ImportDeckPage";
import { DeckPage } from "./pages/DeckPage";
import { NewGamePage } from "./pages/NewGamePage";
import { GamePage } from "./pages/GamePage";
import { RulesPage } from "./pages/RulesPage";

function Protected({ children, wide }: { children: ReactNode; wide?: boolean }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="grid h-full place-items-center text-ink-400">Loading…</div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Layout wide={wide}>{children}</Layout>;
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/" element={<Protected><HomePage /></Protected>} />
      <Route path="/cards" element={<Protected><CardsPage /></Protected>} />
      <Route path="/cards/:oracleId" element={<Protected><CardDetailPage /></Protected>} />
      <Route path="/decks" element={<Protected><DecksPage /></Protected>} />
      <Route path="/decks/import" element={<Protected><ImportDeckPage /></Protected>} />
      <Route path="/decks/:id" element={<Protected><DeckPage /></Protected>} />
      <Route path="/games/new" element={<Protected><NewGamePage /></Protected>} />
      <Route path="/g/:code" element={<Protected wide><GamePage /></Protected>} />
      <Route path="/rules" element={<Protected><RulesPage /></Protected>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
