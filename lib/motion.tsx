"use client";
/* NEXORA motion system — central tokens, presets, magnetic + spotlight
   delegation, cursor ring, cinematic entrance. Transform/opacity only. */
import React, { useEffect } from "react";
import gsap from "gsap";

export const DUR = { micro: 0.16, button: 0.2, component: 0.32, reveal: 0.6, page: 0.45, cinematic: 0.9 } as const;
export const EASE = { out: "power3.out", soft: "power2.out", strong: "power4.out", expo: "expo.out", circ: "circ.out", inOut: "sine.inOut" } as const;
export const STAGGER = { tight: 0.045, base: 0.07, loose: 0.1 } as const;

export function reducedMotion(): boolean {
  if (typeof window === "undefined") return true;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches
    || document.body.dataset.motion === "reduced";
}
const finePointer = () => typeof window !== "undefined" && window.matchMedia("(pointer:fine)").matches;

/** Entrance preset: staggered rise for elements matching selector inside root. */
export function entrance(root: HTMLElement | null, selector: string, opts: { y?: number; delay?: number; stagger?: number; duration?: number } = {}) {
  if (!root || reducedMotion()) return () => {};
  const ctx = gsap.context(() => {
    gsap.fromTo(selector,
      { y: opts.y ?? 24, opacity: 0 },
      { y: 0, opacity: 1, duration: opts.duration ?? DUR.reveal, delay: opts.delay ?? 0,
        stagger: opts.stagger ?? STAGGER.base, ease: EASE.out, clearProps: "transform" });
  }, root);
  return () => ctx.revert();
}

/** Page transition preset for a freshly mounted view container. */
export function pageEnter(el: HTMLElement | null) {
  if (!el || reducedMotion()) return;
  gsap.fromTo(el, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: DUR.page, ease: EASE.out, clearProps: "transform,opacity" });
  const cards = el.querySelectorAll(".card,.panel,.source-card,.file-row,.quick-card,.usage-card");
  if (cards.length && cards.length <= 40) {
    gsap.fromTo(cards, { opacity: 0, y: 16 },
      { opacity: 1, y: 0, duration: DUR.component + 0.18, stagger: STAGGER.tight, ease: EASE.out, clearProps: "transform,opacity", delay: 0.05 });
  }
}

/**
 * MotionRoot — mounted once in the shell:
 *  - cinematic entrance timeline (short; returning users get a minimal fade)
 *  - magnetic delegation for [data-magnetic] (bounded, fine-pointer only)
 *  - spotlight delegation for [data-spotlight] (CSS vars --mx/--my)
 *  - cursor ring enhancement (native cursor retained; Settings toggle;
 *    off on touch / reduced motion)
 * All listeners cleaned up on unmount; gsap.context revert.
 */
export function MotionRoot() {
  useEffect(() => {
    const reduced = reducedMotion();
    const fine = finePointer();
    const cleanups: (() => void)[] = [];

    /* ---- cinematic entrance ---- */
    if (!reduced) {
      const returning = sessionStorage.getItem("nexora-entered") === "1";
      sessionStorage.setItem("nexora-entered", "1");
      const ctx = gsap.context(() => {
        const tl = gsap.timeline({ defaults: { ease: EASE.out } });
        if (returning) {
          tl.fromTo(".main", { opacity: 0 }, { opacity: 1, duration: 0.3, clearProps: "opacity" });
        } else {
          tl.fromTo(".sidebar", { x: -26, opacity: 0 }, { x: 0, opacity: 1, duration: 0.55, clearProps: "transform,opacity" })
            .fromTo(".topbar", { y: -16, opacity: 0 }, { y: 0, opacity: 1, duration: 0.45, clearProps: "transform,opacity" }, "-=0.38")
            .fromTo(".view", { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.6, clearProps: "transform,opacity" }, "-=0.3");
        }
      });
      cleanups.push(() => ctx.revert());
    }

    if (fine && !reduced) {
      /* ---- magnetic ---- */
      let magEl: HTMLElement | null = null;
      const onMagMove = (e: PointerEvent) => {
        const el = (e.target as HTMLElement).closest<HTMLElement>("[data-magnetic]");
        if (magEl && magEl !== el) gsap.to(magEl, { x: 0, y: 0, duration: 0.45, ease: "elastic.out(1,0.45)" });
        magEl = el;
        if (!el) return;
        const r = el.getBoundingClientRect();
        const strength = Number(el.dataset.magnetic || 0.28);
        gsap.to(el, {
          x: (e.clientX - (r.left + r.width / 2)) * strength,
          y: (e.clientY - (r.top + r.height / 2)) * strength,
          duration: 0.35, ease: EASE.soft, overwrite: "auto",
        });
      };
      const onMagLeave = () => { if (magEl) gsap.to(magEl, { x: 0, y: 0, duration: 0.45, ease: "elastic.out(1,0.45)" }); magEl = null; };
      window.addEventListener("pointermove", onMagMove, { passive: true });
      document.documentElement.addEventListener("pointerleave", onMagLeave);
      cleanups.push(() => { window.removeEventListener("pointermove", onMagMove); document.documentElement.removeEventListener("pointerleave", onMagLeave); });

      /* ---- spotlight ---- */
      let raf = 0;
      const onSpot = (e: PointerEvent) => {
        const el = (e.target as HTMLElement).closest<HTMLElement>("[data-spotlight],.source-card,.file-row,.usage-card,.prompt-row");
        if (!el) return;
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => {
          const r = el.getBoundingClientRect();
          el.style.setProperty("--mx", `${e.clientX - r.left}px`);
          el.style.setProperty("--my", `${e.clientY - r.top}px`);
        });
      };
      window.addEventListener("pointermove", onSpot, { passive: true });
      cleanups.push(() => { window.removeEventListener("pointermove", onSpot); cancelAnimationFrame(raf); });

      /* ---- cursor ring (native cursor retained) ---- */
      if (localStorage.getItem("nexora-cursor") !== "off") {
        const ring = document.createElement("div");
        ring.className = "cursor-ring";
        ring.setAttribute("aria-hidden", "true");
        document.body.appendChild(ring);
        const xTo = gsap.quickTo(ring, "x", { duration: 0.32, ease: EASE.soft });
        const yTo = gsap.quickTo(ring, "y", { duration: 0.32, ease: EASE.soft });
        let shown = false;
        const onMove = (e: PointerEvent) => {
          if (!shown) { shown = true; gsap.to(ring, { opacity: 1, duration: 0.25 }); }
          xTo(e.clientX); yTo(e.clientY);
          const interactive = (e.target as HTMLElement).closest("button,a,input,textarea,select,[role='button']");
          ring.classList.toggle("is-hover", !!interactive);
          const text = (e.target as HTMLElement).closest("input,textarea,.md,.code-src,[contenteditable]");
          ring.classList.toggle("is-text", !!text);
        };
        const onDown = () => ring.classList.add("is-down");
        const onUp = () => ring.classList.remove("is-down");
        const onLeave = () => { shown = false; gsap.to(ring, { opacity: 0, duration: 0.2 }); };
        window.addEventListener("pointermove", onMove, { passive: true });
        window.addEventListener("pointerdown", onDown);
        window.addEventListener("pointerup", onUp);
        document.documentElement.addEventListener("pointerleave", onLeave);
        cleanups.push(() => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerdown", onDown);
          window.removeEventListener("pointerup", onUp);
          document.documentElement.removeEventListener("pointerleave", onLeave);
          ring.remove();
        });
      }
    }
    return () => cleanups.forEach((fn) => fn());
  }, []);
  return null;
}
