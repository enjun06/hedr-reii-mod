import { byObject } from "./per-render.js";

/** Diff satu file jadi baris bernomor. Panjang hunk dihitung, karena isi file bisa mirip header diff. */
export function diffRows(text) {
  const rows = [];
  let left = 0;
  let right = 0;
  let oldLine = 0;
  let newLine = 0;
  for (const raw of text.split("\n")) {
    const line = raw.replace(/\r$/, "");
    if (left > 0 || right > 0) {
      const body = line.slice(1);
      if (line[0] === "+") { rows.push({ kind: "add", line: newLine++, text: body }); right--; }
      else if (line[0] === "-") { rows.push({ kind: "del", line: oldLine++, text: body }); left--; }
      else if (line[0] !== "\\") { rows.push({ kind: "same", line: newLine++, text: body }); oldLine++; left--; right--; }
      continue;
    }
    const hunk = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (hunk) {
      [oldLine, left, newLine, right] = [Number(hunk[1]), Number(hunk[2] ?? 1), Number(hunk[3]), Number(hunk[4] ?? 1)];
      rows.push({ kind: "hunk", line: null, text: line });
    } else if (/^Binary files /.test(line)) rows.push({ kind: "hunk", line: null, text: "File biner, isinya tidak ditampilkan" });
  }
  return rows;
}

/** Baris daftar yang rata: judul checkout, kelompok, dan file bernomor urut sama dengan changeItems. */
export const changeRows = byObject((checkouts) => {
  let index = 0;
  return (checkouts ?? []).filter((c) => c.error || c.uncommitted.length || c.committed.length).flatMap((c) => {
    const files = (kind, text) => (c[kind].length ? [{ type: "label", text }, ...changeItems([{ ...c, uncommitted: [], committed: [], [kind]: c[kind] }]).map((file) => ({ type: "file", index: index++, file }))] : []);
    return [{ type: "repo", repo: c.repo, branch: c.branch }, ...(c.error ? [{ type: "error", text: c.error }] : []),
      ...files("uncommitted", "Belum commit"), ...files("committed", `${c.ahead} commit belum di-push`)];
  });
});

/** Semua file dalam urutan tampil; dipakai daftar dan tombol j/k. */
export const changeItems = byObject((checkouts) => (checkouts ?? []).flatMap((c) =>
  ["uncommitted", "committed"].flatMap((kind) => c[kind].map((file) => ({ ...file, kind, repo: c.repo, root: c.path, id: `${c.path}|${kind}|${file.path}` })))));
