import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import Home from "./pages/Home";

// Everything past the landing page loads on demand.
const FlightResults = lazy(() => import("./pages/FlightResults"));
const HotelResults = lazy(() => import("./pages/HotelResults"));
const CarResults = lazy(() => import("./pages/CarResults"));
const TourResults = lazy(() => import("./pages/TourResults"));
const BookFlight = lazy(() => import("./pages/BookFlight"));
const BookHotel = lazy(() => import("./pages/BookHotel"));
const BookCar = lazy(() => import("./pages/BookCar"));
const BookTour = lazy(() => import("./pages/BookTour"));
const Confirmation = lazy(() => import("./pages/Confirmation"));
const CheckIn = lazy(() => import("./pages/CheckIn"));
const Lookup = lazy(() => import("./pages/Lookup"));
const Account = lazy(() => import("./pages/Account"));
const Admin = lazy(() => import("./pages/Admin"));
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
          <Route path="cars" element={<CarResults />} />
          <Route path="tours" element={<TourResults />} />
          <Route path="flights/book" element={<BookFlight />} />
          <Route path="hotels/book" element={<BookHotel />} />
          <Route path="cars/book" element={<BookCar />} />
          <Route path="tours/book" element={<BookTour />} />
          <Route path="booking/:reference" element={<Confirmation />} />
          <Route path="checkin/:reference" element={<CheckIn />} />
          <Route path="lookup" element={<Lookup />} />
          <Route path="account" element={<Account />} />
          <Route path="admin" element={<Admin />} />
          <Route path="login" element={<Auth mode="login" />} />
          <Route path="signup" element={<Auth mode="signup" />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
