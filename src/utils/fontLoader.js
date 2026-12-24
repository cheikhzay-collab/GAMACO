// Lazy on-demand loader for handwriting & calligraphy Google Fonts used in printable/handwritten sheets.
const HANDWRITING_FONTS_URL =
  'https://fonts.googleapis.com/css2?family=Architects+Daughter&family=Caveat:wght@400;500;600;700&family=Dancing+Script:wght@400;600;700&family=Indie+Flower&family=Kalam:wght@400;700&family=Marck+Script&family=Patrick+Hand&family=Aref+Ruqaa:wght@400;700&display=swap';

let fontsInjected = false;

export function ensureHandwritingFontsLoaded() {
  if (fontsInjected || typeof document === 'undefined') return;
  fontsInjected = true;
  if (document.querySelector('link[data-gamaco-handwriting-fonts="1"]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = HANDWRITING_FONTS_URL;
  link.dataset.gamacoHandwritingFonts = '1';
  document.head.appendChild(link);
}
