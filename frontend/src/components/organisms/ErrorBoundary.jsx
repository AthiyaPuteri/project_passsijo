import { Component } from 'react';
import { Button } from '../atoms/Button.jsx';

function sameKeys(a = [], b = []) {
  return a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
}

/**
 * Catches a render error below it so one broken screen does not blank the whole app.
 * - The fallback is a safe, plain message: no stack trace, no error text, nothing from the error is shown.
 * - The error is reported once through `onError` (default: console.error in development only).
 * - `resetKeys`: when any of them changes (for example the pathname) the boundary tries to render its children again.
 * - "Coba lagi" tries again without reloading; "Muat ulang halaman" reloads the page.
 *
 * Error boundaries must be class components (React has no hook for them).
 */
export class ErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error, info) {
    if (this.props.onError) this.props.onError(error, info);
    else if (import.meta.env.DEV) console.error('ErrorBoundary caught an error:', error, info?.componentStack);
  }

  componentDidUpdate(previousProps) {
    if (this.state.failed && !sameKeys(previousProps.resetKeys, this.props.resetKeys)) this.setState({ failed: false });
  }

  retry = () => this.setState({ failed: false });

  reload = () => globalThis.location?.reload();

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="mx-auto my-10 flex max-w-xl flex-col items-start gap-3 rounded-card bg-panel p-6 shadow-card md:p-8">
        <h1 className="text-section text-ink">Terjadi kesalahan pada halaman ini</h1>
        <p className="text-body text-ink-2">Tampilan tidak dapat dimuat. Data Anda tidak berubah. Coba lagi, atau muat ulang halaman.</p>
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" onClick={this.retry}>
            Coba lagi
          </Button>
          <Button variant="link" onClick={this.reload}>
            Muat ulang halaman
          </Button>
        </div>
      </div>
    );
  }
}
