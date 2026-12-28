// Data contoh untuk database LOKAL. Jalankan: npm run db:dummy
// Semua ID berawalan "dmy_". Tidak menghapus data yang sudah ada.
// Akun customer contoh: username "dummy_sma", password "dummy123" (wajib diganti saat login).
import '../server/env.js';
import bcrypt from 'bcryptjs';

if (!/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL || '')) {
  console.error('Dibatalkan: DATABASE_URL bukan database lokal.');
  process.exit(1);
}
process.env.VITE_DATA_BACKEND = 'postgres';
const { db } = await import('../server/store.js');
const { changeStock } = await import('../server/production.js');

if (await db.find('customers', (c) => c.id === 'dmy_cust_sma')) {
  console.log('Data contoh sudah ada, tidak ditambahkan lagi.');
  process.exit(0);
}

const ago = (days) => new Date(Date.now() - days * 86400000).toISOString();
const day = (days) => ago(days).split('T')[0];
const year = new Date().getFullYear();
const number = async (table, prefix, offset) =>
  `${prefix}-${year}-${String((await db.get(table)).length + offset).padStart(3, '0')}`;

for (const [id, code, name, pic, phone, address] of [
  ['dmy_cust_sma', 'CST-D01', 'SMA Contoh Nusantara', 'Ibu Sari', '081200000001', 'Jl. Contoh No. 1'],
  ['dmy_cust_smp', 'CST-D02', 'SMP Contoh Mandiri', 'Pak Adi', '081200000002', 'Jl. Contoh No. 2'],
]) await db.insert('customers', { id, code, name, pic, phone, address, created_at: ago(30) });

if (!(await db.find('users', (u) => u.username === 'dummy_sma'))) {
  await db.insert('users', {
    id: 'dmy_usr_sma', username: 'dummy_sma', email: 'dummy_sma@contoh.test', name: 'SMA Contoh Nusantara',
    password: await bcrypt.hash('dummy123', 10), role: 'CUSTOMER', customer_id: 'dmy_cust_sma',
  });
}

const products = {
  kemeja: { id: 'dmy_prd_kemeja', code: 'KMJ-SMA', name: 'Kemeja SMA', price: 85000, wage: 9000, sizes: ['S', 'M', 'L', 'XL'] },
  celana: { id: 'dmy_prd_celana', code: 'CLN-SMA', name: 'Celana SMA', price: 95000, wage: 11000, sizes: ['M', 'L', 'XL'] },
  dasi: { id: 'dmy_prd_dasi', code: 'DSI-SMA', name: 'Dasi SMA', price: 15000, wage: 2000, sizes: [] },
};
for (const p of Object.values(products)) {
  await db.insert('products', {
    id: p.id, code: p.code, name: p.name, category: 'SMA', price: p.price, wage_per_piece: p.wage,
    has_size: p.sizes.length > 0, created_at: ago(30),
  });
  for (const [i, s] of p.sizes.entries()) {
    await db.insert('product_sizes', {
      id: `${p.id}_${s}`, product_id: p.id, size_code: s, size_name: `Size ${s}`, price: p.price, sort_order: i + 1,
    });
  }
}
const variant = (p, size) => ({
  product_id: p.id, product_name: p.name, size_code: size, size_name: size && `Size ${size}`, wage_per_piece: p.wage,
});

for (const [id, name, unit, quantity, min, cost] of [
  ['dmy_stk_oxford', 'Kain Oxford Putih', 'meter', 180, 50, 32000],
  ['dmy_stk_drill', 'Kain Drill Abu', 'meter', 40, 60, 38000],
  ['dmy_stk_kancing', 'Kancing Kemeja', 'gross', 12, 5, 25000],
]) await db.insert('stock_items', { id, name, sku: id.slice(4).toUpperCase(), category: 'Bahan Baku', unit, quantity, min_stock: min, cost_per_unit: cost, location: 'Gudang Utama', created_at: ago(30) });

for (const [id, code, name, position] of [
  ['dmy_emp_budi', 'EMP-D01', 'Pak Budi', 'Penjahit Utama'],
  ['dmy_emp_siti', 'EMP-D02', 'Bu Siti', 'Penjahit Utama'],
  ['dmy_emp_joko', 'EMP-D03', 'Mas Joko', 'Finishing & QC'],
]) await db.insert('employees', { id, employee_code: code, name, position, salary_type: 'PIECE_RATE', base_rate: 9000, join_date: day(90) });

// Pemotongan: stok potongan bertambah
const cuts = [
  [products.kemeja, 'S', 45, 54], [products.kemeja, 'M', 50, 65], [products.kemeja, 'L', 50, 70],
  [products.celana, 'M', 40, 52], [products.celana, 'L', 30, 42], [products.dasi, null, 100, 12],
];
for (const [i, [p, size, quantity, used]] of cuts.entries()) {
  const material = p === products.celana ? ['dmy_stk_drill', 'Kain Drill Abu'] : ['dmy_stk_oxford', 'Kain Oxford Putih'];
  const v = variant(p, size);
  const id = `dmy_cut_${i + 1}`;
  await db.insert('cuttings', { id, ...v, quantity, stock_item_id: material[0], stock_item_name: material[1], material_used: used, unit: 'meter', created_at: ago(14 - i) });
  await changeStock(v, { cut: quantity, type: 'CUTTING', reference: id });
}

// Ambil bahan, lalu setor (sebagian) + slip gaji
async function work(key, employee, name, lines, taken, submitted, paid) {
  const id = `dmy_wo_${key}`;
  const num = await number('work_orders', 'AMB', 1);
  const items = lines.map(([p, size, quantity, accepted], i) => ({ ...variant(p, size), id: `${id}_${i + 1}`, quantity, accepted }));
  await db.insert('work_orders', { id, number: num, employee_id: employee, employee_name: name, items, created_at: ago(taken) });
  for (const line of items) await changeStock(line, { cut: -line.quantity, type: 'TAKEN', reference: num });

  const done = items.filter((i) => i.accepted > 0);
  if (done.length === 0) return;
  const str = await number('work_submissions', 'STR', 1);
  const label = (i) => `${i.product_name}${i.size_code ? ` (${i.size_name})` : ''}`;
  const production = done.map((i) => ({ product_id: i.product_id, product_name: label(i), quantity: i.accepted, wage_per_piece: i.wage_per_piece, subtotal: i.accepted * i.wage_per_piece }));
  const total = production.reduce((n, i) => n + i.subtotal, 0);
  const payrollId = `dmy_prl_${key}`;
  await db.insert('payrolls', {
    id: payrollId, employee_id: employee, employee_name: name, position: 'Penjahit Utama', salary_type: 'PIECE_RATE',
    period: day(submitted), production_items: production, total_pieces: done.reduce((n, i) => n + i.accepted, 0),
    base_salary: total, total_salary: total, status: paid ? 'PAID' : 'CALCULATED',
    payment_date: paid ? day(submitted) : null, notes: `Setoran ${str} dari ${num}`, created_at: ago(submitted),
  });
  await db.insert('work_submissions', {
    id: `dmy_str_${key}`, number: str, work_order_id: id, work_order_number: num, employee_id: employee, employee_name: name,
    items: done.map((i) => ({ item_id: i.id, product_name: label(i), accepted: i.accepted, rejected: 0 })),
    payroll_id: payrollId, created_at: ago(submitted),
  });
  for (const i of done) await changeStock(i, { finished: i.accepted, type: 'SUBMITTED', reference: str });
  if (paid) {
    await db.insert('expenses', { id: `dmy_exp_${key}`, date: day(submitted), category: 'Payroll', title: `Gaji ${name}`, vendor_or_payee: name, amount: total, created_at: ago(submitted) });
  }
}

await work('budi', 'dmy_emp_budi', 'Pak Budi', [[products.kemeja, 'S', 30, 15], [products.kemeja, 'L', 35, 17]], 8, 1, false);
await work('siti', 'dmy_emp_siti', 'Bu Siti', [[products.kemeja, 'M', 30, 30], [products.celana, 'M', 25, 25]], 10, 3, true);
await work('joko', 'dmy_emp_joko', 'Mas Joko', [[products.celana, 'L', 20, 0], [products.dasi, null, 60, 40]], 5, 2, false);

// Pesanan: baru masuk, diproses, dan terkirim sebagian
async function order(key, customer, status, lines, created, shipped) {
  const id = `dmy_ord_${key}`;
  const c = await db.find('customers', (x) => x.id === customer);
  const num = await number('orders', 'ORD', 1);
  const items = lines.map(([p, size, quantity, sent = 0], i) => ({
    ...variant(p, size), id: `${id}_${i + 1}`, order_id: id, product_code: p.code,
    quantity, shipped_quantity: sent, unit_price: p.price, total_price: p.price * quantity,
  }));
  await db.insert('orders', {
    id, order_number: num, customer_id: c.id, customer_name: c.name, customer_phone: c.phone, customer_address: c.address,
    status, total_amount: items.reduce((n, i) => n + i.total_price, 0), created_by: c.pic, created_at: ago(created), updated_at: ago(shipped ?? created),
  });
  for (const item of items) await db.insert('order_items', item);
  await db.insert('order_status_histories', { id: `${id}_h1`, order_id: id, status: 'REQUESTED', notes: 'Pesanan diajukan.', updated_by_name: c.pic, created_at: ago(created) });
  if (status !== 'REQUESTED') {
    await db.insert('order_status_histories', { id: `${id}_h2`, order_id: id, status, notes: 'Data contoh.', updated_by_name: 'Owner Konveksi', created_at: ago(shipped ?? created - 1) });
  }

  const sent = items.filter((i) => i.shipped_quantity > 0);
  if (sent.length === 0) return;
  const sj = await number('deliveries', 'SJ', 1);
  await db.insert('deliveries', {
    id: `dmy_dlv_${key}`, delivery_number: sj, order_id: id, order_number: num, customer_name: c.name,
    delivery_date: day(shipped), delivery_method: 'Kurir Konveksi', recipient_name: c.pic, phone: c.phone, address: c.address,
    pic_name: 'Driver Konveksi', status: 'DELIVERED', delivered_at: ago(shipped), created_at: ago(shipped),
    total_shipped_pcs: sent.reduce((n, i) => n + i.shipped_quantity, 0),
    total_delivery_amount: sent.reduce((n, i) => n + i.shipped_quantity * i.unit_price, 0),
    items: sent.map((i) => ({
      order_item_id: i.id, product_code: i.product_code, product_name: i.product_name, size_code: i.size_code, size_name: i.size_name,
      ordered_quantity: i.quantity, previously_shipped: 0, quantity_shipped: i.shipped_quantity,
      remaining_quantity: i.quantity - i.shipped_quantity, unit_price: i.unit_price, total_price: i.shipped_quantity * i.unit_price,
    })),
  });
  for (const i of sent) await changeStock(i, { finished: -i.shipped_quantity, type: 'DELIVERY', reference: sj });
}

await order('1', 'dmy_cust_sma', 'PARTIALLY_DELIVERED', [[products.kemeja, 'M', 40, 20], [products.celana, 'M', 40, 15]], 12, 2);
await order('2', 'dmy_cust_smp', 'CONFIRMED', [[products.kemeja, 'S', 25], [products.dasi, null, 25]], 4);
await order('3', 'dmy_cust_sma', 'REQUESTED', [[products.kemeja, 'L', 30]], 1);

await db.insert('expenses', { id: 'dmy_exp_listrik', date: day(6), category: 'Listrik', title: 'Listrik workshop', vendor_or_payee: 'PLN', amount: 750000, created_at: ago(6) });
console.log('Data contoh ditambahkan.');
process.exit(0);
