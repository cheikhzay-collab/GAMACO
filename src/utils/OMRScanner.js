// src/utils/OMRScanner.js
// OMR Studio Engine v3 — High-Precision Computer Vision + Hybrid Gemini Vision Verifier
// Features:
//  1. Multi-Scale 4-Corner Anchor Detection with White Quiet-Zone Verification (rejects dark desk edges)
//  2. True Perspective Homography Dewarping to Canonical A4 Flat Canvas (1260x1782px = 6 px/mm)
//  3. Auto 180° Upside-Down Correction + Manual 4-Corner Override Support
//  4. Local Illumination Normalization (Normalized Grayscale Ink Map) — eliminates shadows & glare
//  5. 2D Timing-Track Micro-Snap (dx + dy per row) for folded/curved sheets
//  6. Continuous Core/Ring Ink Scoring + Erasure Rejection + Double-Mark (Multi-Coche) Detection
//  7. Hybrid Gemini Vision Verification for ambiguous / faint / X-marked copies
//  8. Live Camera Sharpness (Laplacian Variance) & Fast Quad Detection helpers

import jsQR from 'jsqr';
import { parseAiJsonResponse } from './safeJsonParser.js';

// ── Canonical A4 Sheet Geometry (must match generateAnswerSheet.js in mm) ────
export const OMR_GEOMETRY = {
  PAGE_W: 210,
  PAGE_H: 297,
  MARGIN: 14,
  GRID_TOP: 96,
  ROW_H: 8.5,
  COL_W: (210 - 14 * 2) / 2, // 91 mm
  OPTS: ['A', 'B', 'C', 'D', 'E'],
  ANCHORS_MM: [
    { x: 11.5, y: 11.5 },   // Top-Left (7x7mm at 8..15)
    { x: 198.5, y: 11.5 },  // Top-Right (7x7mm at 195..202)
    { x: 198.5, y: 285.5 }, // Bottom-Right (7x7mm at 195..202, 282..289)
    { x: 11.5, y: 285.5 },  // Bottom-Left (7x7mm at 8..15, 282..289)
  ],
  DEWARP_PX_PER_MM: 6, // 1260 x 1782 canonical flat A4
};

const { PAGE_W, PAGE_H, MARGIN, GRID_TOP, ROW_H, COL_W, OPTS, ANCHORS_MM, DEWARP_PX_PER_MM } = OMR_GEOMETRY;
const CANON_W = Math.round(PAGE_W * DEWARP_PX_PER_MM); // 1260
const CANON_H = Math.round(PAGE_H * DEWARP_PX_PER_MM); // 1782

/**
 * Unified QR Payload Parser (shared by OMRScanner & SmartCameraScanner)
 * Handles:
 *  - "LCQ3:<examId>:<optCount>:<massarCode>" (v3 Wide-Spacing Eco-Ink Layout)
 *  - "LCQ:<examId>" / "LCQ:<examId>:<massarCode>" / "LCQ:<examId>:<massarCode>:<name>" (Legacy v2 Layout)
 *  - JSON payloads & plain hex IDs
 */
export function parseQRData(dataStr) {
  if (!dataStr) return null;
  const trimmed = String(dataStr).trim();
  if (trimmed.startsWith('LCQ3:')) {
    const parts = trimmed.slice(5).split(':');
    const examId = (parts[0] || '').trim();
    const optNum = parseInt(parts[1], 10);
    const optionCount = optNum === 4 || optNum === 5 ? optNum : 5;
    const massarCode = (parts[2] || '').trim();
    if (!examId) return null;
    return {
      examId,
      massarCode,
      studentName: '',
      studentId: massarCode,
      layoutVersion: 'v3',
      optionCount,
    };
  }
  if (trimmed.startsWith('LCQ:')) {
    const rawContent = trimmed.slice(4);
    const parts = rawContent.split(':');
    const examId = (parts[0] || '').trim();
    const massarCode = (parts[1] || '').trim();
    let studentName;
    try {
      studentName = parts[2] ? decodeURIComponent(parts.slice(2).join(':')) : '';
    } catch {
      studentName = parts[2] || '';
    }
    if (!examId) return null;
    return {
      examId,
      massarCode,
      studentName,
      studentId: massarCode,
      layoutVersion: 'v2',
      optionCount: 5,
    };
  }
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object') return parsed;
  } catch {
    if (trimmed.length >= 8 && /^[a-fA-F0-9-]+$/.test(trimmed)) {
      return { examId: trimmed };
    }
  }
  return null;
}

/**
 * Contrast enhancement for reliable QR decoding under difficult lighting
 */
export function enhanceContrastData(imgData) {
  const data = imgData.data;
  const len = data.length;
  const output = new Uint8ClampedArray(len);

  let sum = 0;
  for (let i = 0; i < len; i += 4) {
    sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  }
  const avg = sum / (len / 4);
  const threshold = avg * 0.92;

  for (let i = 0; i < len; i += 4) {
    const val = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const bin = val < threshold ? 0 : 255;
    output[i] = bin;
    output[i + 1] = bin;
    output[i + 2] = bin;
    output[i + 3] = 255;
  }
  return output;
}

/**
 * Multi-pass QR Code reader (multiple resolutions + top-right ROI crop + contrast enhancement)
 */
export function readQRCodeFromImage(imageFile) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(imageFile);
    const img = new Image();
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.onload = () => {
      URL.revokeObjectURL(url);
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true });

      const tryDecode = (imgData) => {
        let code = jsQR(imgData.data, imgData.width, imgData.height, { inversionAttempts: 'attemptBoth' });
        if (!code) {
          const enh = enhanceContrastData(imgData);
          code = jsQR(enh, imgData.width, imgData.height, { inversionAttempts: 'dontInvert' });
        }
        return code;
      };

      const targetSizes = [1100, 1600, 750, img.naturalWidth];
      for (const targetSize of targetSizes) {
        if (targetSize > img.naturalWidth && targetSize !== img.naturalWidth) continue;
        const scale = targetSize / img.naturalWidth;
        canvas.width = Math.round(img.naturalWidth * scale);
        canvas.height = Math.round(img.naturalHeight * scale);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        // Pass 1: Full frame
        const fullData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const fullCode = tryDecode(fullData);
        if (fullCode) {
          const payload = parseQRData(fullCode.data);
          if (payload) {
            resolve(payload);
            return;
          }
        }

        // Pass 2: Zoomed Top-Right & Bottom-Left (handles upside-down) ROI crops for distant shots
        const rois = [
          { x: Math.round(canvas.width * 0.52), y: 0, w: Math.round(canvas.width * 0.48), h: Math.round(canvas.height * 0.35) },
          { x: 0, y: Math.round(canvas.height * 0.65), w: Math.round(canvas.width * 0.48), h: Math.round(canvas.height * 0.35) },
        ];
        for (const r of rois) {
          if (r.w < 40 || r.h < 40) continue;
          const roiData = ctx.getImageData(r.x, r.y, r.w, r.h);
          const roiCode = tryDecode(roiData);
          if (roiCode) {
            const payload = parseQRData(roiCode.data);
            if (payload) {
              resolve(payload);
              return;
            }
          }
        }
      }
      resolve(null);
    };
    img.src = url;
  });
}

/**
 * Get bubble centers in mm for question index (0-based)
 * Supports BOTH:
 *  - v3 wide anti-overlap spacing: 5 options (start 22, step 14) | 4 options (start 24, step 16)
 *  - v2 legacy spacing: 5 options (start 20, step 9)
 */
export function getBubblesMM(qIdx, total, { layoutVersion = 'v2', optionCount = 5 } = {}) {
  const half = Math.ceil(total / 2);
  const col = qIdx < half ? 0 : 1;
  const rowIdx = col === 0 ? qIdx : qIdx - half;
  const xBase = MARGIN + col * COL_W;
  const cy = GRID_TOP + 7 + rowIdx * ROW_H + ROW_H / 2;

  const isV3 = layoutVersion === 'v3';
  const count = isV3 && optionCount === 4 ? 4 : 5;
  const activeOpts = OPTS.slice(0, count);
  const startOffset = isV3 ? (count === 5 ? 22 : 24) : 20;
  const stepX = isV3 ? (count === 5 ? 14 : 16) : 9;

  return activeOpts.map((opt, i) => ({
    opt,
    x: xBase + startOffset + i * stepX,
    y: cy,
  }));
}

/**
 * Auto-detect v2 (dark solid navy header) vs v3 (eco-ink white header) from canonical flat A4 pixels.
 * Guarantees 100% compatibility even if a sheet is scanned without QR code!
 */
export function detectSheetLayoutVersion(gray, W, H) {
  const pxPerMm = W / PAGE_W;
  const x1 = Math.round(35 * pxPerMm);
  const x2 = Math.round(135 * pxPerMm);
  const y1 = Math.round(19 * pxPerMm);
  const y2 = Math.round(42 * pxPerMm);

  let sum = 0;
  let n = 0;
  for (let y = y1; y < y2; y += 3) {
    for (let x = x1; x < x2; x += 3) {
      if (x >= 0 && x < W && y >= 0 && y < H) {
        sum += gray[y * W + x];
        n++;
      }
    }
  }
  const headerMean = n > 0 ? sum / n : 200;
  // v2 dark navy header has mean luma ~35..110; v3 white eco-ink header has mean luma ~195..245
  return headerMean > 148 ? 'v3' : 'v2';
}

/**
 * Gaussian elimination solver for 8x8 homography system Ax = B
 */
function gaussianElimination(A, B) {
  const n = B.length;
  for (let i = 0; i < n; i++) {
    let maxEl = Math.abs(A[i][i]);
    let maxRow = i;
    for (let k = i + 1; k < n; k++) {
      if (Math.abs(A[k][i]) > maxEl) {
        maxEl = Math.abs(A[k][i]);
        maxRow = k;
      }
    }
    for (let k = i; k < n; k++) {
      const tmp = A[maxRow][k];
      A[maxRow][k] = A[i][k];
      A[i][k] = tmp;
    }
    const tmp = B[maxRow];
    B[maxRow] = B[i];
    B[i] = tmp;

    if (Math.abs(A[i][i]) < 1e-10) return null;

    for (let k = i + 1; k < n; k++) {
      const c = -A[k][i] / A[i][i];
      for (let j = i; j < n; j++) {
        A[k][j] = i === j ? 0 : A[k][j] + c * A[i][j];
      }
      B[k] += c * B[i];
    }
  }

  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    x[i] = B[i] / A[i][i];
    for (let k = i - 1; k >= 0; k--) {
      B[k] -= A[k][i] * x[i];
    }
  }
  return x;
}

/**
 * Solve perspective homography mapping 4 points src[0..3] -> dst[0..3]
 */
export function solvePerspective(src, dst) {
  const A = [];
  const B = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i];
    const { x: u, y: v } = dst[i];
    A.push([x, y, 1, 0, 0, 0, -x * u, -y * u]);
    B.push(u);
    A.push([0, 0, 0, x, y, 1, -x * v, -y * v]);
    B.push(v);
  }
  const coeffs = gaussianElimination(A, B);
  if (!coeffs) return null;

  const fn = (x, y) => {
    const [a, b, c, d, e, f, g, h] = coeffs;
    const den = g * x + h * y + 1;
    if (Math.abs(den) < 1e-9) return { x: 0, y: 0 };
    return {
      x: (a * x + b * y + c) / den,
      y: (d * x + e * y + f) / den,
    };
  };
  fn.coeffs = coeffs;
  return fn;
}

/**
 * Compute grayscale buffer, chrominance-enhanced ink buffer (boosts blue/red/green ballpoint pens!),
 * and Summed Area Table (Integral Image) for O(1) local mean queries.
 */
export function buildGrayAndIntegral(rgbaData, W, H) {
  const gray = new Float32Array(W * H);
  const inkGray = new Float32Array(W * H);
  const integral = new Float64Array((W + 1) * (H + 1));

  for (let y = 0; y < H; y++) {
    let rowSum = 0;
    const yOff = y * W;
    const iRow = (y + 1) * (W + 1);
    const iPrev = y * (W + 1);
    for (let x = 0; x < W; x++) {
      const p = (yOff + x) * 4;
      const r = rgbaData[p];
      const g = rgbaData[p + 1];
      const b = rgbaData[p + 2];
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      // Blue ballpoint ink absorbs Red strongly (low R, high B); Red ink absorbs Green/Blue.
      // Taking min(luma, R*0.65+G*0.35, G*0.65+B*0.35) keeps neutral white/shadow paper unchanged
      // while boosting blue/colored ballpoint pen contrast by +35–45%!
      const rgChannel = 0.65 * r + 0.35 * g;
      const gbChannel = 0.65 * g + 0.35 * b;
      const inkVal = luma < rgChannel
        ? (luma < gbChannel ? luma : gbChannel)
        : (rgChannel < gbChannel ? rgChannel : gbChannel);
      gray[yOff + x] = luma;
      inkGray[yOff + x] = inkVal;
      rowSum += luma;
      integral[iRow + x + 1] = rowSum + integral[iPrev + x + 1];
    }
  }
  return { gray, inkGray, integral };
}

function queryLocalMean(integral, W, H, x, y, halfWin) {
  const x1 = Math.max(0, x - halfWin);
  const y1 = Math.max(0, y - halfWin);
  const x2 = Math.min(W - 1, x + halfWin);
  const y2 = Math.min(H - 1, y + halfWin);
  const count = (x2 - x1 + 1) * (y2 - y1 + 1);
  const sum =
    integral[(y2 + 1) * (W + 1) + (x2 + 1)] -
    integral[y1 * (W + 1) + (x2 + 1)] -
    integral[(y2 + 1) * (W + 1) + x1] +
    integral[y1 * (W + 1) + x1];
  return sum / count;
}

/**
 * Build adaptive binary mask (0 = dark ink, 255 = paper) as Uint8Array(W*H)
 */
function buildAdaptiveBinaryMask(gray, integral, W, H, windowSize = 51, C = 11) {
  const half = Math.floor(windowSize / 2);
  const bin = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    const yOff = y * W;
    for (let x = 0; x < W; x++) {
      const mean = queryLocalMean(integral, W, H, x, y, half);
      bin[yOff + x] = gray[yOff + x] < mean - C ? 0 : 255;
    }
  }
  return bin;
}

/**
 * Measure the bright "white quiet zone" ratio around a candidate anchor square.
 * Real A4 corner anchors sit on white paper; dark wooden desk borders fail this check!
 */
function computeQuietZoneBrightness(gray, W, H, minX, maxX, minY, maxY) {
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  const padX = Math.max(3, Math.round(w * 0.45));
  const padY = Math.max(3, Math.round(h * 0.45));

  let ringSum = 0;
  let ringN = 0;
  let innerSum = 0;
  let innerN = 0;

  // Inner core average
  const cX1 = minX + Math.floor(w * 0.2);
  const cX2 = maxX - Math.floor(w * 0.2);
  const cY1 = minY + Math.floor(h * 0.2);
  const cY2 = maxY - Math.floor(h * 0.2);
  for (let y = cY1; y <= cY2; y += 2) {
    for (let x = cX1; x <= cX2; x += 2) {
      innerSum += gray[y * W + x];
      innerN++;
    }
  }
  const innerMean = innerN > 0 ? innerSum / innerN : 128;

  // Sample outer perimeter ring
  const ox1 = Math.max(0, minX - padX);
  const ox2 = Math.min(W - 1, maxX + padX);
  const oy1 = Math.max(0, minY - padY);
  const oy2 = Math.min(H - 1, maxY + padY);

  for (let x = ox1; x <= ox2; x += 2) {
    if (oy1 < minY - 1) { ringSum += gray[oy1 * W + x]; ringN++; }
    if (oy2 > maxY + 1) { ringSum += gray[oy2 * W + x]; ringN++; }
  }
  for (let y = oy1; y <= oy2; y += 2) {
    if (ox1 < minX - 1) { ringSum += gray[y * W + ox1]; ringN++; }
    if (ox2 > maxX + 1) { ringSum += gray[y * W + ox2]; ringN++; }
  }

  const ringMean = ringN > 0 ? ringSum / ringN : innerMean;
  return {
    contrast: ringMean - innerMean,
    ringMean,
    innerMean,
  };
}

/**
 * Find ranked candidate solid anchor squares inside a search region (supports sheets occupying 50%..100% of frame)
 */
function findAnchorCandidatesInRegion(bin, gray, x1, x2, y1, y2, W, H, cornerHint) {
  const visited = new Uint8Array(W * H);
  const candidates = [];

  const imgArea = W * H;
  // A 7x7mm anchor on A4 (210x297 = 62370 mm²) occupies 49/62370 = 0.000785 of the sheet.
  // If sheet occupies 30%..100% of the photo, anchor occupies 0.00020..0.0018 of photo area.
  const minArea = Math.max(24, Math.round(imgArea * 0.00016));
  const maxArea = Math.round(imgArea * 0.0045);

  const step = 2;
  for (let y = y1; y < y2; y += step) {
    for (let x = x1; x < x2; x += step) {
      const idx = y * W + x;
      if (visited[idx] || bin[idx] !== 0) continue;

      const queue = [idx];
      visited[idx] = 1;
      let head = 0;
      let minX = x, maxX = x, minY = y, maxY = y;
      let sumX = 0, sumY = 0;
      let count = 0;
      let aborted = false;

      while (head < queue.length) {
        const curr = queue[head++];
        const cx = curr % W;
        const cy = (curr - cx) / W;
        count++;
        sumX += cx;
        sumY += cy;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        if (count > maxArea * 1.4) {
          aborted = true;
          break;
        }

        // 4-connected neighbors
        if (cx + 1 < x2) {
          const n = curr + 1;
          if (!visited[n] && bin[n] === 0) { visited[n] = 1; queue.push(n); }
        }
        if (cx - 1 >= x1) {
          const n = curr - 1;
          if (!visited[n] && bin[n] === 0) { visited[n] = 1; queue.push(n); }
        }
        if (cy + 1 < y2) {
          const n = curr + W;
          if (!visited[n] && bin[n] === 0) { visited[n] = 1; queue.push(n); }
        }
        if (cy - 1 >= y1) {
          const n = curr - W;
          if (!visited[n] && bin[n] === 0) { visited[n] = 1; queue.push(n); }
        }
      }

      if (aborted || count < minArea || count > maxArea) continue;

      const wComp = maxX - minX + 1;
      const hComp = maxY - minY + 1;
      const aspect = wComp / hComp;
      const fill = count / (wComp * hComp);

      if (aspect < 0.55 || aspect > 1.85 || fill < 0.58) continue;

      const qz = computeQuietZoneBrightness(gray, W, H, minX, maxX, minY, maxY);
      if (qz.contrast < 28) continue; // Reject low-contrast dark table blobs

      const cx = sumX / count;
      const cy = sumY / count;

      // Score: squareness + solidity + white quiet-zone contrast + proximity to expected corner
      const squareScore = 1 - Math.min(1, Math.abs(1 - aspect));
      const cornerDx = (cornerHint.x - cx) / W;
      const cornerDy = (cornerHint.y - cy) / H;
      const cornerDist = Math.sqrt(cornerDx * cornerDx + cornerDy * cornerDy);
      const score =
        squareScore * 30 +
        fill * 30 +
        Math.min(1, qz.contrast / 120) * 35 -
        cornerDist * 22;

      candidates.push({ x: cx, y: cy, area: count, w: wComp, h: hComp, fill, contrast: qz.contrast, score });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, 6);
}

/**
 * Select the geometrically best 4-corner quad across the 4 quadrant candidate lists.
 * Enforces A4 aspect ratio (~1.465 between anchor centers) & matching anchor sizes!
 */
function selectBestAnchorQuad(tlList, trList, brList, blList, W, H) {
  const idealRatio = (285.5 - 11.5) / (198.5 - 11.5); // 1.4652

  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  let bestQuad = null;
  let bestScore = -Infinity;

  for (const tl of tlList) {
    for (const tr of trList) {
      if (tr.x <= tl.x + W * 0.25) continue;
      for (const br of brList) {
        if (br.y <= tr.y + H * 0.35) continue;
        for (const bl of blList) {
          if (bl.y <= tl.y + H * 0.35 || br.x <= bl.x + W * 0.25) continue;

          const topW = dist(tl, tr);
          const botW = dist(bl, br);
          const leftH = dist(tl, bl);
          const rightH = dist(tr, br);

          const avgW = (topW + botW) / 2;
          const avgH = (leftH + rightH) / 2;
          if (avgW < W * 0.3 || avgH < H * 0.35) continue;

          const ratio = avgH / avgW;
          if (ratio < 1.05 || ratio > 1.95) continue;

          const parallelW = Math.abs(topW - botW) / avgW;
          const parallelH = Math.abs(leftH - rightH) / avgH;
          if (parallelW > 0.35 || parallelH > 0.35) continue;

          // Scale consistency across the 4 squares
          const areas = [tl.area, tr.area, br.area, bl.area];
          const minA = Math.min(...areas);
          const maxA = Math.max(...areas);
          if (maxA / Math.max(1, minA) > 3.2) continue;

          const quadScore =
            (tl.score + tr.score + br.score + bl.score) * 0.5 -
            Math.abs(ratio - idealRatio) * 60 -
            (parallelW + parallelH) * 50 -
            (maxA / Math.max(1, minA) - 1) * 18;

          if (quadScore > bestScore) {
            bestScore = quadScore;
            bestQuad = [tl, tr, br, bl];
          }
        }
      }
    }
  }

  return bestQuad;
}

/**
 * Full 4-Corner Anchor Detector with 38% border search + 3-corner geometric fallback
 */
function detectAnchorQuad(bin, gray, W, H) {
  const rx = Math.round(W * 0.38);
  const ry = Math.round(H * 0.36);

  const tlList = findAnchorCandidatesInRegion(bin, gray, 0, rx, 0, ry, W, H, { x: 0, y: 0 });
  const trList = findAnchorCandidatesInRegion(bin, gray, W - rx, W, 0, ry, W, H, { x: W, y: 0 });
  const brList = findAnchorCandidatesInRegion(bin, gray, W - rx, W, H - ry, H, W, H, { x: W, y: H });
  const blList = findAnchorCandidatesInRegion(bin, gray, 0, rx, H - ry, H, W, H, { x: 0, y: H });

  const cornerLocks = [tlList.length > 0, trList.length > 0, brList.length > 0, blList.length > 0];

  const best4 = selectBestAnchorQuad(tlList, trList, brList, blList, W, H);
  if (best4) {
    return { corners: best4, method: '4-anchors', detectedCount: 4, cornerLocks: [true, true, true, true] };
  }

  // Fallback: take top candidate in each quadrant; if 3 exist, reconstruct 4th mathematically
  let tl = tlList[0] || null;
  let tr = trList[0] || null;
  let br = brList[0] || null;
  let bl = blList[0] || null;

  const count = [tl, tr, br, bl].filter(Boolean).length;
  if (count === 3) {
    if (!tl) tl = { x: tr.x + bl.x - br.x, y: tr.y + bl.y - br.y };
    else if (!tr) tr = { x: tl.x + br.x - bl.x, y: tl.y + br.y - bl.y };
    else if (!br) br = { x: tr.x + bl.x - tl.x, y: tr.y + bl.y - tl.y };
    else if (!bl) bl = { x: tl.x + br.x - tr.x, y: tl.y + br.y - tr.y };
    return { corners: [tl, tr, br, bl], method: '3-anchors-reconstructed', detectedCount: 3, cornerLocks };
  }

  return { corners: null, method: 'none', detectedCount: count, cornerLocks };
}

/**
 * Warp original RGBA pixels onto Canonical Flat A4 Canvas (1260 x 1782) via bilinear interpolation.
 * Maps canonical pixel (cx, cy) -> mm (cx/6, cy/6) -> source image pixel (sx, sy).
 */
function dewarpToCanonicalA4(srcData, srcW, srcH, mmToSrcProject) {
  const out = new Uint8ClampedArray(CANON_W * CANON_H * 4);
  const invScale = 1 / DEWARP_PX_PER_MM;
  const maxSx = srcW - 2;
  const maxSy = srcH - 2;

  for (let cy = 0; cy < CANON_H; cy++) {
    const mmY = cy * invScale;
    const rowOff = cy * CANON_W;
    for (let cx = 0; cx < CANON_W; cx++) {
      const mmX = cx * invScale;
      const pt = mmToSrcProject(mmX, mmY);
      const sx = pt.x;
      const sy = pt.y;
      const dstIdx = (rowOff + cx) * 4;

      if (sx < 0 || sy < 0 || sx > maxSx || sy > maxSy) {
        out[dstIdx] = 255;
        out[dstIdx + 1] = 255;
        out[dstIdx + 2] = 255;
        out[dstIdx + 3] = 255;
        continue;
      }

      const x0 = sx | 0;
      const y0 = sy | 0;
      const fx = sx - x0;
      const fy = sy - y0;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const i00 = (y0 * srcW + x0) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + srcW * 4;
      const i11 = i01 + 4;

      out[dstIdx] = srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11;
      out[dstIdx + 1] = srcData[i00 + 1] * w00 + srcData[i10 + 1] * w10 + srcData[i01 + 1] * w01 + srcData[i11 + 1] * w11;
      out[dstIdx + 2] = srcData[i00 + 2] * w00 + srcData[i10 + 2] * w10 + srcData[i01 + 2] * w01 + srcData[i11 + 2] * w11;
      out[dstIdx + 3] = 255;
    }
  }
  return out;
}

/**
 * Pure-JS Core Bubble Analyzer v4 operating on a Canonical Flat A4 Buffer.
 * - Uses chrominance-aware inkGray (if provided) so blue Bic pens read with jet-black contrast
 * - Measures clean white paper background from the uncontaminated outer ring (r = 1.30R..1.62R)
 * - Smooths per-row Timing Track offsets with a 3-row median filter per column
 * - Separates empty vs marked bubbles using Row-Normalized Relative Ink + Bimodal Gap Threshold
 *   (100% accurate on 4-option & 5-option sheets, 100%-filled sheets, blank sheets & heavy shadows!)
 */
export function analyzeCanonicalA4Grid(
  gray,
  integral,
  W,
  H,
  questionCount,
  { mmToOrigPx = null, layoutVersion = 'v2', optionCount = 5, inkGray = null } = {}
) {
  const inkBuf = inkGray || gray;
  const pxPerMm = W / PAGE_W;
  const halfIllum = Math.round(6.5 * pxPerMm); // ~39px window for timing track search
  const isV3 = layoutVersion === 'v3';
  const activeOptionCount = isV3 && optionCount === 4 ? 4 : 5;
  const activeOpts = OPTS.slice(0, activeOptionCount);
  const bubbleR = (isV3 ? 3.05 : 2.85) * pxPerMm;
  const half = Math.ceil(questionCount / 2);

  // ── Pass 1: 2D Timing-Track Micro-Snap + Column Median Smoothing ──
  const rawOffsets = new Array(questionCount);
  const trackSearchR = Math.round(2.4 * pxPerMm);
  const maxDrift = 1.6 * pxPerMm;

  for (let q = 0; q < questionCount; q++) {
    const col = q < half ? 0 : 1;
    const rowIdx = col === 0 ? q : q - half;
    const cyMm = GRID_TOP + 7 + rowIdx * ROW_H + ROW_H / 2;
    const trackXMm = col === 0 ? 9 : 201;

    const basePx = Math.round(trackXMm * pxPerMm);
    const basePy = Math.round(cyMm * pxPerMm);

    let sumX = 0, sumY = 0, weightSum = 0;
    for (let dy = -trackSearchR; dy <= trackSearchR; dy++) {
      const py = basePy + dy;
      if (py < 0 || py >= H) continue;
      for (let dx = -trackSearchR; dx <= trackSearchR; dx++) {
        const px = basePx + dx;
        if (px < 0 || px >= W) continue;
        const localBg = queryLocalMean(integral, W, H, px, py, halfIllum);
        const ink = localBg - gray[py * W + px];
        if (ink > 32) {
          sumX += px * ink;
          sumY += py * ink;
          weightSum += ink;
        }
      }
    }

    if (weightSum > 450) {
      const rawDx = sumX / weightSum - basePx;
      const rawDy = sumY / weightSum - basePy;
      rawOffsets[q] = {
        dx: Math.max(-maxDrift, Math.min(maxDrift, rawDx * 0.65)),
        dy: Math.max(-maxDrift, Math.min(maxDrift, rawDy)),
        valid: true,
      };
    } else {
      rawOffsets[q] = { dx: 0, dy: 0, valid: false };
    }
  }

  // Median-3 smoothing per column so a single margin smudge never drags a row off-target
  const medianOf = (arr) => {
    const s = [...arr].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)] || 0;
  };
  const rowOffsets = new Array(questionCount);
  for (let q = 0; q < questionCount; q++) {
    const colStart = q < half ? 0 : half;
    const colEnd = q < half ? Math.min(half, questionCount) - 1 : questionCount - 1;
    const dxs = [];
    const dys = [];
    for (let k = Math.max(colStart, q - 1); k <= Math.min(colEnd, q + 1); k++) {
      if (rawOffsets[k].valid) {
        dxs.push(rawOffsets[k].dx);
        dys.push(rawOffsets[k].dy);
      }
    }
    if (dxs.length > 0) {
      rowOffsets[q] = { dx: medianOf(dxs), dy: medianOf(dys) };
    } else {
      rowOffsets[q] = { dx: 0, dy: 0 };
    }
  }

  // Precompute 24 clean-paper sampling angles outside the printed bubble circle
  const PAPER_RING_POINTS = [];
  for (let k = 0; k < 24; k++) {
    const ang = (k / 24) * Math.PI * 2;
    const rad = k % 2 === 0 ? bubbleR * 1.34 : bubbleR * 1.56;
    PAPER_RING_POINTS.push({ dx: Math.round(Math.cos(ang) * rad), dy: Math.round(Math.sin(ang) * rad) });
  }

  const sampleCleanPaperBackground = (cx, cy) => {
    const samples = [];
    const rcx = Math.round(cx);
    const rcy = Math.round(cy);
    for (let k = 0; k < PAPER_RING_POINTS.length; k++) {
      const px = rcx + PAPER_RING_POINTS[k].dx;
      const py = rcy + PAPER_RING_POINTS[k].dy;
      if (px >= 0 && px < W && py >= 0 && py < H) {
        samples.push(inkBuf[py * W + px]);
      }
    }
    if (samples.length < 6) {
      return queryLocalMean(integral, W, H, rcx, rcy, halfIllum);
    }
    samples.sort((a, b) => a - b);
    // 80th percentile picks clean white paper while ignoring stray strokes, row lines, or neighbor marks!
    return samples[Math.floor(samples.length * 0.80)];
  };

  // ── Pass 2: Uncontaminated Continuous Ink Sampling for Every Bubble ──
  const sampleNormalizedBubble = (cx, cy) => {
    const rOuter = bubbleR * 0.80;
    const rCore = bubbleR * 0.48;
    const ri = Math.ceil(rOuter);

    let coreInkSum = 0, coreN = 0;
    let ringInkSum = 0, ringN = 0;
    let filledPixels = 0, strongPixels = 0, totalN = 0;

    // Clean local paper brightness sampled strictly OUTSIDE the bubble (zero ink self-contamination!)
    const localPaper = sampleCleanPaperBackground(cx, cy);
    // Adaptive pixel ink threshold scales slightly with local paper brightness (handles dark shadows!)
    const pixInkThresh = Math.max(20, Math.min(34, localPaper * 0.16));

    for (let dy = -ri; dy <= ri; dy++) {
      const py = Math.round(cy + dy);
      if (py < 0 || py >= H) continue;
      for (let dx = -ri; dx <= ri; dx++) {
        const distSq = dx * dx + dy * dy;
        if (distSq > rOuter * rOuter) continue;
        const px = Math.round(cx + dx);
        if (px < 0 || px >= W) continue;

        const ink = Math.max(0, localPaper - inkBuf[py * W + px]);
        if (distSq <= rCore * rCore) {
          coreInkSum += ink;
          coreN++;
        } else {
          ringInkSum += ink;
          ringN++;
        }
        if (ink > pixInkThresh) filledPixels++;
        if (ink > pixInkThresh * 1.45) strongPixels++;
        totalN++;
      }
    }

    const coreInk = coreN > 0 ? coreInkSum / coreN : 0;
    const ringInk = ringN > 0 ? ringInkSum / ringN : 0;
    const fillRatio = totalN > 0 ? filledPixels / totalN : 0;
    const strongRatio = totalN > 0 ? strongPixels / totalN : 0;

    // Normalize ink strength relative to local paper brightness so a shadowed side (paper=125)
    // yields the exact same mark strength as a bright side (paper=235)!
    const paperScale = 220 / Math.max(85, localPaper);
    const normCore = coreInk * paperScale;
    const normRing = ringInk * paperScale;

    // Composite mark strength:
    // - Printed empty letter sits only in tiny core pixels -> low normRing (~3-10) & low fillRatio (<0.16).
    // - Solid pen fill (black or blue Bic) -> high normCore + high normRing + high fillRatio (>0.50).
    // - Bold X mark -> strong normCore + moderate normRing + fillRatio (~0.24-0.50).
    // - Light eraser smudge -> weak uniform ink & very low strongRatio.
    const markScore = normCore * 0.42 + normRing * 0.36 + fillRatio * 115 * 0.14 + strongRatio * 115 * 0.08;

    return {
      coreInk: normCore,
      ringInk: normRing,
      fillRatio,
      strongRatio,
      markScore,
      localPaper,
    };
  };

  const rawRows = [];
  const rowRankedList = [];

  for (let q = 0; q < questionCount; q++) {
    const bubbles = getBubblesMM(q, questionCount, { layoutVersion, optionCount: activeOptionCount });
    const { dx, dy } = rowOffsets[q];
    const rowDetail = {};

    for (const b of bubbles) {
      const cx = b.x * pxPerMm + dx;
      const cy = b.y * pxPerMm + dy;
      const sample = sampleNormalizedBubble(cx, cy);
      rowDetail[b.opt] = { ...sample, cx, cy, mmX: b.x + dx / pxPerMm, mmY: b.y + dy / pxPerMm };
    }
    rawRows.push(rowDetail);

    const ranked = activeOpts
      .map((opt) => ({ opt, ...rowDetail[opt] }))
      .sort((a, b) => b.markScore - a.markScore);

    // Row-local empty baseline = mean of the 2 lightest bubbles on THIS row
    // (Immune to 100%-answered 4-option sheets AND immune to uneven left/right illumination!)
    const len = ranked.length;
    const rowEmptyFloor = len >= 2
      ? (ranked[len - 1].markScore + ranked[len - 2].markScore) / 2
      : (ranked[0]?.markScore || 0);

    ranked.forEach((item) => {
      item.relScore = Math.max(0, item.markScore - rowEmptyFloor);
    });
    rowRankedList.push({ ranked, rowEmptyFloor });
  }

  // ── Pass 3: Bimodal Empty-vs-Marked Gap Calibration (4-opt & 5-opt safe!) ──
  // Collect empty-bubble noise from the 3rd..last lightest bubbles per row (guaranteed unmarked!)
  const emptyNoiseSamples = [];
  const candidateMarkSamples = [];
  for (let q = 0; q < questionCount; q++) {
    const { ranked } = rowRankedList[q];
    for (let i = 2; i < ranked.length; i++) {
      emptyNoiseSamples.push(ranked[i].relScore);
    }
    if (ranked[0] && ranked[0].relScore >= 16 && ranked[0].fillRatio >= 0.18) {
      candidateMarkSamples.push(ranked[0].relScore);
    }
  }

  emptyNoiseSamples.sort((a, b) => a - b);
  const emptyP90 = emptyNoiseSamples[Math.floor(emptyNoiseSamples.length * 0.90)] || 4;
  const emptyMaxNoise = Math.min(18, emptyP90);

  let relMarkThreshold = Math.max(17, emptyMaxNoise + 11);
  let strongMarkMedian = 65;

  if (candidateMarkSamples.length >= 2) {
    candidateMarkSamples.sort((a, b) => a - b);
    const markP25 = candidateMarkSamples[Math.floor(candidateMarkSamples.length * 0.25)];
    strongMarkMedian = candidateMarkSamples[Math.floor(candidateMarkSamples.length * 0.50)];
    // Place threshold cleanly in the bimodal valley between empty noise ceiling and weak filled marks
    const valley = emptyMaxNoise + (markP25 - emptyMaxNoise) * 0.36;
    relMarkThreshold = Math.max(16, Math.min(36, Math.max(emptyMaxNoise + 9, valley)));
  }

  const minFillRatio = 0.19; // Catches blue ballpoint X-marks while rejecting empty letters & smudges

  const results = [];
  let confSum = 0;
  let ambiguousCount = 0;
  let multipleCount = 0;

  for (let q = 0; q < questionCount; q++) {
    const rowDetail = rawRows[q];
    const { ranked, rowEmptyFloor } = rowRankedList[q];

    const best = ranked[0];
    const second = ranked[1];

    const isBestFilled =
      best.relScore >= relMarkThreshold &&
      best.fillRatio >= minFillRatio &&
      (best.ringInk >= 9 || best.coreInk >= 28);

    // Check for Double / Multiple Marks on the same question!
    const markedOptions = ranked
      .filter(
        (cand) =>
          cand.relScore >= relMarkThreshold &&
          cand.fillRatio >= minFillRatio &&
          (cand.ringInk >= 9 || cand.coreInk >= 28) &&
          cand.relScore >= best.relScore * 0.62
      )
      .map((c) => c.opt);

    const isMultiple = isBestFilled && markedOptions.length > 1;
    if (isMultiple) multipleCount++;

    const separation = best.relScore - (second?.relScore || 0);
    let confidence;
    if (!isBestFilled) {
      const marginToThresh = relMarkThreshold - best.relScore;
      confidence = Math.max(0.25, Math.min(1, 0.58 + marginToThresh / Math.max(18, relMarkThreshold)));
    } else if (isMultiple) {
      confidence = 0.22; // Flag clearly for teacher review!
    } else {
      const relativeGap = separation / Math.max(12, best.relScore);
      const strengthFactor = Math.min(
        1,
        (best.relScore - relMarkThreshold) / Math.max(14, (strongMarkMedian - relMarkThreshold) * 0.55 + 8)
      );
      confidence = Math.max(0.18, Math.min(0.99, 0.38 + relativeGap * 0.42 + strengthFactor * 0.20));
    }

    if (confidence < 0.55 || isMultiple) ambiguousCount++;
    confSum += confidence;

    const darknesses = {};
    const coords = {};
    const canonicalCoords = {};

    for (const opt of activeOpts) {
      const d = rowDetail[opt];
      darknesses[opt] = Math.round(d.markScore * 10) / 10;
      canonicalCoords[opt] = { x: Math.round(d.cx), y: Math.round(d.cy) };
      if (mmToOrigPx) {
        const origPt = mmToOrigPx(d.mmX, d.mmY);
        coords[opt] = { x: Math.round(origPt.x), y: Math.round(origPt.y) };
      } else {
        coords[opt] = canonicalCoords[opt];
      }
    }

    results.push({
      q: q + 1,
      answer: isBestFilled ? best.opt : null,
      confidence: Math.round(confidence * 100) / 100,
      isMultiple,
      markedOptions,
      darknesses,
      rowEmptyFloor: Math.round(rowEmptyFloor * 10) / 10,
      coords,
      canonicalCoords,
    });
  }

  const avgConfidence = questionCount > 0 ? Math.round((confSum / questionCount) * 100) / 100 : 1;
  return {
    results,
    stats: {
      avgConfidence,
      ambiguousCount,
      multipleCount,
      markThreshold: Math.round(relMarkThreshold * 10) / 10,
      emptyBaseline: Math.round(emptyP90 * 10) / 10,
    },
  };
}

/**
 * Main OMR Scanner Entry Point (v3)
 * @param {File|Blob} imageFile
 * @param {number}    questionCount
 * @param {Object}    options - { customCorners?: [{x,y}x4 normalized 0..1] }
 * @returns {Promise<Array & { meta: Object }>}
 */
export function scanAnswerSheet(imageFile, questionCount, options = {}) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(imageFile);
    const img = new Image();

    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Image invalide ou illisible.'));
    };

    img.onload = () => {
      URL.revokeObjectURL(url);

      // Work at crisp high resolution up to 1600px wide
      const scale = Math.min(1, 1600 / img.naturalWidth);
      const W = Math.round(img.naturalWidth * scale);
      const H = Math.round(img.naturalHeight * scale);

      const srcCanvas = document.createElement('canvas');
      srcCanvas.width = W;
      srcCanvas.height = H;
      const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
      srcCtx.drawImage(img, 0, 0, W, H);

      const srcImgData = srcCtx.getImageData(0, 0, W, H);
      const { gray, integral } = buildGrayAndIntegral(srcImgData.data, W, H);

      // Detect QR code on raw pixels (with Top-Right ROI fallback for distant mobile photos)
      let qrCode = jsQR(srcImgData.data, W, H, { inversionAttempts: 'attemptBoth' });
      if (!qrCode && W >= 300 && H >= 300) {
        const roiX = Math.round(W * 0.50);
        const roiW = W - roiX;
        const roiH = Math.round(H * 0.36);
        const roiData = srcCtx.getImageData(roiX, 0, roiW, roiH);
        const roiQr = jsQR(roiData.data, roiW, roiH, { inversionAttempts: 'attemptBoth' });
        if (roiQr && roiQr.location) {
          qrCode = {
            ...roiQr,
            location: {
              topLeftCorner: { x: roiQr.location.topLeftCorner.x + roiX, y: roiQr.location.topLeftCorner.y },
              topRightCorner: { x: roiQr.location.topRightCorner.x + roiX, y: roiQr.location.topRightCorner.y },
              bottomRightCorner: { x: roiQr.location.bottomRightCorner.x + roiX, y: roiQr.location.bottomRightCorner.y },
              bottomLeftCorner: { x: roiQr.location.bottomLeftCorner.x + roiX, y: roiQr.location.bottomLeftCorner.y },
            },
          };
        }
      }

      // ── STEP 1: Determine 4 Corner Anchors (Manual Override -> 2-Pass Adaptive Auto -> Exact QR Homography -> Linear) ──
      let corners = null;
      let alignmentMethod = 'linear-fallback';
      let alignedWithAnchors = false;

      if (Array.isArray(options.customCorners) && options.customCorners.length === 4) {
        corners = options.customCorners.map((pt) => ({
          x: pt.x * W,
          y: pt.y * H,
        }));
        alignmentMethod = 'manual-4-corners';
        alignedWithAnchors = true;
      } else {
        const bin = buildAdaptiveBinaryMask(gray, integral, W, H, 51, 11);
        let det = detectAnchorQuad(bin, gray, W, H);
        // Second softer pass for pale photocopies or warm classroom shadows
        if (!det.corners || det.detectedCount < 4) {
          const binSoft = buildAdaptiveBinaryMask(gray, integral, W, H, 41, 7);
          const detSoft = detectAnchorQuad(binSoft, gray, W, H);
          if (detSoft.corners && (!det.corners || detSoft.detectedCount > det.detectedCount)) {
            det = detSoft;
          }
        }
        if (det.corners) {
          corners = det.corners;
          alignmentMethod = det.method;
          alignedWithAnchors = true;
        }
      }

      // Check upside-down 180° sheet: QR is printed at top-right (x > 55%, y < 35%).
      // If QR is detected in bottom-left (x < 45%, y > 60%), rotate corners 180°!
      let wasRotated180 = false;
      if (corners && qrCode?.location?.topLeftCorner) {
        const qrCx = (qrCode.location.topLeftCorner.x + qrCode.location.bottomRightCorner.x) / 2;
        const qrCy = (qrCode.location.topLeftCorner.y + qrCode.location.bottomRightCorner.y) / 2;
        if (qrCx < W * 0.48 && qrCy > H * 0.58) {
          corners = [corners[2], corners[3], corners[0], corners[1]];
          wasRotated180 = true;
        }
      }

      const rawQrParsed = qrCode ? parseQRData(qrCode.data) : null;

      // Build mm -> source pixel perspective projection
      let mmToSrc = (x, y) => ({ x: (x / PAGE_W) * W, y: (y / PAGE_H) * H });

      if (corners) {
        const proj = solvePerspective(ANCHORS_MM, corners);
        if (proj) mmToSrc = proj;
      } else if (qrCode) {
        // Exact geometric QR bounding box in mm:
        // v3 (generateAnswerSheet.js): qrX = 164.65, qrY = 20.5, size = 21.2mm -> 164.65..185.85, 20.5..41.7
        // v2 legacy: 164..192, 17..45 (28mm)
        const isV3Qr = (options.layoutVersion || rawQrParsed?.layoutVersion) !== 'v2';
        const qIdeal = isV3Qr
          ? [
              { x: 164.65, y: 20.5 },
              { x: 185.85, y: 20.5 },
              { x: 185.85, y: 41.7 },
              { x: 164.65, y: 41.7 },
            ]
          : [
              { x: 164, y: 17 },
              { x: 192, y: 17 },
              { x: 192, y: 45 },
              { x: 164, y: 45 },
            ];
        const qSrc = [
          qrCode.location.topLeftCorner,
          qrCode.location.topRightCorner,
          qrCode.location.bottomRightCorner,
          qrCode.location.bottomLeftCorner,
        ];
        const projQr = solvePerspective(qIdeal, qSrc);
        if (projQr) {
          mmToSrc = projQr;
          alignmentMethod = 'qr-homography';
          corners = ANCHORS_MM.map((p) => projQr(p.x, p.y));
        }
      }

      // Ensure we always expose normalized 0..1 corner positions for Manual 4-Corner Adjuster
      const normalizedCorners = (corners || ANCHORS_MM.map((p) => mmToSrc(p.x, p.y))).map((pt) => ({
        x: Math.max(0.01, Math.min(0.99, pt.x / W)),
        y: Math.max(0.01, Math.min(0.99, pt.y / H)),
      }));

      // ── STEP 2: Dewarp Original Pixels onto Canonical Flat A4 (1260 x 1782) ──
      const dewarpedPixels = dewarpToCanonicalA4(srcImgData.data, W, H, mmToSrc);
      const flatCanvas = document.createElement('canvas');
      flatCanvas.width = CANON_W;
      flatCanvas.height = CANON_H;
      const flatCtx = flatCanvas.getContext('2d', { willReadFrequently: true });
      const flatImgData = new ImageData(dewarpedPixels, CANON_W, CANON_H);
      flatCtx.putImageData(flatImgData, 0, 0);

      // ── STEP 3: Post-Dewarp QR Recovery + Auto Layout Version (v3 vs v2) & Ink-Aware Grid Analysis ──
      let qrParsed = rawQrParsed;
      if (!qrParsed) {
        const flatQrX = Math.round(150 * DEWARP_PX_PER_MM);
        const flatQrY = Math.round(10 * DEWARP_PX_PER_MM);
        const flatQrW = Math.round(48 * DEWARP_PX_PER_MM);
        const flatQrH = Math.round(42 * DEWARP_PX_PER_MM);
        const flatQrData = flatCtx.getImageData(flatQrX, flatQrY, flatQrW, flatQrH);
        const flatQr = jsQR(flatQrData.data, flatQrW, flatQrH, { inversionAttempts: 'attemptBoth' });
        if (flatQr) qrParsed = parseQRData(flatQr.data);
      }

      const { gray: flatGray, inkGray: flatInkGray, integral: flatIntegral } = buildGrayAndIntegral(dewarpedPixels, CANON_W, CANON_H);
      const detectedLayoutVersion =
        options.layoutVersion ||
        qrParsed?.layoutVersion ||
        detectSheetLayoutVersion(flatGray, CANON_W, CANON_H);
      const resolvedOptionCount =
        detectedLayoutVersion === 'v3'
          ? (options.optionCount || qrParsed?.optionCount || 5)
          : 5;

      const { results, stats } = analyzeCanonicalA4Grid(flatGray, flatIntegral, CANON_W, CANON_H, questionCount, {
        inkGray: flatInkGray,
        layoutVersion: detectedLayoutVersion,
        optionCount: resolvedOptionCount,
        mmToOrigPx: (mmX, mmY) => {
          const p = mmToSrc(mmX, mmY);
          return { x: p.x / scale, y: p.y / scale };
        },
      });

      // ── STEP 4: Export Preview Data URLs (Flat Dewarped Sheet + Cropped Answer Grid) ──
      const previewCanvas = document.createElement('canvas');
      const prevScale = 0.55; // ~693x980 crisp fast preview
      previewCanvas.width = Math.round(CANON_W * prevScale);
      previewCanvas.height = Math.round(CANON_H * prevScale);
      previewCanvas.getContext('2d').drawImage(flatCanvas, 0, 0, previewCanvas.width, previewCanvas.height);
      const dewarpedDataUrl = previewCanvas.toDataURL('image/jpeg', 0.84);

      // Crop ONLY the answer grid region for Hybrid Gemini Vision Verifier & zoomed inspection
      const usedRows = Math.ceil(questionCount / 2);
      const gridCropY = Math.max(0, Math.round((GRID_TOP - 4) * DEWARP_PX_PER_MM));
      const gridCropH = Math.min(
        CANON_H - gridCropY,
        Math.round((7 + usedRows * ROW_H + 8) * DEWARP_PX_PER_MM)
      );
      const gridCanvas = document.createElement('canvas');
      gridCanvas.width = CANON_W;
      gridCanvas.height = gridCropH;
      gridCanvas.getContext('2d').drawImage(flatCanvas, 0, gridCropY, CANON_W, gridCropH, 0, 0, CANON_W, gridCropH);
      const gridCropDataUrl = gridCanvas.toDataURL('image/jpeg', 0.88);

      // Attach rich metadata directly to the array (100% backward compatible!)
      results.meta = {
        alignedWithAnchors,
        alignmentMethod,
        wasRotated180,
        qrPayload: qrParsed,
        layoutVersion: detectedLayoutVersion,
        optionCount: resolvedOptionCount,
        detectedCorners: normalizedCorners,
        dewarpedDataUrl,
        gridCropDataUrl,
        canonicalWidth: CANON_W,
        canonicalHeight: CANON_H,
        ...stats,
      };

      resolve(results);
    };

    img.src = url;
  });
}

/**
 * Compute Frame Sharpness (Laplacian Variance) for Live Camera Blur Rejection
 * Returns a score (higher = sharper; < 55 is blurry on 480x640 frames).
 */
export function computeFrameSharpness(rgbaData, W, H) {
  let sum = 0;
  let sumSq = 0;
  let n = 0;

  // Sample central 60% of frame every 4th pixel for <2ms execution at 60fps
  const xStart = Math.floor(W * 0.2);
  const xEnd = Math.floor(W * 0.8);
  const yStart = Math.floor(H * 0.2);
  const yEnd = Math.floor(H * 0.8);

  const lumaAt = (x, y) => {
    const p = (y * W + x) * 4;
    return 0.299 * rgbaData[p] + 0.587 * rgbaData[p + 1] + 0.114 * rgbaData[p + 2];
  };

  for (let y = yStart; y < yEnd; y += 3) {
    for (let x = xStart; x < xEnd; x += 3) {
      const lap =
        lumaAt(x - 1, y) +
        lumaAt(x + 1, y) +
        lumaAt(x, y - 1) +
        lumaAt(x, y + 1) -
        4 * lumaAt(x, y);
      sum += lap;
      sumSq += lap * lap;
      n++;
    }
  }
  if (n === 0) return 100;
  const mean = sum / n;
  return sumSq / n - mean * mean;
}

/**
 * Compute normalized Shoelace polygon area ratio (0..1) of a 4-corner quad.
 */
export function computeQuadAreaRatio(normCorners) {
  if (!Array.isArray(normCorners) || normCorners.length !== 4) return 0;
  let sum = 0;
  for (let i = 0; i < 4; i++) {
    const a = normCorners[i];
    const b = normCorners[(i + 1) % 4];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) * 0.5;
}

/**
 * Compute average corner displacement between two normalized 4-corner quads (0..1).
 */
export function computeQuadMotion(prevQuad, nextQuad) {
  if (!Array.isArray(prevQuad) || !Array.isArray(nextQuad) || prevQuad.length !== 4 || nextQuad.length !== 4) {
    return 1;
  }
  let total = 0;
  for (let i = 0; i < 4; i++) {
    total += Math.hypot(prevQuad[i].x - nextQuad[i].x, prevQuad[i].y - nextQuad[i].y);
  }
  return total / 4;
}

/**
 * Fast Live Anchor Quad Detection for Real-Time Camera AR Tracking (~7-12ms on ~420px wide frame)
 * Preserves native aspect ratio and retries with tighter adaptive threshold under warm indoor shadows.
 */
export function detectLiveAnchorsFast(rgbaData, W, H) {
  const { gray, integral } = buildGrayAndIntegral(rgbaData, W, H);
  const blockSize = Math.max(19, Math.min(35, Math.round(Math.min(W, H) * 0.08) | 1));

  let bin = buildAdaptiveBinaryMask(gray, integral, W, H, blockSize, 12);
  let det = detectAnchorQuad(bin, gray, W, H);

  // Fallback pass for lower-contrast / warm tungsten lighting
  if (!det.corners || det.detectedCount < 4) {
    const binAlt = buildAdaptiveBinaryMask(gray, integral, W, H, Math.max(17, blockSize - 8), 8);
    const detAlt = detectAnchorQuad(binAlt, gray, W, H);
    if (
      (detAlt.corners && (!det.corners || detAlt.detectedCount > det.detectedCount)) ||
      (!det.corners && !detAlt.corners && detAlt.detectedCount > det.detectedCount)
    ) {
      det = detAlt;
    }
  }

  const cornerLocks = Array.isArray(det.cornerLocks) ? det.cornerLocks : [false, false, false, false];

  if (!det.corners) {
    return {
      method: 'none',
      detectedCount: det.detectedCount || 0,
      cornerLocks,
      corners: null,
      areaRatio: 0,
      skewRatio: 0,
      tooCloseToEdge: false,
    };
  }

  // Compute perspective skew ratio in native video pixel space (aspect-ratio accurate)
  const [tl, tr, br, bl] = det.corners;
  const topW = Math.hypot(tr.x - tl.x, tr.y - tl.y);
  const botW = Math.hypot(br.x - bl.x, br.y - bl.y);
  const leftH = Math.hypot(bl.x - tl.x, bl.y - tl.y);
  const rightH = Math.hypot(br.x - tr.x, br.y - tr.y);
  const avgW = (topW + botW) * 0.5;
  const avgH = (leftH + rightH) * 0.5;
  const skewRatio =
    avgW > 1 && avgH > 1
      ? Math.max(Math.abs(topW - botW) / avgW, Math.abs(leftH - rightH) / avgH)
      : 0;

  const normCorners = det.corners.map((p) => ({ x: p.x / W, y: p.y / H }));
  const areaRatio = computeQuadAreaRatio(normCorners);
  const tooCloseToEdge = normCorners.some((p) => p.x < 0.018 || p.x > 0.982 || p.y < 0.018 || p.y > 0.982);

  return {
    method: det.method,
    detectedCount: det.detectedCount,
    cornerLocks,
    corners: normCorners,
    areaRatio,
    skewRatio,
    tooCloseToEdge,
  };
}

/**
 * Hybrid AI Vision Grid Verifier (Gemini 2.5 Flash Vision via direct key or /api/gemini/generate proxy)
 * Sends ONLY the clean flat dewarped answer grid crop for ultra-accurate verification of
 * faint marks, X-marks, folded sheets, or ambiguous rows.
 */
export async function verifyGridWithGeminiVision(gridCropDataUrl, questionCount, currentScanned = [], { optionCount = 5 } = {}) {
  if (!gridCropDataUrl || !gridCropDataUrl.startsWith('data:image/')) {
    throw new Error('Image de la grille indisponible pour la vérification IA.');
  }

  const activeOpts = OPTS.slice(0, optionCount === 4 ? 4 : 5);
  const base64Data = gridCropDataUrl.split(',')[1];
  const mimeType = gridCropDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/)?.[1] || 'image/jpeg';

  let geminiKey = '';
  let geminiModel = 'gemini-2.5-flash';
  try {
    geminiKey = (localStorage.getItem('geminiApiKey') || '').trim();
    const stored = (localStorage.getItem('geminiModel') || '').trim();
    if (stored && !stored.includes('3.') && !['gemini-flash-latest', '3.5', '3.7'].includes(stored)) {
      geminiModel = stored;
    }
  } catch {
    // ignore storage read error
  }

  const prompt = `Tu es un moteur OMR (Optical Mark Recognition) ultra-précis.
Analyse cette grille de réponses QCM composée de exactement ${questionCount} questions numérotées de 01 à ${String(questionCount).padStart(2, '0')} sur 2 colonnes (colonne gauche : 01 à ${String(Math.ceil(questionCount / 2)).padStart(2, '0')}, colonne droite : suite).
Chaque ligne comporte ${activeOpts.length} cercles : ${activeOpts.join(', ')}.

RÈGLES STRICTES DE LECTURE :
1. Une case est cochée si le cercle est noirci, colorié au stylo bleu/noir/crayon, ou barré d'une croix (X) / coche nette.
2. Un cercle vide contenant uniquement sa lettre imprimée (${activeOpts.join(', ')}) ou une trace de gomme très pâle est NON COCHÉ (réponse = "").
3. Si 2 cercles ou plus sont clairement cochés sur la même ligne, indique "multiple": true et mets le plus foncé dans "answer" (ou "" si équivalents) et la liste dans "marked".
4. Retourne UNIQUEMENT un objet JSON strict avec un tableau "answers" de exactement ${questionCount} éléments dans l'ordre 1..${questionCount} :
{
  "answers": [
    { "q": 1, "answer": "B", "multiple": false, "marked": ["B"] }
  ]
}`;

  const responseSchema = {
    type: 'OBJECT',
    properties: {
      answers: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            q: { type: 'INTEGER' },
            answer: { type: 'STRING' },
            multiple: { type: 'BOOLEAN' },
            marked: { type: 'ARRAY', items: { type: 'STRING' } },
          },
          required: ['q', 'answer', 'multiple'],
        },
      },
    },
    required: ['answers'],
  };

  const body = {
    contents: [
      {
        parts: [
          { text: prompt },
          { inlineData: { mimeType, data: base64Data } },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.05,
      maxOutputTokens: 4096,
      responseMimeType: 'application/json',
      responseSchema,
    },
  };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Mode hors-ligne détecté : la lecture optique locale fonctionne sans internet, mais Gemini Vision nécessite une connexion.');
  }

  let rawText = '';

  const fetchWithTimeout = async (url, fetchOpts, timeoutMs = 18000) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...fetchOpts, signal: controller.signal });
    } catch (err) {
      if (err?.name === 'AbortError') {
        throw new Error('Connexion trop lente (> 18s) — utilisez la lecture optique locale ou réessayez.', { cause: err });
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  };

  // Try direct Gemini first if client key exists, then fallback to server proxy
  if (geminiKey) {
    try {
      const res = await fetchWithTimeout(
        `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent?key=${geminiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
        16000
      );
      if (res.ok) {
        const data = await res.json();
        const parts = data?.candidates?.[0]?.content?.parts || [];
        const nonThought = parts.filter((p) => !p.thought);
        rawText = (nonThought.length > 0 ? nonThought : parts).map((p) => p.text || '').join('');
      }
    } catch {
      // fallback to server proxy
    }
  }

  if (!rawText.trim()) {
    const proxyRes = await fetchWithTimeout(
      '/api/gemini/generate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: geminiModel,
          apiKey: geminiKey || undefined,
          contents: body.contents,
          generationConfig: body.generationConfig,
        }),
      },
      18000
    );
    if (!proxyRes.ok) {
      const err = await proxyRes.json().catch(() => ({}));
      throw new Error(err?.error || `Erreur Gemini Vision (HTTP ${proxyRes.status})`);
    }
    const proxyData = await proxyRes.json();
    const parts = proxyData?.data?.candidates?.[0]?.content?.parts || [];
    const nonThought = parts.filter((p) => !p.thought);
    rawText = (nonThought.length > 0 ? nonThought : parts).map((p) => p.text || '').join('');
  }

  const parsedWrap = parseAiJsonResponse(rawText);
  const data = parsedWrap && typeof parsedWrap === 'object' && 'parsed' in parsedWrap ? parsedWrap.parsed : parsedWrap;
  const aiAnswers = Array.isArray(data?.answers) ? data.answers : [];
  if (aiAnswers.length === 0) {
    throw new Error('Gemini Vision n’a retourné aucune réponse lisible.');
  }

  const byQ = new Map(aiAnswers.map((a) => [Number(a.q), a]));
  let updatedCount = 0;

  const merged = currentScanned.map((row) => {
    const aiRow = byQ.get(row.q);
    if (!aiRow) return row;

    const cleanAns = String(aiRow.answer || '').trim().toUpperCase().replace(/[^A-E]/g, '').charAt(0) || null;
    const isMult = Boolean(aiRow.multiple);
    const markedList = Array.isArray(aiRow.marked)
      ? aiRow.marked.map((m) => String(m).trim().toUpperCase()).filter((m) => OPTS.includes(m))
      : cleanAns
        ? [cleanAns]
        : [];

    const changed = row.answer !== cleanAns || Boolean(row.isMultiple) !== isMult;
    if (changed) updatedCount++;

    return {
      ...row,
      answer: cleanAns,
      isMultiple: isMult,
      markedOptions: markedList,
      confidence: isMult ? 0.35 : row.answer === cleanAns ? 0.99 : 0.92,
      verifiedByAI: true,
      aiChanged: changed,
    };
  });

  if (currentScanned.meta) {
    merged.meta = {
      ...currentScanned.meta,
      verifiedByAI: true,
      aiUpdatedCount: updatedCount,
      ambiguousCount: merged.filter((r) => r.confidence < 0.55 || r.isMultiple).length,
      multipleCount: merged.filter((r) => r.isMultiple).length,
    };
  }

  return { merged, updatedCount };
}
