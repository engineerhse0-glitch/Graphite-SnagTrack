import React from 'react';

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class FirestoreErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Application ErrorBoundary caught error:', error);
  }

  render() {
    if (this.state.hasError) {
      let friendly = 'Something went wrong while loading your workspace.';
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed?.error) friendly = parsed.error;
      } catch {
        if (this.state.message) friendly = this.state.message;
      }
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F4F3F1] dark:bg-[#181A1D] p-6">
          <div className="max-w-md w-full bg-white dark:bg-[#23262B] border border-neutral-200 dark:border-neutral-700 rounded-2xl p-6 shadow-lg text-center space-y-4">
            <h2 className="text-lg font-bold text-[#2B2E33] dark:text-white">
              Unable to load workspace
            </h2>
            <p className="text-sm text-neutral-600 dark:text-neutral-300 break-words">
              {friendly}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg bg-[#CF641F] hover:bg-[#b55518] text-white text-sm font-semibold cursor-pointer"
            >
              Reload app
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
