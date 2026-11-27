/**
 * Public entry point for the host-independent caption layout engine.
 */

import {
  CaptionLayout,
  DEFAULT_LAYOUT_CONFIG,
  FrameDimensions,
  LayoutConfig,
  MeasureFn,
  WordInput
} from "./types.js";
import { sanitizeWords } from "./utils.js";
import { segmentWordsIntoCaptions } from "./segmenter.js";
import { layoutCaption } from "./layout.js";

export * from "./types.js";
export * from "./utils.js";
export * from "./segmenter.js";
export * from "./line-breaker.js";
export * from "./layout.js";
export * from "./timing.js";
export * from "./parser.js";

/**
 * Computes caption layout for a sequence of timed words.
 *
 * @param words Raw word-level timestamps [{ text, start, end, style? }]
 * @param measure Injected text measuring function
 * @param frame Video frame dimensions { width, height }
 * @param config Optional layout configuration overrides
 * @returns Array of CaptionLayout structures
 */
export function computeCaptionLayout(
  words: WordInput[],
  measure: MeasureFn,
  frame: FrameDimensions,
  config?: Partial<LayoutConfig>
): CaptionLayout[] {
  const mergedConfig: LayoutConfig = {
    ...DEFAULT_LAYOUT_CONFIG,
    ...config
  };

  // 1. Sanitize input words (remove empties, fix inverted timestamps)
  const sanitizedWords = sanitizeWords(words);
  if (sanitizedWords.length === 0) {
    return [];
  }

  // 2. Segment words into discrete captions (pauses, punctuation, word limits)
  const captionGroups = segmentWordsIntoCaptions(sanitizedWords, mergedConfig);

  // 3. Perform layout calculation for each caption
  const layouts: CaptionLayout[] = [];

  for (let i = 0; i < captionGroups.length; i++) {
    const group = captionGroups[i];
    const captionResult = layoutCaption(group, i, measure, frame, mergedConfig);
    layouts.push(captionResult);
  }

  return layouts;
}
