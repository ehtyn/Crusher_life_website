"use client";
import Link from "next/link";
import { useActionState } from "react";
import { signIn, signUp } from "@/lib/storefront/auth-actions";
import { AUTH_INITIAL } from "@/lib/storefront/auth-state";

export function AuthForm({ mode, next }: { mode: "sign-in" | "sign-up"; next: string }) {
  const [state, action, pending] = useActionState(mode === "sign-in" ? signIn : signUp, AUTH_INITIAL);
  const qs = next && next !== "/" ? `?next=${encodeURIComponent(next)}` : "";
  return (
    <form action={action} className="flex flex-col gap-5">
      <input type="hidden" name="next" value={next} />
      {mode === "sign-up" && (
        <div>
          <label className="label" htmlFor="auth-name">
            Full name
          </label>
          <input id="auth-name" name="fullName" required maxLength={120} autoComplete="name" defaultValue={state.fullName} className="input" />
        </div>
      )}
      <div>
        <label className="label" htmlFor="auth-email">
          Email
        </label>
        <input id="auth-email" name="email" type="email" required autoComplete="email" defaultValue={state.email} className="input" />
      </div>
      <div>
        <label className="label" htmlFor="auth-password">
          Password
        </label>
        <input
          id="auth-password"
          name="password"
          type="password"
          required
          minLength={mode === "sign-up" ? 8 : undefined}
          autoComplete={mode === "sign-up" ? "new-password" : "current-password"}
          className="input"
        />
        {mode === "sign-up" && <p className="tag mt-2">At least 8 characters</p>}
      </div>
      {state.error && (
        <div className="notice notice-error" role="alert">
          {state.error}
        </div>
      )}
      <button type="submit" disabled={pending} className="btn btn-primary w-full" data-testid={`${mode}-submit`}>
        {mode === "sign-in" ? (pending ? "Signing in" : "Sign in") : pending ? "Creating account" : "Create account"}
      </button>
      <p className="tag text-center">
        {mode === "sign-in" ? (
          <Link href={`/sign-up${qs}`} className="hover:text-ice">
            Create an account
          </Link>
        ) : (
          <Link href={`/sign-in${qs}`} className="hover:text-ice">
            Have an account? Sign in
          </Link>
        )}
      </p>
    </form>
  );
}
