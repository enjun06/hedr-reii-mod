import { spawn } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, resolve, sep } from "node:path";
import { createInterface } from "node:readline";
import { PREFIX, collect, planCalls } from "../mod/tagteam.js";

/** Hanya file hasil tool milik Claude Code; alamatnya datang dari teks hasil, jadi tidak dipercaya begitu saja. */
function readSaved(path) {
  const full = resolve(path);
  if (!full.startsWith(resolve(homedir(), ".claude", "projects") + sep) || !dirname(full).endsWith(`${sep}tool-results`)) return null;
  try {
    const text = readFileSync(full, "utf8");
    rmSync(full, { force: true });
    return text;
  } catch { return null; }
}

/** Model hanya dipakai untuk memanggil tool. Begitu semua hasil masuk proses dihentikan, jadi isi ticket tidak sempat dibaca model. */
function ask(calls) {
  const prompt = "Call every one of these tools exactly once, all in one parallel batch, with exactly these JSON arguments (numbers stay numbers). "
    + `If a tool must be loaded first, load them all with one ToolSearch select query. Write no text.\n${calls.map((c) => `${PREFIX}${c.name} ${JSON.stringify(c.args)}`).join("\n")}`;
  return new Promise((done, fail) => {
    const child = spawn("claude", ["-p", "--model", "claude-haiku-5-5", "--effort", "low", "--output-format", "stream-json", "--verbose",
      "--setting-sources", "local", "--no-session-persistence", "--max-budget-usd", "0.3", "--permission-mode", "default",
      "--allowedTools", [...new Set(calls.map((c) => PREFIX + c.name))].join(","),
      "--disallowedTools", "Bash,PowerShell,Read,Write,Edit,NotebookEdit,WebFetch,WebSearch,Agent"],
    { cwd: tmpdir(), stdio: ["pipe", "pipe", "ignore"], windowsHide: true, env: { ...process.env, MAX_MCP_OUTPUT_TOKENS: "200000" } });
    const lines = [];
    const timer = setTimeout(() => child.kill(), 50_000);
    createInterface({ input: child.stdout }).on("line", (line) => {
      lines.push(line);
      if (line.includes('"tool_result"') && collect(calls, lines).done) child.kill();
    });
    child.on("error", (e) => { clearTimeout(timer); fail(e); });
    child.on("close", () => { clearTimeout(timer); done(collect(calls, lines, readSaved).results); });
    child.stdin.end(prompt);
  });
}

/** Haiku kadang salah mengirim argumen atau melewatkan panggilan: yang gagal diulang sekali. */
async function callTools(calls) {
  const results = await ask(calls);
  const failed = calls.filter((c) => !results[c.id].data);
  if (failed.length) for (const [id, next] of Object.entries(await ask(failed))) if (next.data) results[id] = next;
  return results;
}

const [mode, ...rest] = process.argv.slice(2);
const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
const calls = mode === "item" ? [{ id: "item", name: "get_item", args: { ref: rest[0] } }] : planCalls(rest, day, mode === "tickets");
console.log(JSON.stringify(await callTools(calls)));
