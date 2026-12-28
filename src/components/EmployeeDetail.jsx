import React, { useEffect, useState } from 'react';
import { Download, Eye, X } from 'lucide-react';
import PayslipModal, { downloadPayslip } from './PayslipModal';
import { useOwnerName } from '../utils/useOwnerName';
import { hasProduction } from '../services/firebase';

const rupiah = (n) => `Rp ${Number(n || 0).toLocaleString('id-ID')}`;
const tanggal = (s) => new Date(s).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
const sum = (list, key) => list.reduce((n, x) => n + Number(x[key] || 0), 0);
const box = { border: '1px solid #e2e8f0', borderRadius: '10px', padding: '10px', fontSize: '0.875rem' };
const between = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' };
const muted = { fontSize: '0.8rem', color: '#64748b' };

export default function EmployeeDetail({ employee, payrolls, onClose }) {
  const ownerName = useOwnerName();
  const [orders, setOrders] = useState([]);
  const [advances, setAdvances] = useState([]);
  const [error, setError] = useState('');
  const [slip, setSlip] = useState(null);

  useEffect(() => {
    if (!hasProduction) return;
    fetch('/api/production/work-orders')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error())))
      .then((list) => setOrders(list.filter((o) => o.employee_id === employee.id)))
      .catch(() => setError('Data pekerjaan tidak bisa dimuat.'));
    fetch('/api/production/advances')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error())))
      .then((list) => setAdvances(list.filter((a) => a.employee_id === employee.id)))
      .catch(() => setError('Riwayat kasbon tidak bisa dimuat.'));
  }, [employee.id]);

  const slips = payrolls.filter((p) => p.employee_id === employee.id);
  const earned = sum(slips, 'base_salary') + sum(slips, 'overtime') + sum(slips, 'bonus');
  const paid = sum(slips.filter((p) => p.status === 'PAID'), 'total_salary');
  const unpaid = sum(slips, 'total_salary') - paid;
  // daftar kasbon dengan saldo berjalan, terlama di atas
  let balance = 0;
  const ledger = [...advances].reverse().map((a) => ({ ...a, balance: (balance += Number(a.amount)) }));
  const active = orders.filter((o) => sum(o.items, 'quantity') > sum(o.items, 'accepted'));
  const done = orders.filter((o) => !active.includes(o));

  const jobs = (title, list, empty) => (
    <>
      <h4 style={{ margin: '16px 0 8px' }}>{title} ({list.length})</h4>
      {list.length === 0 && <div style={muted}>{empty}</div>}
      {list.map((o) => (
        <div key={o.id} style={{ ...box, marginBottom: '8px' }}>
          <div style={between}>
            <strong>{o.number}</strong>
            <span style={muted}>{tanggal(o.created_at)} · {sum(o.items, 'accepted')}/{sum(o.items, 'quantity')} jadi</span>
          </div>
          {o.items.map((i) => (
            <div key={i.id} style={between}>
              <span>{i.product_name}{i.size_code ? ` (${i.size_name || i.size_code})` : ''}</span>
              <span style={{ whiteSpace: 'nowrap' }}>
                {i.quantity > i.accepted ? `sisa ${i.quantity - i.accepted}` : `${i.accepted} pcs`}
              </span>
            </div>
          ))}
        </div>
      ))}
    </>
  );

  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: '620px', overflowY: 'auto' }}>
        <div className="modal-header">
          <div>
            <div className="modal-title">{employee.name}</div>
            <div style={muted}>{employee.position}{employee.phone ? ` · ${employee.phone}` : ''}</div>
          </div>
          <button type="button" className="btn-icon" onClick={onClose} title="Tutup"><X size={18} /></button>
        </div>
        <div className="modal-body">
          <div style={{ ...box, background: '#eef2ff' }}>
            <div style={muted}>Total pendapatan ({slips.length} slip)</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 800 }}>{rupiah(earned)}</div>
            <div style={muted}>Dipotong {rupiah(sum(slips, 'deduction'))} · sudah dibayar {rupiah(paid)} · belum dibayar {rupiah(unpaid)}</div>
            {balance > 0 && <div style={{ color: '#b45309', fontWeight: 700 }}>Sisa kasbon {rupiah(balance)}</div>}
          </div>

          {error && <div className="alert-banner alert-danger">{error}</div>}
          {hasProduction && jobs('Sedang dikerjakan', active, 'Tidak ada pekerjaan berjalan.')}
          {hasProduction && jobs('Sudah selesai', done, 'Belum ada pekerjaan yang selesai.')}

          {hasProduction && (
            <>
              <h4 style={{ margin: '16px 0 8px' }}>Riwayat kasbon</h4>
              {ledger.length === 0 && <div style={muted}>Belum pernah kasbon.</div>}
              {ledger.map((a) => (
                <div key={a.id} style={{ ...box, ...between, marginBottom: '8px' }}>
                  <div>
                    <strong>{a.amount > 0 ? 'Ambil kasbon' : 'Dipotong dari setoran'}</strong>
                    <div style={muted}>{tanggal(a.created_at)} · {a.reference}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <strong style={{ color: a.amount > 0 ? '#b45309' : '#059669' }}>{a.amount > 0 ? '+' : '-'}{rupiah(Math.abs(a.amount))}</strong>
                    <div style={muted}>{a.balance > 0 ? `sisa ${rupiah(a.balance)}` : 'lunas'}</div>
                  </div>
                </div>
              ))}
            </>
          )}

          <h4 style={{ margin: '16px 0 8px' }}>Riwayat slip gaji ({slips.length})</h4>
          {slips.length === 0 && <div style={muted}>Belum ada slip gaji.</div>}
          {slips.map((p) => (
            <div key={p.id} style={{ ...box, ...between, marginBottom: '8px' }}>
              <div>
                <strong>{rupiah(p.total_salary)}</strong>
                <div style={muted}>{p.period} · {p.status === 'PAID' ? 'Dibayar' : 'Belum dibayar'}</div>
              </div>
              <div style={{ display: 'flex', gap: '6px' }}>
                <button type="button" className="btn btn-secondary btn-sm btn-icon" title="Lihat slip" onClick={() => setSlip(p)}>
                  <Eye size={15} />
                </button>
                <button type="button" className="btn btn-secondary btn-sm btn-icon" title="Download slip" onClick={() => downloadPayslip(p, ownerName)}>
                  <Download size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
      {slip && <PayslipModal payroll={slip} onClose={() => setSlip(null)} />}
    </div>
  );
}
