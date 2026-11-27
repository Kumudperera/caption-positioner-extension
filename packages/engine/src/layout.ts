/**
 * Layout computation engine:
 * Computes coordinates (x, y, scale) for all words in each caption line.
 * Implements centering, RTL, CJK, auto-fit, and vertical anchoring.
 */

import {
  CaptionLayout,
  FrameDimensions,
  LayoutConfig,
  LayoutLine,
  LayoutWord,
  WordInput,
  MeasureFn
} from "./types.js";
import { resolveDirection } from "./utils.js";
import { measureWords, calculateLineWidth, breakLines, MeasuredWord } from "./line-breaker.js";
import { applyDisplayModeTiming } from "./timing.js";

/**
 * Computes layout coordinates for a single caption (group of words).
 */
export function layoutCaption(
  captionWords: WordInput[],
  captionIndex: number,
  measure: MeasureFn,
  frame: FrameDimensions,
  config: LayoutConfig
): CaptionLayout {
  if (captionWords.length === 0) {
    return {
      captionIndex,
      start: 0,
      end: 0,
      lines: [],
      words: [],
      bbox: { x: 0, y: 0, width: 0, height: 0 }
    };
  }

  const captionStart = captionWords[0].start;
  const captionEnd = captionWords[captionWords.length - 1].end;
  const direction = resolveDirection(captionWords, config.direction);
  const safeAreaWidth = frame.width * (config.safeAreaWidthPct / 100);

  // Measure all words and get space width
  const { measuredWords, spaceWidth } = measureWords(captionWords, measure, config);

  // If displayMode is "one-word", each word is its own independent line centered at frame center
  if (config.displayMode === "one-word") {
    return layoutOneWordCaption(
      measuredWords,
      captionIndex,
      captionStart,
      captionEnd,
      frame,
      safeAreaWidth,
      config
    );
  }

  // Break caption into balanced lines
  const { lines: brokenLines } = breakLines(measuredWords, safeAreaWidth, spaceWidth, config);

  // Calculate line heights and total caption block height
  const lineHeights: number[] = [];
  const lineAutoFitScales: number[] = [];
  const lineWidths: number[] = [];

  for (const lineWords of brokenLines) {
    const rawLineWidth = calculateLineWidth(lineWords, spaceWidth);
    let autoFitScale = 1.0;

    // Rule 7: Auto-fit: if line is wider than safe area, scale down uniformly
    if (rawLineWidth > safeAreaWidth && rawLineWidth > 0) {
      autoFitScale = safeAreaWidth / rawLineWidth;
    }

    let maxWordHeight = 0;
    for (const mw of lineWords) {
      if (mw.height > maxWordHeight) {
        maxWordHeight = mw.height;
      }
    }
    // Fallback height if measure returned 0
    if (maxWordHeight === 0) maxWordHeight = 40;

    const scaledLineHeight = maxWordHeight * autoFitScale * config.lineHeight;

    lineHeights.push(scaledLineHeight);
    lineAutoFitScales.push(autoFitScale);
    lineWidths.push(rawLineWidth * autoFitScale);
  }

  // Calculate vertical anchor starting position
  const totalCaptionHeight = lineHeights.reduce((sum, h) => sum + h, 0);
  let anchorBaseY = 0;

  switch (config.verticalAnchor) {
    case "top":
      anchorBaseY = frame.height * 0.1; // Default top margin
      break;
    case "bottom":
      anchorBaseY = frame.height * 0.9; // Default bottom margin
      break;
    case "middle":
    default:
      anchorBaseY = frame.height * 0.5;
      break;
  }

  // Apply vertical offset
  anchorBaseY += frame.height * (config.verticalOffsetPct / 100);

  // Determine top of first line based on anchor mode
  let firstLineTopY = 0;
  if (config.verticalAnchor === "middle") {
    firstLineTopY = anchorBaseY - totalCaptionHeight / 2;
  } else if (config.verticalAnchor === "top") {
    firstLineTopY = anchorBaseY;
  } else {
    // "bottom": anchorBaseY represents bottom of caption block
    firstLineTopY = anchorBaseY - totalCaptionHeight;
  }

  // Build LayoutLines and LayoutWords
  const resultLines: LayoutLine[] = [];
  const allCaptionWords: LayoutWord[] = [];

  let currentLineTopY = firstLineTopY;

  for (let lineIdx = 0; lineIdx < brokenLines.length; lineIdx++) {
    const lineWords = brokenLines[lineIdx];
    const autoFitScale = lineAutoFitScales[lineIdx];
    const effectiveLineWidth = lineWidths[lineIdx];
    const lineH = lineHeights[lineIdx];
    const lineCenterY = currentLineTopY + lineH / 2;

    const layoutWordsInLine: LayoutWord[] = [];
    const scaledSpaceWidth = spaceWidth * autoFitScale;

    if (direction === "rtl") {
      // RTL: Place words from right to left
      const lineRightEdge = (frame.width + effectiveLineWidth) / 2;
      let currX = lineRightEdge;

      for (let wordIdx = 0; wordIdx < lineWords.length; wordIdx++) {
        const mw = lineWords[wordIdx];
        const scaledWordWidth = mw.width * mw.scale * autoFitScale;
        const wordCenterX = currX - scaledWordWidth / 2;

        const lw: LayoutWord = {
          text: mw.input.text,
          start: mw.input.start,
          end: mw.input.end,
          x: Math.round(wordCenterX * 100) / 100,
          y: Math.round(lineCenterY * 100) / 100,
          width: mw.width,
          height: mw.height,
          scale: Math.round(mw.scale * autoFitScale * 1000) / 1000,
          lineScale: Math.round(autoFitScale * 1000) / 1000,
          wordScale: mw.scale,
          style: mw.input.style,
          isEmphasis: mw.input.style?.isEmphasis || (mw.scale > 1.05),
          visibleStart: mw.input.start,
          visibleEnd: captionEnd,
          lineIndex: lineIdx,
          wordIndexInLine: wordIdx,
          captionIndex
        };

        layoutWordsInLine.push(lw);
        allCaptionWords.push(lw);

        currX -= scaledWordWidth + scaledSpaceWidth;
      }
    } else {
      // LTR: Place words from left to right
      const lineLeftEdge = (frame.width - effectiveLineWidth) / 2;
      let currX = lineLeftEdge;

      for (let wordIdx = 0; wordIdx < lineWords.length; wordIdx++) {
        const mw = lineWords[wordIdx];
        const scaledWordWidth = mw.width * mw.scale * autoFitScale;
        const wordCenterX = currX + scaledWordWidth / 2;

        const lw: LayoutWord = {
          text: mw.input.text,
          start: mw.input.start,
          end: mw.input.end,
          x: Math.round(wordCenterX * 100) / 100,
          y: Math.round(lineCenterY * 100) / 100,
          width: mw.width,
          height: mw.height,
          scale: Math.round(mw.scale * autoFitScale * 1000) / 1000,
          lineScale: Math.round(autoFitScale * 1000) / 1000,
          wordScale: mw.scale,
          style: mw.input.style,
          isEmphasis: mw.input.style?.isEmphasis || (mw.scale > 1.05),
          visibleStart: mw.input.start,
          visibleEnd: captionEnd,
          lineIndex: lineIdx,
          wordIndexInLine: wordIdx,
          captionIndex
        };

        layoutWordsInLine.push(lw);
        allCaptionWords.push(lw);

        currX += scaledWordWidth + scaledSpaceWidth;
      }
    }

    resultLines.push({
      lineIndex: lineIdx,
      words: layoutWordsInLine,
      width: Math.round(effectiveLineWidth * 100) / 100,
      height: Math.round(lineH * 100) / 100,
      scale: Math.round(autoFitScale * 1000) / 1000,
      y: Math.round(lineCenterY * 100) / 100
    });

    currentLineTopY += lineH;
  }

  // Apply displayMode timing to words
  applyDisplayModeTiming(allCaptionWords, captionStart, captionEnd, config.displayMode);

  // Compute overall bounding box
  const minX = Math.min(...resultLines.map((l) => (frame.width - l.width) / 2));
  const maxW = Math.max(...resultLines.map((l) => l.width));

  return {
    captionIndex,
    start: captionStart,
    end: captionEnd,
    lines: resultLines,
    words: allCaptionWords,
    bbox: {
      x: Math.round(minX * 100) / 100,
      y: Math.round(firstLineTopY * 100) / 100,
      width: Math.round(maxW * 100) / 100,
      height: Math.round(totalCaptionHeight * 100) / 100
    }
  };
}

/**
 * Special handler for "one-word" display mode:
 * Each word is rendered centered individually.
 */
function layoutOneWordCaption(
  measuredWords: MeasuredWord[],
  captionIndex: number,
  captionStart: number,
  captionEnd: number,
  frame: FrameDimensions,
  safeAreaWidth: number,
  config: LayoutConfig
): CaptionLayout {
  let anchorBaseY = frame.height * 0.5;
  if (config.verticalAnchor === "top") anchorBaseY = frame.height * 0.1;
  if (config.verticalAnchor === "bottom") anchorBaseY = frame.height * 0.9;
  anchorBaseY += frame.height * (config.verticalOffsetPct / 100);

  const words: LayoutWord[] = [];
  const lines: LayoutLine[] = [];

  for (let i = 0; i < measuredWords.length; i++) {
    const mw = measuredWords[i];
    const wordWidth = mw.width * mw.scale;
    let autoFitScale = 1.0;

    if (wordWidth > safeAreaWidth && wordWidth > 0) {
      autoFitScale = safeAreaWidth / wordWidth;
    }

    const scaledWidth = wordWidth * autoFitScale;
    const wordHeight = (mw.height || 40) * autoFitScale * config.lineHeight;

    const lw: LayoutWord = {
      text: mw.input.text,
      start: mw.input.start,
      end: mw.input.end,
      x: Math.round((frame.width / 2) * 100) / 100, // Word center point
      y: Math.round(anchorBaseY * 100) / 100,
      width: mw.width,
      height: mw.height,
      scale: Math.round(mw.scale * autoFitScale * 1000) / 1000,
      lineScale: Math.round(autoFitScale * 1000) / 1000,
      wordScale: mw.scale,
      style: mw.input.style,
      isEmphasis: mw.input.style?.isEmphasis || (mw.scale > 1.05),
      visibleStart: mw.input.start,
      visibleEnd: mw.input.end,
      lineIndex: i,
      wordIndexInLine: 0,
      captionIndex
    };

    words.push(lw);
    lines.push({
      lineIndex: i,
      words: [lw],
      width: Math.round(scaledWidth * 100) / 100,
      height: Math.round(wordHeight * 100) / 100,
      scale: Math.round(autoFitScale * 1000) / 1000,
      y: Math.round(anchorBaseY * 100) / 100
    });
  }

  return {
    captionIndex,
    start: captionStart,
    end: captionEnd,
    lines,
    words,
    bbox: {
      x: Math.round((frame.width / 2 - safeAreaWidth / 2) * 100) / 100,
      y: Math.round((anchorBaseY - 30) * 100) / 100,
      width: Math.round(safeAreaWidth * 100) / 100,
      height: 60
    }
  };
}
