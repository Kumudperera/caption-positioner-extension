/**
 * Main UI Controller for After Effects Caption Positioner Panel
 */

(function () {
  "use strict";

  var cs = new CSInterface();
  var rawWords = [];
  var computedLayouts = [];
  var compInfo = { width: 1080, height: 1920, frameRate: 30, duration: 30 };

  // DOM Elements
  var dropZone = document.getElementById("dropZone");
  var fileInput = document.getElementById("fileInput");
  var fileInfo = document.getElementById("fileInfo");
  var compStatus = document.getElementById("compStatus");
  var statusBar = document.getElementById("statusBar");

  // Config Inputs
  var inputFont = document.getElementById("inputFont");
  var inputFontSize = document.getElementById("inputFontSize");
  var inputTracking = document.getElementById("inputTracking");
  var inputFillColor = document.getElementById("inputFillColor");
  var inputStrokeColor = document.getElementById("inputStrokeColor");
  var inputStrokeWidth = document.getElementById("inputStrokeWidth");

  var inputSafeArea = document.getElementById("inputSafeArea");
  var inputMaxWords = document.getElementById("inputMaxWords");
  var inputMaxLines = document.getElementById("inputMaxLines");
  var inputLineHeight = document.getElementById("inputLineHeight");
  var inputWordSpacing = document.getElementById("inputWordSpacing");
  var selectAnchor = document.getElementById("selectAnchor");
  var inputOffsetPct = document.getElementById("inputOffsetPct");
  var selectDisplayMode = document.getElementById("selectDisplayMode");
  var inputPauseBreak = document.getElementById("inputPauseBreak");
  var chkPunctuation = document.getElementById("chkPunctuation");

  var chkPopIn = document.getElementById("chkPopIn");
  var chkPrecomps = document.getElementById("chkPrecomps");

  // Transcribe Elements
  var inputAudioFile = document.getElementById("inputAudioFile");
  var selectWhisperLang = document.getElementById("selectWhisperLang");
  var inputWhisperModel = document.getElementById("inputWhisperModel");
  var btnTranscribe = document.getElementById("btnTranscribe");

  // Buttons
  var btnGenerate = document.getElementById("btnGenerate");
  var btnRegenerate = document.getElementById("btnRegenerate");
  var btnClear = document.getElementById("btnClear");

  // Preview elements
  var previewCanvas = document.getElementById("previewCanvas");
  var scrubRange = document.getElementById("scrubRange");
  var timeDisplay = document.getElementById("timeDisplay");

  function reloadHostScript(callback) {
    try {
      var nodeReq = (typeof window.require !== "undefined")
        ? window.require
        : ((typeof cep_node !== "undefined" && cep_node.require) ? cep_node.require : (typeof require !== "undefined" ? require : null));
      if (nodeReq) {
        var pathMod = nodeReq("path");
        var fsMod = nodeReq("fs");
        var baseDir = (typeof __dirname !== "undefined" && __dirname) ? __dirname : "";
        if (!baseDir && window.location && window.location.pathname) {
          var lp = decodeURIComponent(window.location.pathname);
          if (/^\/[A-Za-z]:/.test(lp)) lp = lp.substring(1);
          baseDir = pathMod.dirname(lp);
        }
        var jsxPath = pathMod.join(baseDir, "host", "index.jsx");
        if (!fsMod.existsSync(jsxPath)) {
          jsxPath = pathMod.join(baseDir, "..", "host", "index.jsx");
        }
        if (fsMod.existsSync(jsxPath)) {
          var normalizedJsx = jsxPath.replace(/\\/g, "/");
          cs.evalScript("$.evalFile(" + JSON.stringify(normalizedJsx) + ")", function () {
            if (callback) callback();
          });
          return;
        }
      }
    } catch (e) { }
    if (callback) callback();
  }

  /**
   * Initialize UI and fetch active comp info
   */
  function init() {
    setupFileHandlers();
    setupConfigListeners();
    reloadHostScript(function () {
      refreshCompInfo();
    });

    // Render initial preview canvas
    renderPreview(0);
  }

  function setStatus(msg, type) {
    statusBar.className = "status-bar " + (type || "info");
    statusBar.textContent = msg;
    statusBar.style.display = "block";
  }

  function refreshCompInfo() {
    cs.evalScript("CaptionEngineHost.getActiveComp()", function (resStr) {
      try {
        var res = JSON.parse(resStr);
        if (res.success && res.comp) {
          compInfo = res.comp;
          var hostLabel = res.host === "PPRO" ? "Premiere Pro" : "After Effects";
          compStatus.textContent = hostLabel + ": " + res.comp.name + " (" + res.comp.width + "x" + res.comp.height + ", " + res.comp.frameRate + "fps)";
        } else {
          compStatus.textContent = "No active comp/sequence (using " + compInfo.width + "x" + compInfo.height + ")";
        }
      } catch (e) {
        compStatus.textContent = "Stand-alone mode (" + compInfo.width + "x" + compInfo.height + ")";
      }
      updateLayoutAndPreview();
    });
  }

  function setupFileHandlers() {
    dropZone.addEventListener("click", function () { fileInput.click(); });

    dropZone.addEventListener("dragover", function (e) {
      e.preventDefault();
      dropZone.classList.add("dragover");
    });

    dropZone.addEventListener("dragleave", function () {
      dropZone.classList.remove("dragover");
    });

    dropZone.addEventListener("drop", function (e) {
      e.preventDefault();
      dropZone.classList.remove("dragover");
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        readFile(e.dataTransfer.files[0]);
      }
    });

    fileInput.addEventListener("change", function () {
      if (fileInput.files && fileInput.files.length > 0) {
        readFile(fileInput.files[0]);
      }
    });
  }

  function readFile(file) {
    var reader = new FileReader();
    reader.onload = function (e) {
      var content = e.target.result;
      try {
        if (file.name.toLowerCase().endsWith(".srt")) {
          rawWords = window.CaptionEngine.parseSrt(content);
        } else {
          rawWords = window.CaptionEngine.parseTranscriptJson(content);
        }

        fileInfo.textContent = "Loaded " + rawWords.length + " words from " + file.name;
        setStatus("Loaded " + rawWords.length + " words. Ready to generate.", "success");

        if (rawWords.length > 0) {
          scrubRange.max = rawWords[rawWords.length - 1].end.toFixed(2);
        }

        updateLayoutAndPreview();
      } catch (err) {
        setStatus("Error parsing file: " + err.message, "error");
      }
    };
    reader.readAsText(file);
  }

  function getLayoutConfig() {
    var wsVal = inputWordSpacing ? Number(inputWordSpacing.value) : undefined;
    return {
      safeAreaWidthPct: Number(inputSafeArea.value) || 80,
      maxWordsPerLine: Number(inputMaxWords.value) || 6,
      maxLinesPerCaption: Number(inputMaxLines.value) || 2,
      lineHeight: Number(inputLineHeight.value) || 1.2,
      wordSpacing: (inputWordSpacing && inputWordSpacing.value !== "" && !isNaN(wsVal)) ? wsVal : undefined,
      verticalAnchor: selectAnchor.value,
      verticalOffsetPct: Number(inputOffsetPct.value) || 0,
      displayMode: selectDisplayMode.value,
      pauseBreakMs: Number(inputPauseBreak.value) || 500,
      breakOnPunctuation: chkPunctuation.checked
    };
  }

  function getStyleConfig() {
    return {
      font: inputFont.value.trim(),
      fontSize: Number(inputFontSize.value) || 60,
      tracking: Number(inputTracking.value) || 0,
      fillColor: hexToRgb(inputFillColor.value),
      strokeColor: hexToRgb(inputStrokeColor.value),
      strokeWidth: Number(inputStrokeWidth.value) || 0
    };
  }

  function hexToRgb(hex) {
    var num = parseInt(hex.replace("#", ""), 16);
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
  }

  function setupConfigListeners() {
    var inputs = [
      inputFont, inputFontSize, inputTracking, inputSafeArea, inputMaxWords, inputMaxLines,
      inputLineHeight, inputWordSpacing, selectAnchor, inputOffsetPct, selectDisplayMode,
      inputPauseBreak, chkPunctuation, inputFillColor, inputStrokeColor, inputStrokeWidth
    ];
    for (var i = 0; i < inputs.length; i++) {
      if (!inputs[i]) continue;
      inputs[i].addEventListener("input", function () {
        updateLayoutAndPreview();
      });
      inputs[i].addEventListener("change", function () {
        updateLayoutAndPreview();
      });
    }

    scrubRange.addEventListener("input", function () {
      var t = Number(scrubRange.value);
      timeDisplay.textContent = t.toFixed(2) + "s";
      renderPreview(t);
    });

    btnGenerate.addEventListener("click", function () { executeBuild(false); });
    btnRegenerate.addEventListener("click", function () { executeBuild(true); });
    btnClear.addEventListener("click", function () {
      resetPluginToInitial();
      cs.evalScript("CaptionEngineHost.clearExistingCaptions()", function () {
        setStatus("Plugin reset to initial state.", "info");
      });
    });

    btnTranscribe.addEventListener("click", function () {
      executeTranscription();
    });
  }

  function resetPluginToInitial() {
    rawWords = [];
    computedLayouts = [];

    if (fileInput) fileInput.value = "";
    if (inputAudioFile) inputAudioFile.value = "";
    if (fileInfo) fileInfo.textContent = "";

    if (inputFont) inputFont.value = "Arial-BoldMT";
    if (inputFontSize) inputFontSize.value = "65";
    if (inputTracking) inputTracking.value = "0";
    if (inputFillColor) inputFillColor.value = "#FFFFFF";
    if (inputStrokeColor) inputStrokeColor.value = "#000000";
    if (inputStrokeWidth) inputStrokeWidth.value = "4";

    if (inputSafeArea) inputSafeArea.value = "80";
    if (inputMaxWords) inputMaxWords.value = "5";
    if (inputMaxLines) inputMaxLines.value = "2";
    if (inputLineHeight) inputLineHeight.value = "1.2";
    if (inputWordSpacing) inputWordSpacing.value = "16";
    if (selectAnchor) selectAnchor.value = "middle";
    if (inputOffsetPct) inputOffsetPct.value = "0";
    if (selectDisplayMode) selectDisplayMode.value = "build";
    if (inputPauseBreak) inputPauseBreak.value = "500";
    if (chkPunctuation) chkPunctuation.checked = true;

    if (chkPopIn) chkPopIn.checked = true;
    if (chkPrecomps) chkPrecomps.checked = true;

    if (selectWhisperLang) selectWhisperLang.value = "auto";
    if (inputWhisperModel) inputWhisperModel.value = "models/ggml-base.bin";

    if (scrubRange) {
      scrubRange.max = "10";
      scrubRange.value = "0";
    }
    if (timeDisplay) timeDisplay.textContent = "0.00s";

    refreshCompInfo();
    renderPreview(0);
  }

  function executeTranscription() {
    if (!inputAudioFile.files || inputAudioFile.files.length === 0) {
      setStatus("Please select an audio or video file first.", "error");
      return;
    }

    var file = inputAudioFile.files[0];
    var filePath = file.path; // Available in CEF/Node.js context

    if (!filePath) {
      setStatus("Selected file path is only accessible inside After Effects CEP panel or Node CLI.", "error");
      return;
    }

    var nodeRequire = (typeof window.require !== "undefined") ? window.require : (typeof require !== "undefined" ? require : null);
    if (!nodeRequire) {
      setStatus("Local transcription requires CEP Node.js runtime. Please run inside After Effects or via 'pnpm run transcribe'.", "error");
      return;
    }

    try {
      var childProcess = nodeRequire("child_process");
      var fs = nodeRequire("fs");
      var path = nodeRequire("path");
      var os = nodeRequire("os");

      setStatus("Transcribing audio locally with whisper.cpp... This may take a moment.", "info");
      btnTranscribe.disabled = true;

      var lang = selectWhisperLang.value;
      var rawModelInput = inputWhisperModel.value.trim() || "models/ggml-base.bin";
      var tempDir = os.tmpdir();
      var outputBase = path.join(tempDir, "whisper_cep_" + Date.now());

      var baseDir = (typeof __dirname !== "undefined" && __dirname) ? __dirname : "";
      if (!baseDir && typeof window !== "undefined" && window.location && window.location.pathname) {
        var locPath = decodeURIComponent(window.location.pathname);
        if (/^\/[A-Za-z]:/.test(locPath)) locPath = locPath.substring(1);
        baseDir = path.dirname(locPath);
      }
      try {
        if (baseDir && fs.existsSync(baseDir)) {
          baseDir = fs.realpathSync(baseDir);
        }
      } catch (rpErr) { }

      // Resolve model path across repo root, extension folder, and user home
      var model = rawModelInput;
      if (!fs.existsSync(model)) {
        var modelCandidates = [
          path.join(baseDir, "..", "..", rawModelInput),
          path.join(baseDir, "..", "..", "..", rawModelInput),
          path.join(baseDir, "..", rawModelInput),
          path.join(baseDir, rawModelInput),
          path.join(os.homedir(), ".caption-positioner", rawModelInput)
        ];
        for (var mc = 0; mc < modelCandidates.length; mc++) {
          if (fs.existsSync(modelCandidates[mc])) {
            model = modelCandidates[mc];
            break;
          }
        }
      }

      if (!fs.existsSync(model)) {
        btnTranscribe.disabled = false;
        setStatus("Whisper model not found: " + rawModelInput + " (baseDir=" + baseDir + "). Run setup-whisper.ps1 first.", "error");
        return;
      }

      // Resolve whisper-cli binary (local bin/ or global PATH)
      var whisperBin = "whisper-cli";
      var localWhisperCandidates = [
        path.join(baseDir, "..", "..", "bin", "whisper-cli.exe"),
        path.join(baseDir, "..", "..", "..", "bin", "whisper-cli.exe"),
        path.join(baseDir, "..", "bin", "whisper-cli.exe"),
        path.join(baseDir, "bin", "whisper-cli.exe"),
        path.join(os.homedir(), ".caption-positioner", "bin", "whisper-cli.exe")
      ];
      for (var wc = 0; wc < localWhisperCandidates.length; wc++) {
        if (fs.existsSync(localWhisperCandidates[wc])) {
          whisperBin = localWhisperCandidates[wc];
          break;
        }
      }

      var runWhisperOnWav = function (wavPath, cleanupWav) {
        setStatus("Transcribing audio locally with whisper.cpp...", "info");
        var args = [
          "-m", model,
          "-f", wavPath,
          "-ojf",
          "-of", outputBase,
          "-ml", "1",
          "-sow",
          "-l", lang
        ];

        var spawnOpts = (whisperBin !== "whisper-cli") ? { cwd: path.dirname(whisperBin) } : {};
        var proc = childProcess.spawn(whisperBin, args, spawnOpts);
        var stderr = "";

        proc.stderr.on("data", function (chunk) { stderr += chunk.toString(); });

        proc.on("error", function (err) {
          btnTranscribe.disabled = false;
          if (cleanupWav) { try { fs.unlinkSync(wavPath); } catch (e) { } }
          setStatus("Failed to run '" + whisperBin + "': " + err.message, "error");
        });

        proc.on("close", function (code) {
          btnTranscribe.disabled = false;
          if (cleanupWav) { try { fs.unlinkSync(wavPath); } catch (e) { } }
          if (code !== 0) {
            setStatus("whisper-cli ('" + whisperBin + "') failed (code " + code + "): " + stderr, "error");
            return;
          }

          var jsonPath = outputBase + ".json";
          if (!fs.existsSync(jsonPath)) {
            setStatus("Expected output JSON not found at: " + jsonPath, "error");
            return;
          }

          var jsonContent = fs.readFileSync(jsonPath, "utf-8");
          rawWords = window.CaptionEngine.parseTranscriptJson(jsonContent);

          try { fs.unlinkSync(jsonPath); } catch (e) { }

          fileInfo.textContent = "Transcribed " + rawWords.length + " words from " + file.name;
          setStatus("Transcription complete! Loaded " + rawWords.length + " words.", "success");

          if (rawWords.length > 0) {
            scrubRange.max = rawWords[rawWords.length - 1].end.toFixed(2);
          }

          updateLayoutAndPreview();
        });
      };

      // Convert non-WAV audio/video to 16kHz mono WAV using ffmpeg
      if (filePath.toLowerCase().endsWith(".wav")) {
        runWhisperOnWav(filePath, false);
      } else {
        setStatus("Extracting 16kHz audio with ffmpeg...", "info");
        var ffmpegBin = "ffmpeg";
        var localFfmpegCandidates = [
          path.join(baseDir, "..", "..", "bin", "ffmpeg.exe"),
          path.join(baseDir, "..", "..", "..", "bin", "ffmpeg.exe"),
          path.join(baseDir, "..", "bin", "ffmpeg.exe"),
          path.join(baseDir, "bin", "ffmpeg.exe")
        ];
        for (var fc = 0; fc < localFfmpegCandidates.length; fc++) {
          if (fs.existsSync(localFfmpegCandidates[fc])) {
            ffmpegBin = localFfmpegCandidates[fc];
            break;
          }
        }
        var tempWav = path.join(tempDir, "whisper_in_" + Date.now() + ".wav");
        var ffArgs = ["-y", "-i", filePath, "-vn", "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", tempWav];
        var ffProc = childProcess.spawn(ffmpegBin, ffArgs);

        ffProc.on("error", function (ffErr) {
          btnTranscribe.disabled = false;
          setStatus("ffmpeg is required for video/mp3 files: " + ffErr.message, "error");
        });

        ffProc.on("close", function (ffCode) {
          if (ffCode !== 0) {
            btnTranscribe.disabled = false;
            setStatus("ffmpeg failed to convert audio (exit code " + ffCode + ").", "error");
            return;
          }
          runWhisperOnWav(tempWav, true);
        });
      }
    } catch (e) {
      btnTranscribe.disabled = false;
      setStatus("Transcription error: " + e.message, "error");
    }
  }

  /**
   * Fast client-side measurement function using HTML5 canvas
   */
  function clientMeasure(text, style) {
    var canvas = document.createElement("canvas");
    var ctx = canvas.getContext("2d");
    var fontSize = (style && style.fontSize) ? style.fontSize : (Number(inputFontSize.value) || 60);
    var fontName = (inputFont && inputFont.value) ? inputFont.value.trim() : "sans-serif";
    var baseFamily = fontName.split("-")[0] || "sans-serif";
    var weight = (fontName.toLowerCase().indexOf("black") !== -1) ? "900 " : ((fontName.toLowerCase().indexOf("bold") !== -1) ? "bold " : "");
    ctx.font = weight + fontSize + "px '" + baseFamily + "', Arial, sans-serif";
    var metrics = ctx.measureText(text);
    return {
      width: metrics.width,
      height: fontSize
    };
  }

  function updateLayoutAndPreview() {
    if (rawWords.length === 0) {
      renderPreview(0);
      return;
    }

    var config = getLayoutConfig();
    var frame = { width: compInfo.width, height: compInfo.height };

    computedLayouts = window.CaptionEngine.computeCaptionLayout(
      rawWords,
      clientMeasure,
      frame,
      config
    );

    renderPreview(Number(scrubRange.value) || 0);
  }

  /**
   * Render interactive visual preview on Canvas
   */
  function renderPreview(currentTime) {
    var ctx = previewCanvas.getContext("2d");
    var w = previewCanvas.width = 360;
    var h = previewCanvas.height = Math.round(360 * (compInfo.height / compInfo.width));

    var scaleX = w / compInfo.width;
    var scaleY = h / compInfo.height;

    // Draw comp background
    ctx.fillStyle = "#121212";
    ctx.fillRect(0, 0, w, h);

    // Draw safe area rectangle
    var safePct = (Number(inputSafeArea.value) || 80) / 100;
    var safeW = w * safePct;
    var safeX = (w - safeW) / 2;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.15)";
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(safeX, 10, safeW, h - 20);
    ctx.setLineDash([]);

    if (computedLayouts.length === 0) {
      ctx.fillStyle = "#666";
      ctx.font = "12px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Load transcript to preview", w / 2, h / 2);
      return;
    }

    // Find active caption at currentTime
    var activeCaption = null;
    for (var i = 0; i < computedLayouts.length; i++) {
      var cap = computedLayouts[i];
      if (currentTime >= cap.start && currentTime <= cap.end) {
        activeCaption = cap;
        break;
      }
    }
    // If no exact match, show the closest or first caption
    if (!activeCaption && computedLayouts.length > 0) {
      activeCaption = computedLayouts[0];
    }

    if (!activeCaption) return;

    var style = getStyleConfig();
    var displayMode = selectDisplayMode.value;

    for (var j = 0; j < activeCaption.words.length; j++) {
      var word = activeCaption.words[j];

      // Check visibility by display mode
      var isVisible = true;
      var isHighlighted = false;

      if (displayMode === "one-word") {
        isVisible = currentTime >= word.start && currentTime <= word.end;
      } else if (displayMode === "highlight") {
        isVisible = currentTime >= activeCaption.start && currentTime <= activeCaption.end;
        isHighlighted = currentTime >= word.start && currentTime <= word.end;
      } else {
        // "build"
        isVisible = currentTime >= word.start && currentTime <= activeCaption.end;
      }

      if (!isVisible) continue;

      var px = word.x * scaleX;
      var py = word.y * scaleY;
      var fontSize = style.fontSize * word.scale * scaleY;

      ctx.font = "bold " + Math.max(8, Math.round(fontSize)) + "px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      // Fill & Stroke
      if (style.strokeWidth > 0) {
        ctx.strokeStyle = inputStrokeColor.value;
        ctx.lineWidth = Math.max(1, style.strokeWidth * scaleY);
        ctx.strokeText(word.text, px, py);
      }

      ctx.fillStyle = isHighlighted ? "#ffcc00" : inputFillColor.value;
      ctx.fillText(word.text, px, py);
    }
  }

  /**
   * Full execution in After Effects
   */
  function executeBuild(isRegenerate) {
    if (rawWords.length === 0) {
      setStatus("Please load a transcript file first.", "error");
      return;
    }

    setStatus("Measuring words in After Effects comp...", "info");

    var styleConfig = getStyleConfig();
    var layoutConfig = getLayoutConfig();
    var animConfig = {
      enablePopIn: chkPopIn.checked,
      createPrecomps: chkPrecomps.checked,
      regenerate: isRegenerate,
      displayMode: selectDisplayMode.value
    };

    var wordsJson = JSON.stringify(rawWords);
    var styleJson = JSON.stringify(styleConfig);

    // Step 1: Measure words using AE off-screen text layer for pixel precision
    var measureScript = "CaptionEngineHost.measureWords(" + JSON.stringify(wordsJson) + ", " + JSON.stringify(styleJson) + ")";

    cs.evalScript(measureScript, function (measureResStr) {
      var measureMap = {};
      try {
        var mRes = JSON.parse(measureResStr);
        if (mRes.success && mRes.measurements) {
          for (var i = 0; i < rawWords.length; i++) {
            measureMap[rawWords[i].text] = mRes.measurements[i];
          }
        }
      } catch (e) {
        console.warn("Using client-side fallback measurements:", e);
      }

      // Step 2: Injected measurement function
      var aeMeasure = function (text, style) {
        if (measureMap[text]) {
          return measureMap[text];
        }
        return clientMeasure(text, style);
      };

      // Step 3: Run layout engine
      var layouts = window.CaptionEngine.computeCaptionLayout(
        rawWords,
        aeMeasure,
        { width: compInfo.width, height: compInfo.height },
        layoutConfig
      );

      var isPPro = compStatus.textContent.indexOf("Premiere") !== -1;

      if (isPPro && window.MogrtBuilder) {
        var nodeReq = (typeof window.require !== "undefined")
          ? window.require
          : ((typeof cep_node !== "undefined" && cep_node.require) ? cep_node.require : (typeof require !== "undefined" ? require : null));

        if (!nodeReq) {
          setStatus("Node.js runtime not active in panel. Please restart Premiere Pro so manifest.xml enables Node.js.", "error");
          return;
        }

        try {
          var pathMod = nodeReq("path");
          var fsMod = nodeReq("fs");
          var templateCandidates = [
            "C:/Program Files/Adobe/Adobe Premiere Pro 2027/Essential Graphics/Basic Title.mogrt",
            "C:/Program Files/Adobe/Adobe Premiere Pro 2026/Essential Graphics/Basic Title.mogrt",
            "C:/Program Files/Adobe/Adobe Premiere Pro 2025/Essential Graphics/Basic Title.mogrt"
          ];
          if (typeof __dirname !== "undefined") {
            templateCandidates.unshift(pathMod.join(__dirname, "..", "assets", "Title.mogrt"));
          }
          var foundTemplate = null;
          for (var tc = 0; tc < templateCandidates.length; tc++) {
            if (fsMod.existsSync(templateCandidates[tc])) {
              foundTemplate = templateCandidates[tc];
              break;
            }
          }
          if (foundTemplate) {
            setStatus("Generating per-word graphics for Premiere Pro...", "info");
            window.MogrtBuilder.generateWordMogrts(layouts, styleConfig, foundTemplate, nodeReq);
          } else {
            setStatus("Template Title.mogrt not found.", "error");
            return;
          }
        } catch (mogrtErr) {
          setStatus("MOGRT generation error: " + mogrtErr.message, "error");
          return;
        }
      }

      setStatus(isPPro ? "Layout computed. Creating Premiere Pro captions..." : "Layout computed. Creating text layers in AE...", "info");

      // In Premiere Pro, add one word at a time with a setTimeout wait so Premiere's MOGRT importer never drops clips
      if (isPPro) {
        var wordTasks = [];
        var globalMaxWords = 5;
        for (var ci = 0; ci < layouts.length; ci++) {
          if (layouts[ci].words && layouts[ci].words.length > globalMaxWords) {
            globalMaxWords = layouts[ci].words.length;
          }
        }

        for (var capI = 0; capI < layouts.length; capI++) {
          var capObj = layouts[capI];
          var capWords = capObj.words || [];
          for (var wi = 0; wi < capWords.length; wi++) {
            wordTasks.push({
              caption: capObj,
              word: capWords[wi],
              wordOffsetInCaption: wi,
              captionWordCount: capWords.length
            });
          }
        }

        if (wordTasks.length === 0) {
          setStatus("No words to generate.", "error");
          return;
        }

        var totalWordsBuilt = 0;
        var sharedBaseTrack = null;
        var expectedClips = [];

        var runVerifyPass = function (attempt) {
          setStatus("Verifying all " + expectedClips.length + " clips on timeline (pass " + attempt + ")...", "info");
          var verifyScript = "CaptionEngineHost.verifyAndRetryMogrts(" + JSON.stringify(JSON.stringify(expectedClips)) + ")";
          cs.evalScript(verifyScript, function (vStr) {
            try {
              var vRes = JSON.parse(vStr);
              if (vRes.success && (vRes.retried > 0 || vRes.stillMissing > 0) && attempt < 3) {
                setTimeout(function () { runVerifyPass(attempt + 1); }, 300);
              } else {
                var finalMsg = "Success! Placed & verified " + expectedClips.length + " editable word clips across " + layouts.length + " captions!";
                if (vRes.retried > 0) finalMsg += " (Recovered " + vRes.retried + " clip(s).)";
                setStatus(finalMsg, "success");
              }
            } catch (ve) {
              setStatus("Placed " + totalWordsBuilt + " editable word clips.", "success");
            }
          });
        };

        var sendNextWord = function (taskIdx) {
          if (taskIdx >= wordTasks.length) {
            setTimeout(function () { runVerifyPass(1); }, 250);
            return;
          }

          var task = wordTasks[taskIdx];
          setStatus("Adding word " + (taskIdx + 1) + " of " + wordTasks.length + ": \"" + task.word.text + "\"...", "info");

          var batchAnim = Object.assign({}, animConfig, {
            skipClear: taskIdx > 0,
            appendLog: taskIdx > 0,
            forcedCaptionEnd: task.caption.end,
            forcedMaxWords: globalMaxWords
          });

          var resolvedTrackIdx = null;
          if (sharedBaseTrack !== null) {
            batchAnim.baseTrack = sharedBaseTrack;
            var topTrk = sharedBaseTrack + task.captionWordCount - 1;
            var targetTrk = topTrk - task.wordOffsetInCaption;
            if (targetTrk < sharedBaseTrack) targetTrk = sharedBaseTrack;
            batchAnim.forcedTrackIndex = targetTrk;
            resolvedTrackIdx = targetTrk;
          } else {
            batchAnim.forcedTrackOffsetFromBase = (task.captionWordCount - 1) - task.wordOffsetInCaption;
          }

          var singleCaptionPayload = [{
            captionIndex: task.caption.captionIndex,
            start: taskIdx === 0 ? layouts[0].start : task.caption.start,
            end: taskIdx === 0 ? layouts[layouts.length - 1].end : task.caption.end,
            words: [task.word]
          }];

          var singleScript = "CaptionEngineHost.buildCaptions(" +
            JSON.stringify(JSON.stringify(singleCaptionPayload)) + ", " +
            JSON.stringify(JSON.stringify(styleConfig)) + ", " +
            JSON.stringify(JSON.stringify(batchAnim)) + ")";

          cs.evalScript(singleScript, function (resStr) {
            try {
              var bRes = JSON.parse(resStr);
              if (bRes.success) {
                totalWordsBuilt += (bRes.wordCount || 0);
                if (sharedBaseTrack === null && typeof bRes.baseTrack === "number") {
                  sharedBaseTrack = bRes.baseTrack;
                  resolvedTrackIdx = sharedBaseTrack + batchAnim.forcedTrackOffsetFromBase;
                }
                expectedClips.push({
                  text: task.word.text,
                  mogrtPath: task.word.mogrtPath,
                  trackIndex: resolvedTrackIdx,
                  startSec: Math.max(0, task.word.visibleStart),
                  endSec: Math.max(Math.max(0, task.word.visibleStart) + 0.1, task.word.visibleEnd || task.caption.end),
                  x: task.word.x,
                  y: task.word.y,
                  scale: task.word.scale || 1.0
                });
                setTimeout(function () { sendNextWord(taskIdx + 1); }, 100);
              } else {
                setStatus("Build Error on word \"" + task.word.text + "\": " + bRes.error, "error");
              }
            } catch (err) {
              setStatus("Error in build response: " + err.message, "error");
            }
          });
        };

        sendNextWord(0);
        return;
      }

      // Step 4: Call ExtendScript builder (single batch for AE or 1-caption PPro)
      var buildScript = "CaptionEngineHost.buildCaptions(" +
        JSON.stringify(JSON.stringify(layouts)) + ", " +
        JSON.stringify(JSON.stringify(styleConfig)) + ", " +
        JSON.stringify(JSON.stringify(animConfig)) + ")";

      cs.evalScript(buildScript, function (buildResStr) {
        try {
          var bRes = JSON.parse(buildResStr);
          if (bRes.success) {
            if (bRes.host === "PPRO") {
              setStatus(bRes.message || ("Success! Created Premiere Pro captions (" + bRes.wordCount + " words)."), "success");
            } else {
              setStatus("Success! Created " + bRes.wordCount + " word layers across " + bRes.captionCount + " captions in After Effects.", "success");
            }
          } else {
            setStatus("Build Error: " + bRes.error, "error");
          }
        } catch (err) {
          setStatus("Error in build response: " + err.message, "error");
        }
      });
    });
  }

  window.addEventListener("DOMContentLoaded", init);
})();
