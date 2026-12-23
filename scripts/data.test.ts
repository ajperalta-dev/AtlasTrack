import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  importTrip,
  validate,
  totalDays,
  offsets,
  distance,
  km,
  code,
  countryDays,
  frameOffsets,
  endTime,
  legFraction,
  countryRuns,
} from "../src/data.ts";
const seed = importTrip(
  fs.readFileSync("public/paises_y_dias_2026_v2.csv", "utf8"),
  "viaje.csv",
);
test("Estancias reales del CSV y puntos de referencia", () => {
  assert.equal(totalDays(seed.stops), 346);
  assert.equal(seed.stops.length, 19);
  assert.equal(seed.stops[0].days, 55);
  assert.equal(offsets(seed.stops).at(-1), 345);
  assert.equal(code("España"), "ES");
  assert.equal(seed.stops.filter((s) => s.city).length, 0);
});
test("Haversine sobre el ecuador y tramo de longitud cero", () => {
  const a = { ...seed.stops[0], lon: 0, lat: 0 },
    b = { ...a, lon: 1 };
  assert.ok(Math.abs(distance(a, b) - 111.195) < 0.001);
  assert.equal(km([a, a]), 0);
  assert.equal(km([{ ...a, approximateLocation: true }, b]), 0);
});
test("Fechas inclusivas, año bisiesto y días de tránsito", () => {
  const a = validate({
      country: "España",
      arrival: "2024-02-28",
      departure: "2024-03-01",
    }),
    b = validate({
      country: "Italia",
      arrival: "2024-03-04",
      departure: "2024-03-04",
    });
  assert.equal(a.days, 3);
  assert.equal(totalDays([a, b]), 6);
  assert.deepEqual(offsets([a, b]), [0, 5]);
});
test("Importación JSON conserva coordenadas, notas y transporte", () => {
  const raw = {
    title: "Prueba",
    year: 2026,
    stops: [
      {
        country: "España",
        city: "Madrid",
        lat: 40.42,
        lon: -3.7,
        days: 2,
        notes: "Museo",
        mode: "tren",
        transportDetail: "AVE directo desde Barcelona",
      },
    ],
  };
  const a = importTrip(JSON.stringify(raw), "ruta.json");
  assert.equal(a.stops[0].mode, "tren");
  assert.equal(a.stops[0].lat, 40.42);
  assert.equal(a.stops[0].notes, "Museo");
  assert.equal(a.stops[0].transportDetail, "AVE directo desde Barcelona");
  assert.equal(a.stops[0].city, "Madrid");
});
test("El itinerario 2026 conserva los 365 días y los loops detallados", () => {
  const detailed = importTrip(
    fs.readFileSync("public/itinerario_2026_detallado.json", "utf8"),
    "itinerario_2026_detallado.json",
  );
  assert.equal(detailed.stops.length, 94);
  assert.equal(totalDays(detailed.stops), 365);
  assert.equal(detailed.stops[0].arrival, "2026-01-01");
  assert.equal(detailed.stops.at(-1)?.departure, "2026-12-31");
  assert.equal(detailed.stops.at(-1)?.city, "Mendoza");
  assert.equal(detailed.stops[0].transportDetail, "Ferry / lancha rápida en golfo de Tailandia");
  assert.ok(detailed.stops.every((stop) => stop.transportDetail));
  assert.ok(detailed.stops.every((stop) => Number.isFinite(stop.lat) && Number.isFinite(stop.lon)));
  assert.ok(detailed.stops.some((stop) => stop.city === "Darma Valley" && stop.approximateLocation));
  assert.deepEqual(detailed.stops.filter((stop) => ["Kalpetta", "Ooty", "Valparai", "Munnar", "Kodaikanal", "Madikeri"].includes(stop.city)).map((stop) => stop.city), ["Kalpetta", "Ooty", "Valparai", "Munnar", "Kodaikanal", "Madikeri", "Kalpetta"]);
  assert.equal(detailed.stops.reduce((sum, stop) => sum + stop.days, 0), 365);
});
test("CSV entrecomillado, nombres en español y campos inválidos", () => {
  const t = importTrip('pais,ciudad,dias\nEspaña,"Madrid, centro",2', "x.csv");
  assert.equal(t.stops[0].city, "Madrid, centro");
  for (const bad of [
    { lat: 91 },
    { lon: -181 },
    { days: -2 },
    { arrival: "2026-02-30", departure: "2026-03-04" },
    { mode: "otro" },
  ])
    assert.throws(() => validate({ country: "España", ...bad }));
  assert.throws(() => importTrip('{"stops":[]}', "x.json"));
  assert.throws(() => importTrip("pais,dias\nEspaña,3,extra", "x.csv"));
});

test("Dos ciudades el mismo día se reproducen y cuentan una estancia", () => {
  const a = validate({
      country: "España",
      city: "Madrid",
      arrival: "2026-05-12",
      departure: "2026-05-12",
    }),
    b = { ...a, city: "Barcelona" };
  assert.equal(totalDays([a, b]), 1);
  assert.equal(countryDays([a, b]).get("España"), 1);
  assert.deepEqual(frameOffsets([a, b]), [0, 0.5]);
  assert.equal(endTime([a, b]), 0.5);
});
test("La distancia se acumula durante el traslado y conserva los días de estancia", () => {
  const starts = frameOffsets(seed.stops);
  assert.equal(legFraction(seed.stops, starts, 0, 20), 0);
  assert.equal(legFraction(seed.stops, starts, 0, 54.5), 0.5);
  assert.equal(legFraction(seed.stops, starts, 0, 55), 1);
  assert.equal(countryDays(seed.stops, 55).get("Malasia"), 1);
});

test("Las ciudades quedan agrupadas por país y el transporte pertenece al tramo de llegada", () => {
  const spain = validate({
      country: "España",
      city: "Madrid",
      lat: 40.4168,
      lon: -3.7038,
      days: 2,
      mode: "tren",
    }),
    barcelona = validate({
      country: "España",
      city: "Barcelona",
      lat: 41.3874,
      lon: 2.1686,
      days: 1,
      mode: "coche",
    }),
    rome = validate({
      country: "Italia",
      city: "Roma",
      lat: 41.9028,
      lon: 12.4964,
      days: 2,
      mode: "avión",
    });
  const groups = countryRuns([spain, barcelona, rome]);
  assert.equal(groups.length, 2);
  assert.deepEqual(
    groups[0].items.map((x) => x.stop.city),
    ["Madrid", "Barcelona"],
  );
  assert.equal(groups[0].items[1].stop.mode, "coche");
  assert.equal(totalDays([spain, barcelona, rome]), 5);
});
