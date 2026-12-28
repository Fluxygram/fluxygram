import '@fluxygram/element';
import type { FluxyGram } from '@fluxygram/element';
import { DIAGRAM_TYPES, validate, type Diagram, type DiagramType, type FluxNode } from '@fluxygram/core';
import {
  AppWindow, Clapperboard, Circle, CircleDot, Cloud, Database, FileText, Hexagon, Hourglass, Zap, Diamond, Download, FileCode, FilePlus, FolderOpen, LayoutGrid, Maximize, Milestone, Minus, Plus,
  ArrowLeftRight, BrainCircuit, CircleHelp, PanelRightClose, PanelRightOpen, Layers, Lightbulb, Network, RectangleHorizontal, RefreshCw, Redo2, Square, StickyNote, Undo2, User, Workflow, X, type IconNode,
} from 'lucide';
import { exampleUrl, lang, t } from './i18n';
import { Canvas } from './editor/canvas';
import { h, icon } from './editor/dom';
import { renderInspector } from './editor/inspector';
import { copyText, diagramFromHash, download, exportHtml, pickFile, shareUrl, slug } from './editor/io';
import { emptyDiagram, Model } from './editor/model';
import { renderSteps } from './editor/steps';
import { createJsonEditor } from './editor/json';
import { startTour, tourSeen } from './editor/tour';
import { SEGMENT_THEME } from './editor/segment';
import { createRubberSegment } from './vendor/rubber-segment';
import './lang';
import { initCloud, type CloudSession } from './cloud';
import { linkSource, track } from './track';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const DRAFT_KEY = 'fluxygram:editor';

/* ---------- Estado inicial: link compartido > borrador > ejemplo ---------- */

let openedFrom: 'new' | 'returning' | 'link' | 'mcp' = 'new';

async function initialDiagram(): Promise<Diagram> {
  const shared = await diagramFromHash();
  if (shared) {
    const r = validate(shared, { locale: lang });
    if (r.ok) {
      openedFrom = linkSource();
      return r.diagram;
    }
  }
  try {
    const draft = localStorage.getItem(DRAFT_KEY);
    if (draft) {
      openedFrom = 'returning'; // el editor siempre deja un borrador: si hay uno, ya había venido
      const r = validate(JSON.parse(draft), { locale: lang });
      if (r.ok) return r.diagram;
      const parsed = JSON.parse(draft) as Diagram;
      if (Array.isArray(parsed.nodes) && parsed.nodes.length === 0) return parsed;
    }
  } catch {
    /* almacenamiento no disponible o borrador dañado */
  }
  const res = await fetch(exampleUrl('how-it-works'));
  return (await res.json()) as Diagram;
}

const model = new Model(await initialDiagram());
if (location.hash) history.replaceState(null, '', location.pathname);
track('editor_open', openedFrom);

const canvas = new Canvas(model);
$('stage').prepend(canvas.host);

/* ---------- Barra superior ---------- */

const setIcon = (id: string, node: IconNode) => $(id).append(icon(node));
setIcon('undo', Undo2);
setIcon('redo', Redo2);
setIcon('auto', LayoutGrid);
setIcon('fit', Maximize);
setIcon('new', FilePlus);
setIcon('open', FolderOpen);
setIcon('download', Download);
setIcon('export', FileCode);
setIcon('video', Clapperboard);
setIcon('zoomIn', Plus);
setIcon('zoomOut', Minus);
setIcon('modalClose', X);
setIcon('tour', CircleHelp);

$('undo').onclick = () => model.undo();
$('redo').onclick = () => model.redo();
$('auto').onclick = () => model.autoLayout();
$('fit').onclick = () => canvas.fit();
$('zoomIn').onclick = () => canvas.zoomBy(1.2);
$('zoomOut').onclick = () => canvas.zoomBy(1 / 1.2);
$('new').onclick = () => openPicker();
$('tour').onclick = () => {
  setSide(true); // la intro recorre el panel: tiene que estar a la vista
  startTour();
};

/* ---------- Panel lateral: se puede ocultar para tener todo el lienzo ---------- */

const SIDE_KEY = 'fluxygram:side';
const mainEl = document.querySelector<HTMLElement>('.ed-main')!;
function setSide(open: boolean) {
  mainEl.classList.toggle('is-side-hidden', !open);
  const toggle = $('sideToggle');
  toggle.replaceChildren(icon(open ? PanelRightClose : PanelRightOpen));
  toggle.setAttribute('aria-pressed', String(open));
  toggle.setAttribute('aria-expanded', String(open));
  toggle.title = t(open ? 'ed.sideHide' : 'ed.sideShow');
  try {
    localStorage.setItem(SIDE_KEY, open ? 'open' : 'hidden');
  } catch {
    /* almacenamiento no disponible */
  }
}
const sideOpen = () => !mainEl.classList.contains('is-side-hidden');
$('sideToggle').onclick = () => setSide(!sideOpen());
setIcon('sideClose', PanelRightClose);
$('sideClose').onclick = () => setSide(false);
let savedSide: string | null = null;
try {
  savedSide = localStorage.getItem(SIDE_KEY);
} catch {
  /* almacenamiento no disponible */
}
setSide(savedSide !== 'hidden');

/* ---------- Tipo de diagrama: se elige al crear; cambiarlo después no borra nada ---------- */

const TYPE_ICONS: Record<DiagramType, IconNode> = {
  flow: Workflow, architecture: Layers, timeline: Milestone, tree: Network, cycle: RefreshCw, sequence: ArrowLeftRight, mindmap: BrainCircuit,
};
const picker = $('picker');
setIcon('pickerClose', X);
$('typeGrid').replaceChildren(
  ...DIAGRAM_TYPES.map((type) =>
    h('button', { type: 'button', class: 'ed-type', onclick: () => {
      picker.hidden = true;
      model.load({ ...emptyDiagram(), type, ...(type === 'architecture' ? { groups: [{ id: 'g1', label: t('ed.newLayer') }] } : {}) });
    } }, icon(TYPE_ICONS[type], 22), h('strong', {}, t(`type.${type}`)), h('span', {}, t(`type.${type}.desc`))),
  ),
);
// Ejemplos: ahora viven en la ventana de "Nuevo diagrama".
const EXAMPLES: [string, string, DiagramType][] = [
  ['how-it-works', 'play.p.how', 'flow'],
  ['order', 'play.p.order', 'flow'],
  ['architecture', 'play.p.arch', 'architecture'],
  ['web-history', 'play.p.web', 'timeline'],
  ['sequence', 'play.p.sequence', 'sequence'],
  ['cycle', 'play.p.cycle', 'cycle'],
  ['tree', 'play.p.tree', 'tree'],
  ['mindmap', 'play.p.mindmap', 'mindmap'],
  // Fuera de la tecnología
  ['bread', 'play.p.bread', 'flow'],
  ['game', 'play.p.game', 'flow'],
  ['blood', 'play.p.blood', 'cycle'],
  ['coffee', 'play.p.coffee', 'timeline'],
  ['law', 'play.p.law', 'flow'],
  ['trip', 'play.p.trip', 'mindmap'],
  ['animals', 'play.p.animals', 'tree'],
  ['doctor', 'play.p.doctor', 'sequence'],
];
$('exampleGrid').replaceChildren(
  ...EXAMPLES.map(([name, key, type]) =>
    h('button', { type: 'button', class: 'ed-example', onclick: async () => {
      picker.hidden = true;
      const res = await fetch(exampleUrl(name));
      model.load((await res.json()) as Diagram);
    } }, icon(TYPE_ICONS[type], 16), h('span', {}, t(key))),
  ),
);

// Selector de tipo en la barra superior. Cambiarlo no borra nada (y se puede deshacer).
const typeSelect = $<HTMLSelectElement>('typeSelect');
typeSelect.replaceChildren(...DIAGRAM_TYPES.map((type) => h('option', { value: type }, t(`type.${type}`))));
typeSelect.onchange = () => {
  const type = typeSelect.value as DiagramType;
  if (type === model.diagram.type) return;
  model.setType(type);
  document.dispatchEvent(new CustomEvent('ed:type-changed', { detail: type }));
};
function syncType(type: DiagramType) {
  typeSelect.value = type;
  $('typeIcon').replaceChildren(icon(TYPE_ICONS[type], 15));
}

function openPicker() {
  picker.hidden = false;
  picker.querySelector<HTMLButtonElement>('.ed-type')?.focus();
}
$('pickerClose').onclick = () => (picker.hidden = true);
picker.addEventListener('click', (e) => e.target === picker && (picker.hidden = true));

document.addEventListener('ed:type-changed', (e) => {
  const type = (e as CustomEvent<DiagramType>).detail;
  toast(t('ed.typeChanged', { t: t(`type.${type}`) }), 6000, { label: t('ed.undo'), run: () => model.undo() });
});

$('open').onclick = async () => {
  const file = await pickFile();
  if (file) await openFile(file);
};

$('download').onclick = () => {
  download(`${slug(model.diagram.title)}.flux.json`, JSON.stringify(clean(model.diagram), null, 2) + '\n', 'application/json');
  track('editor_export', 'json');
};

$('export').onclick = async () => {
  if (!model.diagram.nodes.length) return toast(t('ed.needNodes'));
  const { loadBrand } = await import('./editor/brand-dialog');
  const saved = await loadBrand();
  download(`${slug(model.diagram.title)}.html`, await exportHtml(clean(model.diagram), lang, saved?.active ? saved.brand : null), 'text/html');
  track('editor_export', 'html');
};

const openVideo = async (format?: 'mp4') => {
  if (!model.diagram.nodes.length) return toast(t('ed.needNodes'));
  const { openVideoExport } = await import('./editor/video');
  await openVideoExport(clean(model.diagram), lang, slug(model.diagram.title), format);
};
$('video').onclick = () => void openVideo();
// Vuelta del inicio de sesión que se pidió al exportar: el diálogo se abre donde quedó.
if (new URLSearchParams(location.search).get('video') === 'mp4') {
  history.replaceState(null, '', location.pathname);
  void openVideo('mp4');
}

$('present').onclick = async () => {
  if (!model.diagram.nodes.length) return toast(t('ed.needNodes'));
  window.open(await shareUrl(clean(model.diagram), 'present'), '_blank');
};

// Con sesión en Fluxygram Cloud, Compartir copia un link corto; sin sesión, el link con el diagrama adentro.
let cloud: CloudSession | undefined;
$('share').onclick = async () => {
  if (!model.diagram.nodes.length) return toast(t('ed.needNodes'));
  if (cloud) return cloud.share();
  const url = await shareUrl(clean(model.diagram));
  track('editor_share', 'link');
  if (await copyText(url)) toast(t('ed.copied'));
  else toast(`${t('ed.copyFail')} ${url}`, 8000);
};

/* ---------- Paleta: arrastrar al lienzo, o clic para agregar ---------- */

interface PaletteItem {
  label: string;
  icon: IconNode;
  add: (at?: { x: number; y: number }) => void;
}

/** Paralelogramo (entrada / salida): lucide no lo trae. */
const Parallelogram: IconNode = [['path', { d: 'M7 5h14l-4 14H3z' }]];
const QueueShape: IconNode = [['path', { d: 'M6 6h12a3 6 0 0 1 0 12H6a3 6 0 0 1 0-12z' }], ['path', { d: 'M18 6a3 6 0 0 0 0 12' }]];
const SubprocessShape: IconNode = [['rect', { x: '3', y: '6', width: '18', height: '12', rx: '2' }], ['path', { d: 'M7 6v12M17 6v12' }]];

function paletteItems(): PaletteItem[] {
  const type = model.diagram.type;
  const node = (partial: Partial<FluxNode>, labelKey: string) => (at?: { x: number; y: number }) => {
    const p: Partial<FluxNode> = { ...partial };
    if (at && type !== 'timeline' && type !== 'sequence') {
      // Se fija donde se soltó (centrado bajo el cursor).
      p.x = Math.round((at.x - 70) / 8) * 8;
      p.y = Math.round((at.y - 24) / 8) * 8;
      if (type === 'architecture') p.group = canvas.groupAt(at.x, at.y) ?? model.diagram.groups?.at(-1)?.id;
    }
    model.addNode(p, t(labelKey));
  };
  if (type === 'timeline') {
    return [{ label: t('ed.add.milestone'), icon: Milestone, add: node({ date: String(new Date().getFullYear()) }, 'ed.newMilestone') }];
  }
  if (type === 'sequence') {
    return [{ label: t('ed.add.actor'), icon: User, add: node({ icon: 'user' }, 'ed.newActor') }];
  }
  if (type === 'mindmap') {
    return [
      { label: t('ed.add.idea'), icon: Lightbulb, add: node({}, 'ed.newIdea') },
      { label: t('ed.add.note'), icon: StickyNote, add: node({ kind: 'note' }, 'ed.newNote') },
    ];
  }
  if (type === 'cycle') {
    return [{ label: t('ed.add.stage'), icon: RefreshCw, add: node({}, 'ed.newStage') }];
  }
  if (type === 'tree') {
    return [
      { label: t('ed.add.node'), icon: Square, add: node({}, 'ed.newNode') },
      { label: t('ed.add.note'), icon: StickyNote, add: node({ kind: 'note' }, 'ed.newNote') },
    ];
  }
  if (type === 'architecture') {
    return [
      { label: t('ed.add.node'), icon: Square, add: node({}, 'ed.newNode') },
      { label: t('ed.add.database'), icon: Database, add: node({ kind: 'database' }, 'ed.newDatabase') },
      { label: t('ed.add.cloud'), icon: Cloud, add: node({ kind: 'cloud' }, 'ed.newCloud') },
      { label: t('ed.add.queue'), icon: QueueShape, add: node({ kind: 'queue' }, 'ed.newQueue') },
      { label: t('ed.add.screen'), icon: AppWindow, add: node({ kind: 'screen' }, 'ed.newScreen') },
      { label: t('ed.add.person'), icon: User, add: node({ kind: 'person' }, 'ed.newPerson') },
      { label: t('ed.add.note'), icon: StickyNote, add: node({ kind: 'note' }, 'ed.newNote') },
      { label: t('ed.add.layer'), icon: RectangleHorizontal, add: () => model.addGroup(t('ed.newLayer')) },
    ];
  }
  return [
    { label: t('ed.add.node'), icon: Square, add: node({}, 'ed.newNode') },
    { label: t('ed.add.decision'), icon: Diamond, add: node({ kind: 'decision' }, 'ed.newDecision') },
    { label: t('ed.add.start'), icon: Circle, add: node({ kind: 'start' }, 'ed.newStart') },
    { label: t('ed.add.end'), icon: CircleDot, add: node({ kind: 'end' }, 'ed.newEnd') },
    { label: t('ed.add.data'), icon: Parallelogram, add: node({ kind: 'data' }, 'ed.newData') },
    { label: t('ed.add.database'), icon: Database, add: node({ kind: 'database' }, 'ed.newDatabase') },
    { label: t('ed.add.note'), icon: StickyNote, add: node({ kind: 'note' }, 'ed.newNote') },
    { label: t('ed.add.person'), icon: User, add: node({ kind: 'person' }, 'ed.newPerson') },
    { label: t('ed.add.event'), icon: Zap, add: node({ kind: 'event' }, 'ed.newEvent') },
    { label: t('ed.add.document'), icon: FileText, add: node({ kind: 'document' }, 'ed.newDocument') },
    { label: t('ed.add.wait'), icon: Hourglass, add: node({ kind: 'wait' }, 'ed.newWait') },
    { label: t('ed.add.cloud'), icon: Cloud, add: node({ kind: 'cloud' }, 'ed.newCloud') },
    { label: t('ed.add.queue'), icon: QueueShape, add: node({ kind: 'queue' }, 'ed.newQueue') },
    { label: t('ed.add.subprocess'), icon: SubprocessShape, add: node({ kind: 'subprocess' }, 'ed.newSubprocess') },
    { label: t('ed.add.screen'), icon: AppWindow, add: node({ kind: 'screen' }, 'ed.newScreen') },
    { label: t('ed.add.prepare'), icon: Hexagon, add: node({ kind: 'prepare' }, 'ed.newPrepare') },
  ];
}

function renderPalette() {
  const root = $('palette');
  const items = paletteItems();
  root.classList.toggle('is-wide', items.length > 9);
  root.replaceChildren(
    ...items.map((item) => {
      const chip = h('button', { type: 'button', class: 'ed-chip' }, icon(item.icon, 16), item.label);
      chip.addEventListener('pointerdown', (e) => startPaletteDrag(e, item));
      chip.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          item.add();
        }
      });
      return chip;
    }),
  );
}

function startPaletteDrag(e: PointerEvent, item: PaletteItem) {
  if (e.button !== 0) return;
  e.preventDefault();
  const start = { x: e.clientX, y: e.clientY };
  let ghost: HTMLElement | undefined;
  const move = (ev: PointerEvent) => {
    if (!ghost && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 4) {
      ghost = h('div', { class: 'ed-ghost' }, item.label);
      document.body.append(ghost);
    }
    if (ghost) {
      ghost.style.left = `${ev.clientX}px`;
      ghost.style.top = `${ev.clientY}px`;
    }
  };
  const up = (ev: PointerEvent) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    if (!ghost) return item.add(); // clic: el acomodo automático decide dónde va
    ghost.remove();
    if (canvas.contains(ev.clientX, ev.clientY)) item.add(canvas.toWorld(ev.clientX, ev.clientY));
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

/* ---------- Panel lateral ---------- */

function showTab(tab: string) {
  $('props').hidden = tab !== 'props';
  $('jsonPanel').hidden = tab !== 'json';
  if (tab === 'json') syncJson(true);
}
// Propiedades | JSON: control segmentado con elemento deslizante (reemplaza las pestañas del HTML).
const sideTabs = createRubberSegment({
  ...SEGMENT_THEME,
  items: [
    { value: 'props', label: t('ed.tab.props') },
    { value: 'json', label: t('ed.tab.json') },
  ],
  value: 'props',
  size: 'sm',
  radius: 9,
  inset: 3,
  ariaLabel: t('ed.tab.label'),
  className: 'ed-rs',
  onChange: showTab,
});
document.querySelectorAll('.ed-tabs button[data-tab]').forEach((b) => b.remove());
document.querySelector('.ed-tabs')!.append(sideTabs.el);

// Editor de JSON: colores, números de línea, plegado y errores marcados en su línea.
const jsonBadge = $('jsonBadge');
const jsonIssues = $('jsonIssues');
let jsonTimer: number | undefined;
const jsonEditor = createJsonEditor($('json'), {
  locale: lang,
  onChange: (text) => {
    clearTimeout(jsonTimer);
    jsonTimer = window.setTimeout(() => {
      try {
        const r = validate(JSON.parse(text), { locale: lang });
        // Solo un JSON válido reemplaza el diagrama: mientras se escribe, el lienzo no se rompe.
        if (r.ok) model.replaceFromJson(r.diagram);
      } catch {
        /* JSON incompleto mientras se escribe */
      }
    }, 600);
  },
  onIssues: (issues) => {
    jsonBadge.classList.toggle('is-error', issues !== null);
    if (issues === null) {
      jsonBadge.textContent = t('play.valid');
      jsonIssues.hidden = true;
      return;
    }
    if (issues === 'syntax') {
      jsonBadge.textContent = t('play.incomplete');
      jsonIssues.hidden = true;
      return;
    }
    jsonBadge.textContent = issues.length === 1 ? t('play.errors1') : t('play.errorsN', { n: String(issues.length) });
    jsonIssues.hidden = false;
    jsonIssues.replaceChildren(
      ...issues.slice(0, 8).map((issue) =>
        h('button', { type: 'button', class: 'ed-json-issue', onclick: () => jsonEditor.goTo(issue.path) },
          h('code', {}, issue.path || '—'), ' ', issue.message),
      ),
    );
  },
});
function syncJson(force = false) {
  if (!force && jsonEditor.hasFocus()) return;
  jsonEditor.setValue(JSON.stringify(clean(model.diagram), null, 2));
}
$('jsonFormat').onclick = () => jsonEditor.format();
$('jsonCopy').onclick = async () => {
  if (await copyText(jsonEditor.getValue())) toast(t('ed.copiedJson'));
};

/* ---------- Vista previa ---------- */

const modal = $('modal');
const player = $<FluxyGram>('player');
$('preview').onclick = () => {
  if (!model.diagram.nodes.length) return toast(t('ed.needNodes'));
  modal.hidden = false;
  player.diagram = clean(model.diagram);
  player.replay();
  player.focus();
};
const closeModal = () => {
  modal.hidden = true;
  player.pause();
};
$('modalClose').onclick = closeModal;
modal.addEventListener('click', (e) => e.target === modal && closeModal());

/* ---------- Abrir archivos arrastrándolos al lienzo ---------- */

async function openFile(file: File) {
  try {
    const r = validate(JSON.parse(await file.text()), { locale: lang });
    if (!r.ok) return toast(`${t('ed.badFile')}: ${r.issues[0]?.path} ${r.issues[0]?.message}`, 6000);
    model.load(r.diagram);
  } catch {
    toast(t('ed.badFile'));
  }
}

const stage = $('stage');
const dropzone = $('dropzone');
stage.addEventListener('dragover', (e) => {
  if (!e.dataTransfer?.types.includes('Files')) return;
  e.preventDefault();
  dropzone.classList.add('is-on');
});
stage.addEventListener('dragleave', (e) => {
  if (!stage.contains(e.relatedTarget as Node)) dropzone.classList.remove('is-on');
});
stage.addEventListener('drop', (e) => {
  e.preventDefault();
  dropzone.classList.remove('is-on');
  const file = e.dataTransfer?.files[0];
  if (file) void openFile(file);
});

/* ---------- Teclado ---------- */

window.addEventListener('keydown', (e) => {
  const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement).tagName);
  if (!modal.hidden) {
    if (e.key === 'Escape') closeModal();
    return;
  }
  if (!picker.hidden) {
    if (e.key === 'Escape') picker.hidden = true;
    return;
  }
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key === '.') {
    e.preventDefault();
    setSide(!sideOpen());
  } else if (mod && e.key.toLowerCase() === 'z' && !typing) {
    e.preventDefault();
    if (e.shiftKey) model.redo();
    else model.undo();
  } else if (mod && e.key.toLowerCase() === 'y' && !typing) {
    e.preventDefault();
    model.redo();
  } else if ((e.key === 'Delete' || e.key === 'Backspace') && !typing && model.selection) {
    e.preventDefault();
    model.remove(model.selection);
  } else if (e.key === 'Escape' && !typing) {
    if (model.step !== null) model.setStep(null);
    else model.select(null);
  }
});

/* ---------- Render ---------- */

let toastTimer: number | undefined;
function toast(text: string, ms = 2200, action?: { label: string; run: () => void }) {
  const el = $('toast');
  el.textContent = text;
  if (action) {
    el.append(h('button', { type: 'button', onclick: () => {
      action.run();
      el.classList.remove('is-on');
    } }, action.label));
  }
  el.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove('is-on'), ms);
}

/** Copia sin ids automáticos de conexión que nadie usa en los pasos (JSON más limpio). */
function clean(d: Diagram): Diagram {
  const copy = JSON.parse(JSON.stringify(d)) as Diagram;
  if (!copy.title) delete copy.title;
  return copy;
}

let saveTimer: number | undefined;
function renderAll(reason: string) {
  const d = model.diagram;
  syncType(d.type);
  if (reason === 'load' || reason === 'type' || reason === 'init' || reason === 'history') renderPalette();
  $<HTMLButtonElement>('undo').disabled = !model.canUndo;
  $<HTMLButtonElement>('redo').disabled = !model.canRedo;
  $<HTMLButtonElement>('auto').disabled = d.type === 'timeline' || d.type === 'sequence' || !d.nodes.some((n) => typeof n.x === 'number');
  $('empty').hidden = d.nodes.length > 0;
  // Al elegir un paso se edita en el panel de Propiedades (texto, notas, duración).
  if (reason === 'step' && model.step !== null && $('props').hidden) {
    sideTabs.set('props');
    showTab('props');
  }
  if (reason !== 'move') {
    renderInspector($('props'), model);
    renderSteps($('steps'), model);
    if (!$('jsonPanel').hidden) syncJson();
  }
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
    } catch {
      /* almacenamiento no disponible */
    }
  }, 400);
}

model.on(renderAll);
// Primer cambio real de la visita, una sola vez: mirar, elegir un paso o abrir otro diagrama no cuenta.
const NOT_EDITS = new Set(['init', 'load', 'select', 'step', 'history']);
const stopEdits = model.on((reason) => {
  if (NOT_EDITS.has(reason)) return;
  stopEdits();
  track('editor_edit', openedFrom);
});
// Fluxygram Cloud: solo aparece si el sitio tiene servidor (/api/me responde).
void initCloud({ model, toast, clean, host: $('cloud'), saveHost: $('cloudSave') }).then((session) => (cloud = session));
renderAll('init');

// La intro aparece sola la primera vez (cuando ya se dibujó todo, para que el foco encuentre cada zona).
if (!tourSeen()) setTimeout(startTour, 500);
