import { appHome, checking, setShared, shared } from "herdr";
import * as fs from "fs/promises";
import { perRender } from "./per-render.js";
import { derivePalette, readLook, terminalTheme } from "./color.js";

let cache = {};

let current = null;

const render = perRender(shared, ["reii.tagteam", "reii.changes"]);

/** Hanya untuk kode render; job dan handler membaca `shared` langsung supaya selalu terbaru. */
export const readShared = render.read;

/** Dipanggil sekali di awal tiap render; look() dan palette() dipakai ratusan kali sesudahnya. */
export const syncLook = () => { render.start(); current = readLook(shared("reii.look") ?? shared("rapier.look")); };

export const look = () => { if (!current) syncLook(); return current; };

export function palette() {
  const { mode, [mode]: pair } = look();
  const key = pair.base + pair.accent;
  if (cache.key !== key) cache = { key, value: derivePalette(pair) };
  return cache.value;
}

export function setLook(change) {
  const next = readLook({ ...look(), ...change });
  current = next;
  setShared("reii.look", next);
  return writeTheme(next);
}

export async function writeTheme(l = look()) {
  if (checking()) return;
  await fs.writeFile(`${appHome()}/themes/reii.json`, JSON.stringify(terminalTheme(derivePalette(l[l.mode])), null, 2) + "\n");
}
