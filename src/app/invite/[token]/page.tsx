import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { Flash } from "@/lib/admin/ui";
import { first } from "@/lib/admin/util";
import { acceptInvite } from "./actions";

export const metadata = { title: "Join workspace" };

export default async function InvitePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token } = await params;
  const sp = await searchParams;
  const user = await getCurrentUser();
  const next = encodeURIComponent(`/invite/${token}`);
  return (
    <main className="mx-auto w-full max-w-md px-4 py-12">
      <h1 className="mb-5 text-xl font-semibold tracking-tight">Join workspace</h1>
      <Flash error={first(sp.error)} />
      {user ? (
        <form action={acceptInvite} className="card p-5">
          <input type="hidden" name="token" value={token} />
          <p className="mb-4 text-sm text-ice-dim">Signed in as {user.email}</p>
          <button className="btn btn-primary w-full">Join workspace</button>
        </form>
      ) : (
        <div className="card p-5">
          <p className="mb-4 text-sm text-ice-dim">Sign in or create an account to join.</p>
          <div className="flex flex-wrap gap-3">
            <Link className="btn btn-primary" href={`/sign-in?next=${next}`}>Sign in</Link>
            <Link className="btn" href={`/sign-up?next=${next}`}>Create account</Link>
          </div>
        </div>
      )}
    </main>
  );
}
