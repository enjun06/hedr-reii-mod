import { execFileSync } from "node:child_process";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_LOOK, derivePalette, terminalTheme } from "../mod/color.js";

export const SECTION = "layout:reii";
const OLD_SECTION = "layout:rapier"; // nama sebelum 28 Desember 2026
export const APP_HOME = process.env.HERDR_APP_HOME || join(homedir(), ".config", "herdr-app");

export const KEYS = {
  "alt-c": "layout.toggle:coordinator",
  "alt-w": "reii.worker",
  "alt-t": "reii.theme",
  // pane.go bawaan tidak sampai ke layar utama mod ini.
  "alt-right": "reii.right", "alt-l": "reii.right",
  "alt-left": "reii.left", "alt-h": "reii.left",
  "alt-up": "reii.up", "alt-k": "reii.up",
  "alt-down": "reii.down", "alt-j": "reii.down",
  // Tombol dengan Shift bisa terbaca sebagai karakter hasilnya, tergantung keyboard.
  "alt-\\": "reii.splitRight", "alt-shift-\\": "reii.splitLeft", "alt-|": "reii.splitLeft", "alt-shift-|": "reii.splitLeft",
  "alt--": "reii.splitDown", "alt-shift--": "reii.splitUp", "alt-_": "reii.splitUp", "alt-shift-_": "reii.splitUp",
  "alt-q": "reii.closePane",
  "alt-z": "reii.zoomPane",
  "ctrl-?": "reii.help", "ctrl-shift-/": "reii.help", "ctrl-shift-?": "reii.help",
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => [`alt-${n}`, `reii.ws${n}`])),
};

function parseKeys(text) {
  let keys;
  try { keys = JSON.parse(text); } catch (e) { throw new Error(`keys.json tidak valid, tidak ada yang diubah: ${e.message}`); }
  if (!keys || typeof keys !== "object" || Array.isArray(keys)) throw new Error("keys.json harus berisi objek, tidak ada yang diubah");
  return keys;
}

export function mergeKeys(text) {
  const { [OLD_SECTION]: old = {}, ...keys } = parseKeys(text);
  const moved = Object.fromEntries(Object.entries(old).map(([key, action]) =>
    [key, typeof action === "string" ? action.replace(/^rapier\./, "reii.") : action]));
  return JSON.stringify({ ...keys, [SECTION]: { ...KEYS, ...moved, ...keys[SECTION] } }, null, 2) + "\n";
}

export function removeKeys(text) {
  const { [SECTION]: _, [OLD_SECTION]: __, ...rest } = parseKeys(text);
  return JSON.stringify(rest, null, 2) + "\n";
}

export async function install({ source, home }) {
  const keysPath = join(home, "keys.json");
  const before = await readFile(keysPath, "utf8");
  const after = mergeKeys(before);

  const modDir = join(home, "mods", "reii");
  await rm(modDir, { recursive: true, force: true });
  await cp(join(source, "mod"), modDir, { recursive: true });
  await writeFile(join(modDir, "paths.js"), `export const ROOT = ${JSON.stringify(resolve(source).replaceAll("\\", "/"))};\n`);
  await cp(join(source, "layouts", "reii.json"), join(home, "layouts", "reii.json"));

  const theme = join(home, "themes", "reii.json");
  await mkdir(join(home, "themes"), { recursive: true });
  if (!existsSync(theme)) await writeFile(theme, JSON.stringify(terminalTheme(derivePalette(DEFAULT_LOOK.dark)), null, 2) + "\n");

  await mkdir(join(source, "state"), { recursive: true });
  const projects = join(source, "state", "projects.json");
  if (!existsSync(projects)) await cp(join(source, "config", "projects.json"), projects);

  if (JSON.stringify(JSON.parse(before)) === JSON.stringify(JSON.parse(after))) return { backup: null };
  const backup = `${keysPath}.reii-backup-${Date.now()}`;
  await writeFile(backup, before);
  await writeFile(keysPath, after);
  return { backup };
}

/** Buang mod, layout, dan tema dengan nama lama. */
export async function removeOld(home) {
  for (const path of ["mods/rapier", "layouts/rapier.json", "layouts/.state/rapier.json", "themes/rapier.json"]) {
    await rm(join(home, path), { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { backup } = await install({ source: resolve(import.meta.dirname, ".."), home: APP_HOME });
  if (existsSync(join(APP_HOME, "layouts", "rapier.json"))) {
    // Jendela yang sedang menampilkan layout lama dipindah dulu, baru filenya dibuang.
    const app = (...args) => { try { return execFileSync("herdr-app", args, { encoding: "utf8" }); } catch { return ""; } };
    if (/"layout": "rapier"/.test(app("status"))) app("do", "layout.switch", "--name", "reii");
    await removeOld(APP_HOME);
  }
  console.log(`Reii terpasang di ${APP_HOME}.${backup ? ` Cadangan tombol: ${backup}` : ""}`);
}
