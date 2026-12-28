import { createReadStream } from "node:fs";
import { readFile, readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { parseProjects } from "../mod/projects.js";
import { readUsage, summarize } from "../mod/tokens.js";

const home = resolve(import.meta.dirname, "..");
const logs = join(homedir(), ".claude", "projects");
const now = new Date();
const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
const dayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();

async function usageOf(path) {
  const lines = [];
  for await (const line of createInterface({ input: createReadStream(path), crlfDelay: Infinity })) if (line.includes('"usage"')) lines.push(line);
  return readUsage(lines, dayStart, dayEnd);
}

const files = (await readdir(logs, { recursive: true }).catch(() => [])).filter((f) => f.endsWith(".jsonl")).map((f) => join(logs, f));
const changed = await Promise.all(files.map((f) => stat(f).then((s) => s.mtimeMs >= dayStart, () => false)));
const byKey = new Map();
for (const file of files.filter((_, i) => changed[i])) for (const usage of await usageOf(file)) byKey.set(usage.key, usage);

const { projects } = parseProjects(await readFile(join(home, "state", "projects.json"), "utf8").catch(() => ""));
const prices = JSON.parse(await readFile(join(home, "config", "prices.json"), "utf8"));
console.log(JSON.stringify({ ...summarize([...byKey.values()], projects, prices, resolve(home, "..")), pricesChecked: prices.checked }));
