import { calculateRoads, roadLegs } from "./roads";
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type FormEvent,
} from "react";
import {
  X,
  Trash2,
  Plus,
  Upload,
  FileJson,
  Film,
  Copy,
  Cloud,
  Check,
} from "lucide-react";
import {
  type Trip,
  type Stop,
  type Media,
  modes,
  validate,
  importTrip,
  code,
  refs,
} from "./data";
import {
  download,
  shareLink,
  cloud,
  backup,
  restore,
  fileUrl,
} from "./storage";
import { geoContains } from "d3-geo";
import { makeVideo, boundaries } from "./cartography";
export function Flag({ country }: { country: string }) {
  const c = code(country);
  return c ? (
    <img className="flag" src={"/flags/" + c.toLowerCase() + ".svg"} alt="" />
  ) : (
    <span>◎</span>
  );
}
export function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="modal-inside">
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon" onClick={close} aria-label="Cerrar">
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function StopForm({
  stop,
  save,
  remove,
  initialCountry,
  previous,
}: {
  stop?: Stop;
  initialCountry?: string;
  previous?: Stop;
  save: (s: Stop) => void;
  remove?: () => void;
}) {
  const [media, setMedia] = useState<Media[]>(stop?.media || []),
    [err, setErr] = useState(""),
    [busy, setBusy] = useState(false);
  const country = stop?.country || initialCountry || "";
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      save(
        validate({
          ...Object.fromEntries(new FormData(e.currentTarget)),
          media,
        }),
      );
    } catch (e) {
      setErr((e as Error).message);
    }
  }
  return (
    <form onSubmit={submit} className="form">
      <div className="form-grid">
        {(
          [
            ["country", "País", country],
            ["city", "Ciudad", stop?.city],
            ["lat", "Latitud", stop?.lat],
            ["lon", "Longitud", stop?.lon],
            ["arrival", "Llegada", stop?.arrival],
            ["departure", "Salida", stop?.departure],
            ["days", "Días de estancia", stop?.days ?? 1],
          ] as const
        ).map(([name, label, val]) => (
          <label key={name}>
            {label}
            <input
              name={name}
              defaultValue={val}
              required={["country", "city", "lat", "lon", "days"].includes(
                name,
              )}
              type={
                ["arrival", "departure"].includes(name)
                  ? "date"
                  : ["lat", "lon", "days"].includes(name)
                    ? "number"
                    : "text"
              }
              list={name === "country" ? "atlas-country-list" : undefined}
              placeholder={name === "city" ? "Nombre de la ciudad" : undefined}
              min={name === "days" ? 1 : undefined}
              step={name === "days" ? 1 : "any"}
            />
          </label>
        ))}
        <label>
          Transporte{" "}
          {previous
            ? "desde «" + (previous.city || previous.country) + "»"
            : "para llegar a esta ciudad"}
          <select name="mode" defaultValue={stop?.mode}>
            {modes.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
        <label className="transport-detail">
          Detalle del trayecto
          <input
            name="transportDetail"
            defaultValue={stop?.transportDetail}
            placeholder="Ferry, bus, vuelo, caminata…"
          />
        </label>
        <label className="check-label">
          <input type="checkbox" name="approximateLocation" defaultChecked={stop?.approximateLocation} />
          Ubicación aproximada
        </label>
        <label className="check-label">
          <input type="checkbox" name="cityUnassigned" defaultChecked={stop?.cityUnassigned} />
          Ciudad por definir
        </label>
      </div>
      <datalist id="atlas-country-list">
        {Object.keys(refs)
          .sort((a, b) => a.localeCompare(b, "es"))
          .map((c) => (
            <option value={c} key={c} />
          ))}
      </datalist>
      <label>
        Experiencias
        <textarea name="notes" defaultValue={stop?.notes} rows={3} />
      </label>
      <label>
        Fotos y vídeos
        <input
          type="file"
          multiple
          accept="image/*,video/*"
          onChange={async (e) => {
            const files = Array.from(e.target.files || []);
            setBusy(true);
            try {
              const items = await Promise.all(
                files.map(async (f) => ({
                  type: f.type,
                  url: await fileUrl(f),
                })),
              );
              setMedia((v) => [...v, ...items]);
            } catch {
              setErr("No se pudo leer el archivo.");
            } finally {
              setBusy(false);
            }
          }}
        />
      </label>
      <div className="media-list">
        {media.map((m, i) => (
          <div key={i}>
            {m.type.startsWith("video") ? (
              <video controls src={m.url} />
            ) : (
              <img src={m.url} alt="Fotografía del destino" />
            )}
            <button
              type="button"
              onClick={() => setMedia(media.filter((_, j) => j !== i))}
            >
              Quitar
            </button>
          </div>
        ))}
      </div>
      {err && <p role="alert">{err}</p>}
      <div className="form-foot">
        {remove && (
          <button type="button" className="secondary danger" onClick={remove}>
            <Trash2 />
            Eliminar destino
          </button>
        )}
        <button className="primary" disabled={busy}>
          Guardar destino
        </button>
      </div>
    </form>
  );
}
export function ImportForm({ save }: { save: (t: Trip) => void }) {
  const [err, setErr] = useState(""),
    [preview, setPreview] = useState<Trip | null>(null);
  return (
    <div className="form">
      <p>
        Selecciona un itinerario JSON, un CSV de destinos o un recorrido GPX.
      </p>
      <label className="drop">
        <Upload />
        Seleccionar archivo
        <input
          type="file"
          accept=".csv,.json,.gpx"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try {
              const imported = importTrip(await f.text(), f.name);
              if (/\.gpx$/i.test(f.name)) {
                const world = await boundaries,
                  lookup = new Map(
                    Object.entries(refs).map(([name, v]) => [v[4], name]),
                  );
                for (const s of imported.stops) {
                  if (s.country !== "Por identificar") continue;
                  const hit = world?.features.find((feature) =>
                    geoContains(feature, [s.lon, s.lat]),
                  );
                  s.country = hit
                    ? lookup.get(String(hit.id)) || "Por identificar"
                    : "Por identificar";
                }
              }
              setPreview(imported);
              setErr("");
            } catch (ex) {
              setPreview(null);
              setErr((ex as Error).message);
            }
          }}
        />
      </label>
      {err && <p role="alert">{err}</p>}
      {preview && (
        <>
          <p>
            {preview.title} · {preview.stops.length} destinos
          </p>
          <button className="primary" onClick={() => save(preview)}>
            <Plus />
            Añadir a mis viajes
          </button>
        </>
      )}
    </div>
  );
}
export function ExportForm({ trip }: { trip: Trip }) {
  const videoSupported =
    typeof window.MediaRecorder !== "undefined" &&
    typeof HTMLCanvasElement.prototype.captureStream === "function";
  const [routing,setRouting] = useState(false);
  const [roadStatus,setRoadStatus] = useState("");
  const [ratio, setRatio] = useState("9:16"),
    [fields, setFields] = useState(["Días", "Países", "Ciudades", "Kilómetros"]),
    [progress, setProgress] = useState(-1),
    [err, setErr] = useState("");
  return (
    <div className="form">
      <label>
        Formato del vídeo
        <select value={ratio} onChange={(e) => setRatio(e.target.value)}>
          {["16:9", "9:16", "1:1"].map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
      </label>
      {roadLegs(trip.stops).length > 0 && <>
        <button type="button" disabled={routing || progress >= 0} onClick={async()=>{
          setRouting(true);
          try { await calculateRoads(trip.stops,setRoadStatus); }
          finally { setRouting(false); }
        }}>Calcular rutas de coche y moto</button>
        <small>{roadStatus || "Envía las coordenadas de esos tramos a OSRM. Usa el perfil de coche para ambos. Los demás trazados son aproximados."}</small>
      </>}
      <h3>Estadísticas en la animación</h3>
      <div className="checks">
        {["Días", "Países", "Ciudades", "Kilómetros"].map((s) => (
          <label key={s}>
            <input
              type="checkbox"
              checked={fields.includes(s)}
              onChange={() =>
                setFields(
                  fields.includes(s)
                    ? fields.filter((f) => f !== s)
                    : [...fields, s],
                )
              }
            />
            {s}
          </label>
        ))}
      </div>
      <button
        className="primary"
        disabled={routing || !videoSupported || progress >= 0 || !trip.stops.length}
        onClick={async () => {
          try {
            setProgress(0);
            const blob = await makeVideo(trip, ratio, fields, setProgress);
            download(
              blob,
              trip.title + (blob.type.includes("mp4") ? ".mp4" : ".webm"),
            );
          } catch (e) {
            setErr((e as Error).message);
          } finally {
            setProgress(-1);
          }
        }}
      >
        <Film />
        {!videoSupported
          ? "Grabación no disponible en este navegador"
          : progress < 0
            ? "Generar vídeo"
            : "Generando · " + progress + " %"}
      </button>
      <button
        className="secondary"
        onClick={() =>
          download(
            new Blob([JSON.stringify(trip, null, 2)], {
              type: "application/json",
            }),
            trip.title + ".json",
          )
        }
      >
        <FileJson />
        Descargar itinerario JSON
      </button>
      {err && <p role="alert">{err}</p>}
    </div>
  );
}
export function Share({ trip }: { trip: Trip }) {
  const link = shareLink(trip),
    [copied, set] = useState(false),
    ref = useRef<HTMLInputElement>(null);
  return (
    <div className="form">
      <p>
        Quien reciba este enlace podrá abrir una copia del recorrido. Tus fotos,
        vídeos y experiencias son privados.
      </p>
      <input
        ref={ref}
        readOnly
        value={link}
        onFocus={(e) => e.target.select()}
      />
      <button
        className="primary"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(link);
            set(true);
          } catch {
            ref.current?.select();
            set(document.execCommand("copy"));
          }
        }}
      >
        {copied ? <Check /> : <Copy />}
        {copied ? "Enlace copiado" : "Copiar enlace"}
      </button>
    </div>
  );
}
export function Account({
  trips,
  merge,
}: {
  trips: Trip[];
  merge: (t: Trip[]) => Promise<void>;
}) {
  const [user, setUser] = useState(""),
    [msg, setMsg] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const sub = cloud?.auth.onAuthStateChange((_, s) =>
      setUser(s?.user.email || ""),
    );
    return () => sub?.data.subscription.unsubscribe();
  }, []);
  async function run(fn: () => Promise<void>, success: string) {
    setBusy(true);
    try {
      await fn();
      setMsg(success);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="form">
      <p>{user || "Tus viajes se guardan en este dispositivo."}</p>
      {!cloud ? (
        <p>
          Para activar una cuenta y las copias en la nube, configura el proyecto
          de Supabase en el despliegue.
        </p>
      ) : user ? (
        <>
          <button
            disabled={busy}
            className="primary"
            onClick={() => run(() => backup(trips), "Copia guardada.")}
          >
            <Cloud />
            Guardar copia en la nube
          </button>
          <button
            disabled={busy}
            className="secondary"
            onClick={() =>
              run(async () => merge(await restore()), "Viajes recuperados.")
            }
          >
            Recuperar y combinar viajes
          </button>
          <button className="secondary" onClick={() => cloud!.auth.signOut()}>
            Cerrar sesión
          </button>
        </>
      ) : (
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            const email = String(new FormData(e.currentTarget).get("email"));
            run(async () => {
              const r = await cloud!.auth.signInWithOtp({
                email,
                options: { emailRedirectTo: location.origin },
              });
              if (r.error) throw r.error;
            }, "Consulta tu correo para iniciar sesión.");
          }}
        >
          <label>
            Correo electrónico
            <input type="email" required name="email" />
          </label>
          <button disabled={busy} className="primary">
            Enviar enlace de acceso
          </button>
        </form>
      )}
      {msg && <p role="status">{msg}</p>}
    </div>
  );
}
