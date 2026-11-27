/**
 * Core type definitions for the host-independent caption layout engine.
 */

export type VerticalAnchor = "top" | "middle" | "bottom";
export type TextDirection = "ltr" | "rtl" | "auto";
export type ScriptMode = "spaced" | "cjk";
export type DisplayMode = "one-word" | "highlight" | "build";

export interface WordStyle {
  fontFamily?: string;
  fontSize?: number;
  scale?: number;          // e.g. 1.25 for emphasized words
  tracking?: number;
  isEmphasis?: boolean;
}

export interface WordInput {
  text: string;
  start: number;           // in seconds
  end: number;             // in seconds
  style?: WordStyle;
}

export interface MeasureResult {
  width: number;
  height: number;
}

/**
 * Injected measuring function.
 * Returns the unscaled width and height of the given text with its applied style.
 */
export type MeasureFn = (text: string, style?: WordStyle) => MeasureResult;

export interface FrameDimensions {
  width: number;
  height: number;
}

export interface LayoutConfig {
  /** Maximum words per line before forcing a wrap */
  maxWordsPerLine: number;
  /** Maximum lines allowed per caption before splitting into a new caption */
  maxLinesPerCaption: number;
  /** Percentage of frame width reserved for caption text. Default: 80 */
  safeAreaWidthPct: number;
  /** Optional custom space width between words. If omitted, measured via measure(" ") */
  wordSpacing?: number;
  /** Leading multiplier applied to line height (e.g., 1.2) */
  lineHeight: number;
  /** Vertical anchor placement relative to the frame: top, middle, or bottom */
  verticalAnchor: VerticalAnchor;
  /** Vertical offset as a percentage of frame height (positive moves down) */
  verticalOffsetPct: number;
  /** Gap between words (in milliseconds) exceeding this will trigger a new caption */
  pauseBreakMs: number;
  /** If true, splits into a new caption when punctuation (., !, ?) is encountered */
  breakOnPunctuation: boolean;
  /** Text flow direction */
  direction: TextDirection;
  /** Script mode: spaced (Latin, Cyrillic, etc.) or cjk (Chinese, Japanese, Korean) */
  scriptMode: ScriptMode;
  /** Display mode in the timing data: one-word, highlight, or build */
  displayMode: DisplayMode;
}

export interface LayoutWord {
  text: string;
  start: number;
  end: number;
  /** Word center coordinate on X axis */
  x: number;
  /** Word center coordinate on Y axis */
  y: number;
  /** Measured unscaled width */
  width: number;
  /** Measured unscaled height */
  height: number;
  /** Total scale factor applied to this word (word scale * line autoFitScale) */
  scale: number;
  /** Line-level auto-fit scale */
  lineScale: number;
  /** Effective word-level emphasis scale */
  wordScale: number;
  style?: WordStyle;
  isEmphasis?: boolean;
  /** Time when word becomes visible */
  visibleStart: number;
  /** Time when word disappears */
  visibleEnd: number;
  lineIndex: number;
  wordIndexInLine: number;
  captionIndex: number;
}

export interface LayoutLine {
  lineIndex: number;
  words: LayoutWord[];
  /** Total width of the line including word spacing */
  width: number;
  /** Maximum height of the line */
  height: number;
  /** Scale factor applied to the line to fit inside the safe area (<= 1.0) */
  scale: number;
  /** Center Y coordinate of the line */
  y: number;
}

export interface CaptionLayout {
  captionIndex: number;
  start: number;
  end: number;
  lines: LayoutLine[];
  /** Flattened array of all words in this caption for simple AE layer creation */
  words: LayoutWord[];
  /** Bounding box of the entire caption */
  bbox: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}

/** Default layout configuration */
export const DEFAULT_LAYOUT_CONFIG: LayoutConfig = {
  maxWordsPerLine: 6,
  maxLinesPerCaption: 2,
  safeAreaWidthPct: 80,
  lineHeight: 1.2,
  verticalAnchor: "middle",
  verticalOffsetPct: 0,
  pauseBreakMs: 500,
  breakOnPunctuation: true,
  direction: "ltr",
  scriptMode: "spaced",
  displayMode: "build"
};
