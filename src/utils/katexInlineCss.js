// Shared single chunk for KaTeX print/inline CSS so PDF generators do not duplicate it across bundles.
import katexCss from 'katex/dist/katex.min.css?inline';

export default katexCss;
