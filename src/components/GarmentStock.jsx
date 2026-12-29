import React, { useEffect, useState } from 'react';
import { Pencil } from 'lucide-react';
import { api, Modal, Table, VariantFields, row } from '../views/ProductionView';

const label = (x) => `${x.product_name}${x.size_code ? ` (${x.size_name || x.size_code})` : ''}`;
const emptyForm = { product_id: '', size_code: '', kind: 'cut', quantity_change: '', notes: '' };

// Stok bahan potong dan seragam jadi: tambah bahan potong, edit per baris
export default function GarmentStock() {
  const [stock, setStock] = useState([]);
  const [products, setProducts] = useState([]);
  const [form, setForm] = useState(null);
  const [edit, setEdit] = useState(null); // baris yang sedang diedit
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');

  const load = async () => {
    try {
      const [s, p] = await Promise.all([api('/api/production/stock'), api('/api/products?activeOnly=true')]);
      setStock(s);
      setProducts(p);
    } catch (err) {
      setMessage(err.message);
    }
  };

  useEffect(() => { load(); }, []);

  const patch = (next) => setForm((f) => ({ ...f, ...next }));

  const open = (setter, value) => {
    setError('');
    setMessage('');
    setter(value);
  };

  const submit = (path, body, done) => async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(path, body);
      setForm(null);
      setEdit(null);
      setMessage(done);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  // Pencarian aktif mulai 3 huruf
  const query = search.trim().toLowerCase();
  const shown = query.length >= 3 ? stock.filter((s) => label(s).toLowerCase().includes(query)) : stock;

  const number = (key, text) => (
    <div className="form-group" style={{ flex: '1 1 180px' }}>
      <label className="form-label">{text}</label>
      <input className="form-input" type="number" min="0" step="1" required value={edit[key]}
        onChange={(e) => setEdit({ ...edit, [key]: e.target.value })} />
    </div>
  );

  return (
    <>
      {message && <div className="alert-banner alert-warning">{message}</div>}
      <div className="card">
        <div style={{ ...row, justifyContent: 'space-between', marginBottom: '12px' }}>
          <div style={{ flex: '1 1 220px', maxWidth: '360px' }}>
            <input className="form-input" type="search" value={search} onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari seragam (min. 3 huruf)" aria-label="Cari stok" />
            {query.length > 0 && query.length < 3 && <div className="form-help">Ketik minimal 3 huruf.</div>}
          </div>
          <button className="btn btn-primary btn-sm stock-add" onClick={() => open(setForm, emptyForm)}>
            + Tambah Bahan Potong
          </button>
        </div>
        <Table
          empty={stock.length ? 'Tidak ada stok yang cocok.' : 'Belum ada stok. Tambahkan bahan potong dulu.'}
          head={['Seragam', 'Bahan Potong', 'Seragam Jadi', 'Edit']}
          rows={shown.map((s) => [s.id, [
            label(s),
            `${s.cut_qty} pcs`,
            `${s.finished_qty} pcs`,
            <button className="btn btn-secondary btn-sm btn-icon" title={`Edit ${label(s)}`} aria-label={`Edit ${label(s)}`}
              onClick={() => open(setEdit, s)}>
              <Pencil size={14} />
            </button>,
          ]])}
        />
      </div>

      {form && (
        <Modal title="Tambah Bahan Potong" submitLabel="Simpan" onClose={() => setForm(null)} error={error} busy={busy}
          onSubmit={submit('/api/production/stock/adjust', form, 'Bahan potong ditambahkan.')}>
          <div style={row}>
            <VariantFields products={products} value={form} onChange={patch} />
          </div>
          <div className="form-group">
            <label className="form-label">Jumlah (pcs)</label>
            <input className="form-input" type="number" min="1" step="1" required value={form.quantity_change}
              onChange={(e) => patch({ quantity_change: e.target.value })} />
          </div>
          <div className="form-group">
            <label className="form-label">Catatan</label>
            <input className="form-input" value={form.notes} onChange={(e) => patch({ notes: e.target.value })} />
          </div>
        </Modal>
      )}

      {edit && (
        <Modal title={`Edit Stok ${label(edit)}`} submitLabel="Simpan" onClose={() => setEdit(null)} error={error} busy={busy}
          onSubmit={submit(`/api/production/stock/${encodeURIComponent(edit.id)}/set`, { cut_qty: edit.cut_qty, finished_qty: edit.finished_qty }, 'Stok diperbarui.')}>
          <div style={row}>
            {number('cut_qty', 'Bahan Potong (pcs)')}
            {number('finished_qty', 'Seragam Jadi (pcs)')}
          </div>
        </Modal>
      )}
    </>
  );
}
