"use client";
import { useActionState } from "react";
import { importAliases, type ImportState } from "./actions";

export function ImportForm({ ws }: { ws: string }) {
  const [state, action, pending] = useActionState<ImportState | null, FormData>(importAliases, null);
  return (
    <form action={action} className="card space-y-3 p-4">
      <input type="hidden" name="ws" value={ws} />
      <div>
        <label className="label" htmlFor="csv">CSV: sku,alias_sku,alias_name</label>
        <textarea id="csv" name="csv" className="textarea mono" rows={5} spellCheck={false} />
      </div>
      <div>
        <label className="label" htmlFor="file">or file</label>
        <input id="file" name="file" type="file" accept=".csv,text/csv,text/plain" className="text-sm" />
      </div>
      <button className="btn btn-primary" disabled={pending}>{pending ? "Importing..." : "Import"}</button>
      {state?.error ? <p className="notice notice-error" role="alert">{state.error}</p> : null}
      {state && !state.error ? (
        <div className={`notice ${state.failed.length ? "" : "notice-ok"}`} role="status">
          <p>{state.imported} imported, {state.failed.length} failed</p>
          {state.failed.length ? (
            <ul className="mt-2 max-h-60 list-disc overflow-y-auto pl-5">
              {state.failed.slice(0, 200).map((f, i) => <li key={i}>Line {f.line}: {f.reason}</li>)}
            </ul>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}
