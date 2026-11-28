export type AuthResult = { ok: true; userId: string } | { ok: false; error: string };

/** Identity provider. Only knows "who is this cookie"; profile/workspace come from our DB. */
export interface AuthProvider {
  readonly name: "local" | "supabase";
  /** User id from the request cookies, or null. Must verify (never trust an unsigned id). */
  getSessionUserId(): Promise<string | null>;
  signIn(email: string, password: string): Promise<AuthResult>;
  signUp(input: { email: string; password: string; fullName: string | null }): Promise<AuthResult>;
  signOut(): Promise<void>;
}
