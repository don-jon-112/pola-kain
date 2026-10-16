// Demo Mode Fetch Interceptor for PolaKain
// Seamlessly intercepts all /api/* network requests in the browser and connects them to IndexedDB

import { handleDemoApiRequest } from './demoApiHandler';
import { openDemoDb, resetDemoDatabase } from './indexedDbStore';

const STORAGE_KEY = 'polakain_demo_mode';

/**
 * Check if Demo Mode is currently activated
 */
export function isDemoModeActive() {
  if (typeof window === 'undefined') return false;

  // 1. Explicit query param (?demo=true) or path (/demo) or hash (#demo)
  if (
    window.location.search.includes('demo=true') ||
    window.location.pathname.startsWith('/demo') ||
    window.location.hash.includes('demo')
  ) {
    return true;
  }

  // 2. Local storage flag
  try {
    if (localStorage.getItem(STORAGE_KEY) === 'true') {
      return true;
    }
  } catch {
    // Ignore storage errors
  }

  // 3. Vite environment variable flag
  return import.meta.env.VITE_DEMO_MODE === 'true';
}

/**
 * Activate Demo Mode with IndexedDB
 */
export async function enableDemoMode() {
  try {
    localStorage.setItem(STORAGE_KEY, 'true');
    await openDemoDb();
    window.dispatchEvent(new CustomEvent('polakain_demo_mode_changed', { detail: { active: true } }));
  } catch (err) {
    console.error('Error enabling demo mode:', err);
  }
}

/**
 * Deactivate Demo Mode
 */
export function disableDemoMode() {
  try {
    localStorage.removeItem(STORAGE_KEY);
    window.dispatchEvent(new CustomEvent('polakain_demo_mode_changed', { detail: { active: false } }));
  } catch (err) {
    console.error('Error disabling demo mode:', err);
  }
}

/**
 * Intercept native window.fetch
 */
let originalFetch = null;

export function installDemoFetchInterceptor() {
  if (typeof window === 'undefined') return;
  if (originalFetch) return; // already installed

  originalFetch = window.fetch;

  window.fetch = async function (input, init = {}) {
    const rawUrl = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);

    // Extract path relative to origin
    let parsedUrl = null;
    try {
      parsedUrl = new URL(rawUrl, window.location.origin);
    } catch {
      return originalFetch.apply(this, arguments);
    }

    const isApiCall = parsedUrl.pathname.startsWith('/api/');

    // If it's an /api/ call and Demo Mode is active, intercept it!
    if (isApiCall && isDemoModeActive()) {
      const method = (init.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();

      let bodyData = null;
      if (init.body) {
        if (typeof init.body === 'string') {
          try {
            bodyData = JSON.parse(init.body);
          } catch {
            bodyData = init.body;
          }
        } else {
          bodyData = init.body;
        }
      }

      try {
        const result = await handleDemoApiRequest(method, parsedUrl.pathname, bodyData, parsedUrl.searchParams);
        const jsonBody = JSON.stringify(result.data !== undefined ? result.data : {});
        return new Response(jsonBody, {
          status: result.status || 200,
          statusText: result.status >= 400 ? 'Error' : 'OK',
          headers: new Headers({
            'Content-Type': 'application/json',
            'X-PolaKain-Demo-Storage': 'IndexedDB',
          }),
        });
      } catch (handlerErr) {
        console.error('Error in Demo API Handler:', handlerErr);
        return new Response(
          JSON.stringify({ error: handlerErr.message || 'Kesalahan pada sistem demo IndexedDB' }),
          {
            status: 500,
            headers: new Headers({ 'Content-Type': 'application/json' }),
          }
        );
      }
    }

    // Otherwise, perform regular network fetch
    return originalFetch.apply(this, arguments);
  };

  console.log('🛡️ PolaKain Demo Interceptor installed (IndexedDB Sandbox)');
}

// Auto-install on module load
installDemoFetchInterceptor();

// If URL has ?demo=true or #demo, persist flag and pre-open IndexedDB
if (typeof window !== 'undefined' && isDemoModeActive()) {
  enableDemoMode().catch(console.error);
}
