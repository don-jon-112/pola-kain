// Menempelkan token sesi ke semua permintaan /api (backend Supabase).
import { useSupabase } from './firebase';

const TOKEN_KEY = 'konveksi_token';

if (useSupabase) {
  const nativeFetch = window.fetch.bind(window);

  window.fetch = async (input, init = {}) => {
    if (typeof input !== 'string' || !input.startsWith('/api/')) return nativeFetch(input, init);

    const headers = new Headers(init.headers);
    const token = localStorage.getItem(TOKEN_KEY);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const res = await nativeFetch(input, { ...init, headers });

    if (res.ok && input.startsWith('/api/auth/')) {
      const data = await res.clone().json();
      if (data.token) localStorage.setItem(TOKEN_KEY, data.token);
    }

    // Sesi habis atau dari mode lama: kembali ke halaman login
    if (res.status === 401 && input !== '/api/auth/login' && localStorage.getItem('konveksi_user')) {
      localStorage.clear();
      window.location.reload();
    }
    return res;
  };
}
