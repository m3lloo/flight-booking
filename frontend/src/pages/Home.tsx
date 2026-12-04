import { Link } from "react-router-dom";
import { SearchPanel } from "../components/SearchPanel";
import { Picture, Reveal, useTitle } from "../components/ui";
import { SplitReveal } from "../lib/anim";
import { todayISO } from "../lib/format";
import { photos, type Photo } from "../lib/photos";

interface Route {
  code: string;
  city: string;
  photo?: Photo;
  className: string;
}

const routes: Route[] = [
  { code: "NRT", city: "Tokyo", photo: photos.tokyo, className: "tile-tall" },
  { code: "HKG", city: "Hong Kong", photo: photos.hongKong, className: "tile-wide" },
  { code: "BKK", city: "Bangkok", photo: photos.bangkok, className: "tile-sq" },
  { code: "CEB", city: "Cebu", photo: photos.cebu, className: "tile-sq" },
];

const steps = [
  { n: "01", name: "Search", text: "Pick your origin, destination and dates to see what is flying." },
  { n: "02", name: "Choose", text: "Compare by price, airline, rating and amenities, then pick what suits you." },
  { n: "03", name: "Confirm", text: "Add your details and your booking reference appears at once." },
];

const extras = [
  { name: "Choose your seat", text: "Pick a window or an aisle, or extra legroom, on every flight." },
  { name: "Add meals and bags", text: "Add a hot meal or checked baggage for each traveller, before you pay." },
  { name: "Airport transfers", text: "Have a car meet you on arrival and take you back when you leave." },
  { name: "A car or a tour", text: "Pick up a car at your destination, or book a day out with a local guide." },
  { name: "5% off the pair", text: "Book a flight and a stay together and the discount is applied for you." },
  { name: "Points on every booking", text: "Earn points on flights, stays, cars and tours, and spend them on your next trip." },
];

const promises = [
  { name: "Reference at once", text: "The moment you book, your reference is on screen." },
  { name: "Look it up later", text: "Your reference and email bring the booking back, any time." },
  { name: "Totals we calculate", text: "Prices are worked out on our side, never copied from the page." },
];

export default function Home() {
  useTitle("");
  const soon = todayISO(14);

  return (
    <>
      <section className="hero">
        <div className="container hero-grid">
          <div className="hero-copy">
            <SplitReveal>Flights, stays, cars and days out, set down plainly.</SplitReveal>
            <p className="lead">Search flights, stays, cars and things to do across Asia, then book the whole trip in one sitting.</p>
            <SearchPanel className="hero-search" />
          </div>
          <figure className="print">
            <Picture photo={photos.sunset} eager sizes="(min-width: 60rem) 40vw, 100vw" className="print-photo" />
            <figcaption className="wall-label">
              <span>Biliran, Philippines</span>
              <span className="pencil">Photograph, evening light</span>
            </figcaption>
          </figure>
        </div>
      </section>

      <section className="section" aria-labelledby="routes-h">
        <div className="container">
          <Reveal>
            <h2 id="routes-h">Start from a route</h2>
          </Reveal>
          <div className="bento">
            {routes.map((r, i) => (
              <Reveal key={r.code} delay={i * 0.06} className={`bento-cell ${r.className}`}>
                <Link
                  to={`/flights?${new URLSearchParams({ origin: "MNL", destination: r.code, date: soon, passengers: "1", cabin: "ECONOMY" })}`}
                  className="tile"
                  aria-label={`Search flights from Manila to ${r.city}`}
                >
                  {r.photo ? <Picture photo={r.photo} className="tile-photo" sizes="(min-width: 60rem) 33vw, 100vw" /> : null}
                  <span className="tile-label">
                    <span className="tile-city">{r.city}</span>
                    <span className="tile-code">{r.code}</span>
                  </span>
                </Link>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="steps-h">
        <div className="container steps-grid">
          <Reveal>
            <h2 id="steps-h">Three steps, then you are booked</h2>
          </Reveal>
          <ol className="ruled steps">
            {steps.map((s, i) => (
              <li key={s.n}>
                <Reveal delay={i * 0.08} className="step">
                  <span className="step-n num">{s.n}</span>
                  <h3>{s.name}</h3>
                  <p>{s.text}</p>
                </Reveal>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="section" aria-labelledby="extras-h">
        <div className="container steps-grid">
          <Reveal>
            <h2 id="extras-h">Everything for the trip</h2>
          </Reveal>
          <ul className="ruled promises rs-extras">
            {extras.map((x, i) => (
              <li key={x.name}>
                <Reveal delay={i * 0.05} className="promise">
                  <h3>{x.name}</h3>
                  <p>{x.text}</p>
                </Reveal>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="stay-band" aria-labelledby="stay-h">
        <Picture photo={photos.suite} className="stay-photo" sizes="100vw" />
        <div className="container stay-inner">
          <Reveal className="stay-card-wrap">
            <div className="stay-card">
              <h2 id="stay-h">Then somewhere to sleep.</h2>
              <SearchPanel mode="hotels" lockMode />
            </div>
          </Reveal>
        </div>
      </section>

      <section className="section" aria-labelledby="promise-h">
        <div className="container">
          <Reveal>
            <h2 id="promise-h">What you can count on</h2>
          </Reveal>
          <ul className="ruled promises">
            {promises.map((p, i) => (
              <li key={p.name}>
                <Reveal delay={i * 0.08} className="promise">
                  <h3>{p.name}</h3>
                  <p>{p.text}</p>
                </Reveal>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
