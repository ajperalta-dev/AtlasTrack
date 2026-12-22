import { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { createElement } from "react";
import {
  Compass,
  Globe2,
  ChartNoAxesColumnIncreasing,
  FolderOpen,
  ChevronRight,
  ChevronDown,
  CalendarDays,
  Route,
  MapPin,
  Share2,
  Download,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCcw,
  ArrowUpRight,
  Navigation,
  Plus,
  Pencil,
  Trash2,
  Upload,
  Layers,
  UserRound,
  Clock3,
  Plane,
  TrainFront,
  Car,
  Ship,
  Footprints,
  Bike,
  ArrowRight,
  Earth,
  Menu,
} from "lucide-react";
import {
  type Trip,
  totalDays,
  duration,
  offsets,
  number,
  distance,
  refs,
  dateNum,
  frameOffsets,
  endTime,
  legFraction,
  countryDays,
  countryRuns,
} from "./data";
import { readTrips, saveTrips, sharedTrip } from "./storage";
import TravelMap from "./TravelMap";
import {
  Flag,
  Modal,
  StopForm,
  ExportForm,
  ImportForm,
  Account,
  Share,
} from "./forms";
import "./style.css";
const modeIcons = {
  avión: Plane,
  tren: TrainFront,
  coche: Car,
  barco: Ship,
  caminata: Footprints,
  moto: Bike,
  "sin registrar": MapPin,
};
function Metric({
  icon: Icon,
  title,
  value,
  unit,
  tint,
  points,
}: {
  icon: typeof Compass;
  title: string;
  value: number;
  unit?: string;
  tint: string;
  points: number[];
}) {
  const vals = points.length ? points : [0, 0],
    max = Math.max(...vals, 1),
    coords = vals
      .map((v, i) =>
        [
          ((i / Math.max(1, vals.length - 1)) * 83).toFixed(1),
          (32 - (v / max) * 26).toFixed(1),
        ].join(","),
      )
      .join(" ");
  return (
    <div
      className={"metric " + tint}
      title={
        title === "Distancia estimada"
          ? "Distancia en línea geodésica. Las paradas de ruta compuesta y las ubicaciones por definir no aportan kilómetros."
          : undefined
      }
    >
      <div className="metric-label">
        <span>
          <Icon size={15} />
        </span>
        {title}
      </div>
      <div className="metric-val">
        {number(value)}
        {unit && <small>{unit}</small>}
      </div>
      <svg aria-hidden="true" viewBox="0 0 85 38">
        <defs>
          <linearGradient id={tint} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="currentColor" stopOpacity=".24" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        <polygon
          points={"0,38 " + coords + " 83,38"}
          fill={"url(#" + tint + ")"}
        />
        <polyline
          points={coords}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
function App() {
  const [trips, setTrips] = useState<Trip[]>([]),
    [id, setId] = useState(""),
    [loaded, setLoaded] = useState(false),
    [page, setPage] = useState("Explorador"),
    [modal, setModal] = useState(""),
    [editIndex, setEditIndex] = useState(0),
    [insertCountry, setInsertCountry] = useState(""),
    [time, setTime] = useState(0),
    [overview, setOverview] = useState(true),
    [playing, setPlaying] = useState(false),
    [speed, setSpeed] = useState(1),
    [msg, setMsg] = useState(""),
    [mobileMenu, setMobileMenu] = useState(false);
  const trip = trips.find((t) => t.id === id) ?? trips[0],
    stops = trip?.stops ?? [],
    starts = useMemo(() => frameOffsets(stops), [stops]),
    days = totalDays(stops),
    lastTime = endTime(stops),
    idx = Math.max(
      0,
      starts.findLastIndex((d) => d <= time),
    ),
    active = stops[idx],
    seen = overview ? stops : stops.slice(0, idx + 1),
    listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    (async () => {
      const data = await readTrips();
      let shared: Trip | null = null;
      try {
        shared = sharedTrip();
      } catch {
        setMsg("El enlace de viaje no es válido.");
      }
      const list = shared ? [...data, shared] : data;
      setTrips(list);
      setId(
        shared?.id ||
          list.find((t) => t.id === "viaje-2026-detallado")?.id ||
          list[0]?.id ||
          "",
      );
      setLoaded(true);
    })().catch((e) => {
      setLoaded(true);
      setMsg(e.message);
    });
  }, []);
  useEffect(() => {
    if (!playing) return;
    let raf = 0,
      last = performance.now(),
      t = time;
    const tick = (now: number) => {
      const i = starts.findLastIndex((d) => d <= t);
      const pace =
        i >= 0 && legFraction(stops, starts, i, t) > 0 ? 0.001 : 0.006;
      t = Math.min(lastTime, t + (now - last) * speed * pace);
      last = now;
      setTime(t);
      if (t >= lastTime) setPlaying(false);
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, lastTime]);
  useEffect(() => {
    const el =
      listRef.current?.querySelectorAll<HTMLElement>(".city-entry")[idx];
    if (el && listRef.current && !overview)
      listRef.current.scrollTo({
        top: Math.max(0, el.offsetTop - 100),
        behavior: "smooth",
      });
  }, [idx, overview]);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(""), 6500);
    return () => clearTimeout(t);
  }, [msg]);
  function reset() {
    setTime(0);
    setOverview(true);
    setPlaying(false);
  }
  function choose(t: Trip) {
    setId(t.id);
    setPage("Explorador");
    setModal("");
    reset();
  }
  async function persist(list: Trip[]) {
    await saveTrips(list);
    setTrips(list);
  }
  async function change(list: Trip[], next?: Trip) {
    try {
      await persist(list);
      if (next) choose(next);
      else {
        setModal("");
        reset();
      }
      return true;
    } catch {
      setMsg(
        "No se pudo guardar en este dispositivo. Comprueba el espacio disponible.",
      );
      return false;
    }
  }
  function seek(t: number) {
    setPlaying(false);
    setOverview(false);
    setTime(Math.max(0, Math.min(lastTime, t)));
  }
  function open(m: string) {
    setPlaying(false);
    setModal(m);
  }
  const series = useMemo(() => {
    const countries = new Set<string>(),
      cities = new Set<string>();
    let length = 0;
    const country: number[] = [],
      city: number[] = [],
      kilometres: number[] = [],
      day: number[] = [];
    stops.forEach((s, i) => {
      if (s.country !== "Por identificar") countries.add(s.country);
      if (s.city && !s.cityUnassigned)
        cities.add(s.country + "|" + s.city);
      if (i && !s.approximateLocation && !stops[i - 1].approximateLocation)
        length += distance(stops[i - 1], s);
      country.push(countries.size);
      city.push(cities.size);
      kilometres.push(length);
      day.push(starts[i] + duration(s));
    });
    return { country, city, kilometres, day };
  }, [stops, starts]);
  const countryCount = series.country[seen.length - 1] ?? 0,
    cityCount = new Set(
      seen
        .filter((s) => s.city && !s.cityUnassigned)
        .map((s) => s.city + s.country),
    ).size;
  const dayLabel = trip?.stops[0]?.arrival
    ? new Date(
        (dateNum(trip.stops[0].arrival) + Math.floor(time)) * 86400000,
      ).toLocaleDateString("es", {
        timeZone: "UTC",
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "Día " + (Math.floor(time) + 1);
  const accumulated = active
    ? (countryDays(stops.slice(0, idx + 1), time).get(active.country) ?? 0)
    : 0;
  const totalKm =
    (series.kilometres[seen.length - 1] ?? 0) +
    (!overview && active && stops[idx + 1] &&
    !active.approximateLocation &&
    !stops[idx + 1].approximateLocation
      ? distance(active, stops[idx + 1]) * legFraction(stops, starts, idx, time)
      : 0);
  const navs = [
    ["Explorador", Compass],
    ["Mis viajes", FolderOpen],
    ["Estadísticas", ChartNoAxesColumnIncreasing],
  ] as const;
  const mode = active ? modeIcons[active.mode] : MapPin,
    ModeIcon = mode || MapPin;
  const grouped = useMemo(() => {
    const grouped: Record<string, number> = {};
    for (const t of trips)
      for (const [country, days] of countryDays(t.stops))
        grouped[country] = (grouped[country] || 0) + days;
    return Object.entries(grouped).sort((a, b) => b[1] - a[1]);
  }, [trips]);
  return (
    <>
      <header className="topbar">
        <div className="top-inner">
          <button className="brand" onClick={() => setPage("Explorador")}>
            <img src="/marca.svg" alt="" />
            <strong>
              Atlas<span>Track</span>
            </strong>
          </button>
          <nav className={mobileMenu ? "nav open" : "nav"}>
            {navs.map(([n, I]) => (
              <button
                key={n}
                className={page === n ? "active" : ""}
                onClick={() => {
                  setPage(n);
                  setPlaying(false);
                  setMobileMenu(false);
                }}
              >
                <I />
                {n}
              </button>
            ))}
          </nav>
          <div className="account-area">
            <button
              className="profile"
              aria-label="Mi espacio"
              onClick={() => open("Cuenta")}
            >
              <span>
                <UserRound />
              </span>
              <b>Mi espacio</b>
              <ChevronDown size={13} />
            </button>
            <button
              className="mobile-toggle"
              title="Navegación"
              onClick={() => setMobileMenu(!mobileMenu)}
            >
              <Menu />
            </button>
          </div>
        </div>
      </header>
      <main>
        {!loaded ? (
          <div className="empty">Cargando el atlas…</div>
        ) : page === "Explorador" && trip ? (
          <>
            <div className="breadcrumb">
              <Compass /> Explorador <ChevronRight />{" "}
              <span>Detalle del viaje</span>
            </div>
            <section className="title-row">
              <div>
                <div className="eyebrow">
                  <i /> EXPLORADOR DE VIAJES
                </div>
                <h1>{trip.title}</h1>
                <div className="subtitle">
                  <span>
                    <CalendarDays />
                    {trip.year}
                  </span>
                  <i />
                  <span>
                    <Route />
                    {stops.length} destinos
                  </span>
                  <i />
                  <span>
                    <Layers />
                    {
                      new Set(
                        stops.map((s) => refs[s.country]?.[1]).filter(Boolean),
                      ).size
                    }{" "}
                    continentes
                  </span>
                </div>
              </div>
              <div className="actions">
                <button
                  className="secondary"
                  disabled={!days}
                  onClick={() => open("Compartir viaje")}
                >
                  <Share2 />
                  Compartir
                </button>
                <button
                  className="primary"
                  onClick={() => open("Exportar viaje")}
                >
                  <Download />
                  Exportar
                </button>
              </div>
            </section>
            <div className="metrics">
              <Metric
                icon={CalendarDays}
                title="Días de viaje"
                value={overview ? days : Math.floor(time) + 1}
                tint="aqua"
                points={series.day.slice(0, seen.length)}
              />
              <Metric
                icon={Globe2}
                title="Países visitados"
                value={countryCount}
                tint="violet"
                points={series.country.slice(0, seen.length)}
              />
              <Metric
                icon={MapPin}
                title="Ciudades registradas"
                value={cityCount}
                tint="blue"
                points={series.city.slice(0, seen.length)}
              />
              <Metric
                icon={Route}
                title="Distancia estimada"
                value={totalKm}
                unit="km"
                tint="amber"
                points={series.kilometres.slice(0, seen.length)}
              />
            </div>
            <div className="dashboard">
              <section className="map-card">
                <TravelMap
                  trip={trip}
                  time={time}
                  overview={overview}
                  playing={playing}
                  select={(i) => seek(starts[i])}
                />
                <div className="player">
                  <div className="player-top">
                    <div className="player-title">
                      <span className="mini-icon">
                        <Route />
                      </span>
                      <b>Reproducción del viaje</b>
                    </div>
                    <span className="day-count">
                      Día <b>{days ? Math.floor(time) + 1 : 0}</b>{" "}
                      <em>/ {days}</em>
                    </span>
                  </div>
                  <div className="track">
                    <div className="ticks">
                      {starts.map((v, i) => (
                        <i
                          key={i}
                          style={{
                            left: (100 * v) / (lastTime || 1) + "%",
                          }}
                        />
                      ))}
                    </div>
                    <input
                      aria-label="Línea temporal"
                      type="range"
                      min="0"
                      disabled={!lastTime}
                      max={lastTime || 1}
                      step="any"
                      value={time}
                      onChange={(e) => seek(+e.target.value)}
                      style={
                        {
                          "--pct": (100 * time) / (lastTime || 1) + "%",
                        } as React.CSSProperties
                      }
                    />
                  </div>
                  <div className="player-bottom">
                    <div className="controls">
                      <button
                        className="play"
                        disabled={!days}
                        title={playing ? "Pausar" : "Reproducir"}
                        onClick={() => {
                          if (time >= lastTime) setTime(0);
                          setOverview(false);
                          setPlaying(!playing);
                        }}
                      >
                        {playing ? (
                          <Pause fill="currentColor" />
                        ) : (
                          <Play fill="currentColor" />
                        )}
                      </button>
                      <button
                        disabled={!idx}
                        title="Destino anterior"
                        onClick={() => seek(starts[Math.max(0, idx - 1)] || 0)}
                      >
                        <SkipBack />
                      </button>
                      <button
                        disabled={idx >= stops.length - 1}
                        title="Destino siguiente"
                        onClick={() =>
                          seek(starts[Math.min(idx + 1, stops.length - 1)] || 0)
                        }
                      >
                        <SkipForward />
                      </button>
                      <button title="Reiniciar recorrido" onClick={reset}>
                        <RotateCcw />
                      </button>
                      <span className="separator" />
                      <button
                        title="Cambiar velocidad"
                        className="speed"
                        onClick={() =>
                          setSpeed(
                            [1, 2, 4, 0.5][
                              ([1, 2, 4, 0.5].indexOf(speed) + 1) % 4
                            ],
                          )
                        }
                      >
                        {speed}×
                      </button>
                    </div>
                    <span className="status">
                      <i className={playing ? "live" : ""} />
                      {playing
                        ? "En reproducción"
                        : overview
                          ? "Vista general"
                          : "En pausa"}
                    </span>
                  </div>
                </div>
              </section>
              <aside className="itinerary">
                <div className="side-head">
                  <div className="eyebrow">
                    <i /> RUTA DEL VIAJE
                  </div>
                  <div>
                    <h2>Itinerario</h2>
                    <span>{stops.length} destinos</span>
                  </div>
                </div>
                <div className="stops country-stops" ref={listRef}>
                  {countryRuns(stops).map((group, groupIndex) => (
                    <section className="country-section" key={groupIndex}>
                      <div className="country-heading">
                        <Flag country={group.country} />
                        <b>{group.country}</b>
                        <span>
                          {group.items.length}{" "}
                          {group.items.length === 1 ? "destino" : "destinos"}
                        </span>
                      </div>
                      {group.items.map(({ stop: s, index: i }) => {
                        const LegIcon =
                          modeIcons[stops[i + 1]?.mode || "sin registrar"] ||
                          MapPin;
                        return (
                          <div className="city-entry" key={i}>
                            <button
                              className={"stop " + (i === idx ? "current" : "")}
                              onClick={() => seek(starts[i])}
                            >
                              <span className="stop-dot" />
                              <MapPin className="city-map-pin" />
                              <div className="stop-text">
                                <b>{s.city || "Ciudad por registrar"}</b>
                                <small>
                                  {s.city ? s.country + " · " : ""}Día{" "}
                                  {Math.floor(starts[i]) + 1}
                                  {duration(s) > 1
                                    ? " – " +
                                      (Math.floor(starts[i]) + duration(s))
                                    : ""}
                                </small>
                              </div>
                              <span className="stay">{s.days} d</span>
                            </button>
                            {i < stops.length - 1 && (
                              <div className="city-leg">
                                <span className="leg-icon">
                                  {createElement(LegIcon)}
                                </span>
                                <span
                                  title={
                                    stops[i + 1].transportDetail ||
                                    stops[i + 1].mode
                                  }
                                >
                                  {stops[i + 1].transportDetail ||
                                    (stops[i + 1].mode === "sin registrar"
                                      ? "Transporte por registrar"
                                      : stops[i + 1].mode)}
                                </span>
                                <ArrowRight />
                                <small>
                                  {stops[i + 1].city || "Ciudad por registrar"}
                                </small>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </section>
                  ))}
                </div>
                <button
                  className="side-link"
                  onClick={() => open("Gestionar destinos")}
                >
                  <Route />
                  Gestionar itinerario
                  <ArrowRight />
                </button>
              </aside>
            </div>
            {active && (
              <div className="location-strip">
                <div className="location-icon">
                  <Navigation />
                </div>
                <div>
                  <small>DESTINO ACTUAL</small>
                  <b>{active.city || active.country}</b>
                </div>
                <span className="separator" />
                <Flag country={active.country} />
                <span>{active.country}</span>
                <span className="location-end">
                  <Clock3 />
                  {accumulated}{" "}
                  {accumulated === 1 ? "día acumulado" : "días acumulados"}
                  <b>·</b>
                  {dayLabel}
                  {active.mode !== "sin registrar" && (
                    <>
                      <ModeIcon />
                      <span title={active.transportDetail || active.mode}>
                        {active.mode}
                      </span>
                    </>
                  )}
                </span>
              </div>
            )}
          </>
        ) : page === "Estadísticas" ? (
          <>
            <div className="breadcrumb">
              <Earth />
              Mi espacio <ChevronRight /> Estadísticas
            </div>
            <div className="title-row">
              <div>
                <div className="eyebrow">
                  <i /> ATLAS PERSONAL
                </div>
                <h1>Estadísticas</h1>
              </div>
            </div>
            {trips.length > 0 && (
              <div className="stats-map">
                <TravelMap
                  trip={{
                    id: "all",
                    title: "Atlas personal",
                    year: 0,
                    stops: trips.flatMap((t) => t.stops),
                  }}
                  time={0}
                  overview
                  playing={false}
                  all
                  select={() => {}}
                />
              </div>
            )}
            <div className="stat-panels">
              <section>
                <h2>Estancia por país</h2>
                {grouped.map(([n, v]) => (
                  <div className="bar-row" key={n}>
                    <Flag country={n} />
                    <span>{n}</span>
                    <b>{v} d</b>
                    <i style={{ width: (v / grouped[0][1]) * 100 + "%" }} />
                  </div>
                ))}
              </section>
              <section>
                <h2>Viajes por continente</h2>
                {[
                  ...new Set(
                    trips.flatMap((t) =>
                      t.stops.map(
                        (s) => refs[s.country]?.[1] || "Sin clasificar",
                      ),
                    ),
                  ),
                ].map((n) => (
                  <p className="group" key={n}>
                    {n}
                    <b>
                      {
                        trips.filter((t) =>
                          t.stops.some(
                            (s) =>
                              (refs[s.country]?.[1] || "Sin clasificar") === n,
                          ),
                        ).length
                      }
                    </b>
                  </p>
                ))}
                <h2>Historial por año</h2>
                {[...new Set(trips.map((t) => t.year))]
                  .sort((a, b) => b - a)
                  .map((y) => (
                    <div key={y}>
                      <h3>{y}</h3>
                      {trips
                        .filter((t) => t.year === y)
                        .map((t) => (
                          <button
                            className="listlink"
                            key={t.id}
                            onClick={() => choose(t)}
                          >
                            {t.title}
                            <ArrowUpRight />
                          </button>
                        ))}
                    </div>
                  ))}
              </section>
              <section>
                <h2>Calendario de destinos</h2>
                {trips
                  .flatMap((t) =>
                    t.stops.map((s, i) => ({
                      s,
                      t,
                      start: offsets(t.stops)[i],
                    })),
                  )
                  .sort(
                    (a, b) =>
                      (a.s.arrival || String(a.t.year)).localeCompare(
                        b.s.arrival || String(b.t.year),
                      ) || a.start - b.start,
                  )
                  .map(({ s, t, start }, i) => (
                    <div className="cal-row" key={i}>
                      <span>
                        {s.arrival || t.year + " · Día " + (start + 1)}
                      </span>
                      <b>{s.city || s.country}</b>
                    </div>
                  ))}
              </section>
            </div>
          </>
        ) : (
          <>
            <div className="breadcrumb">
              <FolderOpen /> Mi espacio <ChevronRight /> Mis viajes
            </div>
            <div className="title-row">
              <div>
                <div className="eyebrow">
                  <i /> BIBLIOTECA PERSONAL
                </div>
                <h1>Mis viajes</h1>
              </div>
              <div className="actions">
                <button
                  className="secondary"
                  onClick={() => open("Importar itinerario")}
                >
                  <Upload />
                  Importar
                </button>
                <button className="primary" onClick={() => open("Crear viaje")}>
                  <Plus />
                  Crear viaje
                </button>
              </div>
            </div>
            <div className="trip-grid">
              {trips.map((t) => (
                <article className="trip-card" key={t.id}>
                  <div className="trip-art">
                    <Route />
                    <span>{t.year}</span>
                  </div>
                  <h2>{t.title}</h2>
                  <p>
                    {t.stops.length} destinos · {totalDays(t.stops)} días
                  </p>
                  <div>
                    <button className="secondary" onClick={() => choose(t)}>
                      Explorar
                      <ArrowRight />
                    </button>
                    <button
                      title="Editar viaje"
                      className="icon"
                      onClick={() => {
                        setId(t.id);
                        open("Editar viaje");
                      }}
                    >
                      <Pencil />
                    </button>
                    <button
                      title="Eliminar viaje"
                      className="icon"
                      onClick={() => {
                        setId(t.id);
                        open("Eliminar viaje");
                      }}
                    >
                      <Trash2 />
                    </button>
                  </div>
                </article>
              ))}
            </div>
            {!trips.length && (
              <p>Crea un viaje o importa un itinerario para empezar.</p>
            )}
          </>
        )}
      </main>
      <footer>
        <img src="/marca.svg" alt="" />
        AtlasTrack<span>Atlas personal de viajes</span>
      </footer>
      {modal && (
        <Modal title={modal} close={() => setModal("")}>
          {modal === "Cuenta" ? (
            <Account
              trips={trips}
              merge={async (list) => {
                await persist([
                  ...new Map(
                    [...trips, ...list].map((t) => [t.id, t]),
                  ).values(),
                ]);
                reset();
              }}
            />
          ) : modal === "Exportar viaje" ? (
            <ExportForm trip={trip} />
          ) : modal === "Compartir viaje" ? (
            <Share trip={trip} />
          ) : modal === "Importar itinerario" ? (
            <ImportForm save={(t) => change([...trips, t], t)} />
          ) : ["Crear viaje", "Editar viaje"].includes(modal) ? (
            <form
              className="form"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget),
                  editing = modal === "Editar viaje",
                  t = {
                    id: editing ? trip.id : crypto.randomUUID(),
                    stops: editing ? stops : [],
                    title: String(f.get("title")).trim(),
                    year: Number(f.get("year")),
                  };
                if (t.title)
                  change(
                    editing
                      ? trips.map((v) => (v.id === id ? t : v))
                      : [...trips, t],
                    t,
                  );
              }}
            >
              <label>
                Nombre del viaje
                <input
                  name="title"
                  required
                  autoFocus
                  defaultValue={modal === "Editar viaje" ? trip.title : ""}
                />
              </label>
              <label>
                Año
                <input
                  name="year"
                  type="number"
                  min="1"
                  max="9999"
                  required
                  defaultValue={
                    modal === "Editar viaje"
                      ? trip.year
                      : new Date().getFullYear()
                  }
                />
              </label>
              <button className="primary">Guardar viaje</button>
            </form>
          ) : modal === "Eliminar viaje" ? (
            <div className="form">
              <p>
                ¿Eliminar «{trip.title}» y sus destinos de este dispositivo?
              </p>
              <button
                className="secondary danger"
                onClick={() => change(trips.filter((t) => t.id !== trip.id))}
              >
                Confirmar eliminación
              </button>
            </div>
          ) : modal === "Gestionar destinos" ? (
            <div className="form">
              <div className="manage-list">
                {countryRuns(stops).map((group, groupIndex) => (
                  <section className="manage-country" key={groupIndex}>
                    <div className="manage-country-head">
                      <Flag country={group.country} />
                      <b>{group.country}</b>
                      <span>
                        {group.items.length}{" "}
                        {group.items.length === 1 ? "destino" : "destinos"}
                      </span>
                      <button
                        type="button"
                        title={"Añadir ciudad en " + group.country}
                        aria-label={"Añadir ciudad en " + group.country}
                        onClick={() => {
                          setEditIndex(-1);
                          setInsertCountry(group.country);
                          setModal("Añadir ciudad");
                        }}
                      >
                        <Plus />
                      </button>
                    </div>
                    {group.items.map(({ stop: s, index: i }) => (
                      <button
                        className="manage-city"
                        key={i}
                        onClick={() => {
                          setEditIndex(i);
                          setInsertCountry("");
                          setModal("Editar destino");
                        }}
                      >
                        <MapPin />
                        <span>
                          <b>{s.city || "Ciudad por registrar"}</b>
                          <small>
                            {i === 0
                              ? "Inicio del recorrido"
                              : (s.mode === "sin registrar"
                                  ? "Transporte por registrar"
                                  : s.mode) +
                                " · desde " +
                                (stops[i - 1].city || stops[i - 1].country) +
                                " · " +
                                s.days +
                                " d"}
                          </small>
                        </span>
                        <Pencil />
                      </button>
                    ))}
                  </section>
                ))}
              </div>
              <button
                className="primary"
                onClick={() => {
                  setEditIndex(-1);
                  setInsertCountry(stops.at(-1)?.country || "");
                  setModal("Añadir ciudad");
                }}
              >
                <Plus />
                Añadir ciudad al último país
              </button>
              {!stops.length && (
                <button
                  className="secondary"
                  onClick={() => {
                    setEditIndex(-1);
                    setInsertCountry("");
                    setModal("Añadir ciudad");
                  }}
                >
                  <Plus />
                  Añadir primera ciudad
                </button>
              )}
            </div>
          ) : modal === "Eliminar destino" ? (
            <div className="form">
              <p>
                ¿Eliminar {stops[editIndex]?.city || stops[editIndex]?.country}{" "}
                del recorrido?
              </p>
              <button
                className="secondary danger"
                onClick={() =>
                  change(
                    trips.map((t) =>
                      t.id === trip.id
                        ? {
                            ...t,
                            stops: stops.filter((_, j) => j !== editIndex),
                          }
                        : t,
                    ),
                  )
                }
              >
                Confirmar eliminación
              </button>
            </div>
          ) : (
            <StopForm
              key={modal + ":" + editIndex + ":" + insertCountry}
              stop={stops[editIndex]}
              initialCountry={insertCountry}
              previous={
                editIndex >= 0
                  ? stops[editIndex - 1]
                  : editIndex === -1 && insertCountry
                    ? stops[
                        stops.findLastIndex((x) => x.country === insertCountry)
                      ]
                    : stops.at(-1)
              }
              remove={
                editIndex >= 0 ? () => setModal("Eliminar destino") : undefined
              }
              save={(s) => {
                const next = [...stops];
                if (editIndex >= 0) next[editIndex] = s;
                else {
                  const last = insertCountry
                    ? next.findLastIndex((x) => x.country === insertCountry)
                    : -1;
                  next.splice(last >= 0 ? last + 1 : next.length, 0, s);
                }
                if (next.every((v) => v.arrival))
                  next.sort((a, b) => a.arrival!.localeCompare(b.arrival!));
                change(
                  trips.map((t) =>
                    t.id === trip.id ? { ...t, stops: next } : t,
                  ),
                );
              }}
            />
          )}
        </Modal>
      )}
      {msg && (
        <div className="toast" role="status">
          {msg}
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
