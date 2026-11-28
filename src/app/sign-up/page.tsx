import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthPage } from "@/components/auth-page";
import { getCurrentUser } from "@/lib/auth";
import { safeNextPath } from "@/lib/storefront/cart-input";

export const metadata: Metadata = { title: "Create account" };

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const raw = (await searchParams).next;
  const next = safeNextPath(Array.isArray(raw) ? raw[0] : raw, "/account");
  if (await getCurrentUser()) redirect(next);
  return <AuthPage mode="sign-up" title="Create account" next={next} />;
}
