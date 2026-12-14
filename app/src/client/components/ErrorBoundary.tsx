import { Component, type ReactNode } from "react";
import { reportError } from "../errorReport";

/** Shows a friendly message instead of a blank page when a page crashes, and reports it. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    reportError(error, "react");
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="mx-auto max-w-md px-6 py-16 text-center">
        <h1 className="text-xl font-semibold">Something went wrong</h1>
        <p className="mt-2 text-sm text-ink-400">The error was reported. Reloading usually fixes it; games and decks are saved on the server.</p>
        <button onClick={() => location.reload()} className="mt-6 rounded-lg bg-gold-500 px-4 py-2 text-sm font-medium text-ink-950 hover:bg-gold-400">
          Reload
        </button>
      </div>
    );
  }
}
