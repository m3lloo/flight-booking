import { Airplane, Bed, Car, Compass, Package } from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import { api } from "../../api/client";
import type { AdminBooking, BookingKind, BookingStatus, PaymentStatus } from "../../api/types";
import { money } from "../../lib/format";
import { Chip } from "./Chip";
import { BookingDialog } from "./BookingDialog";
import { EmptyState, ErrorState, Pager, SearchBox, SkeletonRows, dateTimeText, stampText, titleCase, useDebounced, useLoad } from "./common";

const PAGE_SIZE = 20;

const KIND_ICON: Record<BookingKind, ReactNode> = {
  flight: <Airplane size={16} aria-hidden="true" />,
  hotel: <Bed size={16} aria-hidden="true" />,
  car: <Car size={16} aria-hidden="true" />,
  tour: <Compass size={16} aria-hidden="true" />,
  bundle: <Package size={16} aria-hidden="true" />,
};

const STATUSES: BookingStatus[] = ["pending", "confirmed", "cancelled", "expired"];
const PAYMENTS: PaymentStatus[] = ["unpaid", "pending", "paid", "partially_refunded", "refunded", "failed"];
const TYPES: BookingKind[] = ["flight", "hotel", "car", "tour", "bundle"];

function dates(b: AdminBooking): string {
  if (b.type === "flight" || b.type === "bundle") {
    const dep = b.item?.departureTime;
    return dep ? dateTimeText(dep) : "";
  }
  if (b.checkIn && b.checkOut) return `${dateTimeText(b.checkIn)} to ${dateTimeText(b.checkOut)}`;
  return b.checkIn ? dateTimeText(b.checkIn) : "";
}

function Filter({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: string[] }) {
  return (
    <label className="ad-filter">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">All</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {titleCase(o)}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Bookings() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [payment, setPayment] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const dq = useDebounced(q.trim());

  const { data, error, loading, reload } = useLoad(
    () => api.admin.bookings({ q: dq || undefined, status: status || undefined, type: type || undefined, payment: payment || undefined, page, pageSize: PAGE_SIZE }),
    [dq, status, type, payment, page],
  );

  const reset = (set: (v: string) => void) => (v: string) => {
    set(v);
    setPage(1);
  };

  return (
    <div className="ad-stack">
      <div className="ad-toolbar ad-toolbar-wrap">
        <SearchBox
          value={q}
          onChange={(v) => {
            setQ(v);
            setPage(1);
          }}
          label="Search bookings"
          placeholder="Reference, email or name"
        />
        <Filter label="Status" value={status} onChange={reset(setStatus)} options={STATUSES} />
        <Filter label="Type" value={type} onChange={reset(setType)} options={TYPES} />
        <Filter label="Payment" value={payment} onChange={reset(setPayment)} options={PAYMENTS} />
      </div>
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {!data && !error ? <SkeletonRows /> : null}
      {data && !error ? (
        data.items.length === 0 ? (
          <EmptyState title="No bookings match">
            {q || status || type || payment ? "Clear the search or filters to see every booking." : "Bookings will appear here as guests check out."}
          </EmptyState>
        ) : (
          <div className={`ad-scroll ${loading ? "ad-dim" : ""}`} role="region" aria-label="Bookings table" tabIndex={0} aria-busy={loading}>
            <table className="ad-table">
              <caption className="visually-hidden">Bookings, newest first. Select a row to open it.</caption>
              <thead>
                <tr>
                  <th scope="col">Reference</th>
                  <th scope="col">Type</th>
                  <th scope="col">Guest</th>
                  <th scope="col">Dates</th>
                  <th scope="col" className="ad-num">
                    Total
                  </th>
                  <th scope="col">Status</th>
                  <th scope="col">Payment</th>
                  <th scope="col">Created</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((b) => (
                  <tr key={b.reference} className="ad-row-click" onClick={() => setOpen(b.reference)}>
                    <th scope="row">
                      <button type="button" className="ad-link" onClick={(e) => { e.stopPropagation(); setOpen(b.reference); }}>
                        {b.reference}
                      </button>
                    </th>
                    <td>
                      <span className="ad-kind">
                        {KIND_ICON[b.type]} {titleCase(b.type)}
                      </span>
                    </td>
                    <td>
                      <span className="ad-guest">{b.guestName}</span>
                      <span className="ad-sub">{b.guestEmail}</span>
                    </td>
                    <td>{dates(b)}</td>
                    <td className="ad-num">{money(b.totalPrice, b.currency)}</td>
                    <td>
                      <Chip value={b.status} />
                    </td>
                    <td>
                      <Chip value={b.paymentStatus} />
                    </td>
                    <td>{stampText(b.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : null}
      {data ? <Pager page={page} pageSize={PAGE_SIZE} total={data.total} onPage={setPage} noun="bookings" /> : null}
      {open ? <BookingDialog reference={open} onClose={() => setOpen(null)} onChanged={reload} /> : null}
    </div>
  );
}
