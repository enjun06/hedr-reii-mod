# Panduan reii

Cara pasang ada di [README](../README.md).

## Tombol

| Tombol | Fungsi |
|---|---|
| `Alt+1` sampai `Alt+9` | Beranda, lalu project aktif sesuai urutan |
| `Alt+C` | buka atau tutup coordinator |
| `Alt+W` | buka atau tutup worker |
| `Alt+T` | light atau dark |
| `j` `k` atau panah, `Enter` | pilih, buka (klik layar utama dulu) |
| `r`, `:` | refresh, command palette (klik layar utama dulu) |

## Project

Klik **Pilih project** di Beranda. Tiap repo punya centang sendiri: yang dilepas hilang dari PR dan Perubahan, sedangkan ticket, token, dan server tetap dihitung per project. Setelah mengedit file secara manual, tekan `r` di layar utama. Data tersimpan di `state/projects.json`; di sana juga tempat mengubah base branch, warna, dan kunci Tagteam. `config/projects.json` hanya isi awal yang kosong.

## Token dan biaya

Dihitung dari riwayat Claude Code hari ini di `~/.claude/projects`. Biaya adalah estimasi setara harga API, bukan tagihan langganan. Harga ada di `config/prices.json`, dicek 28 Desember 2026 dari [halaman harga resmi](https://platform.claude.com/docs/en/about-claude/pricing). Model yang belum ada di sana tampil "Harga belum ada".

## Server lokal

Server dikenali dari port yang mendengarkan, lalu dicocokkan ke project lewat path repo atau folder terminalnya. Label seperti `nodemon + ts-node` dibaca dari perintah yang menjalankannya. **Stop** (klik dua kali) mematikan paksa perintah itu beserta anaknya, sama seperti `taskkill /T /F`. Shell, editor, agent, database, dan server di luar project tidak pernah ikut dimatikan.

## Perubahan

Tab **Perubahan** di tiap project berisi file yang belum di-commit dan commit di atas `origin/<base>`, termasuk semua worktree. Data `origin` memakai hasil `git fetch` terakhir, karena Reii tidak melakukan fetch sendiri.

## Tagteam dan kuota

- Data Tagteam diambil oleh satu proses `claude -p` (Haiku) yang hanya boleh memanggil tool baca. Tiap refresh memakai kuota Claude. Selama panel terlihat, daftar ticket diambil tiap 1 menit dan semuanya (termasuk security, docs, feedback, laporan maintenance, dan jam kerja) tiap 15 menit. Tekan `r` atau klik **Refresh** untuk mengambil semuanya sekarang, sekitar 20 detik. Jeda ticket diatur di `TICKETS_EVERY` dalam `mod/store.js`; setelah mengubahnya jalankan `node scripts/install.mjs`.
- Detail ticket diambil saat `Enter` atau **Detail lengkap**, bukan saat menelusuri daftar.
- Kuota 5 jam dan mingguan dibaca dari `claude -p "/usage"` tiap 5 menit, tanpa panggilan model. Formatnya tidak didokumentasikan Anthropic, jadi bisa berubah; kalau tidak dikenal tampil `-`.
- Sisa kredit API tidak punya jalur resmi untuk dibaca script. Tombol **Kredit API** membuka halaman billing.
- Tab Security memuat 10 temuan production paling atas. Tab Feature hanya berisi feature yang masih punya story terbuka.

Server berlabel **gabungan** tidak punya tombol Stop, karena perintah yang sama juga menjalankan database, agent, atau project lain. Hentikan dari terminalnya.

## Ticket dan coordinator

- **Terminal** (atau `t`) di halaman project membuka area split berisi PowerShell di folder project. `Alt+\` split kanan, `Alt+-` split bawah, tambah `Shift` untuk kiri dan atas. `Alt+Q` menutup pane aktif, `Alt+Z` membesarkannya, `Alt+panah` atau `Alt+H J K L` pindah pane.
- Menutup pane mematikan terminalnya. Kalau ada program yang jalan, `Alt+Q` harus ditekan dua kali. `Alt+1-9` atau **Kembali** hanya menyembunyikan area split; terminalnya tetap hidup dan susunannya kembali saat dibuka lagi, juga setelah Herdr ditutup.
- `Ctrl+?` menampilkan semua shortcut. Baris bawah hanya menampilkan yang berguna di area aktif.
- Maintenance dan Bug hanya berisi ticket yang di-assign ke lu. Feature menampilkan semua; `Enter` membuka story-nya, `Esc` kembali.
- **Kerjain** (atau `c`) mengirim kode ticket ke coordinator. Kalau belum jalan, coordinator dijalankan sebagai Claude Code bernama `coordinator` (Sonnet, effort low, mode izin manual). Dia mengajukan rencana dan menunggu persetujuan sebelum menjalankan worker.
- Kalau agent di coordinator ditutup (`/exit`), panelnya menjadi terminal biasa, jadi `claude` bisa dijalankan lagi di situ. Kalau terminalnya ikut mati, shell baru dibuka di folder induk Reii.
- Tugas tanpa ticket bisa diketik langsung di coordinator; sebut project dan repo-nya.
- Aturan kerjanya ada di `prompts/coordinator.md`, model dan effort di `scripts/coordinator.mjs`. Perubahan berlaku di sesi coordinator berikutnya.
- `Alt+→` atau `Alt+L` pindah ke kanan, `Alt+←` atau `Alt+H` balik ke reii (nama tampilan coordinator).
- Perubahan hanya berisi yang belum di-commit dan commit yang belum ada di remote mana pun. Yang sudah di-push dilihat di tab PR.

## Worker

- Worker adalah Claude Code dalam auto mode di terminal Herdr sendiri, satu per task per repo, maksimal 4 yang bekerja bersamaan. Coordinator menjalankannya lewat `scripts/worker.mjs`, yang selalu meminta izin lu.
- `Alt+W` menampilkan semuanya. **Buka** menampilkan terminalnya untuk dibaca dan dibalas. **Stop** (klik dua kali) mematikan terminalnya saja.
- Tiap worker bekerja di `.worktrees/<repo>/<task>` di folder induk Reii dengan branch bernama sama. Worktree tidak dihapus otomatis; hapus dengan `git worktree remove` dari repo-nya.
- Push, PR, merge, rollback migration, dan membaca `.env` diblokir di `config/worker-settings.json`. Ini mencegah kesalahan biasa, bukan sandbox.
- Saat selesai, worker mengirim ringkasan ke coordinator yang menjalankannya. Coordinator menyebutnya dalam satu baris; bilang "laporan" untuk detail dan pertanyaannya. Laporan lengkap tetap di terminalnya, yang ditutup saat worker baru dijalankan kalau sudah selesai lebih dari 10 menit dan tidak ada pertanyaan tersisa.
- Aturan kerjanya ada di `prompts/worker.md`.
- Minta "cek ..." ke coordinator tidak butuh persetujuan. Cek ringan, baca spec, dan edit Tagteam yang sudah lu setujui dikerjakan subagent background, tanpa terminal dan tidak tampil di panel Worker. Cek panjang memakai worker cek (`scripts/check.mjs`, tampil sebagai `cek-<task>`). Worker cek membaca langsung di folder repo, tidak bisa memakai tool edit, dan menanyakan hal yang butuh izin lewat panel Worker. Aturannya di `prompts/check.md`.

## Avatar

- Santai: gambar idle memantul senang. Kerja: mengangguk cepat, cahaya mengelilingi segi enam. Selesai: lompat dan confetti selama 5 detik, lalu kembali santai. Butuh jawaban lu: bergetar dengan garis kuning.
- Mengganti gambar: timpa `art/idle.png`, `art/work.png`, atau `art/done.png`, sesuaikan potongan dan warna latarnya di `MOODS` dalam `scripts/avatar.py`, lalu jalankan `python scripts/avatar.py` (butuh Pillow) dan install ulang.
- Avatar bergerak 2,5 detik saat suasananya berubah, lalu diam. Gerak avatar dan spinner bisa dimatikan lewat **Avatar & spinner** di setting tampilan (ikon slider di kanan atas); switch dan transisi panel tetap bergerak.
