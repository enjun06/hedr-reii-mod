# Hasil uji risiko

Diuji 28 Desember 2026 dengan Claude Code 2.1.358, hc 0.1.23, Windows 11.

## 1. Tagteam lewat proses sekali jalan: PAKAI A
`claude -p ... --model claude-haiku-5-5 --output-format stream-json --verbose --allowedTools "mcp__claude_ai_Tagteam__get_today"`
- Koneksi `claude.ai Tagteam` terhubung. Hasil tool mentah ada di baris `user` sebagai blok `tool_result`, berisi JSON dengan `day: 2026-12-28`.
- 18,6 detik; 40 ribu token cache write, 127 ribu cache read, 386 output; `total_cost_usd` 0,0095. Baris `result` menyertakan biaya.
- Beri `< /dev/null`, kalau tidak proses menunggu stdin 3 detik.

## 2. Menjawab kartu izin: PAKAI A (hook PermissionRequest)
- Hook menerima `tool_name`, `tool_input`, `permission_suggestions`, `session_id`, `transcript_path`. Jawabannya `{hookSpecificOutput: {hookEventName: "PermissionRequest", decision: {behavior, message}}}`.
- Tolak lewat hook: file tidak tertulis, pesan sampai ke Claude. Tolak lewat `hc keys <t> 3`: file tidak tertulis.
- Dialog di terminal tetap tampil selama hook menunggu. Yang menjawab lebih dulu menang, jadi CLI tetap bisa dipakai. Panel harus menutup kartu kalau dialog sudah dijawab di CLI.
- **Belum diuji: jalur setuju lewat hook.** Harus dilakukan user sendiri di Rencana 3, sebelum kartu izin dianggap selesai.
- `AskUserQuestion` juga memicu hook, lengkap dengan pertanyaan dan pilihan. Memilih dengan `hc keys <t> 2` menghasilkan jawaban yang benar (Blue).
- Repo git baru memunculkan dialog "Trust this repository?" yang dijawab user. Ini akan terjadi juga di worktree worker; periksa di Rencana 4.

## 3. Terminal di dalam layout: PAKAI A
Blok `{ "terminal": "<alamat>" }` di dalam `stack` tampil, bisa dipindah dengan `layout.select`, dan alamatnya bisa diganti langsung dengan `layout.set`.

## 4. Panel Changes untuk worker tersembunyi: PAKAI B
Mod `changes` hanya memakai folder pane atau space aktif, tidak menerima folder lewat props. Worker memakai tampilan `git diff` sederhana.

## Temuan lain
- Terminal anak yang terblokir otomatis dilaporkan `hc` ke agent induknya, dengan jenisnya: `permission` atau `question`.
- Pesan `hc send` dari dalam terminal agent dibungkus `<hc from="...">`.

## 5. Terminal split di area kanan: PAKAI blok terminal di layout
- Blok `{ "tab": "active" }` mengikuti space aktif: saat fokus balik ke coordinator, area itu ikut menampilkan coordinator.
- Argumen `run()` dari mod paling dalam 16 tingkat, dan `layout()` tidak diperbarui lagi kalau layout-nya lebih dalam. Susunan pane disimpan sebagai teks di `shared("reii.panes")`; layout yang dalam dipasang lewat `herdr-app do layout.set`.
- `terminals()` baru memuat terminal baru beberapa saat setelah `hc run` selesai.
- Mod yang dimuat ulang meninggalkan promise yang tidak pernah selesai, jadi antrean perintah direset di `init`.
- Uji tanpa menyentuh data asli: `HC_SESSION=<nama>` dan `HERDR_APP_HOME=<folder>` membuka core dan jendela terpisah.
