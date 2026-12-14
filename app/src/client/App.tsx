import { Navigate, Route, Routes, useLocation } from "react-router";
import { lazy, Suspense, type ReactNode } from "react";
import { useAuth } from "./auth";
import { Layout } from "./components/Layout";
import { LoginPage } from "./pages/LoginPage";
import { PageLoading } from "./components/ui";

// Each page is its own chunk (E9-3): the first visit downloads only the shell and the page it opens.
const HomePage = lazy(() => import("./pages/HomePage").then((m) => ({ default: m.HomePage })));
const CardsPage = lazy(() => import("./pages/CardsPage").then((m) => ({ default: m.CardsPage })));
const CardDetailPage = lazy(() => import("./pages/CardDetailPage").then((m) => ({ default: m.CardDetailPage })));
const DecksPage = lazy(() => import("./pages/DecksPage").then((m) => ({ default: m.DecksPage })));
const ImportDeckPage = lazy(() => import("./pages/ImportDeckPage").then((m) => ({ default: m.ImportDeckPage })));
const DeckPage = lazy(() => import("./pages/DeckPage").then((m) => ({ default: m.DeckPage })));
const NewGamePage = lazy(() => import("./pages/NewGamePage").then((m) => ({ default: m.NewGamePage })));
const GamePage = lazy(() => import("./pages/GamePage").then((m) => ({ default: m.GamePage })));
const RulesPage = lazy(() => import("./pages/RulesPage").then((m) => ({ default: m.RulesPage })));

function Protected({ children, wide }: { children: ReactNode; wide?: boolean }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading)
    return (
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <PageLoading />
      </div>
    );
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return (
    <Layout wide={wide}>
      <Suspense fallback={wide ? <div className="p-6"><PageLoading /></div> : <PageLoading />}>{children}</Suspense>
    </Layout>
  );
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
