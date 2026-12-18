// Schlüsselkette für den Kundenbereich.
// Jeder Tag hat einen eigenen Schlüssel. Aus dem Schlüssel eines Tages lassen sich alle früheren
// Tage berechnen (SHA-512 vorwärts), aber kein späterer. Ein Zugangscode enthält den Schlüssel
// seines letzten gültigen Tages; die Seite wird täglich mit dem Schlüssel des aktuellen Tages
// verschlüsselt. Läuft der Code ab, fehlt ihm schlicht der nötige Schlüssel.
// Identische Kopie: Repo cgjc-website/werkzeug/kette.mjs und Lizenzwerkzeug (JavaScript-Variante).

import { createHash, webcrypto as crypto } from "node:crypto";

export const ANCHOR_DAY = "2036-12-31";
const DAY_MS = 86400000;

export const dayIndex = isoDate => Math.floor(Date.parse(isoDate + "T00:00:00Z") / DAY_MS);
export const todayIndex = () => Math.floor(Date.now() / DAY_MS);
export const dayString = index => new Date(index * DAY_MS).toISOString().slice(0, 10);

const sha512 = (...parts) => {
  const hash = createHash("sha512");
  for (const part of parts) hash.update(part);
  return new Uint8Array(hash.digest()).slice(0, 32);
};

export function readMasterKey() {
  const hex = (process.env.KUNDENBEREICH_KETTE || "").trim();
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error("KUNDENBEREICH_KETTE fehlt oder ist ungültig (64 Hex-Zeichen erwartet).");
  return Buffer.from(hex, "hex");
}

export function keyForDay(masterKey, slug, day) {
  const steps = dayIndex(ANCHOR_DAY) - day;
  if (steps < 0) throw new Error("Datum liegt nach dem Kettenende " + ANCHOR_DAY);
  let key = sha512(masterKey, Buffer.from("cgjc-kette/" + slug));
  for (let i = 0; i < steps; i++) key = sha512(Buffer.from("cgjc-kette"), key);
  return key;
}

const importAes = raw => crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);

export async function encryptForDay(masterKey, slug, day, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await importAes(keyForDay(masterKey, slug, day));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(text));
  return { slug, kette: 1, day, iv: Buffer.from(iv).toString("base64"), data: Buffer.from(cipher).toString("base64") };
}

export async function decryptData(masterKey, data) {
  const key = await importAes(keyForDay(masterKey, data.slug, data.day));
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: Buffer.from(data.iv, "base64") }, key, Buffer.from(data.data, "base64"));
  return new TextDecoder().decode(plain);
}
