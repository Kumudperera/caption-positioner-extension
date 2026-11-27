import { WordInput } from "../../engine/src/types.js";
import { TranscribeOptions, TranscriptionResult } from "./types.js";
/**
 * Extracts and converts any audio or video file to 16kHz 16-bit mono WAV required by whisper.cpp.
 */
export declare function convertTo16kHzWav(inputPath: string, outputPath: string, ffmpegBinary?: string): Promise<void>;
/**
 * Parses whisper.cpp JSON output into normalized WordInput[].
 * Supports both whisper.cpp format and standard OpenAI whisper format.
 */
export declare function parseWhisperCppJson(rawJson: string): WordInput[];
/**
 * Executes whisper.cpp to transcribe an audio file with word-level timestamps.
 */
export declare function transcribeAudioFile(options: TranscribeOptions): Promise<TranscriptionResult>;
//# sourceMappingURL=whisper-runner.d.ts.map