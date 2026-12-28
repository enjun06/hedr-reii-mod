import { activeProjects } from "./view-model.js";

const REVIEW = { APPROVED: "approved", CHANGES_REQUESTED: "changes", REVIEW_REQUIRED: "waiting" };
const PASSED = ["SUCCESS", "SKIPPED", "NEUTRAL", "STALE"];
const FIELDS = "number,title,url,isDraft,author,updatedAt,reviewDecision,statusCheckRollup";

function ciOf(rollup) {
  if (!rollup?.length) return "none";
  const states = rollup.map((c) => {
    const waiting = c.state ? ["PENDING", "EXPECTED"].includes(c.state) : c.status !== "COMPLETED";
    return waiting ? "run" : PASSED.includes(c.state ?? c.conclusion) ? "pass" : "fail";
  });
  return ["fail", "run"].find((s) => states.includes(s)) ?? "pass";
}

export function parsePrs(json, repo, login) {
  return JSON.parse(json).map((pr) => ({
    repo, number: pr.number, title: pr.title, url: pr.url, mine: pr.author?.login === login, draft: pr.isDraft,
    ci: ciOf(pr.statusCheckRollup), review: REVIEW[pr.reviewDecision] ?? "none", updatedAt: Date.parse(pr.updatedAt),
  }));
}

export const sortPrs = (prs) => [...prs].sort((a, b) =>
  b.mine - a.mine || (b.ci === "fail") - (a.ci === "fail") || b.updatedAt - a.updatedAt);

export function ghError(text) {
  if (/gh auth login|HTTP 401|bad credentials/i.test(text)) return "Login gh dulu";
  if (/could not resolve to a repository|HTTP 40[34]|SAML|forbidden/i.test(text)) return "Nggak ada akses";
  return "GitHub nggak bisa dihubungi";
}

/** `run(args)` menjalankan gh dan mengembalikan { code, stdout, stderr }. */
export async function fetchPrs(projects, old, { run, login, now }) {
  const repos = [...new Set(activeProjects(projects).flatMap((p) => p.repos.map((r) => r.github)).filter(Boolean))];
  const next = {};
  const queue = [...repos];
  if (!login) return Object.fromEntries(repos.map((r) => [r, { prs: old[r]?.prs ?? null, error: "Login gh dulu", at: old[r]?.at ?? null }]));
  const worker = async () => {
    for (let repo; (repo = queue.shift());) {
      try {
        const r = await run(["pr", "list", "--repo", repo, "--state", "open", "--limit", "50", "--json", FIELDS]);
        if (r.code !== 0) throw new Error(r.stderr);
        next[repo] = { prs: parsePrs(r.stdout, repo, login), error: null, at: now };
      } catch (e) {
        next[repo] = { prs: old[repo]?.prs ?? null, error: ghError(String(e?.message ?? e)), at: old[repo]?.at ?? null };
      }
    }
  };
  await Promise.all([1, 2, 3, 4].map(worker));
  return next;
}
