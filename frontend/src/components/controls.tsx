import { CalendarBlank, CaretDown, CaretLeft, CaretRight, Check } from "@phosphor-icons/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

/* ── Shared popover plumbing ─────────────────────────────────────────────
 * One hook owns open state, outside-click, Escape, and flip/align placement,
 * so Select, Combobox and DatePicker behave identically. */

interface Placement {
  up: boolean;
  right: boolean;
}

function usePopover(width = 0) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<Placement>({ up: false, right: false });
  const root = useRef<HTMLDivElement>(null);

  const measure = useCallback(() => {
    const r = root.current?.getBoundingClientRect();
    if (!r) return;
    const below = window.innerHeight - r.bottom;
    setPlace({ up: below < 320 && r.top > below, right: width > 0 && r.left + width > window.innerWidth - 16 });
  }, [width]);

  useLayoutEffect(() => {
    if (open) measure();
  }, [open, measure]);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", down);
    return () => document.removeEventListener("pointerdown", down);
  }, [open]);

  return { open, setOpen, place, root };
}

function useMenuMotion(place: Placement) {
  const reduce = useReducedMotion();
  const dy = place.up ? 6 : -6;
  return {
    initial: reduce ? { opacity: 0 } : { opacity: 0, y: dy, scale: 0.97 },
    animate: { opacity: 1, y: 0, scale: 1 },
    exit: reduce ? { opacity: 0 } : { opacity: 0, y: dy, scale: 0.98 },
    transition: { type: "spring" as const, stiffness: 520, damping: 34, mass: 0.7 },
    style: { transformOrigin: place.up ? "bottom" : "top" },
  };
}

/* ── Select ─────────────────────────────────────────────────────────────── */

export interface Option {
  value: string;
  label: string;
  hint?: string;
}

interface SelectProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  options: Option[];
  placeholder?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
  className?: string;
}

export function Select({ id, value, onChange, options, placeholder = "Choose", className = "", ...aria }: SelectProps) {
  const { open, setOpen, place, root } = usePopover();
  const listId = useId();
  const hlId = useId();
  const reduce = useReducedMotion();
  const motionProps = useMenuMotion(place);
  const selected = options.findIndex((o) => o.value === value);
  const [active, setActive] = useState(Math.max(selected, 0));
  const typed = useRef({ text: "", t: 0 });
  const list = useRef<HTMLUListElement>(null);

  const show = () => {
    setActive(Math.max(selected, 0));
    setOpen(true);
  };
  const pick = (i: number) => {
    const o = options[i];
    if (o) onChange(o.value);
    setOpen(false);
  };

  useEffect(() => {
    if (open) list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    const last = options.length - 1;
    switch (e.key) {
      case "ArrowDown":
      case "ArrowUp": {
        e.preventDefault();
        if (!open) return show();
        setActive((i) => Math.min(last, Math.max(0, i + (e.key === "ArrowDown" ? 1 : -1))));
        return;
      }
      case "Home":
      case "End":
        if (open) {
          e.preventDefault();
          setActive(e.key === "Home" ? 0 : last);
        }
        return;
      case "Enter":
      case " ":
        if (e.key === " " && typed.current.text) break;
        e.preventDefault();
        return open ? pick(active) : show();
      case "Escape":
        if (open) {
          e.preventDefault();
          e.stopPropagation();
          setOpen(false);
        }
        return;
      case "Tab":
        setOpen(false);
        return;
    }
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
      const now = Date.now();
      typed.current.text = now - typed.current.t > 700 ? e.key.toLowerCase() : typed.current.text + e.key.toLowerCase();
      typed.current.t = now;
      const hit = options.findIndex((o) => o.label.toLowerCase().startsWith(typed.current.text));
      if (hit >= 0) {
        if (!open) show();
        setActive(hit);
      }
    }
  }

  const current = options[selected];

  return (
    <div className={`cx ${className}`} ref={root} data-open={open || undefined}>
      <button
        type="button"
        id={id}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        className="cx-trigger"
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        {...aria}
      >
        <span className={current ? "cx-value" : "cx-value cx-placeholder"}>{current ? current.label : placeholder}</span>
        <CaretDown className="cx-caret" size={16} weight="regular" aria-hidden="true" />
      </button>
      <AnimatePresence>
        {open ? (
          <motion.ul
            ref={list}
            id={listId}
            role="listbox"
            tabIndex={-1}
            className={`cx-menu ${place.up ? "is-up" : ""}`}
            {...motionProps}
          >
            {options.map((o, i) => (
              <li
                key={o.value || "__empty"}
                id={`${listId}-${i}`}
                data-i={i}
                role="option"
                aria-selected={i === selected}
                className="cx-option"
                onPointerEnter={() => setActive(i)}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => pick(i)}
              >
                {active === i ? (
                  <motion.span
                    layoutId={hlId}
                    className="cx-hl"
                    transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 600, damping: 40 }}
                  />
                ) : null}
                <span className="cx-label">{o.label}</span>
                {o.hint ? <span className="cx-hint">{o.hint}</span> : null}
                {i === selected ? <Check className="cx-check" size={14} weight="bold" aria-hidden="true" /> : null}
              </li>
            ))}
          </motion.ul>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/* ── Combobox: free text with custom suggestions ────────────────────────── */

interface ComboProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  suggestions: Option[];
  placeholder?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}

export function Combobox({ id, value, onChange, suggestions, placeholder, ...aria }: ComboProps) {
  const { open, setOpen, place, root } = usePopover();
  const listId = useId();
  const motionProps = useMenuMotion(place);
  const [active, setActive] = useState(0);

  const matches = useMemo(() => {
    const q = value.trim().toLowerCase();
    const list = q ? suggestions.filter((s) => s.label.toLowerCase().includes(q)) : suggestions;
    return list.filter((s) => s.label.toLowerCase() !== q);
  }, [value, suggestions]);

  const visible = open && matches.length > 0;

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return setOpen(true);
      setActive((i) => (i + (e.key === "ArrowDown" ? 1 : -1) + matches.length) % Math.max(matches.length, 1));
    } else if (e.key === "Enter" && visible) {
      e.preventDefault();
      onChange(matches[active]?.label ?? value);
      setOpen(false);
    } else if (e.key === "Escape" && open) {
      e.stopPropagation();
      setOpen(false);
    }
  }

  return (
    <div className="cx cx-combo" ref={root} data-open={visible || undefined}>
      <input
        id={id}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={visible}
        aria-controls={listId}
        aria-activedescendant={visible ? `${listId}-${active}` : undefined}
        autoComplete="off"
        className="cx-trigger cx-input"
        placeholder={placeholder}
        value={value}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          onChange(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
        {...aria}
      />
      <AnimatePresence>
        {visible ? (
          <motion.ul id={listId} role="listbox" className={`cx-menu ${place.up ? "is-up" : ""}`} {...motionProps}>
            {matches.map((o, i) => (
              <li
                key={o.value}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                className="cx-option"
                data-active={i === active || undefined}
                onPointerEnter={() => setActive(i)}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange(o.label);
                  setOpen(false);
                }}
              >
                <span className="cx-label">{o.label}</span>
                {o.hint ? <span className="cx-hint">{o.hint}</span> : null}
              </li>
            ))}
          </motion.ul>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/* ── DatePicker ─────────────────────────────────────────────────────────────
 * All maths is done on UTC calendar days so a browser time zone can never
 * move a date. Values are ISO yyyy-mm-dd strings, matching the old inputs. */

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const parse = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return { y, m: m - 1, d };
};
const addDays = (s: string, n: number) => {
  const { y, m, d } = parse(s);
  const t = new Date(Date.UTC(y, m, d + n));
  return iso(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate());
};
const monthLabel = (y: number, m: number) =>
  new Date(Date.UTC(y, m, 1)).toLocaleDateString("en-PH", { timeZone: "UTC", month: "long", year: "numeric" });
const niceDate = (s: string) =>
  new Date(`${s}T00:00:00Z`).toLocaleDateString("en-PH", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric" });
const WEEK = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

function localToday() {
  const d = new Date();
  return iso(d.getFullYear(), d.getMonth(), d.getDate());
}

interface DateProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  placeholder?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}

export function DatePicker({ id, value, onChange, min, placeholder = "Choose a date", ...aria }: DateProps) {
  const { open, setOpen, place, root } = usePopover(320);
  const motionProps = useMenuMotion(place);
  const reduce = useReducedMotion();
  const today = localToday();
  const start = value || (min && min > today ? min : today);
  const [focus, setFocus] = useState(start);
  const [dir, setDir] = useState(1);
  const grid = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const view = parse(focus);

  const show = () => {
    setFocus(start);
    setOpen(true);
  };
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) trigger.current?.focus();
  };
  const disabled = (s: string) => (min ? s < min : false);

  function move(next: string, d = 1) {
    if (min && next < min) next = min;
    setDir(d);
    setFocus(next);
  }

  useEffect(() => {
    if (open) grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true });
  }, [open, focus]);

  const cells = useMemo(() => {
    const first = new Date(Date.UTC(view.y, view.m, 1)).getUTCDay();
    const total = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate();
    return [...Array<null>(first).fill(null), ...Array.from({ length: total }, (_, i) => iso(view.y, view.m, i + 1))];
  }, [view.y, view.m]);

  function onGridKey(e: KeyboardEvent<HTMLDivElement>) {
    const map: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, PageUp: -30, PageDown: 30 };
    if (e.key in map) {
      e.preventDefault();
      const n = map[e.key];
      move(e.shiftKey && Math.abs(n) === 30 ? addDays(focus, n * 12) : addDays(focus, n), n < 0 ? -1 : 1);
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      const dow = new Date(`${focus}T00:00:00Z`).getUTCDay();
      move(addDays(focus, e.key === "Home" ? -dow : 6 - dow));
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  }

  const prevMonth = () => move(iso(view.m === 0 ? view.y - 1 : view.y, view.m === 0 ? 11 : view.m - 1, 1), -1);
  const nextMonth = () => move(iso(view.m === 11 ? view.y + 1 : view.y, view.m === 11 ? 0 : view.m + 1, 1), 1);
  const canPrev = !min || iso(view.y, view.m, 1) > min;
  const key = `${view.y}-${view.m}`;

  return (
    <div className="cx" ref={root} data-open={open || undefined}>
      <button
        ref={trigger}
        type="button"
        id={id}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="cx-trigger"
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            show();
          }
        }}
        {...aria}
      >
        <span className={value ? "cx-value" : "cx-value cx-placeholder"}>{value ? niceDate(value) : placeholder}</span>
        <CalendarBlank className="cx-caret" size={17} weight="regular" aria-hidden="true" />
      </button>
      <AnimatePresence>
        {open ? (
          <motion.div
            role="dialog"
            aria-label="Choose a date"
            className={`cx-menu cx-cal ${place.up ? "is-up" : ""} ${place.right ? "is-right" : ""}`}
            {...motionProps}
          >
            <div className="cal-head">
              <button type="button" className="cal-nav" onClick={prevMonth} disabled={!canPrev} aria-label="Previous month">
                <CaretLeft size={16} weight="bold" aria-hidden="true" />
              </button>
              <div className="cal-title" aria-live="polite">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={key}
                    initial={reduce ? { opacity: 0 } : { opacity: 0, x: dir * 14 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={reduce ? { opacity: 0 } : { opacity: 0, x: dir * -14 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  >
                    {monthLabel(view.y, view.m)}
                  </motion.span>
                </AnimatePresence>
              </div>
              <button type="button" className="cal-nav" onClick={nextMonth} aria-label="Next month">
                <CaretRight size={16} weight="bold" aria-hidden="true" />
              </button>
            </div>
            <div className="cal-week" aria-hidden="true">
              {WEEK.map((w) => (
                <span key={w}>{w}</span>
              ))}
            </div>
            <div className="cal-grid" role="grid" aria-label={monthLabel(view.y, view.m)} ref={grid} onKeyDown={onGridKey}>
              {cells.map((c, i) =>
                c ? (
                  <button
                    key={c}
                    type="button"
                    role="gridcell"
                    tabIndex={c === focus ? 0 : -1}
                    disabled={disabled(c)}
                    aria-selected={c === value}
                    aria-current={c === today ? "date" : undefined}
                    aria-label={niceDate(c)}
                    className="cal-day"
                    onClick={() => {
                      onChange(c);
                      close();
                    }}
                  >
                    {parse(c).d}
                  </button>
                ) : (
                  <span key={`b${i}`} aria-hidden="true" />
                ),
              )}
            </div>
            <div className="cal-foot">
              <button
                type="button"
                className="cal-link"
                disabled={disabled(today)}
                onClick={() => {
                  onChange(today);
                  close();
                }}
              >
                Today
              </button>
              {value ? (
                <button
                  type="button"
                  className="cal-link"
                  onClick={() => {
                    onChange("");
                    close();
                  }}
                >
                  Clear
                </button>
              ) : null}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
