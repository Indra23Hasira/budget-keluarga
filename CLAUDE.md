# Budget-Keluarga (versi komersial "Monthly Budget")

Versi Monthly Budget yang akan dijual ke umum. Pemiliknya Indra, dan dia adalah admin-nya. Penjelasan ke Indra selalu dalam Bahasa Indonesia yang sederhana, karena dia tidak menulis kode sendiri.

## Hati-hati: app ini dipakai pelanggan
- Setiap perubahan di `main` langsung live untuk pelanggan.
- Tes dulu sebelum push.
- Untuk perubahan besar, tunjukkan rencananya ke Indra dan tunggu persetujuannya.

## Struktur
- PWA satu file: `index.html` berisi HTML + CSS + JavaScript (ES module). Tidak ada build step.
- File lain: `sw.js` (service worker), `manifest.json`, `icon-192.png`, `icon-512.png`, dan opsional `qris.png`.
- Di-host di GitHub Pages dari branch `main`.
- Library dari CDN: Firebase JS SDK 10.12.2 (gstatic) dan Chart.js 4.4.0 (jsDelivr).

## Firebase
- Project: `budget-keluarga-c6807`. Jangan ubah `firebaseConfig`.
- Perubahan Firestore Rules tidak bisa di-deploy dari sini. Berikan teks Rules lengkap ke Indra untuk di-paste di Firebase Console.

## Sistem aktivasi berbayar
Model: sekali bayar, aktif seumur hidup, aktivasi manual oleh admin.

Koleksi Firestore:
- `admins/{uid}`: dibuat manual di Console. Pemiliknya otomatis jadi admin dan selalu aktif.
- `subscriptions/{uid}`: `{ active, plan:'lifetime', activatedAt }`. Hanya admin yang boleh menulis.
- `signups/{uid}`: daftar tunggu. User hanya boleh membuat/mengubah miliknya sendiri, dengan status tetap `pending`.
- `config/app`: harga, info pembayaran, `qrisUrl`, nomor WhatsApp. Semua orang boleh membaca, hanya admin yang menulis.

Siapa yang dianggap aktif:
- admin, ATAU
- punya `subscriptions` dengan `active == true`, ATAU
- akun lama yang sudah punya `users/{uid}/settings/categories` dan tidak punya dokumen `subscriptions`.

Aturan Rules:
- Rules menolak semua penulisan ke `users/{uid}/**` dari akun yang tidak aktif.
- Admin TIDAK bisa membaca data keuangan pelanggan. Jangan pernah melonggarkan ini.

## Repo saudara: Monthly-budget
- Repo `Monthly-budget` adalah versi pribadi Indra (Firebase `monthly-budget-7ee9e`) tanpa sistem berbayar.
- Fitur lainnya sama. Kalau mengubah fitur bersama, terapkan di kedua repo kecuali Indra bilang lain.
- Jangan pernah menyalin `firebaseConfig` antar repo.

## Data budget (Firestore)
- `users/{uid}/transactions/{id}`: type, category, amount, details, date (YYYY-MM-DD), periodKey (YYYY-MM), periodManual
- `users/{uid}/budgets/{YYYY-MM}`: `{ [type]: { [kategori]: { amount, destination } } }`
- `users/{uid}/reserveWithdrawals/{id}`, `users/{uid}/settings/categories`, `users/{uid}/settings/preferences` (`payday`)

## Logika penting
- Periode = siklus gajian sesuai `payday`. Nama periode: gajian tgl 1–15 dinamai bulan gajinya masuk, gajian tgl 16–31 dinamai bulan berikutnya.
- "SISA UANG FREE" dihitung otomatis: Actual Income (kalau belum ada, Planned Income) dikurangi Planned semua kategori lain.
- Nama rekening tujuan diseragamkan lewat `canonicalAccountName()` / `accountKey()`.
- Mode Demo memakai Firestore tiruan in-memory (`DemoFS`). Setiap fungsi Firestore baru yang dipakai app juga harus ditambahkan di `DemoFS`.
- Startup cepat: Firestore persistent cache + `fastGet()`. `checkAccess()` menjalankan semua pengecekan secara paralel.

## Sebelum push
- Cek sintaks script module dengan `node --check`.
- Tes Mode Demo dan alur aktivasi di browser headless, dan pastikan tidak ada error.
