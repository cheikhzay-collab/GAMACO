// Shared handwritten typography & KaTeX math styling for EXERCICE DE SYNTHÈSE
// Ensures variables, digits, brackets, and operators adopt the active handwriting font
// while preserving KaTeX symbol/delimiter/blackboard fonts (KaTeX_AMS, KaTeX_Size1..4, etc.).

export const SYNTHESE_HANDWRITING_FONTS = {
  'Patrick Hand': "'Patrick Hand', 'Kalam', cursive, sans-serif",
  Kalam: "'Kalam', 'Patrick Hand', cursive, sans-serif",
  Caveat: "'Caveat', 'Patrick Hand', cursive, sans-serif",
  'Architects Daughter': "'Architects Daughter', 'Patrick Hand', cursive, sans-serif",
};

export const SYNTHESE_FONT_OPTIONS = [
  { id: 'Patrick Hand', label: '✍️ Patrick Hand', family: SYNTHESE_HANDWRITING_FONTS['Patrick Hand'] },
  { id: 'Kalam', label: '🖊️ Kalam', family: SYNTHESE_HANDWRITING_FONTS.Kalam },
  { id: 'Caveat', label: '🖋️ Caveat', family: SYNTHESE_HANDWRITING_FONTS.Caveat },
  { id: 'Architects Daughter', label: '📐 Architects', family: SYNTHESE_HANDWRITING_FONTS['Architects Daughter'] },
];

export function getSyntheseHwFontStack(fontId = 'Patrick Hand', isArabic = false) {
  if (isArabic) {
    return "'Aref Ruqaa', 'Patrick Hand', 'Kalam', 'Cairo', cursive, serif";
  }
  return SYNTHESE_HANDWRITING_FONTS[fontId] || SYNTHESE_HANDWRITING_FONTS['Patrick Hand'];
}

export const SYNTHESE_HANDWRITTEN_MATH_CSS = `
  .es-handwriting-math .katex {
    font-family: var(--es-hw-font, 'Patrick Hand', 'Kalam', cursive), 'KaTeX_Main', 'KaTeX_Math', 'KaTeX_AMS', serif !important;
    font-size: var(--es-hw-math-scale, 1.04em) !important;
    letter-spacing: 0.012em;
    color: #0f295c;
  }
  .es-canvas-corr.es-handwriting-math .katex,
  .es-sheet-corrige .es-handwriting-math .katex {
    color: #064e3b;
  }
  .es-handwriting-math .katex-display > .katex {
    font-size: calc(var(--es-hw-math-scale, 1.04em) * 1.05) !important;
  }
  .es-handwriting-math .katex .katex-html,
  .es-handwriting-math .katex .textrm,
  .es-handwriting-math .katex .mathit,
  .es-handwriting-math .katex .mathbf,
  .es-handwriting-math .katex .mainrm,
  .es-handwriting-math .katex .mord,
  .es-handwriting-math .katex .mop,
  .es-handwriting-math .katex .mbin,
  .es-handwriting-math .katex .mrel,
  .es-handwriting-math .katex .mopen,
  .es-handwriting-math .katex .mclose,
  .es-handwriting-math .katex .mpunct,
  .es-handwriting-math .katex .minner {
    font-family: var(--es-hw-font, 'Patrick Hand', 'Kalam', cursive), 'KaTeX_Main', 'KaTeX_Math', 'KaTeX_AMS', serif !important;
  }
  .es-handwriting-math .katex .mathnormal,
  .es-handwriting-math .katex .boldsymbol {
    font-family: var(--es-hw-font, 'Patrick Hand', 'Kalam', cursive), 'KaTeX_Math', 'KaTeX_Main', serif !important;
    font-style: italic;
  }
  /* Preserve specialized KaTeX symbol, blackboard, calligraphic & delimiter sizing fonts */
  .es-handwriting-math .katex .amsrm,
  .es-handwriting-math .katex .mathbb,
  .es-handwriting-math .katex .textbb {
    font-family: KaTeX_AMS !important;
    font-style: normal !important;
  }
  .es-handwriting-math .katex .mathcal {
    font-family: KaTeX_Caligraphic !important;
  }
  .es-handwriting-math .katex .mathscr,
  .es-handwriting-math .katex .textscr {
    font-family: KaTeX_Script !important;
  }
  .es-handwriting-math .katex .mathfrak,
  .es-handwriting-math .katex .textfrak,
  .es-handwriting-math .katex .mathboldfrak,
  .es-handwriting-math .katex .textboldfrak {
    font-family: KaTeX_Fraktur !important;
  }
  .es-handwriting-math .katex .mathtt,
  .es-handwriting-math .katex .texttt {
    font-family: KaTeX_Typewriter !important;
  }
  .es-handwriting-math .katex .delimsizing.size1,
  .es-handwriting-math .katex .delimsizing.mult .delim-size1 > span,
  .es-handwriting-math .katex .op-symbol.small-op {
    font-family: KaTeX_Size1 !important;
  }
  .es-handwriting-math .katex .delimsizing.size2,
  .es-handwriting-math .katex .op-symbol.large-op {
    font-family: KaTeX_Size2 !important;
  }
  .es-handwriting-math .katex .delimsizing.size3 {
    font-family: KaTeX_Size3 !important;
  }
  .es-handwriting-math .katex .delimsizing.size4,
  .es-handwriting-math .katex .delimsizing.mult .delim-size4 > span {
    font-family: KaTeX_Size4 !important;
  }
  /* Hand-drawn fraction lines, overlines & rounded SVG radical/delimiter corners */
  .es-handwriting-math .katex .mfrac .frac-line {
    border-bottom-width: 1.45px !important;
    border-radius: 2px;
  }
  .es-handwriting-math .katex .overline .overline-line,
  .es-handwriting-math .katex .underline .underline-line {
    border-bottom-width: 1.35px !important;
  }
  .es-handwriting-math .katex svg {
    stroke-linecap: round;
    stroke-linejoin: round;
  }
`;
