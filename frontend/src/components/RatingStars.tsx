import { useId } from "react";

const PATH = "m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z";

/** A guest rating from 0 to 5, shown in stars (fractions are drawn as partial stars). */
export function RatingStars({ value, size = 14, className = "" }: { value: number; size?: number; className?: string }) {
  const id = useId();
  return (
    <span className={`rating-stars ${className}`} role="img" aria-label={`Rated ${value.toFixed(1)} out of 5`}>
      {Array.from({ length: 5 }, (_, i) => {
        const fill = Math.max(0, Math.min(1, value - i));
        return (
          <svg key={i} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
            <defs>
              <clipPath id={`${id}-${i}`}>
                <rect x="0" y="0" width={24 * fill} height="24" />
              </clipPath>
            </defs>
            <path d={PATH} className="rating-star-off" />
            <path d={PATH} className="rating-star-on" clipPath={`url(#${id}-${i})`} />
          </svg>
        );
      })}
    </span>
  );
}

/** Choose 1 to 5 stars. Works with the keyboard as a radio group. */
export function StarInput({ value, onChange, label = "Your rating" }: { value: number; onChange: (n: number) => void; label?: string }) {
  const name = useId();
  return (
    <fieldset className="star-input">
      <legend>{label}</legend>
      <div className="star-input-row">
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className={n <= value ? "is-on" : ""}>
            <input type="radio" name={name} value={n} checked={value === n} onChange={() => onChange(n)} />
            <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true">
              <path d={PATH} />
            </svg>
            <span className="visually-hidden">{n} star{n === 1 ? "" : "s"}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
