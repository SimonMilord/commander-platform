import { NavLink } from "react-router";
import type { ReactNode } from "react";
import { useAuth } from "../auth";
import { Footer } from "./Footer";

const links = [
  { to: "/", label: "Home", end: true },
  { to: "/decks", label: "Decks" },
  { to: "/games/new", label: "New game" },
  { to: "/cards", label: "Cards" },
  { to: "/rules", label: "Rules" },
];

export function Layout({ children, wide }: { children: ReactNode; wide?: boolean }) {
  const { user, logout } = useAuth();
  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-10 border-b border-ink-800 bg-ink-950/85 backdrop-blur">
        <div className={`mx-auto flex h-14 items-center gap-3 px-4 sm:gap-6 sm:px-6 ${wide ? "" : "max-w-6xl"}`}>
          <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-ink-800 focus:px-3 focus:py-2">
            Skip to content
          </a>
          <NavLink to="/" className="shrink-0 font-[family-name:var(--font-display)] text-lg tracking-wide text-gold-400">
            Commander
          </NavLink>
          <nav aria-label="Main" className="flex min-w-0 gap-1 overflow-x-auto whitespace-nowrap text-sm">
            {links.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                end={l.end}
                className={({ isActive }) =>
                  `rounded-md px-3 py-1.5 transition-colors ${isActive ? "bg-ink-800 text-ink-50" : "text-ink-400 hover:text-ink-50"}`
                }
              >
                {l.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            {user?.avatar_url && <img src={user.avatar_url} alt="" referrerPolicy="no-referrer" className="h-7 w-7 rounded-full" />}
            <span className="hidden text-sm text-ink-200 sm:inline">{user?.name}</span>
            <button onClick={logout} className="whitespace-nowrap rounded-md px-2 py-1 text-sm text-ink-400 hover:text-ink-50">
              Sign out
            </button>
          </div>
        </div>
      </header>
      {wide ? (
        <main id="main" className="w-full flex-1">{children}</main>
      ) : (
        <>
          <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">{children}</main>
          <Footer />
        </>
      )}
    </div>
  );
}
