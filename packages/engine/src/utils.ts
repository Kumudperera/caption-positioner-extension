/**
 * Text and script utility functions (RTL, CJK, punctuation detection, sanitization).
 */

import { TextDirection, ScriptMode, WordInput } from "./types.js";

const RTL_REGEX = /[\u0590-\u05FF\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const CJK_REGEX = /[\u3040-\u309F\u30A0-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uAC00-\uD7AF]/;
const SENTENCE_PUNCTUATION_REGEX = /[.?!。？！]+$/;

/**
 * Detect text direction if set to "auto".
 */
export function resolveDirection(words: WordInput[], direction: TextDirection): "ltr" | "rtl" {
  if (direction === "ltr" || direction === "rtl") {
    return direction;
  }
  for (const w of words) {
    if (RTL_REGEX.test(w.text)) {
      return "rtl";
    }
  }
  return "ltr";
}

/**
 * Check if the text contains CJK characters.
 */
export function isCJK(text: string): boolean {
  return CJK_REGEX.test(text);
}

/**
 * Check if a word ends with sentence-terminating punctuation.
 */
export function endsWithSentencePunctuation(text: string): boolean {
  const trimmed = text.trim();
  return SENTENCE_PUNCTUATION_REGEX.test(trimmed);
}

/**
 * Sanitize and normalize raw word inputs:
 * - Drops empty/whitespace-only tokens
 * - Corrects inverted start/end times
 * - Trims token text
 */
export function sanitizeWords(words: WordInput[]): WordInput[] {
  const result: WordInput[] = [];

  for (const w of words) {
    const text = w.text.trim();
    if (!text) continue;

    let start = Math.max(0, w.start);
    let end = Math.max(start, w.end);

    // If start == end, assign minimal duration (e.g. 50ms)
    if (end <= start) {
      end = start + 0.05;
    }

    result.push({
      text,
      start,
      end,
      style: w.style ? { ...w.style } : undefined
    });
  }

  // Ensure words are sorted by start time
  result.sort((a, b) => a.start - b.start);

  // Prevent overlapping timestamps between consecutive words/captions
  for (let i = 1; i < result.length; i++) {
    const prev = result[i - 1];
    const curr = result[i];
    if (curr.start < prev.end) {
      if (curr.start - prev.start >= 0.05) {
        prev.end = curr.start;
      } else {
        curr.start = prev.end;
        if (curr.end <= curr.start) {
          curr.end = curr.start + 0.05;
        }
      }
    }
  }

  return result;
}
