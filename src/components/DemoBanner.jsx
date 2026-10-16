import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { isDemoModeActive, disableDemoMode, enableDemoMode } from '../demo/demoInterceptor';
import { resetDemoDatabase } from '../demo/indexedDbStore';
import {
  RotateCcw,
  Sparkles,
  ShieldCheck,
  UserCheck,
  Check,
  X,
  ExternalLink,
  Info,
} from 'lucide-react';

export default function DemoBanner({ onResetSuccess }) {
  const { user, login, logout } = useAuth();
  const [resetting, setResetting] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [toastMessage, setToastMessage] = useState('');

  const isDemo = isDemoModeActive();
  if (!isDemo) return null;

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3500);
  };

  const handleReset = async () => {
    if (!window.confirm('Apakah Anda yakin ingin me-reset seluruh data demo ke kondisi awal bawaan? Data yang baru saja Anda buat di browser akan dikembalikan ke data awal.')) {
      return;
    }

    setResetting(true);
    try {
      await fetch('/api/system/reset', { method: 'POST' });
      showToast('Database demo IndexedDB berhasil di-reset ke data awal!');
      if (onResetSuccess) {
        onResetSuccess();
      } else {
        setTimeout(() => {
          window.location.reload();
        }, 800);
      }
    } catch (err) {
      console.error('Reset error:', err);
      alert('Gagal me-reset database demo.');
    } finally {
      setResetting(false);
    }
  };

  const handleQuickSwitch = async (username) => {
    setSwitching(true);
    try {
      await login(username, 'password123');
      showToast(`Berhasil beralih ke akun demo: ${username}`);
    } catch (err) {
      console.error('Switch role error:', err);
      alert(err.message || 'Gagal berganti akun');
    } finally {
      setSwitching(false);
    }
  };

  const handleExitDemo = () => {
    if (window.confirm('Keluar dari Mode Demo? Anda akan dialihkan ke mode operasional standar.')) {
      disableDemoMode();
      if (logout) logout();
      window.location.href = window.location.pathname.replace(/\/demo\/?/, '/');
    }
  };

  return (
    <>
      <div
        className="demo-top-banner"
        style={{
          background: 'linear-gradient(90deg, #1e1b4b 0%, #312e81 50%, #1e293b 100%)',
          color: '#ffffff',
          padding: '8px 16px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          fontSize: '0.825rem',
          boxShadow: '0 2px 10px rgba(0, 0, 0, 0.25)',
          zIndex: 1000,
          position: 'sticky',
          top: 0,
        }}
      >
        {/* Left Side: Status & Sandbox Info */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              background: 'rgba(99, 102, 241, 0.35)',
              border: '1px solid rgba(165, 180, 252, 0.4)',
              padding: '3px 10px',
              borderRadius: '20px',
              fontWeight: 700,
              fontSize: '0.75rem',
              letterSpacing: '0.02em',
            }}
          >
            <span
              style={{
                width: '8px',
                height: '8px',
                borderRadius: '50%',
                background: '#10b981',
                boxShadow: '0 0 8px #10b981',
                display: 'inline-block',
              }}
            />
            <span>MODE DEMO (INDEXEDDB)</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', opacity: 0.9 }}>
            <ShieldCheck size={15} style={{ color: '#6ee7b7' }} />
            <span>
              Tersimpan lokal di browser &bull; <strong>Aman & Tidak Mempengaruhi Firebase</strong>
            </span>
          </div>
        </div>

        {/* Right Side: Quick Role Switcher & Reset Button */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {/* Quick Switch Buttons */}
          <span style={{ fontSize: '0.75rem', opacity: 0.8 }}>Ganti Akun:</span>

          <button
            type="button"
            onClick={() => handleQuickSwitch('owner')}
            disabled={switching || (user && user.role === 'OWNER')}
            style={{
              background: user && user.role === 'OWNER' ? '#4f46e5' : 'rgba(255, 255, 255, 0.12)',
              border: '1px solid rgba(255, 255, 255, 0.25)',
              color: '#ffffff',
              padding: '4px 10px',
              borderRadius: '6px',
              fontSize: '0.75rem',
              fontWeight: 600,
              cursor: user && user.role === 'OWNER' ? 'default' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
            }}
            title="Masuk sebagai Owner Konveksi"
          >
            {user && user.role === 'OWNER' && <Check size={12} />}
            <span>Owner</span>
          </button>

          <button
            type="button"
            onClick={() => handleQuickSwitch('superadmin')}
            disabled={switching || (user && user.role === 'SUPER_ADMIN')}
            style={{
              background: user && user.role === 'SUPER_ADMIN' ? '#4f46e5' : 'rgba(255, 255, 255, 0.12)',
              border: '1px solid rgba(255, 255, 255, 0.25)',
              color: '#ffffff',
              padding: '4px 10px',
              borderRadius: '6px',
              fontSize: '0.75rem',
              fontWeight: 600,
              cursor: user && user.role === 'SUPER_ADMIN' ? 'default' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
            }}
            title="Masuk sebagai Super Admin"
          >
            {user && user.role === 'SUPER_ADMIN' && <Check size={12} />}
            <span>Super Admin</span>
          </button>

          <button
            type="button"
            onClick={() => handleQuickSwitch('cust_smp')}
            disabled={switching || (user && user.username === 'cust_smp')}
            style={{
              background: user && user.username === 'cust_smp' ? '#4f46e5' : 'rgba(255, 255, 255, 0.12)',
              border: '1px solid rgba(255, 255, 255, 0.25)',
              color: '#ffffff',
              padding: '4px 10px',
              borderRadius: '6px',
              fontSize: '0.75rem',
              fontWeight: 600,
              cursor: user && user.username === 'cust_smp' ? 'default' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
            }}
            title="Masuk sebagai Customer SMP Harapan Bangsa"
          >
            {user && user.username === 'cust_smp' && <Check size={12} />}
            <span>Customer</span>
          </button>

          {/* Reset Demo Data Button */}
          <button
            type="button"
            onClick={handleReset}
            disabled={resetting}
            style={{
              background: '#ef4444',
              border: 'none',
              color: '#ffffff',
              padding: '4px 12px',
              borderRadius: '6px',
              fontSize: '0.75rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              boxShadow: '0 2px 4px rgba(239, 68, 68, 0.3)',
            }}
            title="Kembalikan semua data demo ke kondisi awal"
          >
            <RotateCcw size={13} className={resetting ? 'spin-anim' : ''} />
            <span>{resetting ? 'Me-reset...' : 'Reset Demo'}</span>
          </button>

          {/* Exit Demo Button */}
          <button
            type="button"
            onClick={handleExitDemo}
            style={{
              background: 'transparent',
              border: '1px solid rgba(255, 255, 255, 0.2)',
              color: '#cbd5e1',
              padding: '3px 8px',
              borderRadius: '6px',
              fontSize: '0.7rem',
              cursor: 'pointer',
            }}
            title="Kembali ke mode utama"
          >
            Keluar
          </button>
        </div>
      </div>

      {/* Toast Feedback */}
      {toastMessage && (
        <div
          style={{
            position: 'fixed',
            bottom: '24px',
            right: '24px',
            background: '#0f172a',
            color: '#f8fafc',
            border: '1px solid #334155',
            padding: '12px 20px',
            borderRadius: '10px',
            boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.5)',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            fontSize: '0.875rem',
            zIndex: 99999,
            animation: 'fadeInUp 0.3s ease-out',
          }}
        >
          <Sparkles size={18} style={{ color: '#38bdf8' }} />
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage('')}
            style={{
              background: 'none',
              border: 'none',
              color: '#94a3b8',
              cursor: 'pointer',
              padding: '2px',
            }}
          >
            <X size={15} />
          </button>
        </div>
      )}
    </>
  );
}
