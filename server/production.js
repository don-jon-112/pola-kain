// Produksi: bahan baku -> potongan -> diambil pekerja -> setoran -> stok seragam jadi.
import express from 'express';
import { db } from './store.js';

export const production = express.Router();

const newId = (prefix) => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
const now = () => new Date().toISOString();
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }); // YYYY-MM-DD WIB
const nextNumber = async (table, prefix) =>
  `${prefix}-${new Date().getFullYear()}-${String((await db.get(table)).length + 1).padStart(3, '0')}`;
const bad = (res, error) => res.status(400).json({ error });
const isCount = (n) => Number.isInteger(n) && n >= 0;
const stockId = (productId, sizeCode) => `${productId}__${sizeCode || '-'}`;
const label = (item) => `${item.product_name}${item.size_code ? ` (${item.size_name || item.size_code})` : ''}`;

// Produk + ukuran yang valid, atau null
async function resolveVariant(productId, sizeCode) {
  const product = await db.find('products', (p) => p.id === productId);
  if (!product) return null;
  let size = null;
  if (product.has_size) {
    size = await db.find('product_sizes', (s) => s.product_id === productId && s.size_code === String(sizeCode) && s.active);
    if (!size) return null;
  }
  return {
    product_id: product.id,
    product_name: product.name,
    size_code: size?.size_code || null,
    size_name: size?.size_name || null,
    wage_per_piece: Number(product.wage_per_piece ?? 0),
  };
}

export async function getStock(productId, sizeCode) {
  return db.find('garment_stock', (s) => s.id === stockId(productId, sizeCode));
}

// Satu-satunya jalan mengubah stok seragam; setiap perubahan dicatat.
export async function changeStock(variant, { cut = 0, finished = 0, type, reference, notes }) {
  const id = stockId(variant.product_id, variant.size_code);
  const current = await getStock(variant.product_id, variant.size_code);
  const cutQty = Number(current?.cut_qty || 0) + cut;
  const finishedQty = Number(current?.finished_qty || 0) + finished;
  if (cutQty < 0 || finishedQty < 0) {
    throw Object.assign(new Error(`Stok ${label(variant)} tidak cukup`), { status: 400, expose: true });
  }

  const row = { cut_qty: cutQty, finished_qty: finishedQty, updated_at: now() };
  if (current) {
    await db.update('garment_stock', id, row);
  } else {
    await db.insert('garment_stock', {
      id,
      product_id: variant.product_id,
      product_name: variant.product_name,
      size_code: variant.size_code || null,
      size_name: variant.size_name || null,
      ...row,
    });
  }
  await db.insert('garment_movements', {
    id: newId('gmv'),
    stock_id: id,
    type,
    cut_change: cut,
    finished_change: finished,
    reference: reference || null,
    notes: notes || '',
    created_at: now(),
  });
}

const newestFirst = (rows) => [...rows].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

// Daftar stok mengikuti Master Produk: setiap produk + ukuran aktif tampil, 0 jika belum ada stok.
// Baris produk/ukuran yang sudah tidak aktif hanya tampil selama stoknya masih ada.
async function stockList() {
  const products = await db.get('products');
  const sizes = await db.get('product_sizes');
  const rows = new Map();
  for (const p of products.filter((x) => x.active !== false)) {
    const variants = p.has_size
      ? sizes.filter((x) => x.product_id === p.id && x.active !== false)
      : [{ size_code: null, size_name: null }];
    for (const size of variants) {
      const id = stockId(p.id, size.size_code);
      rows.set(id, {
        id, product_id: p.id, product_name: p.name, size_code: size.size_code, size_name: size.size_name,
        cut_qty: 0, finished_qty: 0,
      });
    }
  }
  for (const row of await db.get('garment_stock')) {
    const master = rows.get(row.id);
    if (master) rows.set(row.id, { ...master, cut_qty: row.cut_qty, finished_qty: row.finished_qty });
    else if (Number(row.cut_qty) || Number(row.finished_qty)) rows.set(row.id, row);
  }
  return [...rows.values()];
}

production.get('/stock', async (req, res) => {
  const rows = await stockList();
  res.json(rows.sort((a, b) => label(a).localeCompare(label(b), 'id', { numeric: true })));
});

// Stok awal atau koreksi
production.post('/stock/adjust', async (req, res) => {
  const { product_id, size_code, kind, quantity_change, notes } = req.body;
  const variant = await resolveVariant(product_id, size_code);
  const change = Number(quantity_change);
  if (!variant) return bad(res, 'Pilih produk dan ukuran');
  if (!['cut', 'finished'].includes(kind) || !Number.isInteger(change) || change === 0) {
    return bad(res, 'Jumlah koreksi harus bilangan bulat, bukan 0');
  }
  await changeStock(variant, { [kind]: change, type: 'ADJUSTMENT', notes });
  res.status(201).json({ message: 'Stok dikoreksi' });
});

// Edit manual satu baris: isi jumlah yang benar, selisihnya dicatat
production.post('/stock/:id/set', async (req, res) => {
  const current = (await stockList()).find((s) => s.id === req.params.id);
  if (!current) return res.status(404).json({ error: 'Stok tidak ditemukan' });
  const cutQty = Number(req.body.cut_qty);
  const finishedQty = Number(req.body.finished_qty);
  if ([req.body.cut_qty, req.body.finished_qty].includes('') || !isCount(cutQty) || !isCount(finishedQty)) {
    return bad(res, 'Jumlah harus bilangan bulat, tidak boleh kosong atau negatif');
  }
  const cut = cutQty - Number(current.cut_qty);
  const finished = finishedQty - Number(current.finished_qty);
  if (cut || finished) await changeStock(current, { cut, finished, type: 'ADJUSTMENT', notes: 'Edit manual' });
  res.json({ message: 'Stok diperbarui' });
});

production.get('/cuttings', async (req, res) => res.json(newestFirst(await db.get('cuttings'))));

production.post('/cuttings', async (req, res) => {
  const { product_id, size_code, stock_item_id, notes } = req.body;
  const quantity = Number(req.body.quantity);
  const used = Number(req.body.material_used);
  const variant = await resolveVariant(product_id, size_code);
  if (!variant) return bad(res, 'Pilih produk dan ukuran');
  if (!isCount(quantity) || quantity === 0) return bad(res, 'Jumlah potongan harus lebih dari 0');
  const material = await db.find('stock_items', (s) => s.id === stock_item_id);
  if (!material) return bad(res, 'Pilih bahan baku');
  if (!(used > 0)) return bad(res, 'Jumlah bahan terpakai harus lebih dari 0');
  const available = Number(material.quantity);
  if (used > available) return bad(res, `Bahan tidak cukup: tersisa ${available} ${material.unit}`);

  const remaining = Math.round((available - used) * 100) / 100;
  const cutting = {
    id: newId('cut'),
    product_id: variant.product_id,
    product_name: variant.product_name,
    size_code: variant.size_code,
    size_name: variant.size_name,
    quantity,
    stock_item_id: material.id,
    stock_item_name: material.name,
    material_used: used,
    unit: material.unit,
    notes: notes || '',
    created_at: now(),
  };

  await db.update('stock_items', material.id, { quantity: remaining });
  await db.insert('stock_movements', {
    id: newId('smv'),
    stock_item_id: material.id,
    stock_item_name: material.name,
    type: 'PRODUCTION_USAGE',
    quantity_change: -used,
    previous_quantity: available,
    new_quantity: remaining,
    notes: `Potong ${quantity} pcs ${label(variant)}`,
    created_by: req.user?.name || 'Owner',
    created_at: now(),
  });
  await db.insert('cuttings', cutting);
  await changeStock(variant, { cut: quantity, type: 'CUTTING', reference: cutting.id });
  res.status(201).json(cutting);
});

const kasbonBalance = async (employeeId) =>
  (await db.filter('cash_advances', (a) => a.employee_id === employeeId)).reduce((sum, a) => sum + Number(a.amount), 0);

const addKasbon = (order, amount, reference, payrollId) => db.insert('cash_advances', {
  id: newId('ksb'),
  employee_id: order.employee_id,
  employee_name: order.employee_name,
  amount,
  reference,
  payroll_id: payrollId || null,
  created_at: now(),
});

production.get('/advances', async (req, res) => res.json(newestFirst(await db.get('cash_advances'))));

production.get('/work-orders', async (req, res) => res.json(newestFirst(await db.get('work_orders'))));

// Pekerja mengambil potongan, bisa beberapa jenis sekaligus
production.post('/work-orders', async (req, res) => {
  const { employee_id, items, notes } = req.body;
  const employee = await db.find('employees', (e) => e.id === employee_id);
  if (!employee) return bad(res, 'Pilih pekerja');
  if (!Array.isArray(items) || items.length === 0) return bad(res, 'Minimal satu jenis bahan potongan');

  const lines = [];
  const seen = new Set();
  for (const item of items) {
    const variant = await resolveVariant(item.product_id, item.size_code);
    const quantity = Number(item.quantity);
    if (!variant) return bad(res, 'Pilih produk dan ukuran di setiap baris');
    if (!isCount(quantity) || quantity === 0) return bad(res, `Jumlah ${label(variant)} harus lebih dari 0`);
    const key = stockId(variant.product_id, variant.size_code);
    if (seen.has(key)) return bad(res, `${label(variant)} dimasukkan dua kali`);
    seen.add(key);

    const available = Number((await getStock(variant.product_id, variant.size_code))?.cut_qty || 0);
    if (quantity > available) return bad(res, `Potongan ${label(variant)} tinggal ${available} pcs`);

    const wage = item.wage_per_piece === undefined || item.wage_per_piece === '' ? variant.wage_per_piece : Number(item.wage_per_piece);
    if (!(wage >= 0)) return bad(res, 'Upah per pcs tidak valid');
    lines.push({ ...variant, id: newId('wit'), quantity, accepted: 0, wage_per_piece: wage });
  }

  const kasbon = Number(req.body.kasbon || 0);
  if (!(kasbon >= 0)) return bad(res, 'Kasbon tidak boleh negatif');

  const order = {
    kasbon,
    id: newId('wo'),
    number: await nextNumber('work_orders', 'AMB'),
    employee_id: employee.id,
    employee_name: employee.name,
    items: lines,
    notes: notes || '',
    created_at: now(),
  };
  await db.insert('work_orders', order);
  if (kasbon > 0) {
    await addKasbon(order, kasbon, order.number);
    await db.insert('expenses', {
      id: newId('exp'),
      date: today(),
      category: 'Kasbon',
      title: `Kasbon ${employee.name} (${order.number})`,
      vendor_or_payee: employee.name,
      amount: kasbon,
      created_at: now(),
    });
  }
  for (const line of lines) {
    await changeStock(line, { cut: -line.quantity, type: 'TAKEN', reference: order.number });
  }
  res.status(201).json(order);
});

production.get('/submissions', async (req, res) => res.json(newestFirst(await db.get('work_submissions'))));

// Setoran pekerja (boleh sebagian). Yang diterima menambah stok jadi dan langsung dibuatkan slip gaji.
// Yang ditolak tetap menjadi sisa pekerjaan untuk diperbaiki.
production.post('/work-orders/:id/submissions', async (req, res) => {
  const order = await db.find('work_orders', (w) => w.id === req.params.id);
  if (!order) return res.status(404).json({ error: 'Surat ambil tidak ditemukan' });
  const { items, notes } = req.body;
  if (!Array.isArray(items)) return bad(res, 'Isi jumlah setoran');
  const bonus = Number(req.body.bonus || 0);
  const deduction = Number(req.body.deduction || 0);
  if (!(bonus >= 0) || !(deduction >= 0)) return bad(res, 'Bonus dan potongan tidak boleh negatif');

  const lines = order.items.map((line) => ({ ...line }));
  const received = [];
  const seen = new Set();
  for (const item of items) {
    const line = lines.find((l) => l.id === item.item_id);
    const accepted = Number(item.accepted || 0);
    const rejected = Number(item.rejected || 0);
    if (!line || seen.has(item.item_id)) return bad(res, 'Baris setoran tidak valid');
    seen.add(item.item_id);
    if (!isCount(accepted) || !isCount(rejected)) return bad(res, 'Jumlah harus bilangan bulat');
    if (accepted + rejected === 0) continue;
    const remaining = line.quantity - line.accepted;
    if (accepted + rejected > remaining) return bad(res, `${label(line)}: sisa yang belum disetor ${remaining} pcs`);
    line.accepted += accepted;
    // upah boleh diubah khusus setoran ini; kosong = upah di surat ambil
    const custom = item.wage_per_piece !== undefined && item.wage_per_piece !== '';
    const wage = custom ? Number(item.wage_per_piece) : line.wage_per_piece;
    if (!(wage >= 0)) return bad(res, 'Upah tidak boleh negatif');
    received.push({ ...line, accepted, rejected, wage_per_piece: wage });
  }
  if (received.length === 0) return bad(res, 'Isi minimal satu jumlah setoran');

  const number = await nextNumber('work_submissions', 'STR');
  const paid = received.filter((r) => r.accepted > 0);
  let payroll = null;

  if (paid.length > 0) {
    const employee = await db.find('employees', (e) => e.id === order.employee_id);
    const productionItems = paid.map((r) => ({
      product_id: r.product_id,
      product_name: label(r),
      quantity: r.accepted,
      wage_per_piece: r.wage_per_piece,
      subtotal: r.accepted * r.wage_per_piece,
    }));
    const base = productionItems.reduce((sum, it) => sum + it.subtotal, 0);
    if (deduction > base + bonus) return bad(res, 'Potongan melebihi upah');
    const balance = await kasbonBalance(order.employee_id);
    if (deduction > balance) return bad(res, `Potongan melebihi sisa kasbon (Rp ${balance.toLocaleString('id-ID')})`);
    payroll = {
      id: newId('prl'),
      employee_id: order.employee_id,
      employee_name: order.employee_name,
      position: employee?.position || '',
      salary_type: 'PIECE_RATE',
      period: today(),
      production_items: productionItems,
      total_pieces: paid.reduce((sum, r) => sum + r.accepted, 0),
      base_salary: base,
      overtime: 0,
      bonus,
      deduction,
      kasbon_remaining: balance > 0 ? balance - deduction : null,
      total_salary: base + bonus - deduction,
      status: 'CALCULATED',
      payment_date: null,
      notes: `Setoran ${number} dari ${order.number}`,
      created_at: now(),
    };
    await db.insert('payrolls', payroll);
    if (deduction > 0) await addKasbon(order, -deduction, number, payroll.id);
  }

  const submission = {
    id: newId('str'),
    number,
    work_order_id: order.id,
    work_order_number: order.number,
    employee_id: order.employee_id,
    employee_name: order.employee_name,
    items: received.map((r) => ({
      item_id: r.id,
      product_name: label(r),
      accepted: r.accepted,
      rejected: r.rejected,
    })),
    payroll_id: payroll?.id || null,
    notes: notes || '',
    created_at: now(),
  };
  await db.insert('work_submissions', submission);
  await db.update('work_orders', order.id, { items: lines });
  for (const r of paid) {
    await changeStock(r, { finished: r.accepted, type: 'SUBMITTED', reference: number });
  }
  res.status(201).json({ submission, payroll });
});
