"""Amadeus Self-Service client and mappers to the API's offer shape."""
from __future__ import annotations

import logging
import re
import time
from datetime import datetime
from typing import Any

import requests

log = logging.getLogger(__name__)

_DURATION = re.compile(r"PT(?:(\d+)H)?(?:(\d+)M)?")


class AmadeusError(Exception):
    pass


def _call(method, url, **kwargs):
    """requests wrapper: network failures and non-JSON replies become AmadeusError."""
    try:
        resp = method(url, **kwargs)
    except requests.RequestException as exc:
        log.error("Amadeus unreachable: %s", exc)
        raise AmadeusError("Could not reach Amadeus") from exc
    return resp


def _post(url, **kwargs):
    return _call(requests.post, url, **kwargs)


def _get(url, **kwargs):
    return _call(requests.get, url, **kwargs)


def _json(resp) -> dict:
    try:
        data = resp.json()
    except ValueError as exc:
        raise AmadeusError("Amadeus returned an unreadable reply") from exc
    return data if isinstance(data, dict) else {}


class AmadeusClient:
    def __init__(self, key: str, secret: str, base_url: str, currency: str = "PHP"):
        if not key or not secret:
            raise AmadeusError("AMADEUS_API_KEY / AMADEUS_API_SECRET are not set")
        self.key, self.secret = key, secret
        self.base_url = base_url.rstrip("/")
        self.currency = currency
        self._token: str | None = None
        self._expires_at = 0.0

    def _auth(self) -> dict[str, str]:
        if not self._token or time.time() > self._expires_at - 30:
            resp = _post(
                f"{self.base_url}/v1/security/oauth2/token",
                data={
                    "grant_type": "client_credentials",
                    "client_id": self.key,
                    "client_secret": self.secret,
                },
                timeout=20,
            )
            if resp.status_code >= 400:
                log.error("Amadeus token request failed (%s)", resp.status_code)
                raise AmadeusError(f"Token request failed ({resp.status_code})")
            data = _json(resp)
            if "access_token" not in data:
                raise AmadeusError("Amadeus sign-in failed")
            self._token = data["access_token"]
            self._expires_at = time.time() + int(data.get("expires_in", 1800))
        return {"Authorization": f"Bearer {self._token}"}

    def search_flights(
        self, origin: str, destination: str, date: str, adults: int, cabin: str, limit: int = 60
    ) -> list[dict[str, Any]]:
        body = {
            "currencyCode": self.currency,
            "originDestinations": [
                {
                    "id": "1",
                    "originLocationCode": origin,
                    "destinationLocationCode": destination,
                    "departureDateTimeRange": {"date": date},
                }
            ],
            "travelers": [{"id": str(i + 1), "travelerType": "ADULT"} for i in range(adults)],
            "sources": ["GDS"],
            "searchCriteria": {
                "maxFlightOffers": limit,
                "flightFilters": {
                    "cabinRestrictions": [{"cabin": cabin, "originDestinationIds": ["1"]}]
                },
            },
        }
        resp = _post(
            f"{self.base_url}/v2/shopping/flight-offers",
            headers=self._auth(),
            json=body,
            timeout=30,
        )
        if resp.status_code >= 400:
            log.error("Amadeus flight search failed (%s): %s", resp.status_code, resp.text[:300])
            raise AmadeusError(f"Flight search failed ({resp.status_code})")
        return _json(resp).get("data", [])

    def search_hotels(self, city_code: str, limit: int = 40) -> list[dict[str, Any]]:
        resp = _get(
            f"{self.base_url}/v2/shopping/hotel-offers",
            headers=self._auth(),
            params={"cityCode": city_code, "page[limit]": limit},
            timeout=20,
        )
        if resp.status_code >= 400:
            log.error("Amadeus hotel search failed (%s): %s", resp.status_code, resp.text[:300])
            raise AmadeusError(f"Hotel search failed ({resp.status_code})")
        return _json(resp).get("data", [])


def _parse_dt(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00")).replace(tzinfo=None)


def _minutes(iso: str | None) -> int | None:
    m = _DURATION.fullmatch(iso or "")
    if not m:
        return None
    return int(m.group(1) or 0) * 60 + int(m.group(2) or 0)


def map_flight_offers(raw: list[dict], passengers: int, currency: str) -> list[dict]:
    """Convert Amadeus flight offers into flat offers priced per passenger."""
    offers: list[dict] = []
    for i, offer in enumerate(raw or []):
        try:
            itinerary = offer["itineraries"][0]
            first, last = itinerary["segments"][0], itinerary["segments"][-1]
            total = float(offer.get("price", {}).get("total") or 0)
            cabin = offer["travelerPricings"][0]["fareDetailsBySegment"][0]["cabin"]
            offers.append(
                {
                    "id": f"a{i}",
                    "kind": "flight",
                    "source": "amadeus",
                    "flightNumber": f"{first.get('carrierCode', '??')} {first.get('number', '')}".strip(),
                    "airline": first.get("carrierCode", "Unknown"),
                    "origin": first["departure"]["iataCode"],
                    "destination": last["arrival"]["iataCode"],
                    "originCity": first["departure"]["iataCode"],
                    "destinationCity": last["arrival"]["iataCode"],
                    "departureTime": _parse_dt(first["departure"]["at"]).isoformat(),
                    "arrivalTime": _parse_dt(last["arrival"]["at"]).isoformat(),
                    "durationMinutes": _minutes(itinerary.get("duration")),
                    "stops": len(itinerary["segments"]) - 1,
                    "price": round(total / max(1, passengers), 2),
                    "currency": currency,
                    "cabin": str(cabin).replace("_", " ").capitalize(),
                    "seatsAvailable": None,
                }
            )
        except (KeyError, IndexError, ValueError, TypeError) as exc:
            log.warning("Skipping flight offer %d: %s", i, exc)
    return offers


def map_hotel_offers(raw: list[dict], currency: str) -> list[dict]:
    offers: list[dict] = []
    for i, offer in enumerate(raw or []):
        try:
            hotel = offer.get("hotel", {})
            address = hotel.get("address", {})
            price = float(offer["offers"][0]["price"]["total"])
            amenities = hotel.get("amenities")
            offers.append(
                {
                    "id": f"a{i}",
                    "kind": "hotel",
                    "source": "amadeus",
                    "name": hotel.get("name") or f"Hotel {i + 1}",
                    "city": hotel.get("cityCode") or address.get("cityName") or "",
                    "country": address.get("countryCode") or "",
                    "stars": int(hotel.get("rating") or 3),
                    "pricePerNight": price,
                    "currency": currency,
                    "description": (hotel.get("description") or {}).get("text", "")
                    if isinstance(hotel.get("description"), dict)
                    else (hotel.get("description") or ""),
                    "amenities": amenities if isinstance(amenities, list) else [],
                    "roomsAvailable": None,
                }
            )
        except (KeyError, IndexError, ValueError, TypeError) as exc:
            log.warning("Skipping hotel offer %d: %s", i, exc)
    return offers
