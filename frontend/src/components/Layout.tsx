import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { CURRENCIES, usePrefs, type Currency } from "../context/Prefs";
import { LetterDrop } from "../lib/anim";
import { photos } from "../lib/photos";
import { Air } from "./Air";
import { AnimatedLink } from "./ui";

function Wordmark() {
  return (
    <Link to="/" className="wordmark" aria-label="Pasaje, home">
      Pasaje
    </Link>
  );
}

function CurrencySwitch() {
  const { currency, setCurrency } = usePrefs();
  return (
    <label className="nav-select">
      <span className="visually-hidden">Display currency</span>
      <select value={currency} onChange={(e) => setCurrency(e.target.value as Currency)} title="Prices are converted for display. You are charged in PHP.">
        {CURRENCIES.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
    </label>
  );
}

function Nav() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const links = (
    <>
      <NavLink to="/flights" className="nav-link">
        Flights
      </NavLink>
      <NavLink to="/hotels" className="nav-link">
        Stays
      </NavLink>
      <NavLink to="/cars" className="nav-link">
        Cars
      </NavLink>
      <NavLink to="/tours" className="nav-link">
        Things to do
      </NavLink>
      <NavLink to="/lookup" className="nav-link">
        Find a booking
      </NavLink>
      {user ? (
        <NavLink to="/account" className="nav-link">
          My trips
        </NavLink>
      ) : null}
      {user?.isAdmin ? (
        <NavLink to="/admin" className="nav-link">
          Admin
        </NavLink>
      ) : null}
    </>
  );

  return (
    <header className="nav">
      <div className="container nav-inner">
        <Wordmark />
        <nav className="nav-links" aria-label="Primary">
          {links}
        </nav>
        <div className="nav-account">
          <CurrencySwitch />
          {user ? (
            <>
              <Link to="/account" className="nav-user">
                {user.name || user.email}
              </Link>
              <button className="nav-link nav-button" onClick={() => signOut().then(() => navigate("/"))}>
                Sign out
              </button>
            </>
          ) : (
            <>
              <NavLink to="/login" className="nav-link">
                Sign in
              </NavLink>
              <Link to="/signup" className="btn btn-quiet btn-small">
                Create account
              </Link>
            </>
          )}
        </div>
        <button
          className="nav-toggle"
          aria-expanded={open}
          aria-controls="mobile-menu"
          onClick={() => setOpen((o) => !o)}
        >
          <span className="visually-hidden">{open ? "Close menu" : "Open menu"}</span>
          <svg width="22" height="22" viewBox="0 0 22 22" stroke="currentColor" strokeWidth="1.4" fill="none" aria-hidden="true">
            {open ? <path d="M5 5l12 12M17 5L5 17" /> : <path d="M3 7h16M3 15h16" />}
          </svg>
        </button>
      </div>
      <div id="mobile-menu" className="mobile-menu" hidden={!open}>
        <div className="container mobile-menu-inner">
          {links}
          <CurrencySwitch />
          {user ? (
            <button className="nav-link nav-button" onClick={() => signOut().then(() => navigate("/"))}>
              Sign out
            </button>
          ) : (
            <>
              <NavLink to="/login" className="nav-link">
                Sign in
              </NavLink>
              <NavLink to="/signup" className="nav-link">
                Create account
              </NavLink>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

function Footer() {
  const credits = Object.values(photos);
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-mast">
          <LetterDrop className="footer-word">Pasaje</LetterDrop>
          <nav className="footer-links" aria-label="Footer">
            <AnimatedLink to="/flights">Flights</AnimatedLink>
            <AnimatedLink to="/hotels">Stays</AnimatedLink>
            <AnimatedLink to="/cars">Cars</AnimatedLink>
            <AnimatedLink to="/tours">Things to do</AnimatedLink>
            <AnimatedLink to="/lookup">Find a booking</AnimatedLink>
            <AnimatedLink to="/login">Sign in</AnimatedLink>
          </nav>
        </div>
        <p className="footer-credits">
          Photographs:{" "}
          {credits.map((p, i) => (
            <span key={p.href}>
              <a href={p.href} target="_blank" rel="noreferrer noopener">
                {p.credit}
              </a>
              {i < credits.length - 1 ? ", " : ""}
            </span>
          ))}
          , via Wikimedia Commons under Creative Commons licences.
        </p>
      </div>
    </footer>
  );
}

export function Layout() {
  const { pathname } = useLocation();
  const reduce = useReducedMotion();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [pathname]);

  return (
    <>
      <Air />
      <a href="#main" className="skip">
        Skip to content
      </a>
      <Nav />
      <motion.main
        id="main"
        key={pathname}
        tabIndex={-1}
        initial={reduce ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      >
        <Outlet />
      </motion.main>
      <Footer />
    </>
  );
}
