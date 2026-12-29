import { Component, type ReactNode } from "react";
import { StorageRecovery } from "./StorageRecovery";

/** Shows a way out instead of a blank page if anything in the app crashes while drawing. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="ks-shell" data-ks-theme="manchester_botanical">
        <StorageRecovery
          title="Something went wrong"
          explanation="Your saved data is still on this device. Reload first. If this keeps happening, export your data, then restore the last good copy."
          detail={this.state.error.message}
        />
      </div>
    );
  }
}
