/**
 * Caption segmentation logic.
 * Splits continuous words into discrete captions based on:
 * - Silence gaps (pauseBreakMs)
 * - Sentence punctuation (. ? ! etc.)
 * - Line and caption word limits
 */

import { WordInput, LayoutConfig } from "./types.js";
import { endsWithSentencePunctuation } from "./utils.js";

/**
 * Splits words into groups that belong to the same caption.
 */
export function segmentWordsIntoCaptions(
  words: WordInput[],
  config: LayoutConfig
): WordInput[][] {
  if (words.length === 0) return [];

  const captions: WordInput[][] = [];
  let currentCaption: WordInput[] = [];

  const pauseBreakSec = config.pauseBreakMs / 1000;
  const maxWordsPerCaption = config.maxWordsPerLine * config.maxLinesPerCaption;

  for (let i = 0; i < words.length; i++) {
    const currentWord = words[i];
    const prevWord = currentCaption.length > 0 ? currentCaption[currentCaption.length - 1] : null;

    if (prevWord) {
      const gap = currentWord.start - prevWord.end;
      const isPause = gap >= pauseBreakSec;
      const isPunctuationSplit =
        config.breakOnPunctuation && endsWithSentencePunctuation(prevWord.text);
      const isCapacityReached = currentCaption.length >= maxWordsPerCaption;

      if (isPause || isPunctuationSplit || isCapacityReached) {
        captions.push(currentCaption);
        currentCaption = [];
      }
    }

    currentCaption.push(currentWord);
  }

  if (currentCaption.length > 0) {
    captions.push(currentCaption);
  }

  return captions;
}
