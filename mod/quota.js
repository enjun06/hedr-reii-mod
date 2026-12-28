const line = (text, label) => {
  const [, used, rest] = new RegExp(`^${label}: (\\d+)% used(.*)$`, "m").exec(text) ?? [];
  if (used === undefined) return null;
  return { left: Math.max(0, 100 - Number(used)), resets: /resets ([^(]+?)\s*(?:\(|$)/.exec(rest)?.[1] ?? null };
};

/** Isi `claude -p "/usage"`. Formatnya tidak didokumentasikan, jadi yang tidak dikenal dianggap tidak ada. */
export function parseUsage(text) {
  const session = line(text, "Current session");
  const week = line(text, "Current week \\(all models\\)");
  if (!session && !week) return null;
  const models = [...text.matchAll(/^Current week \((?!all models\))([^)]+)\)/gm)].map(([, name]) => ({ name, ...line(text, `Current week \\(${name.replace(/[^\w ]/g, "\\$&")}\\)`) })).filter((m) => m.left !== undefined);
  return { session, week, models };
}
