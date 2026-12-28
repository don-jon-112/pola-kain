# Panduan Setup Supabase (PostgreSQL)

> **Status:** aplikasi saat ini **masih memakai Firebase** (dan file JSON untuk server Express). Belum ada kode yang membaca Supabase. Panduan ini menyiapkan project, tabel, dan env supaya siap dipakai saat integrasinya dibuat. Konfigurasi Firebase tidak perlu diubah.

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

## 4. Isi env lokal

Isi file `.env` di root project (tidak ikut ter-commit). Jika belum ada, salin bagian Supabase dari `.env.example`.

```ini
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
SUPABASE_SECRET_KEY=sb_secret_...
DATABASE_URL=postgresql://postgres.<project-ref>:<password>@<pooler-host>:5432/postgres
```

**Penting:** semua variabel berawalan `VITE_` ikut masuk ke JavaScript yang bisa dilihat siapa saja. Jangan pernah memberi awalan `VITE_` pada secret key atau `DATABASE_URL`.

## 5. Cek koneksi

Jika `psql` terpasang:

```bash
psql "<DATABASE_URL>" -c "select count(*) from public.users;"
```

Hasil `0` berarti koneksi dan tabel sudah benar. Tanpa `psql`, jalankan query yang sama di SQL Editor (ini hanya mengecek tabel, bukan connection string).

## 6. Vercel

Belum perlu menambah apa pun selama aplikasi masih memakai Firebase. Saat integrasi Supabase dibuat:

- `VITE_SUPABASE_URL` dan `VITE_SUPABASE_PUBLISHABLE_KEY` ditambahkan di Project Settings → Environment Variables, lalu redeploy.
- `SUPABASE_SECRET_KEY` dan `DATABASE_URL` ditambahkan di tempat server berjalan. `vercel.json` saat ini hanya men-deploy frontend.

## Yang belum termasuk

- Integrasi di kode: `server/db.js` perlu diganti agar membaca dan menulis ke Postgres, dan akses Firestore langsung dari frontend perlu dipindahkan ke API.
- Pemindahan data dari Firebase atau `data/konveksi.db.json`.
- Autentikasi pada API Express. Ini harus ada sebelum server yang terhubung ke database asli dibuka ke internet.
