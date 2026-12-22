import fs from "node:fs/promises";
import path from "node:path";
const mime = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".webp": "image/webp",
  ".csv": "text/csv",
};
export async function offline(context) {
  const root = path.resolve("dist");
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (!["http:", "https:"].includes(url.protocol)) return route.continue();
    if (url.hostname !== "127.0.0.1") return route.abort();
    const name =
      decodeURIComponent(url.pathname).replace(/^\/+/, "") || "index.html";
    const file = path.resolve(root, name);
    if (!file.startsWith(root + path.sep)) return route.abort();
    try {
      await route.fulfill({
        body: await fs.readFile(file),
        contentType: mime[path.extname(file)] || "application/octet-stream",
      });
    } catch {
      await route.fulfill({ status: 404, body: "" });
    }
  });
}
