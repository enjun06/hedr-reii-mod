<div align="center">

<img src="mod/avatar/idle.webp" width="112" alt="Avatar reii saat santai"> <img src="mod/avatar/work.webp" width="112" alt="Avatar reii saat kerja"> <img src="mod/avatar/done.webp" width="112" alt="Avatar reii saat selesai">

# reii

**Mod Herdr yang mengubah satu jendela jadi ruang kendali semua project lu.**

Asisten coding di kiri. Ticket, PR, server, token, dan terminal di kanan.

</div>

![Beranda reii: chat di kiri, ringkasan hari ini, token, project, dan server di kanan](docs/images/home.webp)

<sub>Semua data di screenshot adalah contoh.</sub>

## Isinya

- **reii, si coordinator.** Claude Code dengan avatar yang ikut suasana: senang saat santai, sibuk saat kerja, heboh 5 detik saat selesai.
- **Worker per ticket.** Tekan **Kerjain**, reii mengajukan rencana. Setelah lu setujui, worker jalan di git worktree sendiri dan bisa dipantau dari satu panel.
- **Beranda.** Jam kerja, token dan biaya hari ini, sisa kuota Claude, PR, dan hal yang menunggu jawaban lu.
- **Halaman project.** Maintenance, feature, bug, security, docs, PR, dan perubahan lokal, bisa dijelajahi dari keyboard.
- **Terminal ala Hyprland.** Split ke empat arah dengan animasi, besarkan, dan tutup lewat shortcut.
- **Server lokal.** Lihat port yang jalan per project, lalu hentikan dari sana.

| Halaman project | Terminal split |
|---|---|
| ![Daftar ticket dan detailnya](docs/images/project.webp) | ![Dua terminal bersebelahan](docs/images/terminal.webp) |

<details>
<summary>Mode terang</summary>

![Beranda dalam mode terang](docs/images/light.webp)

</details>

## Prasyarat

| Butuh | Untuk | Cek |
|---|---|---|
| Windows 10 atau 11 | Baru diuji di Windows 11. Panel server memakai PowerShell dan `taskkill` | |
| [Herdr](https://herdr.dev) | Aplikasinya, termasuk perintah `herdr-app` dan `hc`. **Buka sekali** sebelum memasang mod | `herdr-app --version` |
| [Claude Code](https://claude.com/claude-code), sudah login | reii, worker, kuota, dan data Tagteam | `claude --version` |
| [Node.js](https://nodejs.org) | Script pemasang dan pembaca data. Diuji di versi 24 | `node -v` |
| [Git](https://git-scm.com) | Perubahan lokal dan worktree | `git --version` |
| [GitHub CLI](https://cli.github.com), sudah login | PR dan status CI. Opsional | `gh auth status` |
| Akun Tagteam | Ticket, jam kerja, security, dan docs. Opsional | lihat di bawah |

Diuji dengan Herdr 0.1.21, hc 0.1.23, dan Claude Code 2.1.358.

### Menghubungkan Tagteam

reii membaca Tagteam lewat connector di akun Claude lu, jadi tidak ada token yang disimpan di sini.

1. Buka **Settings > Connectors** di [claude.ai](https://claude.ai/settings/connectors), lalu hubungkan connector Tagteam milik tim lu. Namanya harus persis `Tagteam`.
2. Login ke Claude Code dengan akun yang sama.
3. Jalankan `claude`, ketik `/mcp`, dan pastikan `claude.ai Tagteam` berstatus terhubung.

Tanpa Tagteam, kolom ticket kosong. Terminal, server, token, PR, dan chat tetap jalan.

## Pasang

1. Clone **di dalam folder yang berisi repo project lu**. reii mencari repo di folder induknya, sampai dua tingkat.

   ```
   D:\Kode
   ├── hedr-reii-mod     <- di sini
   ├── toko-api
   └── klinik
       ├── klinik-api
       └── klinik-web
   ```

   ```bash
   cd D:/Kode
   git clone https://github.com/enjun06/hedr-reii-mod.git
   cd hedr-reii-mod
   node scripts/install.mjs
   ```

2. Di Herdr, buka command palette (`Ctrl+Shift+P`) dan pilih layout **reii**.
3. Klik **Pilih project** di Beranda dan centang repo yang mau dipantau.
4. Kalau memakai Tagteam, isi `tagteam` dengan kode project (awalan kode ticket, misalnya `TOKO` untuk `TOKO-M-40`) di `state/projects.json`, lalu tekan `r` di Beranda.

   ```json
   {
     "projects": [
       {
         "id": "toko",
         "name": "Toko",
         "tagteam": "TOKO",
         "color": "#6db6f2",
         "enabled": true,
         "repos": [
           { "name": "toko-api", "path": "D:/Kode/toko-api", "github": "nama-org/toko-api", "base": "main" }
         ]
       }
     ]
   }
   ```

`state/` tidak ikut ter-commit. Pemasang menambah shortcut ke `keys.json` Herdr dan menyimpan salinan file lamanya di sebelahnya.

**Perbarui:** `git pull`, lalu `node scripts/install.mjs`.
**Lepas:** `node scripts/uninstall.mjs`, lalu pilih layout `main` di Herdr.

## Shortcut

| Tombol | Aksi |
|---|---|
| `Alt+1` sampai `Alt+9` | Beranda, lalu project |
| `Alt+panah` atau `Alt+H J K L` | pindah pane |
| `Alt+\` dan `Alt+-` | split kanan dan bawah |
| `Alt+Shift+\` dan `Alt+Shift+-` | split kiri dan atas |
| `Alt+Q` | tutup pane; dua kali kalau ada program jalan |
| `Alt+Z` | besarkan pane |
| `Alt+C`, `Alt+W`, `Alt+T` | panel reii, panel worker, terang atau gelap |
| `Ctrl+?` | semua shortcut |

## Yang perlu lu tahu

- Refresh Tagteam memakai kuota Claude: satu panggilan Haiku yang hanya boleh memakai tool baca. Selama panel terlihat, ticket diambil tiap 1 menit dan data lengkap tiap 15 menit.
- Biaya yang tampil adalah estimasi setara harga API, bukan tagihan langganan.
- Worker berjalan dalam auto mode. Push, PR, merge, dan membaca `.env` diblokir di `config/worker-settings.json`. Itu mencegah kesalahan biasa, bukan sandbox.
- **Stop** pada server mematikan paksa prosesnya beserta anaknya.

Detail tiap panel, worker, dan cara mengganti avatar ada di [docs/panduan.md](docs/panduan.md).

## Pengembangan

```bash
npm test                    # test
node scripts/install.mjs    # salin perubahan ke Herdr
python scripts/avatar.py    # buat ulang animasi avatar, butuh Pillow
```

## Kredit

Gambar avatar adalah fan art karakter seri *Fate* (TYPE-MOON). Hak ciptanya milik pembuat masing-masing dan tidak termasuk kode repo ini.
