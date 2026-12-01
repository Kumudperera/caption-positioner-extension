import { describe, it, expect } from "vitest";
import { parseWhisperCppJson } from "../src/whisper-runner.js";

describe("Whisper Transcription Parser", () => {
  it("Parses whisper.cpp JSON output with tokens and millisecond offsets", () => {
    const whisperCppOutput = JSON.stringify({
      transcription: [
        {
          timestamps: { from: "00:00:00,100", to: "00:00:01,200" },
          offsets: { from: 100, to: 1200 },
          text: "Automated video captions",
          tokens: [
            { text: "Automated", offsets: { from: 100, to: 550 } },
            { text: "video", offsets: { from: 560, to: 820 } },
            { text: "captions", offsets: { from: 830, to: 1200 } }
          ]
        }
      ]
    });

    const words = parseWhisperCppJson(whisperCppOutput);
    expect(words).toHaveLength(3);
    expect(words[0].text).toBe("Automated");
    expect(words[0].start).toBe(0.1);
    expect(words[0].end).toBe(0.55);

    expect(words[1].text).toBe("video");
    expect(words[1].start).toBe(0.56);
    expect(words[1].end).toBe(0.82);

    expect(words[2].text).toBe("captions");
    expect(words[2].start).toBe(0.83);
    expect(words[2].end).toBe(1.2);
  });

  it("Parses whisper.cpp JSON with timestamp strings (HH:MM:SS,ms)", () => {
    const whisperStringTs = JSON.stringify({
      transcription: [
        {
          text: "Quick test",
          tokens: [
            { text: "Quick", timestamps: { from: "00:00:01,000", to: "00:00:01,500" } },
            { text: "test", timestamps: { from: "00:00:01,550", to: "00:00:02,000" } }
          ]
        }
      ]
    });

    const words = parseWhisperCppJson(whisperStringTs);
    expect(words).toHaveLength(2);
    expect(words[0].start).toBe(1.0);
    expect(words[0].end).toBe(1.5);
    expect(words[1].start).toBe(1.55);
    expect(words[1].end).toBe(2.0);
  });

  it("Interpolates word timings when whisper returns segments without token breakdown", () => {
    const segmentOnly = JSON.stringify({
      transcription: [
        {
          offsets: { from: 2000, to: 4000 },
          text: "One two three four"
        }
      ]
    });

    const words = parseWhisperCppJson(segmentOnly);
    expect(words).toHaveLength(4);
    expect(words.map((w) => w.text)).toEqual(["One", "two", "three", "four"]);
    expect(words[0].start).toBe(2.0);
    expect(words[3].end).toBe(4.0);
  });

  it("Filters Whisper control tokens ([_BEG_], [_TT_684]) and merges BPE subwords", () => {
    const bpeOutput = JSON.stringify({
      transcription: [
        {
          tokens: [
            { text: "[_BEG_]", offsets: { from: 0, to: 100 } },
            { text: " He", offsets: { from: 100, to: 200 } },
            { text: "ating", offsets: { from: 140, to: 370 } },
            { text: " owners", offsets: { from: 400, to: 800 } },
            { text: ".", offsets: { from: 810, to: 850 } },
            { text: "[_TT_684]", offsets: { from: 850, to: 900 } }
          ]
        }
      ]
    });

    const words = parseWhisperCppJson(bpeOutput);
    expect(words).toEqual([
      { text: "Heating", start: 0.1, end: 0.37 },
      { text: "owners.", start: 0.4, end: 0.85 }
    ]);
  });

  it("Throws helpful error on malformed JSON", () => {
    expect(() => parseWhisperCppJson("not valid json")).toThrow("Invalid JSON output from Whisper");
  });
});
