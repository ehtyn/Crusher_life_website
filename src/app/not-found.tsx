import Link from "next/link";

export default function NotFound() {
  return (
    <main className="shell grid min-h-[60svh] place-items-center py-16 text-center">
      <div>
        <p className="mono text-sm text-cobalt-bright">404</p>
        <h1 className="heading mt-4">Not on the shelf.</h1>
        <Link href="/" className="btn mt-10">
          Home
        </Link>
      </div>
    </main>
  );
}
