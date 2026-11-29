import { Component } from "react";

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, errorMessage: error?.message || "" };
  }

  componentDidCatch(error, info) {
    console.error("Application crash captured by ErrorBoundary", error, info);
    const msg = String(error?.message || "");
    const isChunkError =
      msg.includes("Failed to fetch dynamically imported module") ||
      msg.includes("Importing a module script failed") ||
      msg.includes("Loading chunk");

    if (isChunkError && !sessionStorage.getItem("bustracker_chunk_reload")) {
      sessionStorage.setItem("bustracker_chunk_reload", "1");
      window.location.reload();
    }
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <main className="flex min-h-screen items-center justify-center bg-page px-6 text-main">
        <section className="w-full max-w-lg rounded-[28px] border border-line bg-white p-8 text-center shadow-[var(--shadow-panel)]">
          <p className="text-sm font-bold uppercase tracking-[0.18em] text-muted">Application Error</p>
          <h1 className="mt-3 text-3xl font-extrabold">Something went wrong</h1>
          <p className="mt-3 text-sm leading-6 text-muted">
            The app recovered from a crash. Refresh the page or return to the dashboard.
          </p>
          {this.state.errorMessage ? (
            <p className="mt-2 rounded-xl bg-slate-100 px-3 py-2 text-xs text-muted">
              {this.state.errorMessage}
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => window.location.assign("/")}
            className="mt-6 rounded-full bg-accent px-5 py-3 text-sm font-bold text-slate-950 shadow-[var(--shadow-accent)]"
          >
            Return home
          </button>
        </section>
      </main>
    );
  }
}

export default ErrorBoundary;
