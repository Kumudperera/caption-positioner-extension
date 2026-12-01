import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { spawn } from "child_process";
import { WordInput } from "../../engine/src/types.js";
import { parseTranscriptJson } from "../../engine/src/parser.js";
import { TranscribeOptions, TranscriptionResult } from "./types.js";

/**
 * Extracts and converts any audio or video file to 16kHz 16-bit mono WAV required by whisper.cpp.
 */
export function convertTo16kHzWav(
  inputPath: string,
  outputPath: string,
  ffmpegBinary: string = "ffmpeg"
): Promise<void> {
  let resolvedFfmpeg = ffmpegBinary;
  if (ffmpegBinary === "ffmpeg") {
    const localFfmpeg = path.resolve(process.cwd(), "bin/ffmpeg.exe");
    if (fs.existsSync(localFfmpeg)) {
      resolvedFfmpeg = localFfmpeg;
    }
  }

  return new Promise((resolve, reject) => {
    const args = [
      "-y",
      "-i", inputPath,
      "-vn",
      "-ar", "16000",
      "-ac", "1",
      "-c:a", "pcm_s16le",
      outputPath
    ];

    const proc = spawn(resolvedFfmpeg, args, { stdio: "ignore" });

    proc.on("error", (err: Error) => {
      reject(new Error(`Failed to run ffmpeg: ${err.message}. Ensure ffmpeg is installed and on your PATH.`));
    });

    proc.on("close", (code: number | null) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`ffmpeg exited with code ${code}`));
      }
    });
  });
}

/**
 * Parses whisper.cpp JSON output into normalized WordInput[].
 * Supports both whisper.cpp format and standard OpenAI whisper format.
 */
export function parseWhisperCppJson(rawJson: string): WordInput[] {
  let data: unknown;
  try {
    data = JSON.parse(rawJson);
  } catch (err) {
    throw new Error(`Invalid JSON output from Whisper: ${(err as Error).message}`);
  }

  const result: WordInput[] = [];

  // Check standard whisper verbose format
  try {
    const standardWords = parseTranscriptJson(rawJson);
    if (standardWords.length > 0) return standardWords;
  } catch {
    // Continue to whisper.cpp specific format
  }

  // whisper.cpp format: { transcription: [{ timestamps, offsets, text, tokens: [{ text, timestamps }] }] }
  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    if (Array.isArray(obj.transcription)) {
      // Real whisper.cpp BPE tokens mark new words with a leading space (e.g. " and", " cooling").
      // If no tokens in the output have leading spaces (e.g. pre-trimmed tokens), treat each token as a word.
      let hasLeadingSpaceTokens = false;
      for (const seg of obj.transcription as Record<string, unknown>[]) {
        if (Array.isArray(seg.tokens)) {
          for (const tok of seg.tokens as Record<string, unknown>[]) {
            const raw = String(tok.text ?? "");
            if (/^\s+\S/.test(raw)) {
              hasLeadingSpaceTokens = true;
              break;
            }
          }
        }
        if (hasLeadingSpaceTokens) break;
      }

      for (const seg of obj.transcription as Record<string, unknown>[]) {
        if (Array.isArray(seg.tokens)) {
          for (const tok of seg.tokens as Record<string, unknown>[]) {
            const rawText = String(tok.text ?? "");
            const trimmed = rawText.trim();
            // Skip empty tokens and Whisper internal control/timestamp tokens like [_BEG_], [_TT_684], [BLANK_AUDIO]
            if (!trimmed || /^\[.*\]$/.test(trimmed)) continue;

            let start = 0;
            let end = 0;

            if (tok.offsets && typeof tok.offsets === "object") {
              const offsets = tok.offsets as Record<string, unknown>;
              start = Number(offsets.from ?? 0) / 1000;
              end = Number(offsets.to ?? start * 1000 + 100) / 1000;
            } else if (tok.timestamps && typeof tok.timestamps === "object") {
              const ts = tok.timestamps as Record<string, unknown>;
              start = parseTimestampString(String(ts.from ?? "0"));
              end = parseTimestampString(String(ts.to ?? "0"));
            }

            if (end <= start) end = start + 0.1;

            const startsWithSpace = /^\s/.test(rawText);
            if (hasLeadingSpaceTokens && !startsWithSpace && result.length > 0) {
              // BPE continuation token (e.g. "ating" after "He", "'m" after "I", or "." after "owners")
              const prev = result[result.length - 1];
              prev.text += trimmed;
              prev.end = Math.round(Math.max(prev.end, end) * 1000) / 1000;
            } else {
              result.push({
                text: trimmed,
                start: Math.round(start * 1000) / 1000,
                end: Math.round(end * 1000) / 1000
              });
            }
          }
        } else if (seg.text) {
          // If no tokens, split text and interpolate across segment timestamps
          const segText = String(seg.text).trim();
          const tokens = segText.split(/\s+/).filter((t) => t.length > 0);
          let segStart = 0;
          let segEnd = 1;

          if (seg.offsets && typeof seg.offsets === "object") {
            const offsets = seg.offsets as Record<string, unknown>;
            segStart = Number(offsets.from ?? 0) / 1000;
            segEnd = Number(offsets.to ?? 1000) / 1000;
          }

          const dur = Math.max(0.1, segEnd - segStart);
          for (let i = 0; i < tokens.length; i++) {
            const wStart = segStart + (i / tokens.length) * dur;
            const wEnd = segStart + ((i + 1) / tokens.length) * dur;
            result.push({
              text: tokens[i],
              start: Math.round(wStart * 1000) / 1000,
              end: Math.round(wEnd * 1000) / 1000
            });
          }
        }
      }
    }
  }

  return result;
}

function parseTimestampString(ts: string): number {
  // Format: "00:00:01,234" or "00:00:01.234"
  const parts = ts.trim().replace(",", ".").split(":");
  if (parts.length === 3) {
    return parseFloat(parts[0]) * 3600 + parseFloat(parts[1]) * 60 + parseFloat(parts[2]);
  }
  return parseFloat(ts) || 0;
}

/**
 * Executes whisper.cpp to transcribe an audio file with word-level timestamps.
 */
export async function transcribeAudioFile(options: TranscribeOptions): Promise<TranscriptionResult> {
  const {
    audioPath,
    modelPath = "models/ggml-base.bin",
    whisperBinary = "whisper-cli",
    ffmpegBinary = "ffmpeg",
    language = "auto",
    tempDir = os.tmpdir()
  } = options;

  if (!fs.existsSync(audioPath)) {
    throw new Error(`Audio file not found: ${audioPath}`);
  }

  // 1. Prepare 16kHz mono WAV file
  let wavPath = audioPath;
  const isAlreadyWav = audioPath.toLowerCase().endsWith(".wav");

  if (!isAlreadyWav) {
    wavPath = path.join(tempDir, `whisper_input_${Date.now()}.wav`);
    await convertTo16kHzWav(audioPath, wavPath, ffmpegBinary);
  }

  const outputBase = path.join(tempDir, `whisper_out_${Date.now()}`);

  // Resolve local bin/whisper-cli.exe if default binary is used
  let resolvedWhisperBin = whisperBinary;
  if (whisperBinary === "whisper-cli") {
    const localBin = path.resolve(process.cwd(), "bin/whisper-cli.exe");
    if (fs.existsSync(localBin)) {
      resolvedWhisperBin = localBin;
    }
  }

  // 2. Build whisper.cpp CLI arguments
  const args = [
    "-m", modelPath,
    "-f", wavPath,
    "-ojf",              // output full json with token timestamps
    "-of", outputBase,   // output filename base
    "-ml", "1",          // one word per segment
    "-sow",              // split on word boundaries
    "-l", language
  ];

  return new Promise<TranscriptionResult>((resolve, reject) => {
    const proc = spawn(resolvedWhisperBin, args);
    let stderr = "";

    proc.stderr.on("data", (chunk: Buffer | string) => {
      stderr += chunk.toString();
    });

    proc.on("error", (err: Error) => {
      reject(
        new Error(
          `Failed to launch whisper.cpp binary '${whisperBinary}': ${err.message}. ` +
          `Make sure whisper.cpp is installed and executable.`
        )
      );
    });

    proc.on("close", (code: number | null) => {
      if (code !== 0) {
        return reject(new Error(`whisper.cpp exited with code ${code}. Error: ${stderr}`));
      }

      // Expected output JSON file: outputBase.json
      const expectedJsonPath = `${outputBase}.json`;
      if (!fs.existsSync(expectedJsonPath)) {
        return reject(new Error(`Expected output JSON file not found at: ${expectedJsonPath}`));
      }

      try {
        const rawJson = fs.readFileSync(expectedJsonPath, "utf-8");
        const words = parseWhisperCppJson(rawJson);

        // Detect language from stderr if present (e.g. "auto-detected language: en")
        let detectedLanguage = language;
        const langMatch = stderr.match(/auto-detected language:\s*([a-zA-Z]+)/i);
        if (langMatch) {
          detectedLanguage = langMatch[1];
        }

        // Clean up temporary files if created
        if (!isAlreadyWav && fs.existsSync(wavPath)) {
          try { fs.unlinkSync(wavPath); } catch {}
        }
        try { fs.unlinkSync(expectedJsonPath); } catch {}

        resolve({
          words,
          detectedLanguage
        });
      } catch (parseErr) {
        reject(parseErr);
      }
    });
  });
}
