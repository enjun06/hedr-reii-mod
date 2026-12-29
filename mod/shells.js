/** Terminal kosong milik satu project yang masih hidup, urut dari yang paling lama dibuka. */
export const projectShells = (terminals, project) =>
  terminals.filter((t) => t.state === "live" && t.labels?.["reii.shell"] === project)
    .sort((a, b) => (a.created_ms ?? 0) - (b.created_ms ?? 0)).map((t) => t.address);

/** Program yang ikut mati kalau panenya ditutup, atau null kalau shell-nya sedang kosong. */
export const runningProgram = (terminal) => (!terminal || terminal.program?.shell ? null : terminal.program?.name ?? terminal.foreground?.name ?? "program");

/**
 * Isi panel reii: terminal yang tampil, dan apakah tampil sebagai terminal biasa karena agent di dalamnya sudah keluar.
 * `terminal: null` berarti butuh shell baru. `agent` adalah pilihan Herdr sekarang, `away` pilihannya selama panel menampilkan shell.
 * `back` adalah shell yang ditinggal untuk melihat agent lain. `main` dicatat selagi hidup, karena terminal mati hilang dari `terminals`.
 */
export function nextSeat(seat, terminals, agent) {
  const find = (address) => terminals.find((t) => t.address === address && t.state === "live");
  const show = (address, back = null) => ({ terminal: address, shell: false, main: find(address)?.name === "coordinator", back });
  const shell = (terminal) => ({ terminal, shell: true, away: agent });
  if (!seat) return agent ? show(agent) : null;
  const at = find(seat.terminal);
  if (seat.shell) {
    if (at?.status) return show(seat.terminal);
    // Pilihan Herdr juga pindah sendiri saat agent lamanya mati atau keluar; itu bukan pilihan user.
    if (agent && agent !== seat.away && find(seat.away)?.status) return show(agent, seat.terminal);
    if (!at) return shell(null);
    return agent === seat.away ? seat : shell(seat.terminal);
  }
  if (at && !at.status) return shell(seat.terminal);
  if (!at && (seat.main || !agent)) return shell(find(seat.back) ? seat.back : null);
  const next = show(agent ?? seat.terminal, seat.back);
  return next.terminal === seat.terminal && next.main === seat.main ? seat : next;
}

/** Tujuan `Alt+atas` dan `Alt+bawah` kalau ada shell di panel: shell itu dulu, lalu semua agent. */
export function stepSeat(shell, agents, at, step) {
  const list = [shell, ...agents.filter((a) => a !== shell)];
  return list[(Math.max(0, list.indexOf(at)) + step + list.length) % list.length];
}
