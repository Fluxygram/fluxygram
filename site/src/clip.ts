import { lang } from './i18n';

/**
 * El video de muestra (portada y precios): un MP4 exportado con el propio editor, con una marca de ejemplo.
 * Se descarga solo al acercarse a la pantalla, y se pausa al salir. Con "reducir movimiento" no arranca solo: trae controles.
 */
export function mountClips() {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  for (const video of document.querySelectorAll<HTMLVideoElement>('video[data-clip]')) {
    video.poster = `/clips/brand-${lang}.webp`;
    video.src = `/clips/brand-${lang}.mp4`;
    if (still) {
      video.controls = true;
      continue;
    }
    new IntersectionObserver(([entry]) => {
      // Si el navegador no deja reproducir solo (ahorro de datos o batería), quedan los controles.
      if (entry!.isIntersecting) video.play().catch((e: Error) => e.name === 'NotAllowedError' && (video.controls = true));
      else video.pause();
    }, { threshold: 0.25 }).observe(video);
  }
}
