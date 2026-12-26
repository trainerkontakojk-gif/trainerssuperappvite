import React from "react";

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
}

/** Halaman galat bersama, juga dipakai router; galat asli hanya ke konsol. */
export function ErrorPage() {
  return (
    <div className="flex min-h-[60dvh] flex-col items-center justify-center gap-4 p-8">
      <h1 className="text-h2 font-bold text-foreground">
        Halaman gagal ditampilkan
      </h1>
      <p className="max-w-md text-center text-body text-fg2">
        Muat ulang halaman ini. Jika masih gagal, hubungi admin.
      </p>
      <button
        type="button"
        className="min-h-[44px] rounded-[10px] bg-primary px-4 text-label font-medium text-primary-foreground hover:opacity-90"
        onClick={() => window.location.reload()}
      >
        Muat ulang halaman
      </button>
    </div>
  );
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("[ErrorBoundary]", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return <ErrorPage />;
    }
    return this.props.children;
  }
}
