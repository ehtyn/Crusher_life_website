"use client";
import { useEffect, useRef, useState } from "react";

interface Props {
  /** URLs to try in order; the CSS placeholder shows when all fail (or none given). */
  sources: string[];
  /** Placeholder caption, e.g. the category label. */
  label: string;
  /** Decorative by default. */
  alt?: string;
  priority?: boolean;
  sizes?: string;
  className?: string;
  fit?: "cover" | "contain";
}

/** Image that degrades through its sources to a machined CSS placeholder. Never a broken icon. */
export function ProductImage({ sources, label, alt = "", priority = false, className = "", fit = "cover" }: Props) {
  const [idx, setIdx] = useState(0);
  const ref = useRef<HTMLImageElement>(null);
  const src = sources[idx];

  useEffect(() => {
    const img = ref.current;
    // The error may have fired before hydration attached onError.
    if (img && img.complete && img.naturalWidth === 0) setIdx((i) => i + 1);
  }, [idx]);

  return (
    <div className={`relative overflow-hidden bg-carbon-2 ${className}`}>
      <Placeholder label={label} />
      {src && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={src}
          ref={ref}
          src={src}
          alt={alt}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : undefined}
          decoding="async"
          onError={() => setIdx((i) => i + 1)}
          className={`absolute inset-0 h-full w-full ${fit === "cover" ? "object-cover" : "object-contain"}`}
        />
      )}
    </div>
  );
}

export function Placeholder({ label }: { label: string }) {
  return (
    <div aria-hidden="true" className="media-placeholder absolute inset-0 flex items-end justify-between p-3">
      <span className="tag">{label}</span>
      <svg width="28" height="28" viewBox="0 0 28 28" className="text-line-strong" fill="none" stroke="currentColor" strokeWidth="1">
        <circle cx="14" cy="14" r="9" />
        <path d="M14 0v8M14 20v8M0 14h8M20 14h8" />
      </svg>
    </div>
  );
}
