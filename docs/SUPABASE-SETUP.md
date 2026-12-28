# Panduan Setup Supabase (PostgreSQL)

Aplikasi bisa memakai Supabase atau Firebase, ditentukan oleh satu variabel:

| `VITE_DATA_BACKEND` | Data disimpan di |
|---|---|
| `supabase` | Postgres Supabase, lewat API server. Firebase tidak dipakai. |
| `postgres` | Sama seperti `supabase`, untuk PostgreSQL lokal. |
| kosong | Firebase dan file JSON, seperti sebelumnya. |

## Lokal memakai PostgreSQL sendiri (pgAdmin)

Supabase tidak diperlukan untuk pengembangan lokal.

1. Di pgAdmin: klik kanan **Databases** → **Create** → **Database**, beri nama `polakain`.
2. Isi `.env`:

   ```ini
   VITE_DATA_BACKEND=postgres
   DATABASE_URL=postgresql://postgres:PASSWORD@localhost:5432/polakain
   ```

3. Jalankan `npm run db:init` (catat password akun yang muncul), lalu `npm run dev`.

Langkah di bawah ini untuk Supabase (dipakai oleh Vercel).

## 1. Project Supabase

Buka <https://supabase.com/dashboard> lalu pilih project Anda. Jika membuat baru, pilih region terdekat (misalnya Singapore) dan **simpan database password**. Password itu dipakai di `DATABASE_URL`.

## 2. Buat tabel

1. Buka **SQL Editor** → **New query**.
2. Salin seluruh isi [`supabase/schema.sql`](../supabase/schema.sql), tempel, lalu klik **Run**.
3. Buka **Table Editor**. Harus ada 13 tabel: `customers`, `users`, `products`, `product_sizes`, `orders`, `order_items`, `order_status_histories`, `deliveries`, `stock_items`, `stock_movements`, `expenses`, `employees`, `payrolls`.

Semua tabel mengaktifkan Row Level Security (RLS) tanpa policy. Artinya browser dengan publishable key tidak bisa mengakses data apa pun, dan akses hanya lewat server. Ini disengaja: aplikasi memakai login sendiri (tabel `users`), bukan Supabase Auth.

## 3. Ambil URL, key, dan connection string

| Variabel | Ambil dari | Rahasia? |
|---|---|:---:|
| `VITE_SUPABASE_URL` | Tombol **Connect**, atau Project Settings → Data API | Tidak |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Project Settings → **API Keys** (`sb_publishable_...`) | Tidak |
| `SUPABASE_SECRET_KEY` | Project Settings → **API Keys** (`sb_secret_...`) | **Ya** |
| `DATABASE_URL` | Tombol **Connect** → connection string | **Ya** |

Gunakan publishable dan secret key, bukan key lama `anon` / `service_role` yang sedang dihentikan Supabase.

Pilihan connection string:

| Jenis | Port | Dipakai untuk |
|---|---|---|
| **Session pooler** | 5432 | Server Express yang berjalan terus. Mendukung jaringan IPv4. Pakai ini sebagai default. |
| Transaction pooler | 6543 | Fungsi serverless (misalnya Vercel Functions). Tidak mendukung prepared statements. |
| Direct connection | 5432 | Hanya jika jaringan mendukung IPv6 atau memakai add-on IPv4. |

Salin string langsung dari dashboard, lalu ganti `[YOUR-PASSWORD]`. Jika password mengandung karakter seperti `@ : / # ?`, encode dulu (`@` menjadi `%40`, `#` menjadi `%23`).

## 4. Coba di komputer sendiri

Isi file `.env` di root project (tidak ikut ter-commit):

```ini
VITE_DATA_BACKEND=supabase
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
SUPABASE_SECRET_KEY=sb_secret_...
DATABASE_URL=postgresql://postgres.<project-ref>:<password>@<pooler-host>:5432/postgres
```

Lalu:

```bash
npm install
npm run db:init
npm run dev
```

`db:init` membuat tabel (jika belum ada) dan, bila tabel `users` kosong, membuat akun `superadmin` dan `owner`. **Password acaknya hanya ditampilkan sekali**, catat segera. Saat login pertama Anda diminta menggantinya.

Buka <http://localhost:3000>, tambahkan produk, lalu cek tabel `products` di Table Editor Supabase.

Untuk server sendiri, hanya `DATABASE_URL` yang wajib. `SUPABASE_SECRET_KEY` dipakai untuk menandatangani sesi login (atau isi `SESSION_SECRET` sendiri).

**Penting:** semua variabel berawalan `VITE_` bisa dilihat siapa saja di browser. Jangan memberi awalan `VITE_` pada secret key atau `DATABASE_URL`.

## 5. Deploy ke Vercel

Di Project Settings → Environment Variables, untuk environment yang dituju (Production dan/atau Preview):

| Variabel | Nilai |
|---|---|
| `VITE_DATA_BACKEND` | `supabase` |
| `DATABASE_URL` | **Transaction pooler** (port 6543), disarankan untuk Vercel |
| `SUPABASE_SECRET_KEY` | secret key |

Redeploy setelah mengubah variabel. API berjalan sebagai Vercel Function (`api/index.js`).

**Sebelum mengaktifkan di Production:** database Supabase masih kosong. Data yang sekarang ada di Firebase **tidak ikut pindah**. Menghapus `VITE_DATA_BACKEND` lalu redeploy mengembalikan aplikasi ke Firebase.

## Hak akses (mode Supabase)

Setiap permintaan API wajib membawa sesi login (berlaku 12 jam). Ganti atau reset password mengakhiri sesi lama.

| Peran | Akses API |
|---|---|
| `CUSTOMER` | Produk (baca), pesanan milik sendiri, ganti password |
| `OWNER` | Semua, kecuali mengelola akun |
| `SUPER_ADMIN` | Semua |

## Yang belum ada

- Pemindahan data dari Firebase ke Supabase.
- Pembatasan percobaan login (rate limit).
- Verifikasi sertifikat database: koneksi terenkripsi, tetapi sertifikat hanya diverifikasi jika `DATABASE_CA` diisi.
