import { useEffect, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { Bookings } from "../components/admin/Bookings";
import { ErrorState, SkeletonRows } from "../components/admin/common";
import { Overview } from "../components/admin/Overview";
import { ResourceManager } from "../components/admin/ResourceManager";
import { loadAdminSchema } from "../components/admin/schema";
import { panelId, tabId, Tabs, type TabDef } from "../components/admin/Tabs";
import { PageHead, useTitle } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import type { AdminSchema } from "../api/types";

const TABS: TabDef[] = [
  { id: "overview", label: "Overview" },
  { id: "bookings", label: "Bookings" },
  { id: "flights", label: "Flights" },
  { id: "hotels", label: "Hotels" },
  { id: "cars", label: "Cars" },
  { id: "tours", label: "Tours" },
  { id: "addons", label: "Add-ons" },
  { id: "promos", label: "Promo codes" },
  { id: "reviews", label: "Reviews" },
  { id: "users", label: "Users" },
];

function Catalogue({ resource }: { resource: string }) {
  const [schema, setSchema] = useState<AdminSchema | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    setError(null);
    loadAdminSchema().then(
      (s) => live && setSchema(s),
      (e: unknown) => live && setError(e),
    );
    return () => {
      live = false;
    };
  }, [tick]);

  if (error) return <ErrorState error={error} onRetry={() => setTick((t) => t + 1)} />;
  if (!schema) return <SkeletonRows />;
  const spec = schema[resource];
  if (!spec) return <ErrorState error={new Error("This section is not available.")} />;
  return <ResourceManager resource={resource} spec={spec} />;
}

function Panel({ tab }: { tab: string }) {
  if (tab === "overview") return <Overview />;
  if (tab === "bookings") return <Bookings />;
  return <Catalogue resource={tab} />;
}

export default function Admin() {
  useTitle("Admin");
  const { user, ready } = useAuth();
  const [params, setParams] = useSearchParams();
  const requested = params.get("tab") ?? "overview";
  const tab = TABS.some((t) => t.id === requested) ? requested : "overview";

  if (!ready) {
    return (
      <div className="container page ad-page">
        <SkeletonRows rows={6} />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (!user.isAdmin) {
    return (
      <div className="container page ad-page">
        <div className="ad-state ad-denied" role="alert">
          <h1 className="ad-state-title">You do not have access</h1>
          <p className="muted">The admin area is for staff accounts. If you think this is a mistake, ask an administrator to update your role.</p>
          <div className="ad-state-actions">
            <Link className="btn btn-primary" to="/">
              Back to home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const label = TABS.find((t) => t.id === tab)?.label ?? "";
  return (
    <div className="container page ad-page">
      <PageHead title="Admin" lead="Sales, bookings and the catalogue in one place. All amounts are in pesos." />
      <Tabs tabs={TABS} value={tab} onChange={(id) => setParams(id === "overview" ? {} : { tab: id })} />
      <div id={panelId(tab)} role="tabpanel" aria-labelledby={tabId(tab)} aria-label={label} className="ad-panel">
        <Panel key={tab} tab={tab} />
      </div>
    </div>
  );
}
