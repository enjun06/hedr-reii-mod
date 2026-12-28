/** Terminal kosong milik satu project yang masih hidup, urut dari yang paling lama dibuka. */
export const projectShells = (terminals, project) =>
  terminals.filter((t) => t.state === "live" && t.labels?.["reii.shell"] === project)
    .sort((a, b) => (a.created_ms ?? 0) - (b.created_ms ?? 0)).map((t) => t.address);

/** Program yang ikut mati kalau panenya ditutup, atau null kalau shell-nya sedang kosong. */
export const runningProgram = (terminal) => (!terminal || terminal.program?.shell ? null : terminal.program?.name ?? terminal.foreground?.name ?? "program");
