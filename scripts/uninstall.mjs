import { readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { APP_HOME, mergeKeys, removeKeys } from "./install.mjs";

export async function uninstall({ home }) {
  const keysPath = join(home, "keys.json");
  const before = await readFile(keysPath, "utf8");
  let after = removeKeys(before);
  let backup = `${keysPath}.reii-backup-${Date.now()}`;
  // Belum disentuh sejak install: kembalikan persis file aslinya.
  for (const name of (await readdir(home)).filter((n) => /^keys\.json\.(rapier|reii)-backup-/.test(n))) {
    const saved = await readFile(join(home, name), "utf8");
    if (mergeKeys(saved) === before) { after = saved; backup = null; }
  }
  if (backup) await writeFile(backup, before);
  await writeFile(keysPath, after);
  await rm(join(home, "mods", "reii"), { recursive: true, force: true });
  await rm(join(home, "layouts", "reii.json"), { force: true });
  await rm(join(home, "layouts", ".state", "reii.json"), { force: true });
  await rm(join(home, "themes", "reii.json"), { force: true });
  return { backup };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { backup } = await uninstall({ home: APP_HOME });
  console.log(`Reii dilepas. Data di folder state/ tetap ada.${backup ? ` Cadangan tombol: ${backup}` : ""}`);
}
