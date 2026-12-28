import React from 'react';
import { createPortal } from 'react-dom';
import { Download, Printer, X } from 'lucide-react';
import { useOwnerName } from '../utils/useOwnerName';

const rupiah = (n) => `Rp ${Number(n || 0).toLocaleString('id-ID')}`;

// Baris [kiri, kanan] yang sama dipakai untuk tampilan dan file unduhan
function slipRows(p) {
  const items = (p.production_items || []).map((i) => [
    `${i.product_name} (${i.quantity} x ${rupiah(i.wage_per_piece)})`, rupiah(i.subtotal),
  ]);
  return {
    info: [
      ['Nama', p.employee_name],
      ['Posisi', p.position || '-'],
      ['Periode', p.period],
      ['Status', p.status === 'PAID' ? 'Sudah dibayar' : 'Belum dibayar'],
      ...(p.notes ? [['Catatan', p.notes]] : []),
    ],
    items,
    amounts: [
      [p.salary_type === 'PIECE_RATE' ? 'Upah borongan' : 'Gaji pokok', rupiah(p.base_salary)],
      ['Lembur', rupiah(p.overtime)],
      ['Bonus', rupiah(p.bonus)],
      ['Potongan / kasbon', `-${rupiah(p.deduction)}`],
      ...(p.kasbon_remaining == null ? [] : [['Sisa kasbon', rupiah(p.kasbon_remaining)]]),
    ],
    total: ['TOTAL DITERIMA', rupiah(p.total_salary)],
  };
}

// Unduh slip sebagai gambar PNG (digambar di canvas, tanpa library tambahan)
export function downloadPayslip(payroll, ownerName) {
  const { info, items, amounts, total } = slipRows(payroll);
  const width = 720;
  const pad = 36;
  const line = 30;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = 340 + line * (info.length + items.length + amounts.length + 2);
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, width, canvas.height);

  let y = 56;
  const text = (value, x, { size = 18, bold = false, align = 'left', color = '#0f172a', max } = {}) => {
    g.font = `${bold ? 'bold ' : ''}${size}px sans-serif`;
    g.textAlign = align;
    g.fillStyle = color;
    g.fillText(String(value), x, y, max);
  };
  const pair = ([left, right], opt = {}) => {
    const room = width - pad * 2 - 16;
    g.font = `${opt.bold ? 'bold ' : ''}${opt.size || 18}px sans-serif`;
    const rightWidth = Math.min(g.measureText(String(right)).width, room * 0.75);
    text(left, pad, { ...opt, max: room - rightWidth });
    text(right, width - pad, { ...opt, align: 'right', max: rightWidth });
    y += line;
  };
  const rule = () => {
    g.strokeStyle = '#cbd5e1';
    g.beginPath();
    g.moveTo(pad, y - 18);
    g.lineTo(width - pad, y - 18);
    g.stroke();
    y += 14;
  };

  text('POLAKAIN NUSANTARA', width / 2, { size: 26, bold: true, align: 'center', color: '#4f46e5' });
  y += 32;
  text('SLIP GAJI', width / 2, { bold: true, align: 'center' });
  y += 44;
  info.forEach((row) => pair(row));
  rule();
  if (items.length) {
    items.forEach((row) => pair(row, { size: 16 }));
    rule();
  }
  amounts.forEach((row) => pair(row));
  rule();
  pair(total, { size: 22, bold: true });
  y += 30;
  text('Penerima', pad + 90, { align: 'center' });
  text('Manajemen Konveksi', width - pad - 110, { align: 'center' });
  y += 80;
  text(`(${payroll.employee_name})`, pad + 90, { align: 'center', bold: true });
  text(`(${ownerName})`, width - pad - 110, { align: 'center', bold: true });

  const link = document.createElement('a');
  link.href = canvas.toDataURL('image/png');
  link.download = `slip-gaji-${payroll.employee_name}-${payroll.period}.png`.replace(/[^\w.-]+/g, '-');
  link.click();
}

export default function PayslipModal({ payroll, onClose }) {
  const ownerName = useOwnerName();
  const { info, items, amounts, total } = slipRows(payroll);
  const line = ([left, right], style) => (
    <div key={left} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', padding: '4px 0', ...style }}>
      <span>{left}</span><span style={{ textAlign: 'right' }}>{right}</span>
    </div>
  );
  const rule = { borderTop: '1px dashed #cbd5e1', margin: '10px 0' };

  // Portal ke body supaya saat cetak hanya slip yang tampil (lihat .payslip-overlay di index.css)
  return createPortal(
    <div className="modal-overlay payslip-overlay" style={{ zIndex: 200 }}>
      <div className="modal-content" style={{ maxWidth: '520px', overflowY: 'auto' }}>
        <div className="modal-header no-print">
          <div className="modal-title">Slip Gaji</div>
          <button type="button" className="btn-icon" onClick={onClose} title="Tutup"><X size={18} /></button>
        </div>
        <div className="modal-body">
          <div className="receipt-paper" style={{ fontSize: '0.875rem' }}>
            <h3 style={{ textAlign: 'center', color: '#4f46e5', fontWeight: 800, marginBottom: '12px' }}>POLAKAIN NUSANTARA</h3>
            {info.map((r) => line(r))}
            <div style={rule} />
            {items.map((r) => line(r))}
            {items.length > 0 && <div style={rule} />}
            {amounts.map((r) => line(r))}
            <div style={rule} />
            {line(total, { fontWeight: 800, fontSize: '1.05rem' })}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', textAlign: 'center', marginTop: '28px' }}>
              <div>Penerima<div style={{ height: '44px' }} />({payroll.employee_name})</div>
              <div>Manajemen Konveksi<div style={{ height: '44px' }} />({ownerName})</div>
            </div>
          </div>
        </div>
        <div className="modal-footer no-print">
          <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
            <Printer size={15} /> Cetak / PDF
          </button>
          <button type="button" className="btn btn-primary" onClick={() => downloadPayslip(payroll, ownerName)}>
            <Download size={15} /> Download
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
