import { describe, it, expect } from "vitest";
import {
  computeCaptionLayout,
  MeasureFn,
  FrameDimensions,
  WordInput,
  WordStyle
} from "../src/index.js";

/**
 * Predictable mock measure function:
 * - Each character has a base width of 10px
 * - Base height is 40px
 * - Scales with style fontSize if provided
 */
const mockMeasure: MeasureFn = (text: string, style?: WordStyle) => {
  const baseCharWidth = 10;
  const baseHeight = 40;
  const fontMultiplier = style?.fontSize ? style.fontSize / 40 : 1.0;

  return {
    width: text.length * baseCharWidth * fontMultiplier,
    height: baseHeight * fontMultiplier
  };
};

const HD_FRAME: FrameDimensions = { width: 1920, height: 1080 };
const VERTICAL_FRAME: FrameDimensions = { width: 1080, height: 1920 };

describe("Caption Layout Engine - Core Test Suite", () => {
  // 1. Single word
  it("Scenario 1: Single word is centered horizontally and anchored properly", () => {
    const words: WordInput[] = [{ text: "Hello", start: 0.0, end: 0.5 }];
    const layouts = computeCaptionLayout(words, mockMeasure, HD_FRAME, {
      verticalAnchor: "middle",
      verticalOffsetPct: 0
    });

    expect(layouts).toHaveLength(1);
    const caption = layouts[0];
    expect(caption.lines).toHaveLength(1);
    expect(caption.words).toHaveLength(1);

    const word = caption.words[0];
    expect(word.text).toBe("Hello");
    // "Hello" is 5 chars * 10 = 50px width. Center should be at frame.width / 2 (960)
    expect(word.x).toBe(960);
    // Middle anchor at 1080 / 2 = 540
    expect(word.y).toBe(540);
    expect(word.scale).toBe(1.0);
  });

  // 2. Wrapping
  it("Scenario 2: Line wrapping triggers when words exceed the safe area width", () => {
    // 80% of 1080 frame width = 864px
    // Words with total width > 864px should wrap to multiple lines
    const words: WordInput[] = [
      { text: "WordOneIsVeryLongIndeed", start: 0.0, end: 0.4 }, // 23 chars * 10 = 230px
      { text: "WordTwoIsEquallyLongToo", start: 0.4, end: 0.8 }, // 23 chars * 10 = 230px
      { text: "WordThreeTakesMoreSpace", start: 0.8, end: 1.2 }, // 23 chars * 10 = 230px
      { text: "WordFourPushesLineOver", start: 1.2, end: 1.6 },  // 22 chars * 10 = 220px
      { text: "WordFiveIsOnTheNextLine", start: 1.6, end: 2.0 }  // 23 chars * 10 = 230px
    ];

    const layouts = computeCaptionLayout(words, mockMeasure, VERTICAL_FRAME, {
      safeAreaWidthPct: 60, // 60% of 1080 = 648px
      maxWordsPerLine: 5,
      maxLinesPerCaption: 3
    });

    expect(layouts).toHaveLength(1);
    const caption = layouts[0];
    expect(caption.lines.length).toBeGreaterThan(1);

    // Each line should not exceed the safe area width (unless a single word overflows)
    const safeAreaWidth = 1080 * 0.6;
    for (const line of caption.lines) {
      expect(line.width).toBeLessThanOrEqual(safeAreaWidth);
    }
  });

  // 3. Orphan word avoidance
  it("Scenario 3: Avoids orphan words by balancing lines", () => {
    // 6 words: A naive greedy breaker might place 5 words on line 1 and leave 1 orphan word on line 2.
    // The balanced breaker should distribute them evenly (e.g., 3 + 3 or 4 + 2).
    const words: WordInput[] = [
      { text: "The", start: 0.0, end: 0.2 },
      { text: "quick", start: 0.2, end: 0.4 },
      { text: "brown", start: 0.4, end: 0.6 },
      { text: "fox", start: 0.6, end: 0.8 },
      { text: "jumps", start: 0.8, end: 1.0 },
      { text: "over", start: 1.0, end: 1.2 }
    ];

    // Frame safe width where 5 words barely fit (width ~ 220px), but 6 words don't
    const customFrame: FrameDimensions = { width: 300, height: 400 };
    const layouts = computeCaptionLayout(words, mockMeasure, customFrame, {
      safeAreaWidthPct: 80, // safe area = 240px
      maxWordsPerLine: 5,
      maxLinesPerCaption: 2
    });

    expect(layouts).toHaveLength(1);
    const caption = layouts[0];
    expect(caption.lines).toHaveLength(2);

    // Ensure the last line is not an orphan with just 1 word
    const lastLine = caption.lines[caption.lines.length - 1];
    expect(lastLine.words.length).toBeGreaterThanOrEqual(2);
  });

  // 4. Long word wider than safe area (auto-fit scale down)
  it("Scenario 4: Auto-fit scales down words wider than the safe area", () => {
    // A single word of 100 characters = 1000px wide
    // Safe area width = 80% of 1000px frame = 800px
    const frame: FrameDimensions = { width: 1000, height: 1000 };
    const longWord = "SupercalifragilisticexpialidociousAndEvenLongerToExceedAnySafeAreaPossibleEverywhere";
    const words: WordInput[] = [{ text: longWord, start: 0.0, end: 1.0 }];

    const layouts = computeCaptionLayout(words, mockMeasure, frame, {
      safeAreaWidthPct: 80 // safeAreaWidth = 800
    });

    expect(layouts).toHaveLength(1);
    const caption = layouts[0];
    const word = caption.words[0];

    // Word should have been scaled down so its effective width fits in 800px
    expect(word.scale).toBeLessThan(1.0);
    const effectiveWidth = word.width * word.scale;
    expect(effectiveWidth).toBeLessThanOrEqual(800.01);
  });

  // 5. Emphasis scale
  it("Scenario 5: Emphasis words with custom scale or font size are measured and spaced correctly", () => {
    const words: WordInput[] = [
      { text: "This", start: 0.0, end: 0.2 },
      { text: "is", start: 0.2, end: 0.4 },
      { text: "HUGE", start: 0.4, end: 0.8, style: { scale: 1.5, isEmphasis: true } },
      { text: "news", start: 0.8, end: 1.0 }
    ];

    const layouts = computeCaptionLayout(words, mockMeasure, HD_FRAME);
    const caption = layouts[0];
    const hugeWord = caption.words.find((w) => w.text === "HUGE");

    expect(hugeWord).toBeDefined();
    expect(hugeWord!.isEmphasis).toBe(true);
    expect(hugeWord!.wordScale).toBe(1.5);
    expect(hugeWord!.scale).toBe(1.5);

    // Verify words don't collide: next word center must be after hugeWord edge
    const newsWord = caption.words.find((w) => w.text === "news");
    const hugeRightEdge = hugeWord!.x + (hugeWord!.width * hugeWord!.scale) / 2;
    const newsLeftEdge = newsWord!.x - (newsWord!.width * newsWord!.scale) / 2;

    expect(newsLeftEdge).toBeGreaterThan(hugeRightEdge);
  });

  // 6. RTL languages (Arabic, Hebrew)
  it("Scenario 6: RTL languages place words from right to left", () => {
    const words: WordInput[] = [
      { text: "مرحبا", start: 0.0, end: 0.5 }, // Word 1 (spoken first, should be on the right)
      { text: "بالعالم", start: 0.5, end: 1.0 }  // Word 2 (spoken second, should be to the left of word 1)
    ];

    const layouts = computeCaptionLayout(words, mockMeasure, HD_FRAME, {
      direction: "auto" // Auto-detect Arabic as RTL
    });

    expect(layouts).toHaveLength(1);
    const caption = layouts[0];
    expect(caption.words).toHaveLength(2);

    const firstWord = caption.words[0];
    const secondWord = caption.words[1];

    // In RTL, the first spoken word is at the right, so firstWord.x > secondWord.x
    expect(firstWord.x).toBeGreaterThan(secondWord.x);
  });

  // 7. CJK string handling
  it("Scenario 7: CJK mode handles text without space separation", () => {
    const words: WordInput[] = [
      { text: "我", start: 0.0, end: 0.2 },
      { text: "爱", start: 0.2, end: 0.4 },
      { text: "编", start: 0.4, end: 0.6 },
      { text: "程", start: 0.6, end: 0.8 }
    ];

    const layouts = computeCaptionLayout(words, mockMeasure, HD_FRAME, {
      scriptMode: "cjk"
    });

    expect(layouts).toHaveLength(1);
    const caption = layouts[0];
    expect(caption.lines).toHaveLength(1);

    const line = caption.lines[0];
    // In CJK mode, total line width is strictly the sum of characters (4 chars * 10px = 40px, no space width)
    expect(line.width).toBe(40);
  });

  // 8. Pause split
  it("Scenario 8: Pauses exceeding pauseBreakMs split words into separate captions", () => {
    const words: WordInput[] = [
      { text: "First", start: 0.0, end: 0.3 },
      { text: "phrase", start: 0.3, end: 0.6 },
      // 800ms silence gap (0.6 to 1.4)
      { text: "Second", start: 1.4, end: 1.7 },
      { text: "phrase", start: 1.7, end: 2.0 }
    ];

    const layouts = computeCaptionLayout(words, mockMeasure, HD_FRAME, {
      pauseBreakMs: 500 // threshold is 500ms
    });

    expect(layouts).toHaveLength(2);
    expect(layouts[0].words.map((w) => w.text)).toEqual(["First", "phrase"]);
    expect(layouts[1].words.map((w) => w.text)).toEqual(["Second", "phrase"]);
  });

  // 9. Punctuation split
  it("Scenario 9: Sentence-ending punctuation splits into a new caption", () => {
    const words: WordInput[] = [
      { text: "Hello!", start: 0.0, end: 0.4 },
      { text: "How", start: 0.4, end: 0.6 },
      { text: "are", start: 0.6, end: 0.8 },
      { text: "you?", start: 0.8, end: 1.0 },
      { text: "I", start: 1.0, end: 1.2 },
      { text: "am", start: 1.2, end: 1.4 },
      { text: "great.", start: 1.4, end: 1.6 }
    ];

    const layouts = computeCaptionLayout(words, mockMeasure, HD_FRAME, {
      breakOnPunctuation: true,
      pauseBreakMs: 10000 // High pause threshold so only punctuation splits
    });

    expect(layouts).toHaveLength(3);
    expect(layouts[0].words.map((w) => w.text)).toEqual(["Hello!"]);
    expect(layouts[1].words.map((w) => w.text)).toEqual(["How", "are", "you?"]);
    expect(layouts[2].words.map((w) => w.text)).toEqual(["I", "am", "great."]);
  });

  // 10. Display modes
  it("Scenario 10: Supports one-word, highlight, and build display modes in timing", () => {
    const words: WordInput[] = [
      { text: "One", start: 1.0, end: 1.5 },
      { text: "Two", start: 1.5, end: 2.0 },
      { text: "Three", start: 2.0, end: 2.5 }
    ];

    // 10a. "build" mode: words appear at word.start and stay until caption.end
    const buildLayouts = computeCaptionLayout(words, mockMeasure, HD_FRAME, {
      displayMode: "build"
    });
    const buildWords = buildLayouts[0].words;
    expect(buildWords[0].visibleStart).toBe(1.0);
    expect(buildWords[0].visibleEnd).toBe(2.5);
    expect(buildWords[1].visibleStart).toBe(1.5);
    expect(buildWords[1].visibleEnd).toBe(2.5);

    // 10b. "one-word" mode: only active word is visible, each word is individually centered
    const oneWordLayouts = computeCaptionLayout(words, mockMeasure, HD_FRAME, {
      displayMode: "one-word"
    });
    const oneWords = oneWordLayouts[0].words;
    for (const w of oneWords) {
      expect(w.visibleStart).toBe(w.start);
      expect(w.visibleEnd).toBe(w.end);
      expect(w.x).toBe(HD_FRAME.width / 2); // Centered horizontally
    }

    // 10c. "highlight" mode: entire caption visible, active word timing flags
    const highlightLayouts = computeCaptionLayout(words, mockMeasure, HD_FRAME, {
      displayMode: "highlight"
    });
    const hlWords = highlightLayouts[0].words;
    for (const w of hlWords) {
      expect(w.visibleStart).toBe(1.0);
      expect(w.visibleEnd).toBe(2.5);
    }
  });

  // 11. Edge cases: empty words, inverted timestamps, vertical 1080x1920 layout
  it("Scenario 11: Handles edge cases cleanly (empty strings, zero duration, vertical frame)", () => {
    const edgeWords: WordInput[] = [
      { text: "   ", start: 0.0, end: 0.2 }, // Empty whitespace token
      { text: "Valid", start: 0.5, end: 0.1 }, // Inverted timestamps
      { text: "", start: 0.6, end: 0.8 },      // Zero-length string
      { text: "A", start: 0.8, end: 0.8 }       // Zero duration word
    ];

    const layouts = computeCaptionLayout(edgeWords, mockMeasure, VERTICAL_FRAME, {
      verticalAnchor: "bottom",
      verticalOffsetPct: -5 // 5% above bottom
    });

    expect(layouts).toHaveLength(1);
    const caption = layouts[0];
    expect(caption.words.map((w) => w.text)).toEqual(["Valid", "A"]);

    // Inverted timestamps are normalized
    expect(caption.words[0].end).toBeGreaterThanOrEqual(caption.words[0].start);
    // Zero duration word gets positive duration
    expect(caption.words[1].end).toBeGreaterThan(caption.words[1].start);

    // Bottom vertical anchor on vertical comp (height 1920)
    // Anchor should be around 1920 * 0.9 - 1920 * 0.05 = 1632
    expect(caption.lines[0].y).toBeGreaterThan(1500);
  });
});
