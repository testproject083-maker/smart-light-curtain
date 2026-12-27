import { DEFAULT_THRESHOLDS } from './constants.js';

/**
 * Converts RGB (0-255) to HSV where:
 * h: 0..360 (degrees)
 * s: 0..1
 * v: 0..1
 */
export function rgbToHsv(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;

  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;

  let h = 0;
  if (delta !== 0) {
    if (max === rn) {
      h = 60 * (((gn - bn) / delta) % 6);
    } else if (max === gn) {
      h = 60 * ((bn - rn) / delta + 2);
    } else {
      h = 60 * ((rn - gn) / delta + 4);
    }
    if (h < 0) h += 360;
  }

  const s = max === 0 ? 0 : delta / max;
  const v = max;

  return { h, s, v };
}

export function isRedHsv(h, s, v, thresholds = DEFAULT_THRESHOLDS) {
  const inHueRange = h <= thresholds.hueLowMax || h >= thresholds.hueHighMin;
  return inHueRange && s >= thresholds.satMin && v >= thresholds.valMin;
}

/**
 * Analyzes RGBA ImageData across 6 horizontal bands.
 * Returns ratios indexed 0..5 corresponding to Band 1 (bottom) .. Band 6 (top).
 * Optionally writes a debug RGBA mask into maskData.
 */
export function analyzeFrameBands(
  rgbaData,
  width,
  height,
  thresholds = DEFAULT_THRESHOLDS,
  maskData = null
) {
  const redCounts = new Float64Array(6);
  const pixelCounts = new Float64Array(6);

  for (let y = 0; y < height; y++) {
    // y=0 is top (Band 6 -> index 5), y=height-1 is bottom (Band 1 -> index 0)
    const bandFromTop = Math.min(5, Math.floor((y / height) * 6));
    const bandIdx = 5 - bandFromTop;

    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const r = rgbaData[i];
      const g = rgbaData[i + 1];
      const b = rgbaData[i + 2];

      const { h, s, v } = rgbToHsv(r, g, b);
      const isRed = isRedHsv(h, s, v, thresholds);

      pixelCounts[bandIdx] += 1;
      if (isRed) {
        redCounts[bandIdx] += 1;
      }

      if (maskData) {
        if (isRed) {
          // Bright teal/coral highlight for detected red pixels in debug mode
          maskData[i] = 43;
          maskData[i + 1] = 225;
          maskData[i + 2] = 210;
          maskData[i + 3] = 200;
        } else {
          maskData[i] = 0;
          maskData[i + 1] = 0;
          maskData[i + 2] = 0;
          maskData[i + 3] = 0;
        }
      }
    }
  }

  const ratios = [0, 0, 0, 0, 0, 0];
  for (let b = 0; b < 6; b++) {
    ratios[b] = pixelCounts[b] > 0 ? redCounts[b] / pixelCounts[b] : 0;
  }
  return ratios;
}
