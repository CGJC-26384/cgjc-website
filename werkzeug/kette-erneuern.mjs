// Verschlüsselt alle Kundenbereiche unter kunden/ mit dem Tagesschlüssel von heute neu.
// Läuft jede Nacht in GitHub Actions (.github/workflows/seite-veroeffentlichen.yml).
// Braucht das Kettengeheimnis als Secret KUNDENBEREICH_KETTE. Abgelaufene Zugangscodes
// können die neu verschlüsselte Seite nicht mehr öffnen.

import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { readMasterKey, decryptData, encryptForDay, todayIndex, dayString } from "./kette.mjs";

const baseDir = process.argv[2] || "kunden";
const masterKey = readMasterKey();
const today = todayIndex();
const DATA_LINE = /^const DATA = (\{.*\});$/m;

for (const slug of readdirSync(baseDir)) {
  const indexPath = join(baseDir, slug, "index.html");
  if (!existsSync(indexPath)) continue;
  const html = readFileSync(indexPath, "utf8");
  const match = html.match(DATA_LINE);
  if (!match) { console.log(`${slug}: keine Daten gefunden, übersprungen`); continue; }
  const data = JSON.parse(match[1]);
  if (!data.kette) { console.log(`${slug}: ohne Tageskette (altes Format), übersprungen`); continue; }
  if (data.day >= today) { console.log(`${slug}: schon aktuell (${dayString(data.day)})`); continue; }

  const content = await decryptData(masterKey, data);
  const fresh = await encryptForDay(masterKey, data.slug, today, content);
  writeFileSync(indexPath, html.replace(DATA_LINE, () => "const DATA = " + JSON.stringify(fresh) + ";"));

  const swPath = join(baseDir, slug, "sw.js");
  if (existsSync(swPath)) {
    const version = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 12);
    writeFileSync(swPath, readFileSync(swPath, "utf8").replace(/kundenbereich-\d+/, "kundenbereich-" + version));
  }
  console.log(`${slug}: neu verschlüsselt für ${dayString(today)}`);
}
