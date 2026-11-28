"use client";
import { useEffect, useRef, useState } from "react";

interface Props {
  webm: string;
  mp4: string;
  className?: string;
}

/**
 * Muted looping turntable layered over a still (render the still underneath).
 * Plays only while visible; skipped with reduced motion or save-data; removed on error.
 */
export function Turntable({ webm, mp4, className = "" }: Props) {
  const ref = useRef<HTMLVideoElement>(null);
  const [enabled, setEnabled] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    if (!reduced && !saveData && "IntersectionObserver" in window) setEnabled(true);
  }, []);

  useEffect(() => {
    const v = ref.current;
    if (!enabled || !v) return;
    const fail = () => setEnabled(false);
    const last = v.querySelector("source:last-of-type");
    last?.addEventListener("error", fail);
    v.addEventListener("error", fail);
    const onPlaying = () => setVisible(true);
    v.addEventListener("playing", onPlaying);
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) v.play().catch(fail);
        else v.pause();
      },
      { threshold: 0.25 },
    );
    io.observe(v);
    return () => {
      io.disconnect();
      last?.removeEventListener("error", fail);
      v.removeEventListener("error", fail);
      v.removeEventListener("playing", onPlaying);
    };
  }, [enabled]);

  if (!enabled) return null;
  return (
    <video
      ref={ref}
      muted
      loop
      playsInline
      preload="metadata"
      aria-hidden="true"
      tabIndex={-1}
      className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ${visible ? "opacity-100" : "opacity-0"} ${className}`}
    >
      <source src={webm} type="video/webm" />
      <source src={mp4} type="video/mp4" />
    </video>
  );
}
