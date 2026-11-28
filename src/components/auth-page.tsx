import { AuthForm } from "./auth-form";

export function AuthPage({ mode, title, next }: { mode: "sign-in" | "sign-up"; title: string; next: string }) {
  return (
    <main className="shell grid min-h-[70svh] place-items-center py-16">
      <div className="ticks w-full max-w-md border border-line bg-carbon-2 p-6 md:p-10">
        <p className="tag">
          <span className="text-cobalt-bright">CL</span> / Account
        </p>
        <h1 className="mt-4 text-3xl font-bold tracking-tight">{title}</h1>
        <div className="rule mb-8 mt-6" />
        <AuthForm mode={mode} next={next} />
      </div>
    </main>
  );
}
