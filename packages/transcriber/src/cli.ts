#!/usr/bin/env node
import * as path from "path";
import * as fs from "fs";
import { transcribeAudioFile } from "./whisper-runner.js";

async function main() {
  const rawArgs = process.argv.slice(2);
  const args = rawArgs[0] === "--" ? rawArgs.slice(1) : rawArgs;
  if (args.length === 0) {
    console.log("Usage: node cli.js <audio-or-video-file> [language] [model-path] [output-json]");
    console.log("Example: node cli.js sample.mp4 en models/ggml-base.bin transcript.json");
    process.exit(1);
  }

  const audioPath = path.resolve(args[0]);
  const language = args[1] || "auto";
  const modelPath = args[2] || "models/ggml-base.bin";
  const outputPath = args[3] || `${audioPath}.json`;

  console.log(`[Transcription] Starting local transcription with whisper.cpp...`);
  console.log(`- Input: ${audioPath}`);
  console.log(`- Language: ${language}`);
  console.log(`- Model: ${modelPath}`);

  try {
    const result = await transcribeAudioFile({
      audioPath,
      language,
      modelPath
    });

    console.log(`[Transcription] Success! Recognized ${result.words.length} words.`);
    if (result.detectedLanguage) {
      console.log(`- Detected language: ${result.detectedLanguage}`);
    }

    fs.writeFileSync(outputPath, JSON.stringify(result.words, null, 2), "utf-8");
    console.log(`- Saved word-level JSON transcript to: ${outputPath}`);
  } catch (err) {
    console.error(`[Transcription Error] ${(err as Error).message}`);
    process.exit(1);
  }
}

main();
