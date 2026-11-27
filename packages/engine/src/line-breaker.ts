/**
 * Line breaking algorithms:
 * - Supports balanced wrapping with orphan avoidance.
 * - Supports maxWordsPerLine and safeAreaWidth bounds.
 * - Handles spaced scripts and CJK character wrapping.
 */

import { WordInput, MeasureFn, LayoutConfig, MeasureResult } from "./types.js";

export interface MeasuredWord {
  input: WordInput;
  width: number;
  height: number;
  scale: number;
}

export interface BreakResult {
  lines: MeasuredWord[][];
}

/**
 * Measures all words in a caption using the injected measure function.
 */
export function measureWords(
  words: WordInput[],
  measure: MeasureFn,
  config: LayoutConfig
): { measuredWords: MeasuredWord[]; spaceWidth: number } {
  const measuredWords: MeasuredWord[] = [];

  for (const w of words) {
    const style = w.style;
    const wordScale = style?.scale ?? 1.0;
    const res: MeasureResult = measure(w.text, style);

    measuredWords.push({
      input: w,
      width: res.width,
      height: res.height,
      scale: wordScale
    });
  }

  // Measure space width (for spaced scripts) or 0 for CJK
  let spaceWidth = 0;
  if (config.scriptMode !== "cjk") {
    if (config.wordSpacing !== undefined) {
      spaceWidth = config.wordSpacing;
    } else {
      const spaceMeasure = measure(" ");
      spaceWidth = spaceMeasure.width > 0 ? spaceMeasure.width : 10;
    }
  }

  return { measuredWords, spaceWidth };
}

/**
 * Calculates line width for a slice of measured words.
 */
export function calculateLineWidth(words: MeasuredWord[], spaceWidth: number): number {
  if (words.length === 0) return 0;
  let total = 0;
  for (let i = 0; i < words.length; i++) {
    total += words[i].width * words[i].scale;
    if (i < words.length - 1) {
      total += spaceWidth;
    }
  }
  return total;
}

/**
 * Breaks words into lines, balancing lines and preventing orphan words.
 */
export function breakLines(
  measuredWords: MeasuredWord[],
  safeAreaWidth: number,
  spaceWidth: number,
  config: LayoutConfig
): BreakResult {
  const n = measuredWords.length;
  if (n === 0) return { lines: [] };

  const maxWords = config.maxWordsPerLine || 6;
  const maxLines = config.maxLinesPerCaption || 2;

  // If there's only 1 word or fewer words than maxWords and it fits, return single line
  if (n <= maxWords) {
    const lineWidth = calculateLineWidth(measuredWords, spaceWidth);
    if (lineWidth <= safeAreaWidth) {
      return { lines: [measuredWords] };
    }
  }

  // Dynamic programming line breaking with orphan penalty
  // dp[i] = best cost to break words 0...i-1
  // parent[i] = index of start of line ending at i-1
  const INF = 1e12;
  const dp: number[] = new Array(n + 1).fill(INF);
  const parent: number[] = new Array(n + 1).fill(-1);
  const lineCount: number[] = new Array(n + 1).fill(0);

  dp[0] = 0;

  for (let i = 0; i < n; i++) {
    if (dp[i] === INF) continue;

    for (let j = i + 1; j <= n; j++) {
      const wordCount = j - i;
      if (wordCount > maxWords) break;

      const wordsSlice = measuredWords.slice(i, j);
      const width = calculateLineWidth(wordsSlice, spaceWidth);

      // Cost calculation
      let penalty = 0;
      if (width > safeAreaWidth) {
        // Overflow: allowed if single word is wider than safe area, but penalized
        penalty = 100000 + Math.pow(width - safeAreaWidth, 2);
      } else {
        // Balanced slack penalty (prefers similar line lengths)
        const slack = safeAreaWidth - width;
        penalty = Math.pow(slack / 100, 2);
      }

      // ORPHAN PENALTY:
      // If this is the last line (j === n) and i > 0 and it has only 1 word, penalize heavily!
      if (j === n && i > 0 && wordCount === 1) {
        penalty += 200000;
      }

      const totalCost = dp[i] + penalty;
      if (totalCost < dp[j]) {
        // Check line count limit
        const nextLines = lineCount[i] + 1;
        if (nextLines <= maxLines || dp[j] === INF) {
          dp[j] = totalCost;
          parent[j] = i;
          lineCount[j] = nextLines;
        }
      }
    }
  }

  // If DP found a valid partition within line count, reconstruct lines
  if (parent[n] !== -1 && lineCount[n] <= maxLines) {
    const lines: MeasuredWord[][] = [];
    let curr = n;
    while (curr > 0) {
      const p = parent[curr];
      lines.unshift(measuredWords.slice(p, curr));
      curr = p;
    }
    return { lines };
  }

  // Fallback: Greedy line breaker with post-processing orphan fix
  return greedyLineBreakWithOrphanFix(measuredWords, safeAreaWidth, spaceWidth, maxWords, maxLines);
}

/**
 * Fallback greedy breaker with orphan avoidance.
 */
function greedyLineBreakWithOrphanFix(
  measuredWords: MeasuredWord[],
  safeAreaWidth: number,
  spaceWidth: number,
  maxWords: number,
  maxLines: number
): BreakResult {
  const lines: MeasuredWord[][] = [];
  let currentLine: MeasuredWord[] = [];
  let currentWidth = 0;

  for (const mw of measuredWords) {
    const wordWidth = mw.width * mw.scale;
    const additionalWidth = currentLine.length > 0 ? spaceWidth + wordWidth : wordWidth;

    if (
      currentLine.length > 0 &&
      (currentWidth + additionalWidth > safeAreaWidth || currentLine.length >= maxWords)
    ) {
      lines.push(currentLine);
      currentLine = [mw];
      currentWidth = wordWidth;
    } else {
      currentLine.push(mw);
      currentWidth += additionalWidth;
    }
  }

  if (currentLine.length > 0) {
    lines.push(currentLine);
  }

  // Post-processing orphan fix:
  // If the last line has 1 word and previous line has >= 3 words, borrow 1 word
  if (lines.length > 1) {
    const lastLine = lines[lines.length - 1];
    const prevLine = lines[lines.length - 2];
    if (lastLine.length === 1 && prevLine.length >= 3) {
      const borrowedWord = prevLine.pop()!;
      lastLine.unshift(borrowedWord);
    }
  }

  return { lines };
}
