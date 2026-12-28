const STATE = { blocked: "butuh", working: "kerja" };
const FINISHED = ["done", "idle"];
const ORDER = ["butuh", "kerja", "mulai"];

/**
 * Worker dikenali dari label yang dipasang `scripts/worker.mjs`. Belum melapor status berarti baru mulai.
 * Yang selesai disembunyikan, terminalnya tetap hidup; kalau dikirimi pesan lagi, barisnya muncul lagi.
 */
export function workerRows(terminals, projects, now) {
  return terminals.filter((t) => t.state === "live" && t.labels?.["reii.worker"] && !FINISHED.includes(t.status)).map((t) => {
    const label = (key) => t.labels[`reii.${key}`];
    const project = projects.find((p) => p.id === label("project"));
    const started = Number(label("started"));
    return {
      address: t.address, task: label("task") ?? "-", repo: label("repo") ?? "-", project: project?.name ?? label("project") ?? "-", color: project?.color ?? null,
      state: STATE[t.status] ?? "mulai", seconds: started ? Math.max(0, (now - started) / 1000) : null,
    };
  }).sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || (b.seconds ?? 0) - (a.seconds ?? 0));
}
