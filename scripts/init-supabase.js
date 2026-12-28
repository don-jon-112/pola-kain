// Menyiapkan database Supabase: membuat tabel, lalu akun admin pertama.
// Jalankan: npm run db:init   (memakai DATABASE_URL dari .env)
import '../server/env.js';
import fs from 'fs';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL belum diisi di .env');
  process.exit(1);
}

const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
const client = new pg.Client({ connectionString: url, ssl: local ? false : { rejectUnauthorized: false } });
await client.connect();

try {
  await client.query(fs.readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8'));
  console.log('Tabel siap.');

  const { rows } = await client.query('select 1 from public.users limit 1');
  if (rows.length > 0) {
    console.log('Tabel users sudah berisi akun, tidak ada akun yang dibuat.');
  } else {
    console.log('Akun awal (password hanya ditampilkan sekali, wajib diganti saat login):');
    for (const [username, name, role] of [
      ['superadmin', 'Super Admin Utama', 'SUPER_ADMIN'],
      ['owner', 'Owner Konveksi', 'OWNER'],
    ]) {
      const password = crypto.randomBytes(9).toString('base64url');
      await client.query(
        'insert into public.users (id, username, email, password, name, role) values ($1, $2, $3, $4, $5, $6)',
        [`usr_${username}`, username, `${username}@konveksi.id`, await bcrypt.hash(password, 10), name, role]
      );
      console.log(`  ${username} : ${password}`);
    }
  }
} finally {
  await client.end();
}
