"use client";
import { useEffect, useRef, useState } from "react";

/** Placeholder logo from the art team; falls back to a text wordmark if the file is missing. */
export function Logo({ className = "" }: { className?: string }) {
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const img = ref.current;
    // An error can fire before hydration; check the loaded state too.
    if (img && img.complete && img.naturalWidth === 0) setFailed(true);
  }, []);
  if (failed) return <Wordmark className={className} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={ref}
      src="/brand/logo.svg"
      alt="Crusher Life"
      width={357}
      height={64}
      className={`h-6 w-auto md:h-7 ${className}`}
      onError={() => setFailed(true)}
    />
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`font-mono text-sm font-bold tracking-[0.22em] text-ice ${className}`}>
      CRUSHER <span className="text-cobalt-bright">LIFE</span>
    </span>
  );
}
