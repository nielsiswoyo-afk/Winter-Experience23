# Our Christmas Wrapped 2026

Pengalaman interaktif bergaya Spotify Wrapped edisi Natal. React + Vite + Supabase.
Halaman publik di `/`, editor berpassword di `/admin`.

Setiap page punya **teks, foto atau video, dan musik sendiri**. Saat pindah page, lagu berganti dengan crossfade halus.

## 1. Setup Supabase (paket gratis cukup)

1. Buat project di [supabase.com](https://supabase.com).
2. **Tabel + bucket Storage + aturan RLS sekaligus:** buka *SQL Editor*, tempel seluruh isi `supabase/schema.sql`, lalu **Run**. Aman dijalankan berulang kali. File ini membuat:
   - tabel `site_content` dengan dua baris: `draft` (autosave dari editor) dan `live` (yang dilihat pengunjung);
   - bucket publik `media` (foto, video, musik, maks 50 MB per file);
   - aturan RLS: pengunjung hanya bisa **membaca baris `live`**; hanya user yang login yang boleh menulis konten dan mengunggah, mengganti, atau menghapus file di bucket.
3. *Authentication > Sign In / Providers > Email*: matikan **Allow new users to sign up**.
4. *Authentication > Users > Add user*: isi email dan password kuat (centang auto-confirm). Ini satu-satunya akun admin.
5. *Project Settings > API*: salin **Project URL** dan **anon public key**.
6. Cek bucket: *Storage* harus menampilkan bucket `media` bertanda *Public*. Jika batas upload terasa lebih kecil dari 50 MB, periksa *Storage > Settings > Global file size limit* (paket Free dibatasi 50 MB).

> Jika Anda sebelumnya memakai versi lama proyek ini, jalankan ulang `schema.sql` (untuk mengizinkan video) dan buka `/admin`. Konten lama (foto, lagu, surat) otomatis diubah menjadi format page yang baru. Tekan **Publish** untuk menyimpannya.

## 2. Jalankan di komputer

```
cp .env.example .env     # isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY
npm install
npm run dev              # buka http://localhost:5173/admin, login, edit, Publish
```

Tanpa `.env`, halaman publik tetap tampil dengan teks bawaan, dan `/admin` memberi tahu variabel apa yang kurang.

## 3. GitHub dan Vercel

```
git init && git add . && git commit -m "Christmas Wrapped"
git branch -M main
git remote add origin https://github.com/ANDA/winter-experience.git
git push -u origin main
```

1. vercel.com > Add New > Project > import repo (Vite terdeteksi otomatis).
2. *Environment Variables*: tambahkan `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY`.
3. Deploy, lalu bagikan link `https://<nama>.vercel.app`.

`vercel.json` mengarahkan semua path ke `index.html`, jadi `/admin` bisa dibuka langsung atau di-refresh. Domain sendiri: Vercel > Project > Settings > Domains.

## 4. Memakai editor (`/admin`)

- **Pages:** daftar di kiri. Seret atau pakai tombol ▲ ▼ untuk mengubah urutan. Tambah page dengan memilih layout lalu **Add page**. Bisa **Duplicate**, **Delete**, atau sembunyikan page tanpa menghapusnya (*Show this page to visitors*).
- **Layout:** Cover, Big number, List, Quote, Photo or video, Letter, Finale. Tiap page punya tema warna (Berry, Pine, Gold, Frost, Night) dan durasi tampil (0 = menunggu tap).
- **Foto atau video:** unggah file, atau tempel link langsung (`.jpg`, `.png`, `.webp`, `.mp4`, `.webm`). Pilih tampilan *Framed card* atau *Full screen background*. Foto otomatis diperkecil. Tanpa media, page menampilkan ornamen bola Natal.
- **Musik per page:** unggah file audio atau tempel link audio. Page tanpa lagu melanjutkan lagu page sebelumnya. Centang *Fade the music out* untuk menghentikan musik di page itu. Atur volume, judul, dan artis per lagu.
- **Settings:** judul situs, tanggal mulai (dipakai oleh `{days}` di teks mana pun), teks layar pembuka, auto-lanjut, lama crossfade, dan semua pengaturan salju (jumlah, kecepatan, ukuran, angin, warna, kilau emas, interaktif).
- **Preview:** ponsel kecil di kanan selalu menampilkan page yang sedang diedit. **Full preview** membuka pengalaman penuh dengan musik dan video.
- **Autosave** ke draft setiap perubahan. **Publish** menyalin draft ke versi `live` dan menghapus file lama yang tidak dipakai lagi. **Backup** di tab Backup untuk unduh dan pulihkan.

## 5. Kontrol pengunjung

| Aksi | Cara |
| --- | --- |
| Page berikut / sebelumnya | Tap sisi kanan / kiri, geser, tombol ‹ ›, atau tombol panah di keyboard |
| Jeda cerita | Tahan layar, tombol jeda di kanan atas, atau spasi |
| Musik hidup / mati | Chip pemutar di bawah, atau tombol `M` |
| Video | Tombol play/pause dan suara di sudut video. Video mulai **muted**; menyalakan suara video otomatis meredam musik latar |

Autoplay dibatasi browser, jadi musik dimulai dari tombol **Open your Christmas gift**. Jika browser tetap menolak, chip musik berkedip dan berisi "Tap to turn on the sound".

## Catatan teknis

- **Video:** gunakan MP4 (H.264 + AAC) agar jalan di semua perangkat. File `.mov` dari iPhone kadang tidak bisa diputar di Chrome. Kompres dengan HandBrake jika lebih dari 50 MB.
- **Crossfade:** iOS Safari mengabaikan pengaturan volume audio, jadi di sana lagu berganti langsung tanpa fade. Di browser lain pergantian halus.
- **HEIC:** foto HEIC dari iPhone belum didukung browser untuk diperkecil. Ekspor sebagai JPG dulu.
- **Hak cipta:** gunakan musik yang Anda berhak pakai.
- **Privasi:** anon key memang publik dan hanya bisa membaca versi `live`. File di bucket `media` memiliki URL publik yang sulit ditebak, jadi jangan unggah apa pun yang tidak boleh dilihat pemegang link. Draft tidak terekspos.

## Peta proyek

| File | Fungsi |
| --- | --- |
| `src/main.jsx` | Entry point. `/admin*` membuka editor, selain itu halaman publik (membaca baris `live`). |
| `src/Experience.jsx` | Story Wrapped: progres bar, gesture, transisi, 7 layout page, pemutar video, mesin musik crossfade, mode preview tertanam. |
| `src/Snow.jsx` | Salju canvas yang bisa diatur, dengan kilau emas dan interaksi sentuh. |
| `src/Admin.jsx` | Login, daftar page, editor teks/media/musik, settings, preview, publish, backup. |
| `src/content.js` | Model konten v2, nilai bawaan, `merge()` dan migrasi dari versi lama. |
| `src/supabase.js` | Klien Supabase dari variabel `VITE_`, helper upload dan hapus file. |
| `src/styles.css` | Seluruh gaya: tema, tipografi, transisi, editor. |
| `supabase/schema.sql` | Tabel `site_content`, RLS, bucket `media` dan policy Storage. |
| `vercel.json` | Rewrite SPA dan header cache/keamanan. |

## Troubleshooting

- **"Save failed" atau "Publish failed":** SQL belum dijalankan, atau Anda tidak login sebagai user admin.
- **Upload ditolak:** tipe file harus JPG/PNG/WebP, MP4/WebM/MOV, atau MP3/M4A/AAC/WAV/OGG, maksimal 50 MB. Untuk file lebih besar, tempel link langsung.
- **Video atau musik dari link tidak muncul:** link harus mengarah ke file itu sendiri (bukan YouTube/Spotify) dan server asalnya harus mengizinkan hotlinking.
- **Musik tidak mulai:** tekan chip musik di bawah, atau tombol buka hadiah di awal.
