import { useEffect, useState, type FormEvent } from "react";
import { Navigate, useLocation, useSearchParams } from "react-router";
import { useAuth } from "../auth";
import { api } from "../api";
import { Footer } from "../components/Footer";

const ERRORS: Record<string, string> = {
  cancelled: "Sign-in was cancelled.",
  expired: "Your sign-in attempt expired. Please try again.",
  state: "Something went wrong with sign-in. Please try again.",
  google: "Google sign-in failed. Please try again.",
  not_invited: "This Google account is not on the invite list. Ask the table host to add you.",
  db: "We couldn't save your account. Please try again.",
};

export function LoginPage() {
  const { user, loading, setUser } = useAuth();
  const [params] = useSearchParams();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "/";
  const error = params.get("error");
  const [mode, setMode] = useState<"guest" | "google" | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    api.authConfig().then((c) => setMode(c.mode)).catch(() => setMode("guest"));
  }, []);

  if (!loading && user) return <Navigate to={from} replace />;

  async function onGuest(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setFormError(null);
    try {
      const r = await api.guestLogin(name.trim());
      setUser(r.user);
    } catch {
      setFormError("Couldn't sign in. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-full flex-col">
      <div className="relative flex flex-1 items-center justify-center overflow-hidden px-4">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(226,184,92,0.14),transparent_60%)]"
        />
        <div className="relative w-full max-w-sm rounded-2xl border border-ink-800 bg-ink-900/80 p-8 shadow-2xl">
          <h1 className="font-[family-name:var(--font-display)] text-3xl tracking-wide text-gold-400">Commander</h1>
          <p className="mt-2 text-sm text-ink-400">Play Commander with your friends, wherever you are.</p>
          {error && (
            <p role="alert" className="mt-6 rounded-md border border-red-900/60 bg-red-950/40 px-3 py-2 text-sm text-red-200">
              {ERRORS[error] ?? ERRORS.google}
            </p>
          )}
          {formError && (
            <p role="alert" className="mt-6 rounded-md border border-red-900/60 bg-red-950/40 px-3 py-2 text-sm text-red-200">
              {formError}
            </p>
          )}
          {mode === "google" && (
            <a
              href="/api/auth/google/start"
              className="mt-8 flex w-full items-center justify-center gap-3 rounded-lg bg-ink-50 px-4 py-2.5 font-medium text-ink-950 transition hover:bg-white"
            >
              <GoogleIcon />
              Sign in with Google
            </a>
          )}
          {mode === "guest" && (
            <form onSubmit={onGuest} className="mt-8 space-y-3">
              <label className="block text-sm text-ink-200" htmlFor="name">
                Your name at the table
              </label>
              <input
                id="name"
                autoFocus
                maxLength={32}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Simon"
                className="w-full rounded-lg border border-ink-700 bg-ink-950 px-4 py-2.5 text-ink-50 placeholder:text-ink-400 focus:border-gold-500 focus:outline-none"
              />
              <button
                disabled={busy || !name.trim()}
                className="w-full rounded-lg bg-gold-500 px-4 py-2.5 font-medium text-ink-950 transition hover:bg-gold-400 disabled:opacity-50"
              >
                {busy ? "Joining…" : "Enter"}
              </button>
            </form>
          )}
        </div>
      </div>
      <Footer />
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
