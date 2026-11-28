"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

export type HeroState = "off" | "playing" | "on" | "fallback-css" | "fallback-gradient";

interface Props {
  title: string;
  body: string;
  cta: { href: string; label: string };
  /** Where the hero files live. A prop so the fallbacks can be tested without touching public/. */
  basePath?: string;
}

const LIT_AT_SECONDS = 1.2;
const START_TIMEOUT_MS = 4000;

/**
 * Dark hero still -> lights-on video -> lit still.
 * Server HTML: the dark still (LCP) plus readable text. The client adds `hero-js` (inline script, before paint)
 * which hides the text until data-lit is set; a CSS failsafe reveals it anyway after a few seconds.
 */
export function Hero({ title, body, cta, basePath = "/media/hero" }: Props) {
  const rootRef = useRef<HTMLElement>(null);
  const videoBoxRef = useRef<HTMLDivElement>(null);
  const offRef = useRef<HTMLImageElement>(null);
  const onRef = useRef<HTMLImageElement>(null);
  const [state, setState] = useState<HeroState>("off");
  const [lit, setLit] = useState(false);
  const [offMissing, setOffMissing] = useState(false);
  const [onMissing, setOnMissing] = useState(false);
  const [showOnStill, setShowOnStill] = useState(false);
  const [videoEnded, setVideoEnded] = useState(false);

  // Stills that failed before hydration never fire onError for React.
  useEffect(() => {
    const off = offRef.current;
    if (off && off.complete && off.naturalWidth === 0) setOffMissing(true);
  }, []);
  useEffect(() => {
    const img = onRef.current;
    if (showOnStill && img && img.complete && img.naturalWidth === 0) setOnMissing(true);
  }, [showOnStill]);

  useEffect(() => {
    rootRef.current?.classList.add("hero-js");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    if (reduced || saveData) {
      setShowOnStill(true);
      setState("on");
      setLit(true);
      return;
    }

    const box = videoBoxRef.current;
    if (!box) return;
    const mobile = window.matchMedia("(max-width: 767px)").matches;
    const name = mobile ? "hero-lights-on-mobile" : "hero-lights-on";
    const video = document.createElement("video");
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.autoplay = true;
    video.loop = false;
    video.controls = false;
    video.preload = "auto";
    video.setAttribute("muted", "");
    video.setAttribute("playsinline", "");
    video.setAttribute("aria-hidden", "true");
    video.tabIndex = -1;
    video.className = "hero-video";
    for (const [ext, type] of [["webm", "video/webm"], ["mp4", "video/mp4"]] as const) {
      const s = document.createElement("source");
      s.src = `${basePath}/${name}.${ext}`;
      s.type = type;
      video.appendChild(s);
    }
    const lastSource = video.lastElementChild;

    let done = false;
    let started = false;
    const timers: number[] = [];
    const fail = () => {
      if (done || started) return;
      done = true;
      video.remove();
      setState("fallback-css"); // becomes fallback-gradient below when the stills are missing too
      timers.push(window.setTimeout(() => setLit(true), LIT_AT_SECONDS * 1000));
    };
    const onPlaying = () => {
      if (done) return;
      started = true;
      video.classList.add("is-visible");
      setState("playing");
    };
    const onTime = () => {
      const d = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 2.5;
      if (video.currentTime >= Math.min(LIT_AT_SECONDS, d * 0.5)) setLit(true);
    };
    const onEnded = () => {
      done = true;
      setLit(true);
      setVideoEnded(true);
      setShowOnStill(true);
      setState("on");
    };
    video.addEventListener("error", fail);
    lastSource?.addEventListener("error", fail);
    video.addEventListener("playing", onPlaying);
    video.addEventListener("timeupdate", onTime);
    video.addEventListener("ended", onEnded);
    box.appendChild(video);
    const p = video.play();
    if (p) p.catch(fail);
    timers.push(window.setTimeout(fail, START_TIMEOUT_MS));

    return () => {
      done = true;
      timers.forEach(clearTimeout);
      video.removeEventListener("error", fail);
      lastSource?.removeEventListener("error", fail);
      video.removeEventListener("playing", onPlaying);
      video.removeEventListener("timeupdate", onTime);
      video.removeEventListener("ended", onEnded);
      video.pause();
      video.remove();
    };
  }, [basePath]);

  // Reduced motion with no lit still: fall back to the CSS-lit dark still (or gradient).
  let shown: HeroState = state;
  if (state === "on" && onMissing && !videoEnded) shown = "fallback-css";
  if (shown === "fallback-css" && offMissing) shown = "fallback-gradient";

  return (
    <section
      ref={rootRef}
      id="hero"
      data-testid="hero"
      data-hero-state={shown}
      data-lit={lit ? "" : undefined}
      className="hero relative isolate h-[calc(100svh-6rem)] min-h-[34rem] max-h-[64rem] overflow-hidden border-b border-line md:h-[calc(100svh-4rem)]"
      suppressHydrationWarning
    >
      {/* Runs during parsing, before first paint: hide the text only when JS is on. */}
      <script dangerouslySetInnerHTML={{ __html: "document.getElementById('hero').classList.add('hero-js')" }} />
      <div className="absolute inset-0 -z-10" aria-hidden="true">
        <div className="hero-gradient hero-layer-gradient absolute inset-0" />
        {!offMissing && (
          <picture>
            <source media="(max-width: 767px)" srcSet={`${basePath}/hero-off-mobile.webp`} type="image/webp" />
            <img
              ref={offRef}
              src={`${basePath}/hero-off.webp`}
              alt=""
              fetchPriority="high"
              loading="eager"
              decoding="sync"
              onError={() => setOffMissing(true)}
              className="hero-still-off absolute inset-0 h-full w-full object-cover"
            />
          </picture>
        )}
        <div ref={videoBoxRef} className="absolute inset-0" />
        {showOnStill && !onMissing && (
          <picture>
            <source media="(max-width: 767px)" srcSet={`${basePath}/hero-on-mobile.webp`} type="image/webp" />
            <img
              ref={onRef}
              src={`${basePath}/hero-on.webp`}
              alt=""
              decoding="async"
              onError={() => setOnMissing(true)}
              className="absolute inset-0 h-full w-full object-cover"
            />
          </picture>
        )}
        <div className="hero-spot absolute inset-0" />
        <div className="hero-scrim absolute inset-0" />
      </div>

      <div className="shell relative flex h-full flex-col justify-start pt-10 md:justify-end md:pt-0 md:pb-20">
        <div className="hero-copy max-w-3xl md:max-w-[44%]">
          <h1 className="display">{title}</h1>
          <p className="mt-6 max-w-xl text-base leading-relaxed text-ice-dim md:text-lg">{body}</p>
          <div className="mt-8">
            <Link href={cta.href} className="btn btn-primary">
              {cta.label}
              <span aria-hidden="true" className="mono">→</span>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
