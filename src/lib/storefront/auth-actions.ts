"use server";
import { redirect } from "next/navigation";
import { getAuth } from "../auth";
import { safeNextPath } from "./cart-input";
import type { AuthFormState } from "./auth-state";

function str(form: FormData, key: string): string {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Form: email, password, next. */
export async function signIn(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const email = str(form, "email").trim();
  const password = str(form, "password");
  const next = safeNextPath(str(form, "next"), "/");
  if (!EMAIL_RE.test(email) || !password) return { error: "Enter your email and password.", email };
  const res = await getAuth().signIn(email, password);
  if (!res.ok) return { error: res.error, email };
  redirect(next);
}

/** Form: fullName, email, password (>= 8), next. */
export async function signUp(_prev: AuthFormState, form: FormData): Promise<AuthFormState> {
  const fullName = str(form, "fullName").trim().slice(0, 120);
  const email = str(form, "email").trim();
  const password = str(form, "password");
  const next = safeNextPath(str(form, "next"), "/account");
  if (!fullName) return { error: "Enter your full name.", email, fullName };
  if (!EMAIL_RE.test(email)) return { error: "Enter a valid email.", email, fullName };
  if (password.length < 8) return { error: "Password must be at least 8 characters.", email, fullName };
  const res = await getAuth().signUp({ email, password, fullName });
  if (!res.ok) return { error: res.error, email, fullName };
  redirect(next);
}

export async function signOut(): Promise<void> {
  await getAuth().signOut();
  redirect("/");
}
