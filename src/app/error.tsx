"use client";
import Link from "next/link";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="shell grid min-h-[60svh] place-items-center py-16 text-center">
      <div>
        <p className="mono text-sm text-danger">Error</p>
        <h1 className="heading mt-4">Something broke. Try again.</h1>
        <div className="mt-10 flex justify-center gap-3">
          <button type="button" onClick={reset} className="btn btn-primary">
            Retry
          </button>
          <Link href="/" className="btn">
            Home
          </Link>
        </div>
      </div>
    </main>
  );
}
