import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import Home from "./pages/Home";

// Everything past the landing page loads on demand.
const FlightResults = lazy(() => import("./pages/FlightResults"));
const HotelResults = lazy(() => import("./pages/HotelResults"));
const BookFlight = lazy(() => import("./pages/BookFlight"));
const BookHotel = lazy(() => import("./pages/BookHotel"));
const Confirmation = lazy(() => import("./pages/Confirmation"));
const Lookup = lazy(() => import("./pages/Lookup"));
const Account = lazy(() => import("./pages/Account"));
const Auth = lazy(() => import("./pages/Auth"));
const NotFound = lazy(() => import("./pages/NotFound"));

export default function App() {
  return (
    <Suspense fallback={<div className="container page" aria-busy="true" />}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="flights" element={<FlightResults />} />
          <Route path="hotels" element={<HotelResults />} />
          <Route path="flights/book" element={<BookFlight />} />
          <Route path="hotels/book" element={<BookHotel />} />
          <Route path="booking/:reference" element={<Confirmation />} />
          <Route path="lookup" element={<Lookup />} />
          <Route path="account" element={<Account />} />
          <Route path="login" element={<Auth mode="login" />} />
          <Route path="signup" element={<Auth mode="signup" />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
