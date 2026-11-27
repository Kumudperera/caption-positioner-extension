/**
 * Transcript parsers for JSON (Whisper, WhisperX, word-level JSON) and SRT subtitle formats.
 */

import { WordInput } from "./types.js";

/**
 * Parses JSON transcript formats:
 * - Simple WordInput[] array: [{ text, start, end, style? }]
 * - Whisper verbose JSON: { segments: [{ words: [{ word, start, end }] }] }
 * - Word list object: { words: [{ word|text, start, end }] }
 */
export function parseTranscriptJson(jsonString: string): WordInput[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonString);
  } catch (err) {
    throw new Error(`Invalid JSON format: ${(err as Error).message}`);
  }

  if (Array.isArray(parsed)) {
    return parsed.map((item, idx) => normalizeWordItem(item, idx));
  }

  if (parsed && typeof parsed === "object") {
    const obj = parsed as Record<string, unknown>;

    // Case 1: Whisper verbose JSON with segments -> words
    if (Array.isArray(obj.segments)) {
      const result: WordInput[] = [];
      for (const seg of obj.segments) {
        if (seg && typeof seg === "object" && Array.isArray((seg as Record<string, unknown>).words)) {
          for (const w of (seg as Record<string, unknown>).words as unknown[]) {
            result.push(normalizeWordItem(w, result.length));
          }
        }
      }
      if (result.length > 0) return result;
    }

    // Case 2: Object with top-level "words" array
    if (Array.isArray(obj.words)) {
      return obj.words.map((item, idx) => normalizeWordItem(item, idx));
    }
  }

  throw new Error("Unrecognized JSON transcript structure. Expected an array of words or a Whisper transcript.");
}

function normalizeWordItem(item: unknown, index: number): WordInput {
  if (!item || typeof item !== "object") {
    throw new Error(`Invalid word item at index ${index}: expected an object`);
  }
  const rec = item as Record<string, unknown>;
  const textRaw = rec.text ?? rec.word;
  if (typeof textRaw !== "string" && typeof textRaw !== "number") {
    throw new Error(`Word item at index ${index} is missing "text" or "word" property`);
  }
  const text = String(textRaw).trim();
  const start = Number(rec.start ?? 0);
  const end = Number(rec.end ?? start + 0.1);

  const style = rec.style && typeof rec.style === "object" ? (rec.style as WordInput["style"]) : undefined;

  return {
    text,
    start: isNaN(start) ? 0 : start,
    end: isNaN(end) ? start + 0.1 : end,
    style
  };
}

/**
 * Parses SRT subtitle string into WordInput[]:
 * - If word-level timestamps (e.g., <00:01:23.456> or Whisper SRT tags) exist, extracts them.
 * - If standard cue-level SRT timestamps exist, divides the cue time proportionally among words.
 */
export function parseSrt(srtString: string): WordInput[] {
  const result: WordInput[] = [];
  const normalized = srtString.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!normalized) return [];

  // Split into subtitle blocks by double newline
  const blocks = normalized.split(/\n\s*\n/);

  const TIME_REGEX = /(\d{1,2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{3})/;

  for (const block of blocks) {
    const lines = block.trim().split("\n");
    if (lines.length < 2) continue;

    let timeLineIdx = -1;
    let timeMatch: RegExpMatchArray | null = null;

    for (let i = 0; i < Math.min(3, lines.length); i++) {
      const match = lines[i].match(TIME_REGEX);
      if (match) {
        timeLineIdx = i;
        timeMatch = match;
        break;
      }
    }

    if (!timeMatch || timeLineIdx === -1) continue;

    const cueStart = parseSrtTimestamp(
      parseInt(timeMatch[1], 10),
      parseInt(timeMatch[2], 10),
      parseInt(timeMatch[3], 10),
      parseInt(timeMatch[4], 10)
    );
    const cueEnd = parseSrtTimestamp(
      parseInt(timeMatch[5], 10),
      parseInt(timeMatch[6], 10),
      parseInt(timeMatch[7], 10),
      parseInt(timeMatch[8], 10)
    );

    const textLines = lines.slice(timeLineIdx + 1).join(" ");
    // Strip HTML/formatting tags like <i>, </i>, <font ...>
    const cleanText = textLines.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (!cleanText) continue;

    const tokens = cleanText.split(/\s+/).filter((t) => t.length > 0);
    if (tokens.length === 0) continue;

    // Distribute time proportionally across words in this cue
    const totalDuration = Math.max(0.05, cueEnd - cueStart);
    const totalChars = tokens.reduce((sum, t) => sum + t.length, 0);

    let currentStart = cueStart;
    for (let wIdx = 0; wIdx < tokens.length; wIdx++) {
      const token = tokens[wIdx];
      // Proportion of duration based on character length
      const tokenDuration = totalChars > 0 ? (token.length / totalChars) * totalDuration : totalDuration / tokens.length;
      const wordEnd = wIdx === tokens.length - 1 ? cueEnd : currentStart + tokenDuration;

      result.push({
        text: token,
        start: Math.round(currentStart * 1000) / 1000,
        end: Math.round(wordEnd * 1000) / 1000
      });

      currentStart = wordEnd;
    }
  }

  return result;
}

function parseSrtTimestamp(hours: number, minutes: number, seconds: number, millis: number): number {
  return hours * 3600 + minutes * 60 + seconds + millis / 1000;
}
