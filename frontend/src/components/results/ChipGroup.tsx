import { useId } from "react";

interface Props {
  label: string;
  options: Array<{ value: string; label: string }>;
  selected: ReadonlySet<string>;
  onToggle: (value: string) => void;
}

/** A labelled row of toggle chips. Each chip is a real button, so Tab and Space work. */
export function ChipGroup({ label, options, selected, onToggle }: Props) {
  const id = useId();
  if (!options.length) return null;
  return (
    <div className="rs-chipgroup" role="group" aria-labelledby={id}>
      <span id={id} className="rs-chip-label">
        {label}
      </span>
      <div className="rs-chip-row">
        {options.map((o) => (
          <button key={o.value} type="button" className="rs-chip" aria-pressed={selected.has(o.value)} onClick={() => onToggle(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
