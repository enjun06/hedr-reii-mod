/** Semua shortcut, untuk dialog bantuan. Baris bawah hanya menampilkan yang berguna di area aktif. */
export const SHORTCUTS = [
  { title: "Di mana saja", keys: [["Alt+1-9", "pindah workspace"], ["Alt+panah", "pindah pane, atau Alt+H J K L"], ["Alt+C", "buka atau tutup reii"], ["Alt+W", "buka atau tutup worker"], ["Alt+T", "light atau dark"], ["Ctrl+?", "daftar ini"], ["Ctrl+Shift+P", "cari semua command"]] },
  { title: "Terminal", keys: [["Alt+\\", "split kanan"], ["Alt+-", "split bawah"], ["Alt+Shift+\\", "split kiri"], ["Alt+Shift+-", "split atas"], ["Alt+Q", "tutup pane aktif"], ["Alt+Z", "besarkan pane, tekan lagi untuk kembali"]] },
  { title: "Daftar", keys: [["j / k", "pilih baris"], ["Enter", "buka"], ["r", "refresh"], [":", "cari command"]] },
  { title: "Halaman project", keys: [["h / l", "pindah tab"], ["c", "suruh reii"], ["t", "buka terminal"], ["/", "cari"], ["Esc", "kembali"]] },
];

export const footKeys = (area, workspaces) => ({
  terminal: [["Alt+\\", "split"], ["Alt+Q", "tutup"], ["Alt+Z", "besarkan"], ["Alt+panah", "pindah"]],
  project: [["Enter", "buka"], ["c", "suruh reii"], ["t", "terminal"], ["Alt+←", "ke reii"]],
  home: [["Enter", "buka"], ["r", "refresh"], [`Alt+1-${workspaces}`, "workspace"], ["Alt+←", "ke reii"]],
  reii: [["Alt+→", "ke kanan"], [`Alt+1-${workspaces}`, "workspace"], ["Alt+W", "worker"]],
})[area];
