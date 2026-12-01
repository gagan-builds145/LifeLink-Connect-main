import { Button } from "@/components/ui/button";
import { AlertTriangle } from "lucide-react";
import { Component, type ReactNode } from "react";

type Props = {
  children: ReactNode;
  /** Which panel this is, for the console log and the reset key. */
  label: string;
  /** The page the panel belongs to, for the console log. */
  scope?: string;
};

/**
 * Keeps one failing panel from blanking a whole dashboard.
 *
 * A Convex `useQuery` rethrows a rejected subscription during render, so without
 * a boundary here a single unauthorized or invalid query replaces the entire
 * page with the root error screen. With it, only the panel that failed shows as
 * unavailable and every other panel stays usable.
 *
 * Callers pass `key={activeTab}` so switching panels starts a fresh boundary
 * instead of leaving the failed state in place. The error text is deliberately
 * generic; details stay in the browser console for support.
 */
export class SectionErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    console.error(`[${this.props.scope ?? "Dashboard"}:${this.props.label}]`, error.message);
  }

  componentDidUpdate(previous: Props) {
    // A different panel in the same boundary must not inherit the failure.
    if (previous.label !== this.props.label && this.state.failed) {
      this.setState({ failed: false });
    }
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="mt-4 rounded-2xl border border-border bg-card p-8 text-center" role="alert">
        <AlertTriangle className="mx-auto size-6 text-amber-600" />
        <h2 className="mt-3 font-display text-lg font-bold">This section could not load</h2>
        <p className="mx-auto mt-1 max-w-md text-[12px] leading-5 text-muted-foreground">
          Your records are safe. Try again, or open another section while the connection
          recovers.
        </p>
        <Button
          className="mt-4"
          size="sm"
          onClick={() => this.setState({ failed: false })}
        >
          Try again
        </Button>
      </div>
    );
  }
}
