import '@fluxygram/element';
import type { FluxyGram } from '@fluxygram/element';
import { exampleUrl, t } from './i18n';
import { encodeDiagram } from './editor/io';
import type { Diagram } from '@fluxygram/core';
import './agents';
import './lang';
import { initSiteAccount } from './cloud';
import { mountClips } from './clip';

void initSiteAccount(document.getElementById('account')!);
mountClips();
import { applySpecular } from './vendor/specular-button';
import { SPECULAR } from './specular';
import { mountTechText } from './vendor/tech-text';
import { mountFlowline } from './flowline';

const hero = document.querySelector<FluxyGram>('#hero')!;
hero.setAttribute('src', exampleUrl(hero.dataset.example!));

// "Úsalo desde Claude": lo que sale cuando le pides el diagrama del ejemplo a Claude con el conector.
const claudeDiagram = document.querySelector<FluxyGram>('#claudeDiagram');
if (claudeDiagram) claudeDiagram.setAttribute('src', exampleUrl(claudeDiagram.dataset.example!));


// La marca gigante al final: las letras se seleccionan como bloques del editor.
mountTechText(document.querySelector<HTMLElement>('#wordmark')!, {
  text: 'fluxygram',
  fontWeight: 600,
  fontSize: 260,
  letterSpacing: -0.055,
  accentColor: '#2bff88',
  intro: 'metrics',
  introDuration: 2.2,
  speed: 0.6,
});

// "Ver en GitHub": botón de cristal cuyo borde se enciende hacia el cursor. El verde sigue siendo la acción principal.
const github = document.querySelector<HTMLElement>('.hero .cta a.btn:not(.btn-primary)');
if (github) applySpecular(github, SPECULAR);

// Casos de uso fuera de la tecnología: una pestaña por área, el diagrama en vivo y un botón para editarlo.
const useDiagram = document.querySelector<FluxyGram>('#useDiagram')!;
const useNote = document.querySelector<HTMLElement>('#useNote')!;
const useOpen = document.querySelector<HTMLAnchorElement>('#useOpen')!;
const useTabs = [...document.querySelectorAll<HTMLButtonElement>('.tab[data-use]')];
async function showUse(name: string) {
  const diagram = (await (await fetch(exampleUrl(name))).json()) as Diagram;
  useDiagram.diagram = diagram;
  useNote.textContent = t(`uses.note.${name}`);
  useOpen.href = `/play#d=${await encodeDiagram(diagram)}`;
}
for (const tab of useTabs) {
  tab.addEventListener('click', () => {
    for (const x of useTabs) x.setAttribute('aria-selected', String(x === tab));
    void showUse(tab.dataset.use!);
  });
}
void showUse(useTabs[0]!.dataset.use!);

// Toda la landing como un gran diagrama: una conexión baja desde el hero y une las secciones al hacer scroll.
mountFlowline(
  document.querySelector<HTMLElement>('.hero-demo')!,
  [...document.querySelectorAll<HTMLElement>('main section')].map((el) => ({ el, anchor: el.querySelector<HTMLElement>('.section-head h2')! })),
  document.querySelector<HTMLElement>('#wordmark')!,
);
