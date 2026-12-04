import type { AdminField, AdminRow } from "../../api/types";
import { money } from "../../lib/format";
import { dateTimeText } from "./common";

const plain = new Intl.NumberFormat("en-PH", { maximumFractionDigits: 2 });

export type Cell = AdminRow[string] | undefined;

/** Text for a table cell or read-only value, by field type. */
export function formatValue(f: AdminField, v: Cell): string {
  if (v === null || v === undefined || v === "") return "";
  switch (f.type) {
    case "bool":
      return v ? "Yes" : "No";
    case "int":
      return typeof v === "number" ? plain.format(v) : String(v);
    case "float":
      if (typeof v !== "number") return String(v);
      return /\(PHP\)/i.test(f.label) ? money(v) : plain.format(v);
    case "datetime":
    case "date":
      return dateTimeText(String(v));
    default:
      return String(v);
  }
}

export function isNumeric(f: AdminField): boolean {
  return f.type === "int" || f.type === "float";
}
