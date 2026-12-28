import React, { useEffect, useState } from 'react';
import { Download, Eye, Plus, X } from 'lucide-react';
import PayslipModal, { downloadPayslip } from '../components/PayslipModal';
import { useOwnerName } from '../utils/useOwnerName';

const rupiah = (n) => `Rp ${Number(n || 0).toLocaleString('id-ID')}`;
const tanggal = (s) => new Date(s).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
const label = (x) => `${x.product_name}${x.size_code ? ` (${x.size_name || x.size_code})` : ''}`;
const emptyLine = () => ({ product_id: '', size_code: '', quantity: '', wage_per_piece: '' });

export async function api(path, body, method = 'POST') {
  const res = await fetch(path, body && {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || 'Server tidak bisa dihubungi');
  return data;
}

export function Modal({ title, onClose, onSubmit, error, busy, submitLabel, children }) {
  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: '680px' }}>
        <div className="modal-header">
          <div className="modal-title">{title}</div>
          <button type="button" className="btn-icon" onClick={onClose} title="Tutup"><X size={18} /></button>
        </div>
        <form onSubmit={onSubmit}>
          <div className="modal-body">
            {error && <div className="alert-banner alert-danger">{error}</div>}
            {children}
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Batal</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Menyimpan...' : submitLabel}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function VariantFields({ products, value, onChange }) {
  const product = products.find((p) => p.id === value.product_id);
  return (
    <>
      <div className="form-group" style={{ flex: '2 1 180px' }}>
        <label className="form-label">Jenis Seragam</label>
        <select className="form-select" required value={value.product_id}
          onChange={(e) => onChange({ ...value, product_id: e.target.value, size_code: '', wage_per_piece: '' })}>
          <option value="">Pilih produk</option>
          {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
      {product?.has_size && (
        <div className="form-group" style={{ flex: '1 1 110px' }}>
          <label className="form-label">Ukuran</label>
          <select className="form-select" required value={value.size_code}
            onChange={(e) => onChange({ ...value, size_code: e.target.value })}>
            <option value="">Pilih</option>
            {(product.sizes || []).map((s) => <option key={s.size_code} value={s.size_code}>{s.size_name}</option>)}
          </select>
        </div>
      )}
    </>
  );
}

export function Table({ head, rows, empty }) {
  if (rows.length === 0) return <div style={{ padding: '24px', textAlign: 'center', color: '#64748b' }}>{empty}</div>;
  return (
    <div className="table-responsive">
      <table className="table table-stack">
        <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map(([key, cells]) => <tr key={key}>{cells.map((c, i) => (
              <td key={i} data-label={['Edit', 'Aksi'].includes(head[i]) ? '' : head[i]} className={Array.isArray(c) ? 'wide' : undefined}>{c}</td>
            ))}</tr>)}
        </tbody>
      </table>
    </div>
  );
}

export const row = { display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'flex-end' };

const muted = { fontSize: '0.8rem', color: '#64748b' };

function Progress({ done, total, height = 8 }) {
  return (
    <div style={{ height, background: '#e2e8f0', borderRadius: height, overflow: 'hidden' }}>
      <div style={{ width: `${total ? (done / total) * 100 : 0}%`, height: '100%', background: '#10b981' }} />
    </div>
  );
}

const totalsOf = (items) => items.reduce((t, i) => ({ taken: t.taken + i.quantity, done: t.done + i.accepted }), { taken: 0, done: 0 });

// Rekap sisa bahan potong satu pekerja, digabung per seragam dan ukuran
function WorkerSummary({ name, orders, kasbon }) {
  const items = new Map();
  for (const i of orders.flatMap((o) => o.items)) {
    const key = `${i.product_id}__${i.size_code || '-'}`;
    const sum = items.get(key) || { key, name: label(i), left: 0 };
    sum.left += i.quantity - i.accepted;
    items.set(key, sum);
  }
  const rest = [...items.values()].filter((i) => i.left > 0);
  const total = rest.reduce((n, i) => n + i.left, 0);

  return (
    <div className="card" style={{ marginBottom: '12px', background: '#eef2ff' }}>
      <strong>{total ? `Masih dipegang ${name}: ${total} pcs` : `${name} tidak memegang bahan potong`}</strong>
      {kasbon > 0 && <div style={{ color: '#b45309', fontWeight: 700, marginTop: '4px' }}>Sisa kasbon {rupiah(kasbon)}</div>}
      {rest.map((i) => (
        <div key={i.key} style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', marginTop: '6px', fontSize: '0.875rem' }}>
          <span>{i.name}</span><strong>{i.left} pcs</strong>
        </div>
      ))}
    </div>
  );
}

// Satu kartu = satu kali pengambilan bahan potong
function WorkCard({ order, history, payrolls, ownerName, onViewSlip, onReceive, onPickWorker }) {
  const { taken, done } = totalsOf(order.items);
  const left = taken - done;
  const [status, badge] = left === 0 ? ['Selesai', 'COMPLETED'] : done === 0 ? ['Belum disetor', 'REQUESTED'] : ['Sebagian jadi', 'PRODUCTION'];

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
        <div>
          <button type="button" onClick={onPickWorker} title="Lihat pekerja ini saja"
            style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', font: 'inherit', fontWeight: 800, fontSize: '1.05rem', color: 'inherit', textAlign: 'left' }}>
            {order.employee_name}
          </button>
          <div style={muted}>{order.number} · diambil {tanggal(order.created_at)}</div>
        </div>
        <span className={`badge badge-${badge}`}>{status}</span>
      </div>

      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '4px' }}>
          <span><strong style={{ fontSize: '1.4rem' }}>{done}</strong> dari {taken} pcs jadi</span>
          <span style={muted}>{left ? `sisa ${left} pcs` : 'semua jadi'}</span>
        </div>
        <Progress done={done} total={taken} />
      </div>

      {order.items.map((i) => (
        <div key={i.id} style={{ borderTop: '1px solid #e2e8f0', paddingTop: '8px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', fontSize: '0.875rem' }}>
            <strong>{label(i)}</strong>
            <span style={{ whiteSpace: 'nowrap' }}>{i.accepted}/{i.quantity} jadi</span>
          </div>
          <div style={{ ...muted, display: 'flex', justifyContent: 'space-between', margin: '2px 0 4px' }}>
            <span>{rupiah(i.wage_per_piece)} / pcs</span>
            <span>{i.quantity > i.accepted ? `sisa ${i.quantity - i.accepted}` : 'selesai'}</span>
          </div>
          <Progress done={i.accepted} total={i.quantity} height={4} />
        </div>
      ))}

      {order.kasbon > 0 && <div style={{ fontSize: '0.85rem', color: '#b45309', fontWeight: 600 }}>Kasbon {rupiah(order.kasbon)}</div>}

      {order.notes && <div style={muted}>Catatan: {order.notes}</div>}

      {history.length > 0 && (
        <details>
          <summary style={{ cursor: 'pointer', fontWeight: 600, fontSize: '0.85rem', padding: '6px 0' }}>
            Riwayat setoran ({history.length})
          </summary>
          {history.map((h) => (
            <div key={h.id} style={{ borderLeft: '3px solid #10b981', paddingLeft: '10px', marginTop: '8px', fontSize: '0.85rem' }}>
              <strong>{tanggal(h.created_at)}</strong> <span style={muted}>{h.number}</span>
              {h.items.map((i) => (
                <div key={i.item_id}>{i.product_name}: {i.accepted} diterima{i.rejected ? `, ${i.rejected} ditolak` : ''}</div>
              ))}
              {payrolls.filter((p) => p.id === h.payroll_id).map((p) => (
                <div key={p.id} style={{ display: 'flex', gap: '6px', margin: '6px 0' }}>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => onViewSlip(p)}>
                    <Eye size={14} /> Slip {rupiah(p.total_salary)}
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadPayslip(p, ownerName)}>
                    <Download size={14} /> Download
                  </button>
                </div>
              ))}
            </div>
          ))}
        </details>
      )}

      {left > 0 && (
        <button className="btn btn-success" style={{ marginTop: 'auto', justifyContent: 'center' }} onClick={onReceive}>
          Terima Setoran
        </button>
      )}
    </div>
  );
}

export default function ProductionView() {
  const [tab, setTab] = useState('active');
  const [data, setData] = useState({ products: [], employees: [], stock: [], orders: [], submissions: [], payrolls: [], advances: [] });
  const [slip, setSlip] = useState(null);
  const ownerName = useOwnerName();
  const [modal, setModal] = useState(null); // { type, form }
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [worker, setWorker] = useState(''); // '' = semua pekerja

  const load = async () => {
    try {
      const [products, employees, stock, orders, submissions, payrolls, advances] = await Promise.all([
        api('/api/products?activeOnly=true'),
        api('/api/employees'),
        api('/api/production/stock'),
        api('/api/production/work-orders'),
        api('/api/production/submissions'),
        api('/api/payrolls'),
        api('/api/production/advances'),
      ]);
      setData({ products, employees, stock, orders, submissions, payrolls, advances });
    } catch (err) {
      setMessage(err.message);
    }
  };

  useEffect(() => { load(); }, []);

  const open = (type, form) => { setError(''); setMessage(''); setModal({ type, form }); };
  const setForm = (patch) => setModal((m) => ({ ...m, form: { ...m.form, ...patch } }));
  const close = () => setModal(null);

  const submit = (path, body, done) => async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await api(path, body);
      close();
      setMessage(done(result));
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const stockOf = (v) => data.stock.find((s) => s.product_id === v.product_id && (s.size_code || '') === (v.size_code || ''));
  const remainingOf = (order) => order.items.reduce((sum, i) => sum + i.quantity - i.accepted, 0);
  const workers = [...new Map(data.orders.map((o) => [o.employee_id, o.employee_name]))];
  const mine = data.orders.filter((o) => !worker || o.employee_id === worker);
  const lists = { active: mine.filter((o) => remainingOf(o) > 0), done: mine.filter((o) => remainingOf(o) <= 0) };
  const kasbonOf = (id) => data.advances.filter((a) => a.employee_id === id).reduce((n, a) => n + Number(a.amount), 0);
  const form = modal?.form;
  const field = (name, text, props = {}) => (
    <div className="form-group" style={{ flex: '1 1 130px' }}>
      <label className="form-label">{text}</label>
      <input className="form-input" value={form[name]} onChange={(e) => setForm({ [name]: e.target.value })} {...props} />
    </div>
  );

  return (
    <div className="content-body">
      {message && <div className="alert-banner alert-warning">{message}</div>}

      <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center', marginBottom: '12px' }}
        onClick={() => open('order', { employee_id: worker, notes: '', kasbon: '', items: [emptyLine()] })}>
        <Plus size={16} /> Ambil Bahan Potongan
      </button>

      <div className="seg-tabs" style={{ ...row, marginBottom: '12px' }}>
        {[['active', 'Dikerjakan'], ['done', 'Selesai']].map(([key, text]) => (
          <button key={key} className={`btn btn-sm ${tab === key ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab(key)}>
            {text} ({lists[key].length})
          </button>
        ))}
      </div>

      <select className="form-select" aria-label="Pilih pekerja" style={{ marginBottom: '12px' }} value={worker} onChange={(e) => setWorker(e.target.value)}>
        <option value="">Semua pekerja</option>
        {workers.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>

      {worker && <WorkerSummary name={workers.find(([id]) => id === worker)?.[1]} orders={mine} kasbon={kasbonOf(worker)} />}

      {lists[tab].length === 0 ? (
        <div className="card" style={{ textAlign: 'center', color: '#64748b' }}>
          {tab === 'active' ? 'Tidak ada pekerjaan yang sedang dikerjakan.' : 'Belum ada pekerjaan yang selesai.'}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(320px, 100%), 1fr))', gap: '12px', alignItems: 'start' }}>
          {lists[tab].map((o) => (
            <WorkCard
              key={o.id}
              order={o}
              history={data.submissions.filter((x) => x.work_order_id === o.id)}
              payrolls={data.payrolls}
              ownerName={ownerName}
              onViewSlip={setSlip}
              onPickWorker={() => setWorker(o.employee_id)}
              onReceive={() => open('submission', { order: o, qty: {}, bonus: '', notes: '' })}
            />
          ))}
        </div>
      )}

      {slip && <PayslipModal payroll={slip} onClose={() => setSlip(null)} />}

      {modal?.type === 'order' && (
        <Modal title="Pekerja Ambil Bahan Potongan" submitLabel="Simpan" onClose={close} error={error} busy={busy}
          onSubmit={submit('/api/production/work-orders', form, (o) => `${o.number} tersimpan.`)}>
          <div className="form-group">
            <label className="form-label">Pekerja</label>
            <select className="form-select" required value={form.employee_id} onChange={(e) => setForm({ employee_id: e.target.value })}>
              <option value="">Pilih pekerja</option>
              {data.employees.filter((x) => x.active !== false).map((x) => <option key={x.id} value={x.id}>{x.name} ({x.position})</option>)}
            </select>
          </div>
          {form.items.map((line, index) => {
            const setLine = (next) => setForm({ items: form.items.map((l, i) => (i === index ? next : l)) });
            const product = data.products.find((p) => p.id === line.product_id);
            const ready = product && (!product.has_size || line.size_code);
            return (
              <div key={index} style={{ ...row, borderTop: '1px solid #e2e8f0', paddingTop: '10px' }}>
                <VariantFields products={data.products} value={line} onChange={setLine} />
                <div className="form-group" style={{ flex: '1 1 110px' }}>
                  <label className="form-label">Jumlah{ready ? ` (ada ${stockOf(line)?.cut_qty || 0})` : ''}</label>
                  <input className="form-input" type="number" min="1" step="1" required value={line.quantity}
                    onChange={(e) => setLine({ ...line, quantity: e.target.value })} />
                </div>
                <div className="form-group" style={{ flex: '1 1 110px' }}>
                  <label className="form-label">Upah / pcs</label>
                  <input className="form-input" type="number" min="0" value={line.wage_per_piece}
                    placeholder={String(product?.wage_per_piece ?? '')}
                    onChange={(e) => setLine({ ...line, wage_per_piece: e.target.value })} />
                </div>
                {form.items.length > 1 && (
                  <button type="button" className="btn btn-secondary btn-sm" style={{ marginBottom: '16px' }}
                    onClick={() => setForm({ items: form.items.filter((_, i) => i !== index) })}>
                    <X size={14} />
                  </button>
                )}
              </div>
            );
          })}
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setForm({ items: [...form.items, emptyLine()] })}>
            <Plus size={14} /> Tambah jenis lain
          </button>
          <div style={{ ...row, marginTop: '12px' }}>
            {field('kasbon', 'Kasbon (Rp, opsional)', { type: 'number', min: 0, step: 1 })}
            {field('notes', 'Catatan')}
          </div>
          {kasbonOf(form.employee_id) > 0 && <div style={{ color: '#b45309' }}>Sisa kasbon sebelumnya: {rupiah(kasbonOf(form.employee_id))}</div>}
        </Modal>
      )}

      {modal?.type === 'submission' && (() => {
        const lines = form.order.items.filter((i) => i.quantity > i.accepted);
        const wageOf = (i) => form.qty[i.id]?.wage ?? i.wage_per_piece;
        const wage = lines.reduce((sum, i) => sum + Number(form.qty[i.id]?.accepted || 0) * Number(wageOf(i) === '' ? i.wage_per_piece : wageOf(i)), 0);
        const balance = kasbonOf(form.order.employee_id);
        // otomatis dipotong sebanyak mungkin, bisa dikurangi manual untuk dicicil
        const deduction = form.deduction ?? Math.min(balance, wage + Number(form.bonus || 0));
        const body = {
          items: lines.map((i) => ({ item_id: i.id, accepted: Number(form.qty[i.id]?.accepted || 0), wage_per_piece: wageOf(i) })),
          bonus: Number(form.bonus || 0),
          deduction: Number(deduction || 0),
          notes: form.notes,
        };
        return (
          <Modal title={`Setoran ${form.order.employee_name} (${form.order.number})`} submitLabel="Konfirmasi & Buat Slip Gaji"
            onClose={close} error={error} busy={busy}
            onSubmit={submit(`/api/production/work-orders/${form.order.id}/submissions`, body, ({ submission, payroll }) =>
              payroll
                ? `${submission.number} diterima. Slip gaji ${rupiah(payroll.total_salary)} sudah dibuat di Pegawai & Gaji.`
                : `${submission.number} dicatat. Tidak ada yang diterima, jadi tidak ada slip gaji.`)}>
            {lines.map((i) => {
              const set = (key) => (e) => setForm({ qty: { ...form.qty, [i.id]: { ...form.qty[i.id], [key]: e.target.value } } });
              return (
                <div key={i.id} style={row}>
                  <div style={{ flex: '2 1 180px', marginBottom: '16px' }}>
                    <strong>{label(i)}</strong>
                    <div>Sisa {i.quantity - i.accepted} pcs</div>
                  </div>
                  <div className="form-group" style={{ flex: '1 1 110px' }}>
                    <label className="form-label">Jumlah disetor</label>
                    <input className="form-input" type="number" min="0" step="1" max={i.quantity - i.accepted}
                      value={form.qty[i.id]?.accepted || ''} onChange={set('accepted')} />
                  </div>
                  <div className="form-group" style={{ flex: '1 1 110px' }}>
                    <label className="form-label">Upah / pcs (Rp)</label>
                    <input className="form-input" type="number" min="0" step="1" value={wageOf(i)} onChange={set('wage')} />
                  </div>
                </div>
              );
            })}
            <div style={row}>
              {field('bonus', 'Bonus (Rp)', { type: 'number', min: 0 })}
              {balance > 0 && (
                <div className="form-group" style={{ flex: '1 1 130px' }}>
                  <label className="form-label">Potongan Kasbon (sisa {rupiah(balance)})</label>
                  <input className="form-input" type="number" min="0" max={balance} value={deduction}
                    onChange={(e) => setForm({ deduction: e.target.value })} />
                </div>
              )}
            </div>
            {field('notes', 'Catatan')}
            <div style={{ fontWeight: 700 }}>Diterima pekerja: {rupiah(wage + Number(form.bonus || 0) - Number(deduction || 0))}</div>
          </Modal>
        );
      })()}

    </div>
  );
}
