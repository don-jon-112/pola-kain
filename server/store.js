// Penyimpanan data server: file JSON (default) atau Postgres/Supabase.
// Postgres (lokal atau Supabase) dipakai jika VITE_DATA_BACKEND=postgres/supabase.
import { AsyncLocalStorage } from 'async_hooks';
import pg from 'pg';

export const usePostgres = ['postgres', 'supabase'].includes(process.env.VITE_DATA_BACKEND);

// NUMERIC -> number, DATE tetap string, TIMESTAMPTZ -> ISO string
pg.types.setTypeParser(1700, Number);
pg.types.setTypeParser(1082, (v) => v);
pg.types.setTypeParser(1184, (v) => new Date(v).toISOString());

const TABLES = new Set([
  'users', 'customers', 'products', 'product_sizes', 'orders', 'order_items',
  'order_status_histories', 'deliveries', 'stock_items', 'stock_movements',
  'expenses', 'employees', 'payrolls',
  'garment_stock', 'garment_movements', 'cuttings', 'work_orders', 'work_submissions', 'cash_advances',
]);

const request = new AsyncLocalStorage();
let pool = null;

function getPool() {
  if (pool) return pool;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL belum diisi');
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  const ca = process.env.DATABASE_CA;
  pool = new pg.Pool({
    connectionString: url,
    // Tanpa DATABASE_CA koneksi tetap terenkripsi, tetapi sertifikat tidak diverifikasi.
    ssl: local ? false : ca ? { ca } : { rejectUnauthorized: false },
    max: process.env.VERCEL ? 1 : 5,
    connectionTimeoutMillis: 15000,
  });
  pool.on('error', (err) => console.error('Postgres pool error:', err.message));
  return pool;
}

const query = (sql, params) => (request.getStore()?.client || getPool()).query(sql, params);

const columnCache = new Map();

async function columnsOf(table) {
  if (!TABLES.has(table)) throw new Error(`Tabel tidak dikenal: ${table}`);
  if (!columnCache.has(table)) {
    const { rows } = await query(
      "select column_name, data_type from information_schema.columns where table_schema = 'public' and table_name = $1",
      [table]
    );
    if (rows.length === 0) throw new Error(`Tabel ${table} belum ada. Jalankan supabase/schema.sql.`);
    columnCache.set(table, new Map(rows.map((r) => [r.column_name, r.data_type])));
  }
  return columnCache.get(table);
}

// Hanya kolom yang ada di skema yang ditulis; nilai disesuaikan dengan tipenya.
async function toColumns(table, item) {
  const columns = await columnsOf(table);
  return Object.entries(item)
    .filter(([key, value]) => columns.has(key) && value !== undefined)
    .map(([key, value]) => {
      const type = columns.get(key);
      if (type === 'jsonb') return [key, JSON.stringify(value)];
      if (value === '' && (type === 'date' || type.startsWith('timestamp'))) return [key, null];
      return [key, value];
    });
}

const postgresStore = {
  async get(table) {
    await columnsOf(table);
    const { rows } = await query(`select * from public.${table}`);
    return rows;
  },
  async find(table, predicate) {
    return (await this.get(table)).find(predicate);
  },
  async filter(table, predicate) {
    return (await this.get(table)).filter(predicate);
  },
  async insert(table, item) {
    const entries = await toColumns(table, item);
    const names = entries.map(([k]) => `"${k}"`).join(', ');
    const marks = entries.map((_, i) => `$${i + 1}`).join(', ');
    await query(`insert into public.${table} (${names}) values (${marks})`, entries.map(([, v]) => v));
    return item;
  },
  async update(table, id, updates) {
    const entries = (await toColumns(table, updates)).filter(([k]) => k !== 'id');
    const set = entries.map(([k], i) => `"${k}" = $${i + 2}`).join(', ');
    const sql = entries.length
      ? `update public.${table} set ${set} where id = $1 returning *`
      : `select * from public.${table} where id = $1`;
    const { rows } = await query(sql, [id, ...entries.map(([, v]) => v)]);
    return rows[0] || null;
  },
  async delete(table, id) {
    await columnsOf(table);
    const { rowCount } = await query(`delete from public.${table} where id = $1`, [id]);
    return rowCount > 0;
  },
};

// File JSON hanya dimuat jika dipakai, karena di Vercel filesystem-nya read-only.
let jsonDb = null;
const json = async () => (jsonDb ||= (await import('./db.js')).db);

const jsonStore = Object.fromEntries(
  ['get', 'find', 'filter', 'insert', 'update', 'delete', 'reset'].map((name) => [
    name,
    async (...args) => (await json())[name](...args),
  ])
);

export const db = usePostgres ? postgresStore : jsonStore;

export async function findUserById(id) {
  if (!usePostgres) return db.find('users', (u) => u.id === id);
  const { rows } = await query('select * from public.users where id = $1', [id]);
  return rows[0];
}

// Sidik jari data pesanan untuk polling: dihitung di database, hanya 32 karakter yang dikirim keluar.
export async function changeStamp(customerId = null) {
  if (!usePostgres) return null;
  const hash = (from) => `(select md5(coalesce(string_agg(t::text, '' order by t.id), '')) from ${from})`;
  const mine = 'select id from public.orders where $1::text is null or customer_id = $1';
  const parts = [
    hash(`public.orders t where t.id in (${mine})`),
    hash(`public.order_items t where t.order_id in (${mine})`),
    hash(`public.deliveries t where t.order_id in (${mine})`),
    hash('public.stock_items t where $1::text is null'),
    hash('public.expenses t where $1::text is null'),
  ];
  const { rows } = await query(`select md5(${parts.join(' || ')}) as v`, [customerId]);
  return rows[0].v;
}

// Satu transaksi per request. Request yang menulis diantrekan dengan advisory lock
// supaya nomor pesanan, stok, dan sisa kirim tidak bentrok.
// Commit dilakukan sebelum respons dikirim.
export async function transaction(req, res, next) {
  if (!usePostgres) return next();

  let client;
  try {
    client = await getPool().connect();
    await client.query('begin');
    if (req.method !== 'GET' && req.path !== '/auth/login') {
      await client.query('select pg_advisory_xact_lock(726001)');
    }
  } catch (err) {
    client?.release(true);
    return next(err);
  }

  let done = false;
  const finish = async (command) => {
    if (done) return;
    done = true;
    try {
      await client.query(command);
      client.release();
    } catch (err) {
      client.release(true);
      throw err;
    }
  };

  const send = res.json.bind(res);
  res.json = (body) => {
    finish(res.statusCode < 400 ? 'commit' : 'rollback').then(
      () => send(body),
      (err) => {
        console.error('Transaksi gagal:', err.message);
        res.status(500);
        send({ error: 'Gagal menyimpan data' });
      }
    );
    return res;
  };
  res.on('close', () => finish('rollback').catch(() => {}));

  request.run({ client }, next);
}
