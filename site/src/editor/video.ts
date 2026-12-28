import type { Diagram } from '@fluxygram/core';
import { X } from 'lucide';
import { h, icon } from './dom';
import { t } from '../i18n';
import { loadMe, renderSignInButtons, showUpgrade, useTrialVideo } from '../cloud';
import { track } from '../track';
import type { RecordJob } from '../record';
import { loadBrand } from './brand-dialog';

/**
 * Exportar el diagrama como video (MP4) o GIF. La grabación corre en un iframe oculto (/record) con un reloj
 * virtual, así sale igual en cualquier equipo; aquí solo están las opciones, el progreso y la descarga.
 * Plan gratis: GIF pequeño con marca de agua y un MP4 sin marca por cuenta, para probar. Pro: todos los MP4 y GIF grande, sin marca.
 */

type Format = 'mp4' | 'gif';
interface Size { label: string; width: number; height: number; fps: number; pro: boolean }
const SIZES: Record<Format, Size[]> = {
  mp4: [
    { label: '720p', width: 1280, height: 720, fps: 30, pro: true },
    { label: '1080p', width: 1920, height: 1080, fps: 30, pro: true },
  ],
  gif: [
    { label: '640 × 360', width: 640, height: 360, fps: 12, pro: false },
    { label: '960 × 540', width: 960, height: 540, fps: 15, pro: true },
  ],
};

export async function openVideoExport(diagram: Diagram, lang: 'en' | 'es', fileName: string, startWith?: Format) {
  const me = await loadMe();
  const pro = !!(me?.signedIn && me.user.plan === 'pro');
  const canBuy = !!(me?.signedIn ? me.billing?.available : me && me.providers.length);
  const saved = pro ? await loadBrand() : null;
  const brand = saved?.active ? saved.brand : null;
  // Un MP4 gratis por cuenta. Sin sesión se ofrece igual: al crear la cuenta queda disponible.
  let trial = !!(me?.signedIn && me.trial?.video);
  const signInFirst = !!(me && !me.signedIn && me.providers.length);
  let format: Format = startWith ?? (pro || trial ? 'mp4' : 'gif');
  let size = 0;
  let frame: HTMLIFrameElement | undefined;
  let busy = false;

  const close = () => {
    if (busy) frame?.contentWindow?.postMessage({ type: 'cancel' }, location.origin);
    frame?.remove();
    modal.remove();
    window.removeEventListener('message', onMessage);
  };

  const locked = (f: Format, i: number) => !pro && SIZES[f][i]!.pro && !(f === 'mp4' && trial);
  const formatSeg = h('div', { class: 'ed-seg', role: 'radiogroup', 'aria-label': t('video.format') });
  const sizeSeg = h('div', { class: 'ed-seg', role: 'radiogroup', 'aria-label': t('video.size') });
  const note = h('p', { class: 'ed-video-note' });
  const bar = h('div', { class: 'ed-video-bar', hidden: true }, h('i', {}));
  const status = h('p', { class: 'ed-video-status', 'aria-live': 'polite' });
  const go = h('button', { type: 'button', class: 'ed-btn ed-btn-primary', onclick: () => void start() }, t('video.export'));

  const tag = (text: string) => h('span', { class: 'ed-video-pro' }, text);
  const signin = h('div', { class: 'ed-pro-signin', hidden: true });
  if (signInFirst && !me!.signedIn) renderSignInButtons(signin, me!.providers, '/play?video=mp4');
  const useBrand = h('input', { type: 'checkbox', checked: !!brand }) as HTMLInputElement;
  const brandRow = brand ? h('label', { class: 'ed-video-brand' }, useBrand, ' ', t('video.useBrand')) : undefined;
  const render = () => {
    formatSeg.replaceChildren(...(['mp4', 'gif'] as Format[]).map((f) =>
      h('button', { type: 'button', role: 'radio', 'aria-checked': String(format === f), onclick: () => {
        format = f;
        size = SIZES[f].findIndex((_, i) => !locked(f, i));
        if (size < 0) size = 0;
        render();
      } }, f === 'mp4' ? t('video.mp4') : 'GIF', pro || f === 'gif' ? undefined : tag(trial || signInFirst ? t('video.oneFree') : 'Pro')),
    ));
    sizeSeg.replaceChildren(...SIZES[format].map((s, i) =>
      h('button', { type: 'button', role: 'radio', 'aria-checked': String(size === i), onclick: () => {
        size = i;
        render();
      } }, s.label, locked(format, i) && !(format === 'mp4' && signInFirst) ? tag('Pro') : undefined),
    ));
    const blocked = locked(format, size);
    const askSignIn = format === 'mp4' && signInFirst;
    note.textContent = askSignIn ? t('video.trialSignIn') : blocked ? t('video.proOnly') : pro ? t('video.noMark') : format === 'mp4' ? t('video.trialNote') : t('video.freeNote');
    go.textContent = blocked ? t('pro.go') : t('video.export');
    go.hidden = askSignIn;
    signin.hidden = !askSignIn;
  };

  const onMessage = async (e: MessageEvent) => {
    if (e.origin !== location.origin || e.source !== frame?.contentWindow) return;
    const msg = e.data as { type: string; done?: number; total?: number; buffer?: ArrayBuffer; mime?: string; message?: string };
    if (msg.type === 'ready') {
      const s = SIZES[format][size]!;
      const job: RecordJob = {
        id: String(Date.now()),
        diagram,
        format,
        width: s.width,
        height: s.height,
        fps: s.fps,
        lang,
        watermark: pro || format === 'mp4' ? null : t('video.watermark'), // el MP4 gratis también va sin marca
        brand: useBrand.checked ? brand : null,
      };
      frame!.contentWindow!.postMessage({ type: 'record', job }, location.origin);
    } else if (msg.type === 'progress') {
      const pct = Math.round(((msg.done ?? 0) / (msg.total || 1)) * 100);
      (bar.firstElementChild as HTMLElement).style.transform = `scaleX(${pct / 100})`;
      status.textContent = t('video.recording', { p: String(pct) });
    } else if (msg.type === 'done' && msg.buffer) {
      // El MP4 gratis se gasta aquí, con el video ya listo: si la grabación falla o se cancela, sigue disponible.
      const onTrial = format === 'mp4' && !pro;
      if (onTrial) {
        const used = await useTrialVideo();
        if (used === 'error') return finish(t('video.failed'));
        trial = false;
        if (used === 'used') {
          finish('');
          return showUpgrade(t('video.trialUsed'), 'video');
        }
      }
      const url = URL.createObjectURL(new Blob([msg.buffer], { type: msg.mime }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${fileName}.${format}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      track('editor_export', format);
      finish(t(onTrial ? 'video.trialDone' : 'video.done'));
    } else if (msg.type === 'error') {
      const reason = msg.message === 'no_webcodecs' || msg.message === 'no_h264' ? t('video.noMp4') : msg.message === 'cancelled' ? '' : t('video.failed');
      finish(reason);
    }
  };

  const finish = (text: string) => {
    busy = false;
    frame?.remove();
    frame = undefined;
    bar.hidden = true;
    status.textContent = text;
    go.disabled = false;
    formatSeg.inert = false;
    sizeSeg.inert = false;
    render();
  };

  const start = async () => {
    if (locked(format, size)) {
      if (canBuy) showUpgrade(t('video.proReason'), 'video');
      return;
    }
    busy = true;
    go.disabled = true;
    formatSeg.inert = true;
    sizeSeg.inert = true;
    bar.hidden = false;
    (bar.firstElementChild as HTMLElement).style.transform = 'scaleX(0)';
    status.textContent = t('video.preparing');
    // Fuera de la pantalla pero con tamaño real: el componente se dibuja igual que en una página.
    frame = h('iframe', { src: '/record.html', title: 'recorder', 'aria-hidden': 'true', tabindex: '-1', class: 'ed-video-frame' });
    document.body.append(frame);
  };

  window.addEventListener('message', onMessage);
  render();
  const modal: HTMLDivElement = h('div', { class: 'ed-modal' },
    h('div', { class: 'ed-picker ed-video-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('video.title') },
      h('button', { type: 'button', class: 'ed-icon ed-modal-close', title: t('ed.close'), 'aria-label': t('ed.close'), onclick: close }, icon(X)),
      h('h2', { class: 'ed-picker-title' }, t('video.title')),
      h('p', { class: 'ed-video-lead' }, t('video.lead')),
      h('div', { class: 'ed-video-row' }, h('span', {}, t('video.format')), formatSeg),
      h('div', { class: 'ed-video-row' }, h('span', {}, t('video.size')), sizeSeg),
      brandRow,
      note,
      bar,
      status,
      signin,
      h('div', { class: 'ed-pro-actions' }, h('button', { type: 'button', class: 'ed-btn', onclick: close }, t('ed.close')), go),
    ),
  );
  modal.addEventListener('click', (e) => e.target === modal && !busy && close());
  modal.addEventListener('keydown', (e) => (e as KeyboardEvent).key === 'Escape' && close());
  document.body.append(modal);
  (go.hidden ? signin.querySelector('button') : go)?.focus();
}
