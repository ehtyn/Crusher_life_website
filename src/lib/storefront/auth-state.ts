export interface AuthFormState {
  error: string | null;
  email?: string;
  fullName?: string;
}

export const AUTH_INITIAL: AuthFormState = { error: null };
