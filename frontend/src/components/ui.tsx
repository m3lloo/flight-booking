import { motion, useReducedMotion } from "motion/react";
import { forwardRef, useEffect, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Link, type LinkProps } from "react-router-dom";
import type { Photo } from "../lib/photos";

/** Sets the document title for the current route. */
export function useTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} | Pasaje` : "Pasaje: flights and stays across Asia";
  }, [title]);
}

/**
 * Link with a sliding underline, after Skiper UI's skiper40 link set
 * (a free component): the line leaves to the right and re-enters from the left.
 */
export function AnimatedLink({ className = "", ...props }: LinkProps) {
  return <Link {...props} className={`alink ${className}`} />;
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "quiet";
  busy?: boolean;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", busy, children, className = "", disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      className={`btn btn-${variant} ${className}`}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...rest}
    >
      {busy ? <span className="spinner" aria-hidden="true" /> : null}
      <span>{children}</span>
    </button>
  );
});

export function LinkButton({ variant = "primary", className = "", ...props }: LinkProps & { variant?: "primary" | "quiet" }) {
  return <Link {...props} className={`btn btn-${variant} ${className}`} />;
}

/** Fades and lifts content in once, when it first enters the viewport. */
export function Reveal({ children, delay = 0, className = "" }: { children: ReactNode; delay?: number; className?: string }) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -8% 0px" }}
      transition={{ duration: 0.6, delay, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  );
}

export function Picture({ photo, className = "", eager = false, sizes = "50vw" }: { photo: Photo; className?: string; eager?: boolean; sizes?: string }) {
  return (
    <div className={`slot ${className}`} data-slot>
      <img
        src={photo.src}
        alt={photo.alt}
        sizes={sizes}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        referrerPolicy="no-referrer"
        style={photo.position ? { objectPosition: photo.position } : undefined}
        onError={(e) => e.currentTarget.remove()}
      />
    </div>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "error"; children: ReactNode }) {
  return (
    <p className={`notice notice-${tone}`} role={tone === "error" ? "alert" : "status"}>
      {children}
    </p>
  );
}

interface FieldProps {
  label: string;
  error?: string;
  hint?: string;
  children: (a: { id: string; "aria-invalid"?: boolean; "aria-describedby"?: string }) => ReactNode;
  id: string;
}

export function Field({ label, error, hint, children, id }: FieldProps) {
  const note = error ?? hint;
  return (
    <div className={`field ${error ? "has-error" : ""}`}>
      <label htmlFor={id}>{label}</label>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": note ? `${id}-note` : undefined })}
      {note ? (
        <span id={`${id}-note`} className="field-note">
          {note}
        </span>
      ) : null}
    </div>
  );
}

export function PageHead({ title, lead, children }: { title: string; lead?: string; children?: ReactNode }) {
  return (
    <header className="page-head">
      <h1>{title}</h1>
      {lead ? <p className="lead">{lead}</p> : null}
      {children}
    </header>
  );
}
