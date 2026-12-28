# PolaKain — Sistem Manajemen Konveksi Seragam & Garmen

PolaKain adalah aplikasi web untuk operasional konveksi seragam: customer (sekolah atau lembaga) memesan, pemilik konveksi memproses pesanan sampai terkirim, lalu stok, keuangan, dan gaji pegawai dicatat di tempat yang sama.

Versi aplikasi: **1.2.0** · [Changelog](CHANGELOG.md) · [Master plan](konveksi-management-system-master-plan.md)

## Daftar Isi

- [Peran Pengguna](#peran-pengguna)
- [Fitur](#fitur)
- [Teknologi](#teknologi)
- [Arsitektur Data](#arsitektur-data)
- [Menjalankan Secara Lokal](#menjalankan-secara-lokal)
- [Konfigurasi Firebase](#konfigurasi-firebase)
- [Deploy](#deploy)
- [API](#api)
- [Struktur Folder](#struktur-folder)
- [Keterbatasan dan Catatan Keamanan](#keterbatasan-dan-catatan-keamanan)

## Peran Pengguna

| Peran | Akses |
|---|---|
| `CUSTOMER` | Dashboard, Buat Pesanan Baru, Pesanan Saya (hanya pesanan lembaganya) |
| `OWNER` | Dashboard, Kelola Pesanan, Master Produk & Size, Stok & Bahan Baku, Pengiriman, Keuangan & Laba, Pegawai & Gaji |
| `SUPER_ADMIN` | Semua menu Owner, ditambah Kelola Pengguna |

## Fitur

### Autentikasi & akun
- Login dengan username atau email. Password disimpan sebagai hash bcrypt.
- Akun baru atau yang di-reset wajib ganti password saat login pertama.
- Setiap pengguna bisa mengganti password sendiri (minimal 6 karakter).
- Super Admin dapat membuat akun, reset atau set password, mengaktifkan/menonaktifkan akun, dan menghubungkan akun ke data customer.

### Dashboard
- Untuk Owner: pesanan aktif, sisa antrean jahit/kirim, omset selesai, estimasi profit, progres produksi (WIP) per produk, dan peringatan stok menipis.

### Master produk & ukuran
- Produk dengan ukuran (misal Size 1–6, S–XL) maupun tanpa ukuran (dasi, topi, sabuk).
- Harga bisa berbeda per ukuran.

### Pemesanan
- Form multi-baris, dengan tampilan kartu dan tombol `+` / `−` di layar ponsel.
- Kombinasi produk + ukuran yang sama tidak boleh muncul dua kali dalam satu pesanan.
- Pesanan menyimpan salinan (snapshot) kode, nama, ukuran, dan harga, sehingga perubahan master produk tidak mengubah histori.
- Bukti Pemesanan siap cetak atau simpan sebagai PDF.

### Kelola pesanan
- Alur status: `REQUESTED` → `CONFIRMED` → `PRODUCTION` → `READY` → `DELIVERING` → `COMPLETED`, dengan opsi `REJECTED` dan `CANCELLED`.
- Riwayat status berisi waktu, nama pengubah, dan catatan.
- Pencarian, filter status, dan rekap antrean per produk dan ukuran dari seluruh pesanan aktif.

### Pengiriman bertahap & surat jalan
- Satu pesanan bisa dikirim beberapa kali. Sisa barang dihitung otomatis dan pengiriman tidak bisa melebihi sisa.
- Status menjadi `PARTIALLY_DELIVERED` selama masih ada sisa, lalu `COMPLETED` setelah semua terkirim.
- Tiap pengiriman menerbitkan surat jalan sekaligus faktur (`SJ-YYYY-XXX`) yang siap cetak.

### Stok & bahan baku
- Katalog kain dan aksesoris dengan batas minimum stok.
- Mutasi stok: `PURCHASE`, `PRODUCTION_USAGE`, `ADJUSTMENT_IN`, `ADJUSTMENT_OUT`, `RETURN`, `OTHER`.
- Pembelian bahan bisa sekaligus dicatat sebagai pengeluaran.

### Produksi (mode PostgreSQL / Supabase)
Alur: tambah bahan potong → diambil pekerja → setoran → stok seragam jadi. Bahan baku kain belum dihubungkan ke produksi.

- **Bahan potong** ditambahkan per produk dan ukuran di menu **Stok**.
- **Ambil bahan**: satu pekerja bisa membawa beberapa jenis sekaligus. Upah per pcs dikunci saat diambil.
- **Setoran** boleh sebagian. Owner mengisi jumlah diterima dan ditolak; yang ditolak tetap menjadi sisa.
- Setiap setoran yang diterima **langsung membuat satu slip gaji** dan menambah stok seragam jadi.
- **Pengiriman memotong stok seragam jadi** dan ditolak jika stoknya kurang. Isi stok yang sudah ada lewat ikon pensil di baris stok.

Belum tersedia: akun untuk pekerja, pembatalan surat ambil, dan pengembalian potongan yang tidak dikerjakan.


- Pendapatan dari pesanan selesai, potensi pendapatan dari pesanan berjalan, pengeluaran per kategori, dan estimasi laba (`pendapatan − pengeluaran`).

### Pegawai & gaji
- Data pegawai workshop dengan sistem upah borongan (per potong hasil jahit), bulanan, atau harian.
- Perhitungan gaji dengan lembur, bonus, dan potongan, serta cetak slip gaji.
- Slip yang ditandai `PAID` otomatis masuk ke pengeluaran.

### Tampilan mobile
Sidebar berubah menjadi drawer, tersedia bilah navigasi bawah, dan modal tampil sebagai bottom sheet.

## Teknologi

| Bagian | Yang dipakai |
|---|---|
| Frontend | React 19, Vite 6, CSS kustom (`src/index.css`), Lucide Icons, canvas-confetti |
| Backend | Node.js, Express 5, CORS |
| Database | Supabase (PostgreSQL), atau file JSON + Cloud Firestore |
| Keamanan password | bcryptjs |
| Deploy frontend | Vercel (`vercel.json`) |

Navigasi antar halaman diatur dengan state React di `src/App.jsx`, tanpa library router.

## Arsitektur Data

`VITE_DATA_BACKEND` menentukan sumber data.

**`supabase`**: semua modul lewat API Express ke Postgres, dengan sesi login dan pembatasan peran di server. Lihat [panduan Supabase](docs/SUPABASE-SETUP.md).

**Kosong** (default): dua sumber data yang **tidak saling tersinkron**.

| Modul | Express + file JSON | Cloud Firestore |
|---|:---:|:---:|
| Login, pengguna, customer, produk | ✅ | ✅ |
| Buat & lihat daftar pesanan | ✅ | ✅ |
| Ubah status, pengiriman, dashboard, stok, keuangan, payroll | ✅ | ❌ |

Pada mode ini, pesanan yang dibuat di Firestore tidak dikenal oleh server Express. Untuk mencoba semua fitur tanpa Supabase, jalankan tanpa konfigurasi Firebase.

## Menjalankan Secara Lokal

Prasyarat: Node.js 20 atau lebih baru, dan npm.

```bash
npm install
npm run dev
```

Frontend berjalan di <http://localhost:3000> dan API di <http://localhost:5001>. Vite meneruskan permintaan `/api` ke server Express.

| Perintah | Fungsi |
|---|---|
| `npm run dev` | Server API dan frontend sekaligus |
| `npm run server` | Server API saja |
| `npm run client` | Frontend saja |
| `npm run build` | Build produksi ke folder `dist` |
| `npm run preview` | Meninjau hasil build |
| `npm run db:init` | Menyiapkan tabel dan akun awal Supabase |

### Akun demo

| Peran | Username |
|---|---|
| Super Admin | `superadmin` |
| Owner | `owner` |
| Customer | `cust_smp`, `cust_sd` |

Password data awal: `password123`. Password pada `data/konveksi.db.json` yang tersimpan di repo bisa saja sudah diganti. Untuk mengembalikan data awal (**menghapus semua data lokal**), jalankan saat server aktif:

```bash
curl -X POST http://localhost:5001/api/system/reset
```

Di PowerShell, gunakan `curl.exe`.

## Konfigurasi Firebase

Langkah ini opsional. Lihat batasannya di [Arsitektur Data](#arsitektur-data).

1. Salin `.env.example` menjadi `.env`.
2. Isi variabel `VITE_FIREBASE_*` dari Firebase Console (Project Settings → Web App).
3. Aktifkan Firestore Database, lalu publish aturan dari `firestore.rules`.

Saat koleksi `users` masih kosong, aplikasi otomatis membuat akun `superadmin` dan `owner` dengan password `password123` yang wajib diganti saat login pertama.

Skrip bantu di folder `scripts/` (membaca `.env` dan **bekerja langsung pada Firestore**):

| Skrip | Fungsi |
|---|---|
| `seed-users-firebase.js` | Mengisi akun awal |
| `seed-products-firebase.js` | Mengisi produk awal |
| `save-kemeja-tk.js` | Menyimpan data produk kemeja TK |
| `encrypt-existing-passwords.js` | Mengubah password plain text menjadi hash bcrypt |

## Deploy

`vercel.json` men-deploy frontend (`dist`) dan API (`api/index.js`). API di Vercel hanya aktif jika `VITE_DATA_BACKEND=supabase`. Tanpa itu, di Vercel hanya modul yang mendukung Firestore yang berfungsi.

## API

| Kelompok | Endpoint |
|---|---|
| Auth | `POST /api/auth/login`, `POST /api/auth/change-password` |
| Pengguna & customer | `/api/users`, `/api/customers` |
| Produk | `/api/products` |
| Pesanan | `/api/orders`, `PUT /api/orders/:id/status` |
| Pengiriman | `/api/deliveries`, `PUT /api/deliveries/:id/status` |
| Stok | `/api/inventory`, `/api/inventory/movement`, `/api/inventory/movements` |
| Keuangan | `/api/expenses`, `GET /api/finance/summary` |
| Produksi | `/api/production/stock`, `/cuttings`, `/work-orders`, `/submissions` |
| Payroll | `/api/employees`, `/api/payrolls`, `PUT /api/payrolls/:id/status` |
| Lainnya | `GET /api/dashboard/stats`, `POST /api/system/reset` |

## Struktur Folder

```text
pola-kain/
├── data/              # Database JSON lokal
├── scripts/           # Skrip seeding dan migrasi Firestore
├── server/
│   ├── server.js      # API Express dan aturan bisnis
│   └── db.js          # Penyimpanan JSON dan data awal
├── src/
│   ├── components/    # Navbar, Sidebar, modal cetak, dll.
│   ├── config/        # Versi aplikasi dan catatan rilis
│   ├── context/       # AuthContext
│   ├── services/      # Koneksi Firebase
│   ├── utils/         # Hash password, nama owner
│   └── views/         # Halaman per modul
├── firestore.rules
├── vercel.json
└── vite.config.js
```

## Keterbatasan dan Catatan Keamanan

Aplikasi ini **belum aman untuk data produksi**:

- **Di mode file JSON, API Express tidak memeriksa sesi atau peran.** Siapa pun yang bisa mengakses port API dapat membaca dan mengubah data, termasuk memanggil `/api/system/reset`. Pada mode tersebut pembatasan per peran hanya ada di frontend. Mode Supabase memeriksanya di server.
- **`firestore.rules` terbuka penuh** (`allow read, write: if true`), termasuk koleksi `users` yang berisi hash password. Perketat sebelum dipakai sungguhan; aturan berbasis `request.auth` memerlukan migrasi login ke Firebase Auth terlebih dahulu.
- Sesi login hanya disimpan di `localStorage`.
- Akun awal memakai password yang sama dan tertulis di dokumentasi ini.
- Belum ada rate limit pada login.
- Belum ada automated test.
