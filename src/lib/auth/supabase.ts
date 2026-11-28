// Supabase Auth provider (AUTH_PROVIDER=supabase). Identity only: the verified user id is
// then used with withUser() against Postgres, so RLS is the same as in local mode.
import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { env } from "../env";
import type { AuthProvider, AuthResult } from "./types";

async function client() {
  if (!env.supabaseUrl || !env.supabaseAnonKey) {
    throw new Error("AUTH_PROVIDER=supabase needs NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY");
  }
  const jar = await cookies();
  return createServerClient(env.supabaseUrl, env.supabaseAnonKey, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) jar.set(name, value, options);
        } catch {
          // Called from a Server Component: cookies are read-only there; middleware refreshes them.
        }
      },
    },
  });
}

export const supabaseAuth: AuthProvider = {
  name: "supabase",

  async getSessionUserId() {
    const sb = await client();
    // getUser() verifies the JWT with Supabase; never trust getSession() alone server-side.
    const { data, error } = await sb.auth.getUser();
    if (error || !data.user) return null;
    return data.user.id;
  },

  async signIn(email, password): Promise<AuthResult> {
    const sb = await client();
    const { data, error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
    if (error || !data.user) return { ok: false, error: "Email or password is wrong." };
    return { ok: true, userId: data.user.id };
  },

  async signUp({ email, password, fullName }): Promise<AuthResult> {
    const sb = await client();
    const { data, error } = await sb.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { full_name: fullName ?? "" }, emailRedirectTo: `${env.siteUrl}/account` },
    });
    if (error || !data.user) return { ok: false, error: error?.message ?? "Could not create the account." };
    return { ok: true, userId: data.user.id };
  },

  async signOut() {
    const sb = await client();
    await sb.auth.signOut();
  },
};
