import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { parseUsage } from "../mod/quota.js";

const { stdout } = await new Promise((done, fail) => {
  const child = execFile("claude", ["-p", "/usage", "--model", "claude-haiku-5-5", "--setting-sources", "local", "--no-session-persistence", "--output-format", "json"],
    { cwd: tmpdir(), timeout: 25_000, windowsHide: true }, (error, stdout) => (error ? fail(error) : done({ stdout })));
  child.stdin.end();
});
const quota = parseUsage(JSON.parse(stdout).result ?? "");
if (!quota) { console.error("Kuota tidak ada di hasil /usage"); process.exitCode = 1; } else console.log(JSON.stringify(quota));
