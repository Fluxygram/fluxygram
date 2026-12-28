/**
 * Eventos de producto. Los de uso (editor y visor) son anónimos: solo dicen qué pasó y de dónde,
 * nunca el contenido del diagrama ni quién fue (la API no los une a la cuenta aunque haya sesión).
 * Los nombres y orígenes válidos están en src/events.ts del repo de Cloud: si se agrega uno aquí, también allá.
 */
interface Events {
  // Intención de pago
  pricing_view: string;
  upgrade_prompt: string;
  pro_click: string;
  // Uso
  editor_open: 'new' | 'returning' | 'link' | 'mcp';
  editor_edit: 'new' | 'returning' | 'link' | 'mcp';
  editor_export: 'json' | 'html' | 'gif' | 'mp4';
  editor_share: 'link' | 'short';
  view_open: 'link' | 'short' | 'mcp';
  view_edit: 'link' | 'short' | 'mcp';
  view_create: 'link' | 'short' | 'mcp';
}

const STATS_KEY = 'fluxygram:stats';

/** ?stats=off en cualquier página con eventos deja de contar este navegador; ?stats=on lo vuelve a contar. */
function statsOff(): boolean {
  try {
    const asked = new URLSearchParams(location.search).get('stats');
    if (asked === 'off') localStorage.setItem(STATS_KEY, 'off');
    if (asked === 'on') localStorage.removeItem(STATS_KEY);
    return localStorage.getItem(STATS_KEY) === 'off';
  } catch {
    return false; // sin almacenamiento
  }
}
const off = statsOff();

/** Registra un evento. Si falla (sin red o sin Cloud), no pasa nada. */
export function track<K extends keyof Events>(name: K, source: Events[K], detail?: string) {
  if (off) return;
  void fetch('/api/events', {
    method: 'POST',
    credentials: 'same-origin',
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, source, detail }),
  }).catch(() => undefined);
}

/** De dónde viene un diagrama que va dentro del link: los del servidor MCP llevan &via=mcp. */
export const linkSource = (): 'link' | 'mcp' => (new URLSearchParams(location.hash.slice(1)).get('via') === 'mcp' ? 'mcp' : 'link');
