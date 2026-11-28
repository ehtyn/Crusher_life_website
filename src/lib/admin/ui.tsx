import type { ReactNode } from "react";

export function Flash({ error, ok }: { error?: string; ok?: string }) {
  return (
    <>
      {error ? <p className="notice notice-error mb-4" role="alert">{error.slice(0, 300)}</p> : null}
      {ok ? <p className="notice notice-ok mb-4" role="status">{ok.slice(0, 300)}</p> : null}
    </>
  );
}

export function Scroll({ children }: { children: ReactNode }) {
  return <div className="card overflow-x-auto">{children}</div>;
}

export function H1({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-xl font-semibold tracking-tight">{children}</h1>
      {right}
    </div>
  );
}

export function H2({ children }: { children: ReactNode }) {
  return <h2 className="mb-3 mt-8 text-sm font-semibold uppercase tracking-wider text-ice-dim">{children}</h2>;
}

export function Field({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label className="label">{label}{children}</label>
    </div>
  );
}

export const when = (iso: Date | string | null | undefined) =>
  iso ? new Date(iso).toISOString().slice(0, 16).replace("T", " ") : "";
