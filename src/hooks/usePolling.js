import { useEffect, useRef } from 'react';
import { useSupabase } from '../services/firebase';

// Tiap 15 detik tanya server apakah data berubah; data lengkap diambil hanya kalau berubah.
// Berhenti saat tab tidak terlihat, dan langsung mengecek saat dibuka lagi.
// Hanya untuk backend Postgres/Supabase.
export default function usePolling(refresh, ms = 15000) {
  const latest = useRef(refresh);
  latest.current = refresh;

  useEffect(() => {
    if (!useSupabase) return undefined;
    let last = null;
    let busy = false;
    const check = async () => {
      if (busy || document.visibilityState !== 'visible') return;
      busy = true;
      try {
        const res = await fetch('/api/changes');
        if (!res.ok) return;
        const { v } = await res.json();
        // Pengecekan pertama hanya mencatat: halaman baru saja memuat datanya sendiri
        if (last !== null && v !== last && (await latest.current({ silent: true })) === false) return;
        last = v;
      } catch {
        // koneksi putus: dicoba lagi pada putaran berikutnya
      } finally {
        busy = false;
      }
    };
    check();
    const timer = setInterval(check, ms);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [ms]);
}
