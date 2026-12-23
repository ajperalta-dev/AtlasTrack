import { offline } from "./offline.mjs";
import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const origin = process.env.ATLAS_URL || "http://127.0.0.1:5174";
async function exercise(engine, name, mobile) {
  const browser = await engine.launch(
    name === "Chrome"
      ? {
          channel: "chrome",
          headless: true,
          args: ["--enable-unsafe-swiftshader"],
        }
      : { headless: true },
  );
  const p = await browser.newPage({
    viewport: mobile
      ? { width: 390, height: 844 }
      : { width: 1440, height: 930 },
    acceptDownloads: true,
  });
  if (process.env.ATLAS_OFFLINE) await offline(p.context());
  p.setDefaultTimeout(8000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const click = (n) => p.getByRole("button", { name: n, exact: true }).click(),
    close = () => click("Cerrar");
  async function nav(n) {
    if (mobile) await p.getByTitle("Navegación").click();
    await click(n);
  }
  try {
    await p.goto(origin);
    await p.getByRole("heading", { name: "De Tailandia a Mendoza" }).waitFor();
    assert.equal(await p.locator(".metric-val").first().innerText(), "360");
    assert.equal(await p.locator(".stop").count(), 78);
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (!mobile)
      assert.ok(
        await p.locator(".dashboard").evaluate((e) => e.clientHeight < 750),
      );
    await p.getByTitle("Reproducir", { exact: true }).click();
    const initialZoom = Number(
        await p.locator(".map-stage").getAttribute("data-camera-zoom"),
      ),
      zoomSamples = [];
    for (let i = 0; i < 60; i++) {
      zoomSamples.push(
        Number(await p.locator(".map-stage").getAttribute("data-camera-zoom")),
      );
      await p.waitForTimeout(20);
    }
    assert.ok(
      Math.max(...zoomSamples) > initialZoom + 2,
      "El acercamiento debe ampliar la ciudad.",
    );
    await p.getByTitle("Pausar", { exact: true }).click();
    if (await p.locator(".gl-map canvas").count()) {
      const pausedZoom = Number(await p.locator(".map-stage").getAttribute("data-camera-zoom"));
      await p.waitForTimeout(350);
      const settledZoom = Number(await p.locator(".map-stage").getAttribute("data-camera-zoom"));
      assert.ok(Math.abs(settledZoom - pausedZoom) < 0.25, "La pausa mantiene la cámara de seguimiento.");
    }
    assert.ok(+(await p.locator(".day-count b").innerText()) > 1);
    if (name === "Chrome") {
      const { stops } = JSON.parse(await fs.readFile("public/itinerario_2026_detallado.json", "utf8"));
      const originDate = Date.parse(stops[0].arrival);
      const seekToLeg = async (index) => {
        const time = (Date.parse(stops[index].arrival) - originDate) / 86400000 - 0.5;
        await p.getByRole("slider").evaluate((slider, value) => {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(slider, String(value));
          slider.dispatchEvent(new Event("input", { bubbles: true }));
          slider.dispatchEvent(new Event("change", { bubbles: true }));
        }, time);
      };
      for (const mode of ["barco", "avión", "moto", "coche", "tren", "caminata"]) {
        await seekToLeg(stops.findIndex((stop, i) => i > 0 && stop.mode === mode));
        await p.locator(`.cinematic-marker[data-transport="${mode}"]`).waitFor();
      }
      await seekToLeg(1);
      await p.waitForFunction(() => Number(document.querySelector(".map-stage").dataset.cameraZoom) > 7);
      const shortZoom = Number(await p.locator(".map-stage").getAttribute("data-camera-zoom"));
      await seekToLeg(stops.findIndex((stop) => stop.city === "Barcelona"));
      await p.waitForFunction(() => Number(document.querySelector(".map-stage").dataset.cameraZoom) < 3);
      const longZoom = Number(await p.locator(".map-stage").getAttribute("data-camera-zoom"));
      assert.ok(shortZoom - longZoom > 3, "La cámara debe abrirse en los vuelos largos.");
    }
    await p.getByTitle("Cambiar velocidad").click();
    assert.equal(await p.locator(".speed").innerText(), "2×");
    await p.getByTitle("Reiniciar recorrido").click();
    await p.getByTitle("Destino siguiente").click();
    assert.ok(
      (await p.locator(".location-strip").innerText()).includes("Koh Phangan"),
    );
    await p.getByTitle("Destino anterior").click();
    await p.getByTitle("Reiniciar recorrido").click();
    const range = p.getByRole("slider");
    await range.focus();
    await range.press("End");
    assert.equal(
      await p.locator(".current .stop-text b").innerText(),
      "Mendoza",
    );
    for (const t of [
      "Acercar",
      "Alejar",
      "Centrar recorrido",
      "Pantalla completa",
      "Salir de pantalla completa",
    ])
      await p.getByTitle(t, { exact: true }).click();
    await click("3D");
    await p.waitForTimeout(500);
    if (name === "Chrome")
      assert.equal(await p.locator(".gl-map canvas").count(), 1);
    await click("2D");
    await click("Compartir");
    const url = await p.locator("dialog input").inputValue();
    const shared = await browser.newPage();
    if (process.env.ATLAS_OFFLINE) await offline(shared.context());
    await shared.goto(url);
    await shared
      .getByRole("heading", { name: "De Tailandia a Mendoza" })
      .waitFor();
    await shared.close();
    await close();
    await nav("Estadísticas");
    assert.ok((await p.locator(".bar-row").count()) === 20);
    await nav("Mis viajes");
    await click("Crear viaje");
    await p.getByLabel("Nombre del viaje").fill("Prueba funcional");
    await click("Guardar viaje");
    await click("Gestionar itinerario");
    await click("Añadir ciudad al último país");
    await p.getByLabel("País", { exact: true }).fill("Argentina");
    await p.getByLabel("Ciudad", { exact: true }).fill("Mendoza");
    await p.getByLabel("Latitud").fill("-32.8895");
    await p.getByLabel("Longitud").fill("-68.8458");
    await p
      .getByLabel("Transporte para llegar a esta ciudad")
      .selectOption("tren");
    await p.getByLabel("Experiencias").fill("Registro de prueba");
    await p.locator("input[type=file]").setInputFiles({
      name: "foto.png",
      mimeType: "image/png",
      buffer: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==",
        "base64",
      ),
    });
    await p.locator(".media-list img").waitFor();
    await click("Guardar destino");
    await p.locator(".stop").first().waitFor();
    await click("Gestionar itinerario");
    await p.getByTitle("Añadir ciudad en Argentina").click();
    await p.getByLabel("Ciudad", { exact: true }).fill("San Rafael");
    await p.getByLabel("Latitud").fill("-34.6177");
    await p.getByLabel("Longitud").fill("-68.3301");
    await p.getByLabel("Días de estancia").fill("2");
    await p.getByLabel("Transporte desde «Mendoza»").selectOption("coche");
    await click("Guardar destino");
    await p.locator(".city-leg").getByText("coche").waitFor();
    assert.equal(await p.locator(".city-entry").count(), 2);
    assert.equal(await p.locator(".country-heading").count(), 1);
    await p.reload();
    await nav("Mis viajes");
    await p
      .locator(".trip-card")
      .filter({ hasText: "Prueba funcional" })
      .getByTitle("Editar viaje")
      .click();
    await p.getByLabel("Nombre del viaje").fill("Prueba editada");
    await click("Guardar viaje");
    await click("Gestionar itinerario");
    await p.locator(".manage-city").first().click();
    assert.equal(
      await p.getByLabel("Experiencias").inputValue(),
      "Registro de prueba",
    );
    assert.equal(await p.locator(".media-list img").count(), 1);
    await p.getByLabel("Días de estancia").fill("3");
    await click("Guardar destino");
    await p.locator("dialog").waitFor({ state: "detached" });
    assert.equal(await p.locator(".metric-val").first().innerText(), "5");
    await click("Gestionar itinerario");
    await p.locator(".manage-city").first().click();
    await click("Eliminar destino");
    await click("Confirmar eliminación");
    await p.locator("dialog").waitFor({ state: "detached" });
    assert.equal(await p.locator(".stop").count(), 1);
    await nav("Mis viajes");
    await p
      .locator(".trip-card")
      .filter({ hasText: "Prueba editada" })
      .getByTitle("Eliminar viaje")
      .click();
    await click("Confirmar eliminación");
    for (const [file, body] of [
      ["viaje.csv", "País;Días\nEspaña;3\nItalia;2"],
      [
        "viaje.json",
        JSON.stringify({
          title: "Ruta JSON",
          stops: [{ country: "España", days: 2 }],
        }),
      ],
      [
        "viaje.gpx",
        '<gpx><wpt lat="40" lon="-3"><name>Madrid</name><time>2026-04-01T10:00:00Z</time></wpt><wpt lat="41.3874" lon="2.1686"><name>Barcelona</name><time>2026-04-03T10:00:00Z</time></wpt></gpx>',
      ],
    ]) {
      await click("Importar");
      await p.locator("dialog input[type=file]").setInputFiles({
        name: file,
        mimeType: "text/plain",
        buffer: Buffer.from(body),
      });
      await click("Añadir a mis viajes");
      await p.locator(".map-card").waitFor();
      assert.ok((await p.locator(".stop").count()) > 0);
      if (file.endsWith(".gpx")) {
        assert.equal(await p.locator(".metric-val").first().innerText(), "3");
        assert.equal(await p.locator(".metric-val").nth(1).innerText(), "1");
        assert.ok(
          (await p.locator(".stop-text").first().innerText()).includes(
            "España",
          ),
        );
      }
      await nav("Mis viajes");
    }
    await p
      .locator(".trip-card")
      .first()
      .getByRole("button", { name: "Explorar" })
      .click();
    await click("Exportar");
    const json = p.waitForEvent("download");
    await click("Descargar itinerario JSON");
    assert.equal(
      JSON.parse(await fs.readFile(await (await json).path(), "utf8")).stops
        .length,
      78,
    );
    if (name === "Chrome")
      for (const ratio of ["16:9", "9:16", "1:1"]) {
        await p.getByLabel("Formato del vídeo").selectOption(ratio);
        const d = p.waitForEvent("download", { timeout: 600000 });
        await click("Generar vídeo");
        const file = await d;
        const bytes = await fs.readFile(await file.path());
        assert.ok(bytes.length > 10000);
        const dimensions = await p.evaluate(async (encoded) => {
          const media = document.createElement("video");
          const url = URL.createObjectURL(
            new Blob([Uint8Array.from(atob(encoded), (v) => v.charCodeAt(0))]),
          );
          try {
            return await new Promise((ok, no) => {
              media.onloadedmetadata = () =>
                ok([media.videoWidth, media.videoHeight]);
              media.onerror = () =>
                no(Error("No se pudo decodificar el vídeo"));
              media.src = url;
            });
          } finally {
            URL.revokeObjectURL(url);
          }
        }, bytes.toString("base64"));
        assert.deepEqual(
          dimensions,
          ratio === "16:9"
            ? [1280, 720]
            : ratio === "9:16"
              ? [720, 1280]
              : [900, 900],
        );
      }
    await close();
    await click("Mi espacio").catch(async () => {
      await p.locator(".profile").click();
    });
    await close();
    assert.deepEqual(errors, []);
    console.log(
      name +
        " OK: navegación, animación, reproducción, gestión, persistencia, enlaces, importación y exportación.",
    );
  } catch (e) {
    console.error("Browser test failure", name, e, errors);
    try {
      console.error(await p.locator("body").innerText({ timeout: 1500 }));
    } catch {}
    throw e;
  } finally {
    await browser.close();
  }
}
if (process.env.ATLAS_ENGINE !== "webkit")
  await exercise(chromium, "Chrome", false);
if (process.env.ATLAS_ENGINE !== "chrome")
  await exercise(webkit, "WebKit", true);

