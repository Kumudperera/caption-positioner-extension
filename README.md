# Caption Positioner

[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Adobe Premiere Pro](https://img.shields.io/badge/Premiere%20Pro-CC%202020--2027-9999FF?logo=adobepremierepro&logoColor=white)](#)
[![Adobe After Effects](https://img.shields.io/badge/After%20Effects-CC%202019--2025%2B-9999FF?logo=adobeaftereffects&logoColor=white)](#)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

**Automated word-by-word caption layout & timeline generator for Adobe Premiere Pro and Adobe After Effects.**

Stop placing every caption word by hand. **Caption Positioner** takes word-level timestamps (JSON, SRT, or local `whisper.cpp` audio transcription), computes a mathematically balanced, centered, and wrapped sentence layout, and automatically generates individual word layers/clips in a clean top-down staircase on your timeline.

---

## Features

- **Word-by-Word Timeline Staircase**: Automatically creates one graphic clip / text layer per word, staggered by speech timing and flush-aligned to the end of the phrase:
  ```text
  V6  [ Heating                                        fx ]
  V5          [ and                                    fx ]
  V4              [ cooling                            fx ]
  V3                      [ business                   fx ]
  V2                              [ owners             fx ]
  V1  [ Your Video Footage (untouched)                 fx ]
  ```
- **Collision-Free Track Placement**: Automatically detects existing video footage on `V1` (or `V1..Vk`) and stacks captions cleanly on empty tracks above it.
- **Smart Balanced Line Wrapping**: Dynamic-programming line breaker prevents single-word orphan lines (e.g., prefers `3 + 3` over `5 + 1`).
- **Auto-Fit Scaling**: Uniformly scales down lines or long words that exceed your configured safe area width.
- **Interactive Live Preview**: Real-time Canvas preview with safe-area guides, timeline scrubber, and live **Word Spacing (px)** adjustment before generating.
- **Multi-Language & Script Support**: Auto-detects RTL scripts (Arabic, Hebrew) and supports zero-space CJK wrapping.
- **100% Offline Local Transcription**: Built-in `whisper.cpp` integration extracts audio locally with word-level timestamps &mdash; nothing is ever uploaded.
- **Host-Independent Layout Engine**: Pure TypeScript core (`packages/engine`) with zero host dependencies, reusable in Premiere Pro, After Effects, DaVinci Resolve, or web apps.

---

## Quick Installation

### Windows (1-Click)
1. Download the latest release ZIP (or clone this repository).
2. Double-click **`install.bat`** (or run `.\install.ps1` in PowerShell).
   - Automatically enables Adobe CEP `PlayerDebugMode` in the Windows Registry.
   - Links/copies the extension to `%APPDATA%\Adobe\CEP\extensions\CaptionPositioner`.
3. Restart **Premiere Pro** or **After Effects**.
4. Open **Window > Extensions > Caption Positioner**.

### macOS (1-Click)
1. Download or clone this repository.
2. Open Terminal in the project folder and run:
   ```bash
   chmod +x install-mac.sh && ./install-mac.sh
   ```
3. Restart **Premiere Pro** or **After Effects**.
4. Open **Window > Extensions > Caption Positioner**.

### After Effects Standalone Script (Zero-Install Alternative)
In After Effects, you can also run [`packages/ae-extension/CaptionPositioner_Standalone.jsx`](packages/ae-extension/CaptionPositioner_Standalone.jsx) directly via **File > Scripts > Run Script File...**.

---

## How to Use

1. **Open your Sequence (Premiere Pro) or Composition (After Effects)** — works with vertical `1080x1920`, horizontal `1920x1080`, `4K`, or any custom dimensions.
2. **Load a Transcript**:
   - Drag and drop a **JSON** or **SRT** file into the **Transcript Input** box (try [`samples/heating-and-cooling.json`](samples/heating-and-cooling.json) or [`samples/vertical-reel-fast.json`](samples/vertical-reel-fast.json)).
   - *Tip for Premiere Pro users*: You can use Premiere's built-in **Window > Text > Transcribe**, then **Export > Export to SRT file...** and drop that `.srt` directly into the panel.
   - *Or* use the built-in **Local Audio Transcription (`whisper.cpp`)** section to transcribe an `.mp4`/`.mov`/`.wav` file offline.
3. **Customize Layout & Style**:
   - Adjust **Font Family** (PostScript name, e.g., `Arial-BoldMT`), **Font Size**, **Fill/Stroke**, **Safe Area %**, **Word Spacing (px)**, and **Vertical Anchor**.
   - Scrub the **Interactive Live Preview** slider to verify placement and wrapping.
4. **Click Generate**:
   - **Premiere Pro**: Generates per-word Essential Graphics clips stacked top-down above your existing video tracks.
   - **After Effects**: Measures words via `sourceRectAtTime()`, sets center anchor points, builds layers/precomps, and applies optional pop-in scale animations.

---

## Configuration Options

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `safeAreaWidthPct` | Number (`20`–`95`) | `80` | Percentage of frame width reserved for text. Margins are applied symmetrically. |
| `maxWordsPerLine` | Number (`1`–`20`) | `5` | Maximum words allowed per line before forcing a wrap. |
| `maxLinesPerCaption` | Number (`1`–`5`) | `2` | Maximum lines allowed per caption before splitting into a new caption. |
| `lineHeight` | Number (`0.8`–`2.5`) | `1.2` | Vertical leading multiplier based on the tallest word in each line. |
| `wordSpacing` | Number (`-100`–`200`) | `16` | Exact horizontal pixel gap between words (supports negative values for tight spacing). |
| `verticalAnchor` | `"top"` \| `"middle"` \| `"bottom"` | `"middle"` | Vertical anchor point for the entire caption block. |
| `verticalOffsetPct` | Number (`-50`–`50`) | `0` | Vertical offset as a percentage of frame height (positive moves downward). |
| `displayMode` | `"build"` \| `"highlight"` \| `"one-word"` | `"build"` | • **`build`**: Words appear sequentially and stay until caption ends.<br>• **`highlight`**: Full line visible; active word is flagged.<br>• **`one-word`**: One word visible at a time, centered. |
| `pauseBreakMs` | Number (ms) | `500` | Silence gap between words exceeding this value starts a new caption. |
| `breakOnPunctuation` | Boolean | `true` | Starts a new caption immediately after sentence-ending punctuation (`.`, `!`, `?`). |
| `direction` | `"ltr"` \| `"rtl"` \| `"auto"` | `"auto"` | Text flow direction. Automatically detects Arabic and Hebrew as RTL. |
| `scriptMode` | `"spaced"` \| `"cjk"` | `"spaced"` | In `"cjk"` mode, zero word spacing is used and wrapping operates at character level. |
| `enablePopIn` | Boolean | `true` | *(After Effects)* Applies a 6-frame scale overshoot pop (`0%` &rarr; `115%` &rarr; `100%`) with ease. |
| `createPrecomps` | Boolean | `true` | *(After Effects)* Places each caption's word layers into a dedicated precomp. |

---

## Supported Transcript Formats

### 1. Word-Level JSON Array
```json
[
  { "text": "Heating", "start": 0.20, "end": 0.65 },
  { "text": "and", "start": 0.68, "end": 0.95 },
  { "text": "cooling", "start": 0.98, "end": 1.45, "style": { "scale": 1.3, "isEmphasis": true } }
]
```

### 2. OpenAI Whisper / WhisperX JSON
Supports verbose Whisper JSON exports containing `segments[].words[]` or top-level `words[]`.

### 3. SubRip Subtitle (`.srt`)
Standard `.srt` files are automatically parsed, with cue durations proportionally distributed across words by character length.

---

## Local Transcription Setup (`whisper.cpp`)

To transcribe video or audio files directly inside the panel with zero cloud uploads:

1. **Install `whisper-cli`**:
   - **Windows**: Download prebuilt binaries from [whisper.cpp Releases](https://github.com/ggerganov/whisper.cpp/releases) and add `whisper-cli.exe` to your system `PATH`.
   - **macOS**: `brew install whisper-cpp`
2. **Download a GGML Model** into `models/`:
   ```bash
   mkdir -p models
   curl -L -o models/ggml-base.bin https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin
   ```
3. **Transcribe**:
   - Use the **Local Audio Transcription** section in the CEP panel, or run via CLI:
     ```bash
     pnpm run transcribe -- path/to/video.mp4 auto models/ggml-base.bin transcript.json
     ```

---

## Project Structure

```text
├── packages/
│   ├── engine/             # Host-independent TypeScript layout engine & parsers
│   │   ├── src/            # segmenter, line-breaker, layout, timing, parser, utils
│   │   └── tests/          # Vitest unit tests
│   ├── ae-extension/       # Shared CEP Extension for Premiere Pro & After Effects
│   │   ├── CSXS/           # manifest.xml (AEFT + PPRO)
│   │   ├── client/         # Panel UI, Canvas preview, dynamic MOGRT builder
│   │   ├── host/           # ExtendScript bridge (index.jsx)
│   │   └── assets/         # Title.mogrt template
│   └── transcriber/        # Local whisper.cpp runner & CLI
├── samples/                # Sample JSON transcripts (English, Vertical, RTL, CJK)
├── install.bat             # Windows 1-click installer
├── install.ps1             # Windows PowerShell installer
└── install-mac.sh          # macOS 1-click installer
```

---

## Development & Testing

```bash
# Install dependencies
pnpm install

# Build TypeScript packages
pnpm run build

# Run all unit tests (18 tests)
pnpm test

# Package a distributable extension ZIP (dist/CaptionPositioner-Extension.zip)
pnpm run package
```

> **Note:** If you modify files in `packages/engine/src/`, also update `packages/ae-extension/client/engine-bundle.js` before running `pnpm run package` so the CEP panel includes your latest engine changes.

### Using the Layout Engine Standalone
```typescript
import { computeCaptionLayout } from "./packages/engine/src/index.js";

const layouts = computeCaptionLayout(
  words,
  (text, style) => myHostMeasure(text, style),
  { width: 1080, height: 1920 },
  { safeAreaWidthPct: 80, verticalAnchor: "middle", displayMode: "build" }
);
```

---

## Contributing

Contributions, issues, and feature requests are welcome! Feel free to open an issue or submit a pull request.

## License

This project is licensed under the [MIT License](LICENSE).
