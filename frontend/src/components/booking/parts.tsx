import { Airplane, Bed, Car, CheckCircle, Clock, MapTrifold, Package, XCircle, type Icon } from "@phosphor-icons/react";
import type { Booking, BookingKind } from "../../api/types";
import { STATUS_LABEL } from "./helpers";

const ICONS: Record<BookingKind, Icon> = { flight: Airplane, hotel: Bed, bundle: Package, car: Car, tour: MapTrifold };

export function KindIcon({ kind, size = 20 }: { kind: BookingKind; size?: number }) {
  const I = ICONS[kind];
  return <I size={size} aria-hidden="true" />;
}

const STATUS_ICON: Record<Booking["status"], Icon> = { pending: Clock, confirmed: CheckCircle, cancelled: XCircle, expired: XCircle };

/** Status as text plus an icon, never colour alone. */
export function StatusChip({ status }: { status: Booking["status"] }) {
  const I = STATUS_ICON[status];
  return (
    <span className={`ac-chip ac-chip-${status}`}>
      <I size={14} weight="bold" aria-hidden="true" />
      {STATUS_LABEL[status]}
    </span>
  );
}
