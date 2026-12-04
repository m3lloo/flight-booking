import { titleCase } from "./common";

const TONE: Record<string, string> = {
  confirmed: "ok",
  paid: "ok",
  pending: "wait",
  unpaid: "wait",
  partially_refunded: "wait",
  cancelled: "off",
  expired: "off",
  refunded: "off",
  failed: "bad",
};

/** A status label. The text always says the state, colour only adds emphasis. */
export function Chip({ value }: { value: string }) {
  return <span className={`ad-chip ad-chip-${TONE[value] ?? "wait"}`}>{titleCase(value)}</span>;
}
