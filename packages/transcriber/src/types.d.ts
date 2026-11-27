import { WordInput } from "../../engine/src/types.js";
export interface TranscribeOptions {
    /** Path to the input audio or video file */
    audioPath: string;
    /** Path to ggml model file (e.g. ggml-base.bin) */
    modelPath?: string;
    /** Custom path to whisper.cpp executable (whisper-cli or main) */
    whisperBinary?: string;
    /** Path to ffmpeg binary (for audio extraction) */
    ffmpegBinary?: string;
    /** Language code (e.g. "en", "es", "fr", "de", "ar", "zh", "ja") or "auto" */
    language?: string;
    /** Directory for temporary intermediate WAV and JSON files */
    tempDir?: string;
}
export interface TranscriptionResult {
    /** Word-level timestamps ready for the layout engine */
    words: WordInput[];
    /** Detected or selected language */
    detectedLanguage?: string;
    /** Total audio duration in seconds */
    duration?: number;
}
//# sourceMappingURL=types.d.ts.map