"""E-ticket and boarding-pass PDFs, and the confirmation email body.

PDFs use the built-in Helvetica, which only covers Latin-1, so amounts read "PHP 1,200" rather
than with a peso sign, and characters outside Latin-1 in names print as "?".
"""
from __future__ import annotations

import html
import json
from datetime import datetime

from ..models import Booking
from . import checkin

INK = (30, 27, 24)
MUTED = (110, 104, 98)
RULE = (205, 198, 188)
ACCENT = (40, 70, 120)


def _t(text) -> str:
    return str(text if text is not None else "").encode("latin-1", "replace").decode("latin-1")


def php(amount: float) -> str:
    return f"PHP {amount:,.0f}" if float(amount).is_integer() else f"PHP {amount:,.2f}"


def _when(iso: str | None) -> str:
    if not iso:
        return ""
    return datetime.fromisoformat(iso).strftime("%a %d %b %Y, %I:%M %p").replace(" 0", " ")


def _day(d) -> str:
    return d.strftime("%a %d %b %Y") if d else ""


def _pdf():
    from fpdf import FPDF

    pdf = FPDF(unit="mm", format="A4")
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.set_margins(18, 16, 18)
    return pdf


def _qr(pdf, text: str, x: float, y: float, size: float = 30) -> None:
    import segno

    matrix = [list(row) for row in segno.make(text, error="m", boost_error=False).matrix]
    n = len(matrix)
    cell = size / (n + 2)
    pdf.set_fill_color(255, 255, 255)
    pdf.rect(x, y, size, size, style="F")
    pdf.set_fill_color(*INK)
    for r, row in enumerate(matrix):
        for c, v in enumerate(row):
            if v:
                pdf.rect(x + (c + 1) * cell, y + (r + 1) * cell, cell, cell, style="F")


def _heading(pdf, text: str) -> None:
    pdf.set_font("Helvetica", "B", 9)
    pdf.set_text_color(*MUTED)
    pdf.cell(0, 6, _t(text.upper()), new_x="LMARGIN", new_y="NEXT")
    pdf.set_draw_color(*INK)
    pdf.line(pdf.get_x(), pdf.get_y(), 192, pdf.get_y())
    pdf.ln(2)


def _row(pdf, label: str, value: str, bold: bool = False) -> None:
    pdf.set_font("Helvetica", "", 10)
    pdf.set_text_color(*MUTED)
    pdf.cell(45, 6, _t(label))
    pdf.set_font("Helvetica", "B" if bold else "", 10)
    pdf.set_text_color(*INK)
    pdf.multi_cell(0, 6, _t(value), new_x="LMARGIN", new_y="NEXT")


def _masthead(pdf, title: str, ref: str) -> None:
    pdf.set_font("Helvetica", "B", 22)
    pdf.set_text_color(*INK)
    pdf.cell(0, 10, "Pasaje", new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Helvetica", "", 10)
    pdf.set_text_color(*MUTED)
    pdf.cell(0, 6, _t(title), new_x="LMARGIN", new_y="NEXT")
    pdf.ln(2)
    pdf.set_font("Helvetica", "B", 26)
    pdf.set_text_color(*ACCENT)
    pdf.cell(0, 12, _t(ref), new_x="LMARGIN", new_y="NEXT")
    pdf.ln(2)


def eticket_pdf(booking: Booking) -> bytes:
    pdf = _pdf()
    pdf.add_page()
    _masthead(pdf, "E-ticket and itinerary", booking.reference)
    status = booking.status.capitalize()
    pdf.set_font("Helvetica", "B", 10)
    pdf.set_text_color(*INK)
    pdf.cell(0, 6, _t(f"Status: {status}   Payment: {booking.payment_status.replace('_', ' ')}"), new_x="LMARGIN", new_y="NEXT")
    _qr(pdf, f"PASAJE:{booking.reference}", 160, 22, 32)
    pdf.ln(4)

    names = checkin.traveller_names(booking)
    for label, flight in (("Outbound flight", booking.flight), ("Return flight", booking.return_flight)):
        if flight is None:
            continue
        _heading(pdf, label)
        _row(pdf, "Flight", f"{flight.flight_number}, {flight.airline}", True)
        _row(pdf, "Route", f"{flight.origin_city or flight.origin} ({flight.origin}) to {flight.destination_city or flight.destination} ({flight.destination})")
        _row(pdf, "Departs", _when(flight.departure_time.isoformat()))
        _row(pdf, "Arrives", _when(flight.arrival_time.isoformat()))
        _row(pdf, "Cabin", flight.flight_class or "Economy")
        pdf.ln(3)
    if booking.hotel is not None:
        _heading(pdf, "Stay")
        _row(pdf, "Hotel", booking.hotel.name, True)
        _row(pdf, "Where", f"{booking.hotel.city}, {booking.hotel.country}")
        _row(pdf, "Check in", _day(booking.check_in) + " from 2:00 PM")
        _row(pdf, "Check out", _day(booking.check_out) + " by 12:00 PM")
        _row(pdf, "Rooms", f"{booking.rooms} x {(booking.room_type or 'standard').capitalize()}, {booking.passengers} guest(s)")
        pdf.ln(3)
    if booking.car is not None:
        _heading(pdf, "Car rental")
        _row(pdf, "Car", f"{booking.car.name} ({booking.car.category})", True)
        _row(pdf, "Where", f"{booking.car.city}, {booking.car.country}")
        _row(pdf, "Pick-up", _day(booking.check_in) + " from 9:00 AM")
        _row(pdf, "Drop-off", _day(booking.check_out or booking.check_in))
        pdf.ln(3)
    if booking.tour is not None:
        _heading(pdf, "Tour")
        _row(pdf, "Tour", booking.tour.name, True)
        _row(pdf, "Date", _day(booking.check_in))
        _row(pdf, "Meet at", booking.tour.meeting_point or "Details will follow by email")
        _row(pdf, "Travellers", str(booking.passengers))
        pdf.ln(3)

    if booking.booking_type in ("flight", "bundle"):
        _heading(pdf, "Travellers")
        seat_by = {(s.leg, s.passenger_index): s.seat_code for s in booking.seats}
        for i, name in enumerate(names):
            seats = ", ".join(
                f"{leg}: {seat_by[(leg, i)]}" for leg in ("out", "ret") if (leg, i) in seat_by
            )
            _row(pdf, f"Traveller {i + 1}", name + (f"   (seat {seats})" if seats else ""))
        pdf.ln(3)

    if booking.extras:
        _heading(pdf, "Extras")
        for e in booking.extras:
            who = f" - {names[e.passenger_index]}" if e.passenger_index is not None and e.passenger_index < len(names) else ""
            leg = {"out": " (outbound)", "ret": " (return)"}.get(e.leg or "", "")
            details = json.loads(e.details or "{}")
            extra = f" [{', '.join(f'{k}: {v}' for k, v in details.items())}]" if details and e.category == "transfer" else ""
            _row(pdf, php(e.total_price), f"{e.name}{who}{leg}{extra}")
        pdf.ln(3)

    _heading(pdf, "Payment")
    if booking.discount_total:
        _row(pdf, "Discounts", "-" + php(booking.discount_total))
    if booking.points_value:
        _row(pdf, "Points used", f"{booking.points_redeemed:,} points (-{php(booking.points_value)})")
    _row(pdf, "Total", php(booking.total_price), True)
    for p in booking.payments:
        how = f"{p.card_brand.capitalize()} ending {p.card_last4}" if p.card_last4 else p.method.upper()
        _row(pdf, "Paid with", f"{how} - {p.status.replace('_', ' ')}")
    if booking.status == "pending" and booking.payment_due:
        _row(pdf, "Pay by", _when(booking.payment_due.isoformat()), True)
    pdf.ln(3)

    pdf.set_font("Helvetica", "", 8)
    pdf.set_text_color(*MUTED)
    pdf.multi_cell(
        0, 4.5,
        _t(
            f"Booked by {booking.guest_name} ({booking.guest_email}). Keep this reference: with your email it brings "
            "this booking back at any time. Payments in this build are processed in sandbox mode."
        ),
    )
    return bytes(pdf.output())


def boarding_pass_pdf(booking: Booking, leg: str | None = None) -> bytes:
    passes = [p for p in booking.boarding_passes if leg in (None, p.leg)]
    names = checkin.traveller_names(booking)
    pdf = _pdf()
    flights = {f.id: f for f in (booking.flight, booking.return_flight) if f is not None}
    for p in sorted(passes, key=lambda x: (x.leg, x.passenger_index)):
        f = flights[p.flight_id]
        pdf.add_page()
        _masthead(pdf, "Boarding pass", names[p.passenger_index] if p.passenger_index < len(names) else "Traveller")
        _qr(pdf, f"PASAJE:BP:{booking.reference}:{f.flight_number}:{p.passenger_index}:{p.seat_code}", 150, 24, 40)
        _heading(pdf, "Flight")
        _row(pdf, "Flight", f"{f.flight_number}, {f.airline}", True)
        _row(pdf, "From", f"{f.origin_city or f.origin} ({f.origin})")
        _row(pdf, "To", f"{f.destination_city or f.destination} ({f.destination})")
        _row(pdf, "Departs", _when(f.departure_time.isoformat()), True)
        pdf.ln(3)
        _heading(pdf, "Boarding")
        _row(pdf, "Seat", p.seat_code, True)
        _row(pdf, "Gate", p.gate, True)
        _row(pdf, "Boarding group", str(p.boarding_group))
        _row(pdf, "Boarding time", _when(p.boarding_time.isoformat()), True)
        _row(pdf, "Booking", booking.reference)
        pdf.ln(3)
        pdf.set_font("Helvetica", "", 8)
        pdf.set_text_color(*MUTED)
        pdf.multi_cell(0, 4.5, "Gates close 20 minutes before departure. Gate and time can change; check the airport screens.")
    return bytes(pdf.output())


# ── Email bodies ─────────────────────────────────────────


def _summary_lines(booking: Booking) -> list[str]:
    lines = []
    if booking.flight is not None:
        f = booking.flight
        lines.append(f"Flight {f.flight_number}: {f.origin} to {f.destination}, {_when(f.departure_time.isoformat())}")
    if booking.return_flight is not None:
        f = booking.return_flight
        lines.append(f"Return {f.flight_number}: {f.origin} to {f.destination}, {_when(f.departure_time.isoformat())}")
    if booking.hotel is not None:
        lines.append(f"{booking.hotel.name}, {booking.hotel.city}: {_day(booking.check_in)} to {_day(booking.check_out)}")
    if booking.car is not None:
        lines.append(f"{booking.car.name} in {booking.car.city}: {_day(booking.check_in)} to {_day(booking.check_out or booking.check_in)}")
    if booking.tour is not None:
        lines.append(f"{booking.tour.name} in {booking.tour.city}: {_day(booking.check_in)}")
    return lines


def confirmation_email(booking: Booking, base_url: str) -> tuple[str, str, str]:
    """(subject, text, html). A pending booking gets a payment reminder instead."""
    pending = booking.status == "pending"
    subject = (
        f"Complete payment for booking {booking.reference}" if pending else f"Your Pasaje booking {booking.reference} is confirmed"
    )
    items = _summary_lines(booking)
    due = f"Pay by {_when(booking.payment_due.isoformat())} or the booking is released." if pending and booking.payment_due else ""
    manage = f"{base_url.rstrip('/')}/lookup" if base_url else "the Find a booking page"
    text = "\n".join(
        [
            f"Hello {booking.guest_name},",
            "",
            "Your payment is still due." if pending else "Thank you, you are booked.",
            f"Booking reference: {booking.reference}",
            *items,
            f"Total: {php(booking.total_price)}",
            due,
            "",
            f"Manage, cancel or check in at {manage} with your reference and this email address.",
            "Your e-ticket is attached." if not pending else "",
        ]
    ).strip()
    esc = html.escape
    rows = "".join(f"<li>{esc(i)}</li>" for i in items)
    body = f"""<div style="font-family:Georgia,serif;color:#1e1b18;max-width:560px;margin:auto">
<h1 style="font-weight:400;margin-bottom:4px">Pasaje</h1>
<p>Hello {esc(booking.guest_name)},</p>
<p>{'Your payment is still due.' if pending else 'Thank you, you are booked.'}</p>
<p style="font-size:28px;letter-spacing:2px;color:#284678;margin:8px 0"><strong>{esc(booking.reference)}</strong></p>
<ul>{rows}</ul>
<p><strong>Total {esc(php(booking.total_price))}</strong></p>
{f'<p>{esc(due)}</p>' if due else ''}
<p>Manage, cancel or check in on the <em>Find a booking</em> page with your reference and this email address.</p>
</div>"""
    return subject, text, body


def cancellation_email(booking: Booking, refund: float) -> tuple[str, str, str]:
    subject = f"Booking {booking.reference} is cancelled"
    refund_line = f"A refund of {php(refund)} is on its way to your original payment method." if refund > 0 else "No refund applies under the cancellation policy."
    text = f"Hello {booking.guest_name},\n\nBooking {booking.reference} has been cancelled.\n{refund_line}\n"
    body = (
        f'<div style="font-family:Georgia,serif;color:#1e1b18;max-width:560px;margin:auto"><h1 style="font-weight:400">Pasaje</h1>'
        f"<p>Hello {html.escape(booking.guest_name)},</p><p>Booking <strong>{html.escape(booking.reference)}</strong> has been cancelled.</p>"
        f"<p>{html.escape(refund_line)}</p></div>"
    )
    return subject, text, body


def alert_email(label: str, price: float, target: float, link: str) -> tuple[str, str, str]:
    subject = f"Price alert: {label} is now {php(price)}"
    text = f"Good news. {label} has dropped to {php(price)}, at or below your target of {php(target)}.\n{link}\n"
    body = (
        f'<div style="font-family:Georgia,serif;color:#1e1b18;max-width:560px;margin:auto"><h1 style="font-weight:400">Pasaje</h1>'
        f"<p>Good news. <strong>{html.escape(label)}</strong> has dropped to <strong>{html.escape(php(price))}</strong>, "
        f"at or below your target of {html.escape(php(target))}.</p>"
        f'<p><a href="{html.escape(link, quote=True)}">See it now</a></p></div>'
    )
    return subject, text, body
