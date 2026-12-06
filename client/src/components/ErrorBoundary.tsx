import { AlertTriangle, RotateCcw, ShoppingBasket } from "lucide-react";
import { Component, ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

/**
 * The app-wide error page (the client-side "500"). Plain language only; the
 * technical detail is shown in development builds, never in production.
 */
class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      const showTechnicalDetail = import.meta.env.DEV && this.state.error?.stack;
      return (
        <main className="flex min-h-screen items-center justify-center bg-[#f8f5ee] p-4 sm:p-8">
          <div className="agri-card w-full max-w-lg p-6 text-center sm:p-8">
            <AlertTriangle className="mx-auto h-12 w-12 text-[#a34838]" aria-hidden />
            <p className="mt-4 text-xs font-bold uppercase tracking-[0.18em] text-[#a34838]">Something went wrong</p>
            <h1 className="mt-2 font-display text-3xl font-bold text-[#254f37]">This page couldn&apos;t load</h1>
            <p className="mt-4 text-sm leading-6 text-[#5a6d5f]">
              Please try again. If it keeps happening, come back in a few minutes or contact AgriCoop support.
            </p>
            {showTechnicalDetail ? (
              <pre className="mt-6 max-h-60 overflow-auto rounded-xl bg-[#eef3ea] p-3 text-left text-xs whitespace-break-spaces text-[#4c5f52]">
                {this.state.error?.stack}
              </pre>
            ) : null}
            <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
              <button type="button" onClick={() => window.location.reload()} className="agri-button min-h-11">
                <RotateCcw className="h-4 w-4" aria-hidden />
                Try again
              </button>
              <a href="/marketplace" className="agri-ghost min-h-11 no-underline">
                <ShoppingBasket className="h-4 w-4" aria-hidden />
                Back to marketplace
              </a>
            </div>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
