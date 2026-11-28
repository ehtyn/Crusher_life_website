// Local email/password auth for development, tests and CI. Stores users in the
// auth.users shim and passwords in local_auth.credentials (see supabase/local/auth_shim.sql).
import "server-only";
import { cookies } from "next/headers";
import { env } from "../env";
import { q1, withService } from "../db";
import { hashPassword, verifyPassword } from "./password";
import { signSession, verifySession } from "./session-token";
import type { AuthProvider, AuthResult } from "./types";

export const SESSION_COOKIE = "cl_session";

async function setSessionCookie(userId: string) {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, signSession(userId, env.sessionSecret), {
    httpOnly: true,
    sameSite: "lax",
    secure: env.siteUrl.startsWith("https://"),
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
}

export const localAuth: AuthProvider = {
  name: "local",

  async getSessionUserId() {
    const jar = await cookies();
    return verifySession(jar.get(SESSION_COOKIE)?.value, env.sessionSecret);
  },

  async signIn(email, password): Promise<AuthResult> {
    const row = await withService((db) =>
      q1<{ id: string; password_hash: string }>(
        db,
        `select u.id, c.password_hash from auth.users u
         join local_auth.credentials c on c.user_id = u.id
         where lower(u.email) = lower($1)`,
        [email.trim()],
      ),
    );
    if (!row || !(await verifyPassword(password, row.password_hash))) {
      return { ok: false, error: "Email or password is wrong." };
    }
    await setSessionCookie(row.id);
    return { ok: true, userId: row.id };
  },

  async signUp({ email, password, fullName }): Promise<AuthResult> {
    const normalized = email.trim().toLowerCase();
    const hash = await hashPassword(password);
    const created = await withService(async (db) => {
      const existing = await q1(db, "select 1 from auth.users where lower(email) = $1", [normalized]);
      if (existing) return null;
      const user = await q1<{ id: string }>(
        db,
        "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
        [normalized, JSON.stringify({ full_name: fullName ?? "" })],
      );
      await db.query("insert into local_auth.credentials (user_id, password_hash) values ($1, $2)", [user!.id, hash]);
      return user!.id;
    });
    if (!created) return { ok: false, error: "An account with that email already exists." };
    await setSessionCookie(created);
    return { ok: true, userId: created };
  },

  async signOut() {
    const jar = await cookies();
    jar.delete(SESSION_COOKIE);
  },
};

/** Used by seed scripts and tests: create a local user directly. */
export async function createLocalUser(
  db: import("../db").Db,
  input: { email: string; password: string; fullName?: string | null },
): Promise<string> {
  const user = await q1<{ id: string }>(
    db,
    "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
    [input.email.toLowerCase(), JSON.stringify({ full_name: input.fullName ?? "" })],
  );
  await db.query("insert into local_auth.credentials (user_id, password_hash) values ($1, $2)", [
    user!.id,
    await hashPassword(input.password),
  ]);
  return user!.id;
}
