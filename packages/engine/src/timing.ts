/**
 * Timing resolution for display modes:
 * - "one-word": only active word visible, centered
 * - "highlight": entire line/caption visible, active word highlighted
 * - "build": words appear in sequence and stay until caption ends
 */

import { DisplayMode, LayoutWord } from "./types.js";

/**
 * Resolves the visible start and end times for words based on displayMode.
 */
export function applyDisplayModeTiming(
  words: LayoutWord[],
  captionStart: number,
  captionEnd: number,
  displayMode: DisplayMode
): void {
  for (const word of words) {
    switch (displayMode) {
      case "one-word":
        // Visible only during the word's own speech duration
        word.visibleStart = word.start;
        word.visibleEnd = word.end;
        break;

      case "highlight":
        // Entire line/caption is visible; active word is highlighted during [word.start, word.end]
        word.visibleStart = captionStart;
        word.visibleEnd = captionEnd;
        break;

      case "build":
      default:
        // Word appears when spoken and remains visible until the end of the caption
        word.visibleStart = word.start;
        word.visibleEnd = captionEnd;
        break;
    }
  }
}
