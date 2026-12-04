import { Minus, Plus } from "@phosphor-icons/react";

interface Props {
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
  /** Names the control for screen readers, e.g. "Rooms". */
  label: string;
}

/** A number with minus and plus buttons. Touch targets are 44px. */
export function Stepper({ value, min, max, onChange, label }: Props) {
  return (
    <div className="ck-stepper" role="group" aria-label={label}>
      <button type="button" className="ck-step" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label={`Fewer: ${label}`}>
        <Minus size={16} weight="bold" aria-hidden="true" />
      </button>
      <output className="ck-step-value num" aria-live="polite">
        {value}
      </output>
      <button type="button" className="ck-step" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={`More: ${label}`}>
        <Plus size={16} weight="bold" aria-hidden="true" />
      </button>
    </div>
  );
}
