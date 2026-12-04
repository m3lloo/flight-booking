import { animate, splitText, stagger } from "animejs";
import { useReducedMotion } from "motion/react";
import { useEffect, useRef, type ElementType } from "react";
import { useMoney } from "../context/Prefs";

/**
 * anime.js handles the choreography that Motion is not for: text splitting,
 * number tweens and DOM-level stagger. Motion owns layout and presence.
 * Every effect here is skipped under prefers-reduced-motion and cleans up after itself.
 */

/** Words rise out of a clip, one after another. Used once, on the hero headline. */
export function SplitReveal({ as: Tag = "h1", children, className = "" }: { as?: ElementType; children: string; className?: string }) {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el || reduce) return;
    const split = splitText(el, { words: { wrap: "clip" } });
    const anim = animate(split.words, {
      translateY: ["105%", "0%"],
      duration: 900,
      delay: stagger(70, { start: 120 }),
      ease: "outExpo",
    });
    return () => {
      anim.revert();
      split.revert();
    };
  }, [reduce, children]);

  return (
    <Tag ref={ref} className={className} data-split>
      {children}
    </Tag>
  );
}

/** Tweens a price from 0 on mount. The final text is always the real, formatted amount. */
export function CountUp({ value, currency = "PHP", className = "", delay = 0 }: { value: number; currency?: string; className?: string; delay?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduce = useReducedMotion();
  const money = useMoney();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.textContent = money(value, currency);
    if (reduce) return;
    const state = { v: value * 0.6 };
    const anim = animate(state, {
      v: value,
      duration: 800,
      delay,
      ease: "outExpo",
      onUpdate: () => {
        el.textContent = money(Math.round(state.v), currency);
      },
      onComplete: () => {
        el.textContent = money(value, currency);
      },
    });
    return () => {
      anim.revert();
      el.textContent = money(value, currency);
    };
  }, [value, currency, delay, reduce, money]);

  return (
    <span ref={ref} className={className} aria-label={money(value, currency)}>
      {money(value, currency)}
    </span>
  );
}

/** Large decorative word whose letters drop in as it scrolls into view. */
export function LetterDrop({ children, className = "" }: { children: string; className?: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el || reduce) return;
    const split = splitText(el, { chars: { wrap: "clip" } });
    split.chars.forEach((c) => ((c as HTMLElement).style.transform = "translateY(105%)"));
    let anim: ReturnType<typeof animate> | undefined;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        anim = animate(split.chars, { translateY: ["105%", "0%"], duration: 1000, delay: stagger(55), ease: "outExpo" });
      },
      { threshold: 0.3 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      anim?.revert();
      split.revert();
    };
  }, [reduce, children]);

  return (
    <p ref={ref} className={className} aria-hidden="true" data-split>
      {children}
    </p>
  );
}

/** Shakes its child once when `trigger` increments: feedback for a rejected submit. */
export function useShake(trigger: number, selector = ".has-error") {
  const ref = useRef<HTMLFormElement>(null);
  const reduce = useReducedMotion();
  useEffect(() => {
    if (!trigger || reduce || !ref.current) return;
    const targets = ref.current.querySelectorAll(selector);
    if (!targets.length) return;
    const anim = animate(targets, { translateX: [0, -7, 6, -4, 2, 0], duration: 420, ease: "outQuad" });
    return () => {
      anim.revert();
    };
  }, [trigger, reduce, selector]);
  return ref;
}

