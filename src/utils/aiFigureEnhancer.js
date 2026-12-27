// src/utils/aiFigureEnhancer.js
// Moteur hybride ultra-précis de régénération et d'amélioration de figures mathématiques :
// 1) Precision Plotter Engine (Gemini Vision JSON -> mathGraphPlotter.js déterministe)
// 2) Vector SVG IA Engine (Géométrie, 3D, arbres de probabilités, schémas libres)
// 3) Super-Resolution HD Filter + Outils Canvas (Upload, Auto-Trim, Rotation 90°)

import { buildMathGraphSvg, normalizeGraphSpec } from './mathGraphPlotter';
import { parseAiJsonResponse } from './safeJsonParser';

/**
 * Prépare un fichier image importé/collé/déposé en Data URL optimisée sur fond blanc.
 */
export function prepareUploadedImageFile(file, maxEdge = 2000) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type?.startsWith('image/')) {
      reject(new Error('Format non supporté. Veuillez choisir une image (PNG, JPG, WebP, SVG).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Impossible de lire l'image sélectionnée."));
    reader.onload = () => {
      const rawUrl = reader.result;
      const img = new Image();
      img.onload = () => {
        try {
          const origW = img.naturalWidth || img.width || 1;
          const origH = img.naturalHeight || img.height || 1;
          const scale = Math.min(1, maxEdge / Math.max(origW, origH));
          const w = Math.max(1, Math.round(origW * scale));
          const h = Math.max(1, Math.round(origH * scale));

          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, w, h);
          resolve({
            dataUrl: canvas.toDataURL('image/png', 0.96),
            width: w,
            height: h,
            name: file.name || 'figure.png'
          });
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = () => reject(new Error("Image corrompue ou illisible."));
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Safely loads any image source (data:, /api/assets?..., blob:, http(s):) into an HTMLImageElement
 * without canvas CORS tainting by converting URL sources via same-origin fetch -> objectURL when possible.
 */
async function loadSafeImageElement(imageSrc) {
  let objectUrlToRevoke = null;
  let loadSrc = imageSrc;

  if (
    typeof imageSrc === 'string' &&
    (imageSrc.startsWith('/') || /^https?:\/\//i.test(imageSrc))
  ) {
    try {
      const res = await fetch(imageSrc, { credentials: 'same-origin' });
      if (res.ok) {
        const blob = await res.blob();
        if (blob && blob.size > 0) {
          objectUrlToRevoke = URL.createObjectURL(blob);
          loadSrc = objectUrlToRevoke;
        }
      }
    } catch {
      // Fall back to direct Image load with crossOrigin
    }
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (objectUrlToRevoke) {
        try { URL.revokeObjectURL(objectUrlToRevoke); } catch { /* ignore */ }
      }
      resolve(img);
    };
    img.onerror = () => {
      if (objectUrlToRevoke) {
        try { URL.revokeObjectURL(objectUrlToRevoke); } catch { /* ignore */ }
      }
      reject(new Error("Impossible de charger l'image source."));
    };
    img.src = loadSrc;
  });
}

/**
 * Recadre manuellement une zone rectangulaire normalisée (0..1) d'une image sur fond blanc haute netteté.
 */
export async function cropImageRegion(imageSrc, rect = { x: 0, y: 0, w: 1, h: 1 }) {
  const img = await loadSafeImageElement(imageSrc);
  const natW = img.naturalWidth || img.width || 1;
  const natH = img.naturalHeight || img.height || 1;

  const rx = Math.max(0, Math.min(0.98, Number(rect.x) || 0));
  const ry = Math.max(0, Math.min(0.98, Number(rect.y) || 0));
  const rw = Math.max(0.02, Math.min(1 - rx, Number(rect.w) || 1));
  const rh = Math.max(0.02, Math.min(1 - ry, Number(rect.h) || 1));

  const sx = Math.round(rx * natW);
  const sy = Math.round(ry * natH);
  const sw = Math.max(4, Math.round(rw * natW));
  const sh = Math.max(4, Math.round(rh * natH));

  const outCanvas = document.createElement('canvas');
  outCanvas.width = sw;
  outCanvas.height = sh;
  const ctx = outCanvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, sw, sh);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

  return {
    dataUrl: outCanvas.toDataURL('image/png', 0.96),
    width: sw,
    height: sh
  };
}

/**
 * Supprime automatiquement les marges blanches excessives autour d'une figure scannée.
 */
export async function autoTrimWhiteMargins(imageSrc, padding = 20, whiteThreshold = 242) {
  const img = await loadSafeImageElement(imageSrc);
  const w = img.naturalWidth || img.width || 1;
  const h = img.naturalHeight || img.height || 1;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  const { data } = ctx.getImageData(0, 0, w, h);
  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      if (r < whiteThreshold || g < whiteThreshold || b < whiteThreshold) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) {
    return { dataUrl: canvas.toDataURL('image/png', 0.96), width: w, height: h };
  }

  const cropX = Math.max(0, minX - padding);
  const cropY = Math.max(0, minY - padding);
  const cropW = Math.min(w - cropX, (maxX - minX + 1) + padding * 2);
  const cropH = Math.min(h - cropY, (maxY - minY + 1) + padding * 2);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = cropW;
  outCanvas.height = cropH;
  const outCtx = outCanvas.getContext('2d');
  outCtx.fillStyle = '#ffffff';
  outCtx.fillRect(0, 0, cropW, cropH);
  outCtx.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

  return {
    dataUrl: outCanvas.toDataURL('image/png', 0.96),
    width: cropW,
    height: cropH
  };
}

/**
 * Pivote une image de 90° (pratique pour les photos prises au téléphone).
 */
export async function rotateImage90(imageSrc, clockwise = true) {
  const img = await loadSafeImageElement(imageSrc);
  const w = img.naturalWidth || img.width || 1;
  const h = img.naturalHeight || img.height || 1;
  const canvas = document.createElement('canvas');
  canvas.width = h;
  canvas.height = w;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((clockwise ? 90 : -90) * (Math.PI / 180));
  ctx.drawImage(img, -w / 2, -h / 2);
  return {
    dataUrl: canvas.toDataURL('image/png', 0.96),
    width: canvas.width,
    height: canvas.height
  };
}

/**
 * Convertit une chaîne SVG en Data URL PNG haute résolution via HTML5 Canvas.
 */
export function svgToPngDataUrl(svgString, scale = 2.5) {
  return new Promise((resolve, reject) => {
    try {
      let cleanSvg = String(svgString || '').trim();
      if (!cleanSvg.includes('xmlns=')) {
        cleanSvg = cleanSvg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
      }

      const parser = new DOMParser();
      const doc = parser.parseFromString(cleanSvg, 'image/svg+xml');
      const svgEl = doc.querySelector('svg');
      if (!svgEl) throw new Error('Format SVG invalide');

      let width = parseFloat(svgEl.getAttribute('width')) || 800;
      let height = parseFloat(svgEl.getAttribute('height')) || 600;

      const viewBox = svgEl.getAttribute('viewBox');
      if (viewBox) {
        const parts = viewBox.trim().split(/[\s,]+/).map(Number);
        if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
          width = parts[2];
          height = parts[3];
        }
      }

      const img = new Image();
      const svgBlob = new Blob([cleanSvg], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(svgBlob);

      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        const ctx = canvas.getContext('2d');

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/png', 0.98));
      };

      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(`data:image/svg+xml;utf8,${encodeURIComponent(cleanSvg)}`);
      };

      img.src = url;
    } catch (err) {
      reject(err);
    }
  });
}

/**
 * Nettoie et extrait le bloc SVG pur à partir d'une réponse textuelle IA.
 */
export function extractCleanSvg(rawText) {
  if (!rawText || typeof rawText !== 'string') return null;

  const codeBlockMatch = rawText.match(/```(?:xml|svg)?\s*([\s\S]*?)\s*```/i);
  const svgContent = codeBlockMatch ? codeBlockMatch[1] : rawText;

  const startIdx = svgContent.indexOf('<svg');
  const endIdx = svgContent.lastIndexOf('</svg>');

  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    let clean = svgContent.substring(startIdx, endIdx + 6).trim();
    if (!clean.includes('xmlns=')) {
      clean = clean.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    return clean;
  }

  return null;
}

/**
 * Filtre avancé d'amélioration et de super-résolution pour figures mathématiques (Canvas pur).
 * Préserve la fidélité géométrique à 100% et les couleurs des courbes tout en blanchissant le fond.
 */
export function enhanceMathLineArt(imageSrc, options = {}) {
  const {
    whiteningThreshold = 215,
    contrast = 1.45,
    sharpness = 0.55,
    upscale = 2.5
  } = options;

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      try {
        const origW = img.naturalWidth || img.width;
        const origH = img.naturalHeight || img.height;
        const safeUpscale = Math.min(upscale, Math.max(1, 2800 / Math.max(origW, origH, 1)));
        const targetW = Math.round(origW * safeUpscale);
        const targetH = Math.round(origH * safeUpscale);

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const imgData = ctx.getImageData(0, 0, targetW, targetH);
        const data = imgData.data;
        const len = data.length;

        for (let i = 0; i < len; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];

          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          const maxChannel = Math.max(r, g, b);
          const minChannel = Math.min(r, g, b);
          const sat = maxChannel - minChannel;

          if (lum >= whiteningThreshold && sat < 28) {
            data[i] = 255;
            data[i + 1] = 255;
            data[i + 2] = 255;
          } else if (lum > whiteningThreshold - 24 && sat < 24) {
            const factor = (lum - (whiteningThreshold - 24)) / 24;
            data[i] = Math.round(r + (255 - r) * factor);
            data[i + 1] = Math.round(g + (255 - g) * factor);
            data[i + 2] = Math.round(b + (255 - b) * factor);
          } else {
            const factor = sat > 36 ? Math.min(contrast, 1.32) : contrast;
            data[i] = Math.max(0, Math.min(255, Math.round((r - 128) * factor + 128)));
            data[i + 1] = Math.max(0, Math.min(255, Math.round((g - 128) * factor + 128)));
            data[i + 2] = Math.max(0, Math.min(255, Math.round((b - 128) * factor + 128)));
          }
        }

        ctx.putImageData(imgData, 0, 0);

        if (sharpness > 0.05) {
          const sharpCanvas = document.createElement('canvas');
          sharpCanvas.width = targetW;
          sharpCanvas.height = targetH;
          const sharpCtx = sharpCanvas.getContext('2d');

          const srcData = ctx.getImageData(0, 0, targetW, targetH);
          const dstData = sharpCtx.createImageData(targetW, targetH);
          const src = srcData.data;
          const dst = dstData.data;
          const amount = sharpness * 0.72;

          for (let y = 1; y < targetH - 1; y++) {
            for (let x = 1; x < targetW - 1; x++) {
              const idx = (y * targetW + x) * 4;
              for (let c = 0; c < 3; c++) {
                const center = src[idx + c];
                const up = src[((y - 1) * targetW + x) * 4 + c];
                const down = src[((y + 1) * targetW + x) * 4 + c];
                const left = src[(y * targetW + (x - 1)) * 4 + c];
                const right = src[(y * targetW + (x + 1)) * 4 + c];
                const sharpVal = center + amount * (center * 4 - up - down - left - right);
                dst[idx + c] = Math.max(0, Math.min(255, Math.round(sharpVal)));
              }
              dst[idx + 3] = src[idx + 3];
            }
          }

          sharpCtx.putImageData(dstData, 0, 0);
          resolve({
            dataUrl: sharpCanvas.toDataURL('image/png', 0.96),
            width: targetW,
            height: targetH
          });
        } else {
          resolve({
            dataUrl: canvas.toDataURL('image/png', 0.96),
            width: targetW,
            height: targetH
          });
        }
      } catch (err) {
        reject(err);
      }
    };

    img.onerror = () => reject(new Error("Impossible de charger l'image source pour l'amélioration"));
    img.src = imageSrc;
  });
}

/**
 * Rasterizes any image URL (including SVG, /api/assets?..., blob:, http(s):) onto a white PNG canvas.
 */
function rasterizeImageToPngDataUrl(src, maxEdge = 2048) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const origW = img.naturalWidth || img.width || 1;
        const origH = img.naturalHeight || img.height || 1;
        const scale = Math.min(1, maxEdge / Math.max(origW, origH));
        const w = Math.max(1, Math.round(origW * scale));
        const h = Math.max(1, Math.round(origH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png', 0.95));
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error("Impossible de charger l'image source pour l'analyse IA."));
    img.src = src;
  });
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error("Impossible de convertir l'image en Base64."));
    reader.readAsDataURL(blob);
  });
}

/**
 * Resolves ANY image source (data:image/*, data:image/svg+xml, /api/assets?..., http(s)://..., blob:...)
 * into a strictly valid Gemini Vision `{ mimeType, data }` object (never passes raw URLs as Base64!).
 */
async function resolveInlineImageParts(imageSrc) {
  if (!imageSrc || typeof imageSrc !== 'string') return null;
  const trimmed = imageSrc.trim();
  if (!trimmed) return null;

  let dataUrl = '';

  if (trimmed.startsWith('data:')) {
    // Gemini Vision does not accept image/svg+xml in inlineData — rasterize SVG to PNG first
    if (/^data:image\/svg\+xml/i.test(trimmed)) {
      dataUrl = await rasterizeImageToPngDataUrl(trimmed);
    } else {
      dataUrl = trimmed;
    }
  } else if (
    trimmed.startsWith('/') ||
    /^https?:\/\//i.test(trimmed) ||
    trimmed.startsWith('blob:')
  ) {
    // Convert server asset URL (/api/assets?path=...) or remote/blob URL into real Base64
    try {
      const res = await fetch(trimmed, { credentials: 'same-origin' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      if (!blob || blob.size === 0) throw new Error('Image vide');
      const rawDataUrl = await blobToDataUrl(blob);
      if (/^data:image\/svg\+xml/i.test(rawDataUrl) || (blob.type && blob.type.includes('svg'))) {
        dataUrl = await rasterizeImageToPngDataUrl(rawDataUrl);
      } else {
        dataUrl = rawDataUrl;
      }
    } catch {
      // Fallback via HTMLImageElement + Canvas
      dataUrl = await rasterizeImageToPngDataUrl(trimmed);
    }
  } else if (/^[A-Za-z0-9+/=\r\n]+$/.test(trimmed) && trimmed.length > 64) {
    // Already raw base64 bytes
    return { mimeType: 'image/png', data: trimmed.replace(/\s+/g, '') };
  } else {
    throw new Error("Format d'image source non reconnu pour l'analyse IA. Essayez d'importer l'image directement.");
  }

  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) {
    throw new Error("Conversion Base64 de l'image échouée.");
  }
  const headerPart = dataUrl.slice(0, commaIdx);
  const base64Data = dataUrl.slice(commaIdx + 1).replace(/\s+/g, '');
  const mimeMatch = headerPart.match(/^data:([^;]+);base64/i);
  let mimeType = mimeMatch ? mimeMatch[1].toLowerCase() : 'image/png';
  if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(mimeType)) {
    // Re-encode unknown/unsupported MIME types (e.g. octet-stream, bmp, avif) into clean PNG
    const pngUrl = await rasterizeImageToPngDataUrl(dataUrl);
    const pComma = pngUrl.indexOf(',');
    return { mimeType: 'image/png', data: pngUrl.slice(pComma + 1) };
  }
  if (mimeType === 'image/jpg') mimeType = 'image/jpeg';
  if (!base64Data) return null;
  return { mimeType, data: base64Data };
}

function extractGeminiText(data) {
  const candidate = data?.candidates?.[0];
  const parts = candidate?.content?.parts || [];
  const nonThought = parts.filter((p) => !p.thought);
  return (nonThought.length > 0 ? nonThought : parts).map((p) => p.text || '').join('');
}

/**
 * Appel unifié Gemini Vision : priorise le proxy serveur sécurisé (/api/gemini/generate)
 * pour fonctionner même sans clé API locale, puis bascule en direct si clé locale fournie.
 */
async function callGeminiFigureVision({
  systemPrompt,
  userPrompt,
  imageSrc = '',
  apiKey = '',
  responseMimeType = '',
  maxOutputTokens = 32768,
  temperature = 0.1
}) {
  const cleanKey = (apiKey || (typeof localStorage !== 'undefined' ? (localStorage.getItem('geminiApiKey') || localStorage.getItem('gemini_api_key') || '') : '')).trim();
  const inlineImg = await resolveInlineImageParts(imageSrc);

  const userParts = [{ text: userPrompt }];
  if (inlineImg) {
    userParts.push({ inlineData: inlineImg });
  }

  const genConfig = {
    temperature,
    maxOutputTokens,
    ...(responseMimeType ? { responseMimeType } : {}),
    ...(inlineImg ? { mediaResolution: 'MEDIA_RESOLUTION_HIGH' } : {})
  };

  let lastError = null;

  // 1) Proxy serveur sécurisé (cascade officielle 2.5 Flash / 2.5 Pro + clé serveur)
  try {
    const proxyRes = await fetch('/api/gemini/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'gemini-2.5-flash',
        apiKey: cleanKey || undefined,
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: userParts }],
        generationConfig: genConfig
      })
    });
    if (proxyRes.ok) {
      const proxyData = await proxyRes.json();
      const txt = extractGeminiText(proxyData?.data);
      if (txt) return txt;
    } else {
      const errBody = await proxyRes.json().catch(() => ({}));
      lastError = new Error(errBody?.error || `Erreur serveur IA (${proxyRes.status})`);
    }
  } catch (err) {
    lastError = err;
  }

  // 2) Fallback REST direct uniquement si clé locale fournie
  if (cleanKey) {
    for (const model of ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.5-flash-lite']) {
      try {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(cleanKey)}`;
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: 'user', parts: userParts }],
            generationConfig: genConfig
          })
        });
        if (res.ok) {
          const data = await res.json();
          const txt = extractGeminiText(data);
          if (txt) return txt;
        } else {
          const errData = await res.json().catch(() => ({}));
          lastError = new Error(errData?.error?.message || `HTTP ${res.status}`);
        }
      } catch (err) {
        lastError = err;
      }
    }
  }

  throw lastError || new Error("Impossible de joindre le moteur IA Gemini. Vérifiez la configuration dans Paramètres.");
}

/**
 * Rend immédiatement une spécification mathématique JSON via mathGraphPlotter.js en SVG + PNG 300+ DPI.
 */
export async function renderGraphSpecToFigure(rawSpec, options = {}) {
  const normalized = normalizeGraphSpec(rawSpec);
  if (!normalized) {
    throw new Error('Spécification de courbe vide ou invalide.');
  }
  const svg = buildMathGraphSvg(normalized, {
    maxWidth: options.maxWidth || 720,
    maxHeight: options.maxHeight || 500
  });
  if (!svg) throw new Error('Échec du tracé mathématique SVG.');
  const pngDataUrl = await svgToPngDataUrl(svg, options.scale || 2.5);
  return { spec: normalized, svg, pngDataUrl };
}

/**
 * MOTEUR 1 (PRÉCISION ABSOLUE) : Analyse une figure (ou consigne texte) en spécification mathématique JSON
 * puis la trace de manière 100% déterministe avec mathGraphPlotter.js (courbes, asymptotes, tangentes, zones hachurées).
 */
export async function extractMathGraphSpecWithAI(imageSrc, options = {}) {
  const {
    apiKey = '',
    customInstructions = '',
    caption = '',
    onStatusUpdate = () => { }
  } = options;

  onStatusUpdate('Analyse mathématique précise du repère, des courbes et des zones hachurées...');

  const systemPrompt = `Tu es un Mathématicien Agrégé expert en analyse réelle et en tracé de courbes (programme marocain Lycée / Baccalauréat).
À partir de l'image fournie (ou de la description textuelle), extrais les paramètres mathématiques EXACTS permettant de tracer la figure avec une précision au pixel près via un traceur analytique.

SYNTAXE AUTORISÉE POUR LES EXPRESSIONS ("expr", "upperExpr", "lowerExpr") :
- Variable unique : x
- Constantes : e, pi
- Fonctions : ln(x), exp(x), sqrt(x), abs(x), sin(x), cos(x), tan(x), pow(a,b)
- Opérateurs : +, -, *, /, ^ (ex: "1 - ln(x)", "x^3", "x - 1 + exp(-x)", "(2*x + 1)/(x - 1)")
- N'utilise JAMAIS de LaTeX dans "expr" ! (Écris "1 - ln(x)", PAS "$1 - \\ln(x)$").

RÈGLES DE FIDÉLITÉ :
1. Identifie les bornes exactes [xMin, xMax] et [yMin, yMax] visibles sur le repère.
2. Retrouve l'expression analytique exacte de chaque courbe visible (ex: si la courbe verte passe par (1,1) et (e,0) avec asymptote x=0+, c'est "1 - ln(x)" ; si la courbe orange passe par (0,0) et (1,1) et monte vite vers (1.5, 3.375), c'est "x^3"). Vérifie chaque point clé !
3. Détecte toutes les asymptotes (verticales, horizontales, obliques), les tangentes, les points remarquables avec projections ("project": true), les graduations symboliques spéciales ("customTicks": ex. { "axis": "x", "value": 2.71828, "label": "e" }), et les domaines hachurés/colorés d'intégrales ("shadedRegions").
4. Si le repère d'origine n'affiche pas de flèches bleues i/j sur les axes, mets "showUnitVectors": false.
5. Reprends fidèlement les couleurs des courbes de l'image (ex: vert "#15803d", orange/brun "#c2410c", bleu "#1d4ed8", rouge "#dc2626").

RETOURNE UNIQUEMENT UN OBJET JSON VALIDE DE CETTE FORME :
{
  "xMin": -1,
  "xMax": 4.5,
  "yMin": -1.5,
  "yMax": 4,
  "orthonormal": true,
  "showGrid": true,
  "showUnitVectors": false,
  "curves": [
    { "expr": "1 - ln(x)", "label": "(Cg)", "color": "#15803d", "domain": [0.05, 4.4], "strokeWidth": 2.4, "dashed": false }
  ],
  "asymptotes": [],
  "tangents": [],
  "points": [
    { "x": 1, "y": 1, "label": "", "project": true, "color": "#0f172a" }
  ],
  "shadedRegions": [
    { "upperExpr": "x^3", "lowerExpr": "0", "xStart": 0, "xEnd": 1, "color": "#ea580c", "hatch": true, "opacity": 0.7 }
  ],
  "customTicks": [
    { "axis": "x", "value": 2.71828, "label": "e", "color": "#0f172a" }
  ]
}`;

  const userPrompt = imageSrc
    ? `Analyse cette figure mathématique${caption ? ` (Légende : "${caption}")` : ''}.${customInstructions ? `\nConsignes de l'enseignant : ${customInstructions}` : ''}\nExtrais le JSON analytique exact pour la retracer avec une précision absolue.`
    : `Construis le JSON analytique exact de cette figure demandée par l'enseignant${caption ? ` (${caption})` : ''} :\n${customInstructions || 'Courbe de f(x) = x - 1 - ln(x)/x sur ]0, 5]'}`;

  const rawText = await callGeminiFigureVision({
    systemPrompt,
    userPrompt,
    imageSrc,
    apiKey,
    responseMimeType: 'application/json',
    maxOutputTokens: 32768,
    temperature: 0.1
  });

  onStatusUpdate('Tracé mathématique déterministe haute précision (SVG + PNG 300 DPI)...');
  const parsedRes = parseAiJsonResponse(rawText);
  const specObj = parsedRes?.parsed !== undefined ? parsedRes.parsed : parsedRes;
  const normalized = normalizeGraphSpec(specObj);
  if (!normalized) {
    throw new Error("L'IA n'a pas pu extraire de repère ou de courbes analytiques. Essayez le mode « Vectoriel libre (SVG) » pour les figures géométriques.");
  }

  return renderGraphSpecToFigure(normalized);
}

/**
 * MOTEUR 2 (VECTORIEL LIBRE SVG) : Reconstruit toute figure (géométrie plane/3D, arbres de probabilités,
 * cercles trigonométriques, schémas complexes) en SVG pur haute netteté via Gemini Vision.
 */
export async function regenerateMathFigureWithAI(imageBase64OrDataUrl, options = {}) {
  const {
    apiKey = '',
    customInstructions = '',
    caption = '',
    onStatusUpdate = () => { }
  } = options;

  onStatusUpdate('Analyse géométrique et vectorielle haute définition par IA...');

  const systemPrompt = `Tu es un Expert Pédagogique et Illustrateur Scientifique de référence en Mathématiques pour le lycée marocain (TC, 1BAC, 2BAC).
Ta mission est de RECONSTRUIRE INTÉGRALEMENT la figure fournie (ou demandée) en code SVG vectoriel d'une propreté éditoriale irréprochable (qualité manuel officiel / TikZ).

RÈGLES STRICTES :
1. FIDÉLITÉ ABSOLUE : Respecte exactement les proportions, angles, longueurs, graduations, noms de points/courbes (ex: (Cg), (Ch), (Cf), Δ, O, A, B...), zones hachurées (utilise <pattern> diagonal propre), pointillés (stroke-dasharray="5,4") et couleurs originales.
2. AUCUNE LÉGENDE TEXTUELLE EN BAS (sauf si explicitement demandée) : Ne réécris pas "Figure 1 — ..." à l'intérieur du SVG afin que l'image s'intègre proprement dans le document.
3. LISIBILITÉ TYPOGRAPHIQUE : Utilise font-family="'STIX Two Text', 'Times New Roman', serif" pour les symboles mathématiques (italique pour x, y, e, f, g) avec un halo blanc (paint-order="stroke" stroke="#ffffff" stroke-width="3") pour qu'aucun texte ne soit coupé par un trait.
4. DIMENSIONS & FOND : viewBox="0 0 800 600" (ou adapté au ratio réel), fond <rect width="100%" height="100%" fill="#ffffff"/>.

FORMAT DE SORTIE EXCLUSIF :
Retourne UNIQUEMENT le code SVG complet débutant par <svg ...> et se terminant par </svg>, sans aucun texte autour.`;

  const userPrompt = imageBase64OrDataUrl
    ? `Reconstruis cette figure mathématique${caption ? ` (Légende : "${caption}")` : ''} en SVG vectoriel pur qualité TikZ.${customInstructions ? `\nConsignes de l'enseignant : ${customInstructions}` : ''}`
    : `Crée en SVG vectoriel pur qualité TikZ la figure mathématique suivante${caption ? ` (${caption})` : ''} :\n${customInstructions}`;

  onStatusUpdate('Génération du tracé vectoriel SVG (Gemini 2.5)...');

  const generatedText = await callGeminiFigureVision({
    systemPrompt,
    userPrompt,
    imageSrc: imageBase64OrDataUrl,
    apiKey,
    maxOutputTokens: 32768,
    temperature: 0.1
  });

  const cleanSvg = extractCleanSvg(generatedText);
  if (!cleanSvg) {
    throw new Error("Le modèle IA n'a pas renvoyé de code SVG valide. Veuillez réessayer.");
  }

  onStatusUpdate('Rendu haute définition (PNG 300+ DPI)...');
  const pngDataUrl = await svgToPngDataUrl(cleanSvg, 2.5);
  return { svg: cleanSvg, pngDataUrl };
}
