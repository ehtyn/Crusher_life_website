"use client";
import { useActionState, useState } from "react";
import { submitInquiry } from "@/lib/inquiries/actions";
import { INITIAL_INQUIRY_STATE, type InquiryFormState } from "@/lib/inquiries/types";

type Mode = "machine" | "engineering";

function Field({
  name,
  label,
  state,
  children,
}: {
  name: keyof InquiryFormState["fieldErrors"];
  label: string;
  state: InquiryFormState;
  children: React.ReactNode;
}) {
  const err = state.fieldErrors[name];
  return (
    <div>
      <label className="label" htmlFor={`inq-${name}`}>
        {label}
      </label>
      {children}
      {err && (
        <p id={`inq-${name}-err`} className="mt-1 text-xs text-danger">
          {err}
        </p>
      )}
    </div>
  );
}

export function InquiryForm({ mode, productSku }: { mode: Mode; productSku?: string }) {
  const [state, action, pending] = useActionState(submitInquiry, INITIAL_INQUIRY_STATE);
  const [type, setType] = useState<"machine_sale" | "machine_repair">("machine_sale");

  if (state.ok) {
    return (
      <div className="notice notice-ok" role="status" data-testid="inquiry-sent">
        Thanks. We have your request and will reply by email.
      </div>
    );
  }

  const invalid = (k: keyof InquiryFormState["fieldErrors"]) =>
    state.fieldErrors[k] ? { "aria-invalid": true as const, "aria-describedby": `inq-${k}-err` } : {};

  return (
    <form action={action} encType="multipart/form-data" className="flex flex-col gap-5" data-testid="inquiry-form">
      {mode === "machine" ? (
        <fieldset>
          <legend className="label">Request</legend>
          <div className="grid grid-cols-2 border border-line-strong">
            {(
              [
                ["machine_sale", "Buy"],
                ["machine_repair", "Repair"],
              ] as const
            ).map(([value, label]) => (
              <label
                key={value}
                className={`flex min-h-11 cursor-pointer items-center justify-center font-mono text-xs uppercase tracking-[0.16em] transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-cobalt-bright ${
                  type === value ? "bg-cobalt text-white" : "text-ice-dim hover:text-ice"
                }`}
              >
                <input
                  type="radio"
                  name="type"
                  value={value}
                  checked={type === value}
                  onChange={() => setType(value)}
                  className="sr-only"
                />
                {label}
              </label>
            ))}
          </div>
          {state.fieldErrors.type && <p className="mt-1 text-xs text-danger">{state.fieldErrors.type}</p>}
        </fieldset>
      ) : (
        <input type="hidden" name="type" value="engineering" />
      )}
      {productSku && <input type="hidden" name="productSku" value={productSku} />}

      <div className="grid gap-5 sm:grid-cols-2">
        <Field name="name" label="Name" state={state}>
          <input id="inq-name" name="name" required maxLength={120} autoComplete="name" className="input" {...invalid("name")} />
        </Field>
        <Field name="email" label="Email" state={state}>
          <input id="inq-email" name="email" type="email" required maxLength={200} autoComplete="email" className="input" {...invalid("email")} />
        </Field>
      </div>
      <Field name="company" label="Company (optional)" state={state}>
        <input id="inq-company" name="company" maxLength={160} autoComplete="organization" className="input" {...invalid("company")} />
      </Field>
      <Field name="message" label={mode === "engineering" ? "What keeps failing" : "Message"} state={state}>
        <textarea id="inq-message" name="message" required maxLength={5000} rows={5} className="textarea" {...invalid("message")} />
      </Field>
      {mode === "engineering" && (
        <Field name="files" label="Photos or drawings (images, PDF)" state={state}>
          <input
            id="inq-files"
            name="files"
            type="file"
            multiple
            accept="image/*,application/pdf"
            className="block w-full border border-dashed border-line-strong bg-carbon-2 p-3 text-sm text-ice-dim file:mr-4 file:cursor-pointer file:border file:border-line-strong file:bg-carbon-3 file:px-3 file:py-2 file:font-mono file:text-xs file:uppercase file:tracking-[0.14em] file:text-ice hover:border-ice-faint"
            {...invalid("files")}
          />
        </Field>
      )}

      {/* Honeypot: real people never see or fill this. */}
      <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
        <label htmlFor="inq-website">Website</label>
        <input id="inq-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>

      {state.error && (
        <div className="notice notice-error" role="alert">
          {state.error}
        </div>
      )}
      <button type="submit" disabled={pending} className="btn btn-primary self-start" data-testid="inquiry-submit">
        {pending ? "Sending" : "Send"}
      </button>
    </form>
  );
}
