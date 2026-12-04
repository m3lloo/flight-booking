import { Gauge, MagnifyingGlass, SignOut } from "@phosphor-icons/react";
import { useCallback, useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { Booking, User } from "../api/types";
import { Alerts } from "../components/account/Alerts";
import { LoyaltyCard } from "../components/account/LoyaltyCard";
import { Profile } from "../components/account/Profile";
import { SavedSearches } from "../components/account/SavedSearches";
import { Trips } from "../components/account/Trips";
import { useLoad } from "../components/account/useLoad";
import { SearchPanel } from "../components/SearchPanel";
import { Button, LinkButton, Reveal, useTitle } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { clearTrips, loadTrips } from "../lib/trips";

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

/** Trips for the signed-in account. Bookings kept in this browser by older versions are claimed once. */
function useTrips(user: User | null) {
  const [trips, setTrips] = useState<Booking[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const userId = user?.id ?? null;

  useEffect(() => {
    if (userId === null) return;
    let live = true;
    setError(null);
    (async () => {
      const saved = loadTrips(userId);
      if (saved.length) {
        await Promise.all(saved.map((s) => api.claim(s.reference, s.email).catch(() => undefined)));
        clearTrips(userId);
      }
      const r = await api.trips();
      if (live) setTrips(r.trips);
    })().catch((e: unknown) => {
      if (live) setError(e instanceof ApiError ? e.message : "Could not load your trips. Check your connection.");
    });
    return () => {
      live = false;
    };
  }, [userId, attempt]);

  return { trips, error, retry: useCallback(() => setAttempt((n) => n + 1), []) };
}

export default function Account() {
  useTitle("My trips");
  const { user, ready, signOut, setUser } = useAuth();
  const navigate = useNavigate();
  const [renamed, setRenamed] = useState<string | null>(null);
  const enabled = Boolean(user);

  const { trips, error: tripsError, retry: retryTrips } = useTrips(user);
  const loyalty = useLoad(() => api.loyalty(), enabled);
  const searches = useLoad(async () => (await api.savedSearches()).searches, enabled);
  const alerts = useLoad(async () => (await api.alerts()).alerts, enabled);

  if (!ready) return <div className="container page" aria-busy="true" />;
  if (!user) return <Navigate to="/login" replace />;

  const shown = renamed ?? user.name;
  const first = (shown || user.email.split("@")[0]).split(" ")[0];
  const upcoming = (trips ?? []).filter((t) => t.status === "confirmed" || t.status === "pending").length;

  return (
    <div className="container page account">
      <header className="account-head">
        <Reveal>
          <p className="muted">{greeting()}</p>
          <h1 className="account-title">{first}, where to next?</h1>
        </Reveal>
        <dl className="account-stats">
          <div>
            <dt>Active bookings</dt>
            <dd className="num">{trips ? upcoming : "-"}</dd>
          </div>
          <div>
            <dt>Points</dt>
            <dd className="num">{loyalty.data ? loyalty.data.balance.toLocaleString("en-PH") : "-"}</dd>
          </div>
        </dl>
      </header>

      <Reveal delay={0.05}>
        <SearchPanel className="account-search" />
      </Reveal>

      <div className="account-grid">
        <div className="ac-stack">
          <Trips trips={trips} error={tripsError} onRetry={retryTrips} />
          <SavedSearches
            items={searches.data}
            error={searches.error}
            onRetry={searches.reload}
            onDeleted={(id) => searches.setData((l) => (l ?? []).filter((s) => s.id !== id))}
          />
          <Alerts
            items={alerts.data}
            error={alerts.error}
            onRetry={alerts.reload}
            onChange={(a) => alerts.setData((l) => (l ?? []).map((x) => (x.id === a.id ? a : x)))}
            onDeleted={(id) => alerts.setData((l) => (l ?? []).filter((a) => a.id !== id))}
          />
        </div>

        <aside className="ac-stack ac-side" aria-label="Account">
          <LoyaltyCard data={loyalty.data} error={loyalty.error} onRetry={loyalty.reload} />
          <Profile user={{ ...user, name: shown }} onUpdated={(u) => { setRenamed(u.name); setUser(u); }} />
          <div className="stock ac-panel">
            <h2 className="account-h">More</h2>
            <div className="account-links">
              <LinkButton to="/lookup" variant="quiet" className="btn-small">
                <MagnifyingGlass size={16} aria-hidden="true" /> Find a booking
              </LinkButton>
              {user.isAdmin ? (
                <LinkButton to="/admin" variant="quiet" className="btn-small">
                  <Gauge size={16} aria-hidden="true" /> Admin
                </LinkButton>
              ) : null}
              <Button variant="quiet" className="btn-small" onClick={() => signOut().then(() => navigate("/"))}>
                <SignOut size={16} aria-hidden="true" /> Sign out
              </Button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
