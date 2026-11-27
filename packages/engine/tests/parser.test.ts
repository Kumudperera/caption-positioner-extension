import { describe, it, expect } from "vitest";
import { parseTranscriptJson, parseSrt } from "../src/parser.js";

describe("Transcript Parsers", () => {
  it("Parses standard word array JSON", () => {
    const raw = JSON.stringify([
      { text: "Hello", start: 0.1, end: 0.5 },
      { text: "world", start: 0.5, end: 0.9, style: { scale: 1.2 } }
    ]);

    const words = parseTranscriptJson(raw);
    expect(words).toHaveLength(2);
    expect(words[0].text).toBe("Hello");
    expect(words[0].start).toBe(0.1);
    expect(words[1].style?.scale).toBe(1.2);
  });

  it("Parses Whisper verbose format with segments", () => {
    const whisper = JSON.stringify({
      text: "Testing speech engine",
      segments: [
        {
          id: 0,
          words: [
            { word: "Testing", start: 1.0, end: 1.4 },
            { word: "speech", start: 1.4, end: 1.8 }
          ]
        },
        {
          id: 1,
          words: [{ word: "engine", start: 2.0, end: 2.5 }]
        }
      ]
    });

    const words = parseTranscriptJson(whisper);
    expect(words).toHaveLength(3);
    expect(words.map((w) => w.text)).toEqual(["Testing", "speech", "engine"]);
    expect(words[0].start).toBe(1.0);
    expect(words[2].end).toBe(2.5);
  });

  it("Parses SRT files and distributes timing proportionally", () => {
    const srt = `1
00:00:01,000 --> 00:00:03,000
Quick brown fox

2
00:00:03,500 --> 00:00:05,500
Jumps high
`;

    const words = parseSrt(srt);
    expect(words).toHaveLength(5);
    expect(words.map((w) => w.text)).toEqual(["Quick", "brown", "fox", "Jumps", "high"]);

    // First word starts at 1.0s, last word of first cue ends at 3.0s
    expect(words[0].start).toBe(1.0);
    expect(words[2].end).toBe(3.0);

    // Second cue starts at 3.5s and ends at 5.5s
    expect(words[3].start).toBe(3.5);
    expect(words[4].end).toBe(5.5);
  });
});
