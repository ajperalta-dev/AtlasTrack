import fs from "node:fs";
import countries from "world-countries";
const continent = {
  Europe: "Europa",
  Asia: "Asia",
  Africa: "África",
  Oceania: "Oceanía",
  Antarctic: "Antártida",
};
const table = {};
for (const c of countries) {
  const name = c.translations.spa?.common || c.name.common;
  table[name] = [
    c.cca2,
    c.region === "Americas"
      ? c.subregion === "South America"
        ? "América del Sur"
        : "América del Norte"
      : continent[c.region] || c.region,
    c.latlng[0],
    c.latlng[1],
    c.ccn3,
  ];
}
fs.writeFileSync("src/countries.json", JSON.stringify(table));
