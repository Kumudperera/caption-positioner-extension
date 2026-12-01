/**
 * Universal ExtendScript host script for After Effects (AEFT) and Premiere Pro (PPRO).
 * Executed via CSInterface.evalScript or directly in host application.
 */

var CaptionEngineHost = (function () {
  var TAG_MARKER = "[CaptionTool]";
  var TICKS_PER_SECOND = 254016000000;
  var lastCreatedClipNames = {};

  function getHostApp() {
    if (typeof BridgeTalk !== "undefined" && BridgeTalk.appName) {
      var appName = BridgeTalk.appName.toLowerCase();
      if (appName.indexOf("premiere") !== -1) return "PPRO";
      if (appName.indexOf("aftereffects") !== -1) return "AEFT";
    }
    if (typeof app !== "undefined") {
      if (typeof app.project !== "undefined" && typeof app.project.activeSequence !== "undefined") {
        return "PPRO";
      }
      if (typeof app.project !== "undefined" && typeof app.project.activeItem !== "undefined") {
        return "AEFT";
      }
    }
    return "UNKNOWN";
  }

  function stringify(obj) {
    if (typeof JSON !== "undefined" && JSON.stringify) {
      return JSON.stringify(obj);
    }
    var t = typeof obj;
    if (t !== "object" || obj === null) {
      if (t === "string") return '"' + obj.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
      return String(obj);
    }
    var json = [], isArr = (obj && obj.constructor === Array);
    for (var n in obj) {
      if (obj.hasOwnProperty(n)) {
        var v = obj[n];
        var vt = typeof v;
        if (vt === "string") v = '"' + v.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
        else if (vt === "object" && v !== null) v = stringify(v);
        json.push((isArr ? "" : '"' + n + '":') + String(v));
      }
    }
    return (isArr ? "[" : "{") + String(json) + (isArr ? "]" : "}");
  }

  function parseJSON(str) {
    if (typeof JSON !== "undefined" && JSON.parse) {
      return JSON.parse(str);
    }
    return eval("(" + str + ")");
  }

  function getActiveComp() {
    var host = getHostApp();

    if (host === "PPRO") {
      if (!app.project || !app.project.activeSequence) {
        return stringify({
          success: false,
          host: "PPRO",
          error: "No active sequence found in Premiere Pro. Please open and click inside a sequence timeline."
        });
      }

      var seq = app.project.activeSequence;
      var width = seq.frameSizeHorizontal || 1920;
      var height = seq.frameSizeVertical || 1080;

      var fps = 30;
      if (seq.timebase) {
        var tb = Number(seq.timebase);
        if (tb > 0) {
          fps = Math.round((TICKS_PER_SECOND / tb) * 100) / 100;
        }
      }

      var duration = 60;
      if (seq.end) {
        duration = Number(seq.end.seconds) || 60;
      }

      return stringify({
        success: true,
        host: "PPRO",
        comp: {
          name: seq.name,
          width: width,
          height: height,
          frameRate: fps,
          duration: duration
        }
      });
    }

    if (!app.project || !app.project.activeItem || !(app.project.activeItem instanceof CompItem)) {
      return stringify({
        success: false,
        host: "AEFT",
        error: "No active composition found. Please open and select a composition in After Effects."
      });
    }

    var comp = app.project.activeItem;
    return stringify({
      success: true,
      host: "AEFT",
      comp: {
        name: comp.name,
        width: comp.width,
        height: comp.height,
        frameRate: comp.frameRate,
        duration: comp.duration
      }
    });
  }

  function measureWords(wordsJsonStr, styleJsonStr) {
    var host = getHostApp();
    if (host === "PPRO") {
      return stringify({ success: true, host: "PPRO", measurements: [] });
    }

    if (!app.project || !app.project.activeItem || !(app.project.activeItem instanceof CompItem)) {
      return stringify({ success: false, error: "No active composition found in After Effects." });
    }

    var comp = app.project.activeItem;
    var words = parseJSON(wordsJsonStr);
    var style = parseJSON(styleJsonStr);
    var measurements = [];

    app.beginUndoGroup("Measure Caption Words");
    try {
      var tempLayer = comp.layers.addText("");
      tempLayer.enabled = false;
      tempLayer.comment = "TEMP_MEASURE_LAYER";

      var textProp = tempLayer.property("Source Text");
      var textDoc = textProp.value;

      if (style.font) {
        try { textDoc.font = style.font; } catch (e) {}
      }
      if (style.fontSize) textDoc.fontSize = Number(style.fontSize);
      if (style.tracking !== undefined) textDoc.tracking = Number(style.tracking);
      textDoc.applyFill = true;
      textProp.setValue(textDoc);

      for (var i = 0; i < words.length; i++) {
        var w = words[i];
        var wordText = typeof w === "string" ? w : (w.text || "");

        if (w.style && w.style.fontSize) {
          textDoc.fontSize = Number(w.style.fontSize);
          textProp.setValue(textDoc);
        } else if (style.fontSize) {
          textDoc.fontSize = Number(style.fontSize);
          textProp.setValue(textDoc);
        }

        textProp.setValue(wordText);
        var rect = tempLayer.sourceRectAtTime(0, false);
        var measuredW = rect.width;
        var measuredH = rect.height;

        if (measuredW === 0 && wordText === " ") {
          measuredW = (style.fontSize || 60) * 0.28;
        }

        measurements.push({
          width: Math.max(1, measuredW),
          height: Math.max(1, measuredH)
        });
      }

      tempLayer.remove();
    } catch (err) {
      app.endUndoGroup();
      return stringify({ success: false, error: "Measurement failed: " + err.toString() });
    }
    app.endUndoGroup();

    return stringify({ success: true, host: "AEFT", measurements: measurements });
  }

  function clearExistingCaptions() {
    var host = getHostApp();
    if (host === "PPRO") {
      var removedCount = 0;
      if (app.project && app.project.activeSequence) {
        var seq = app.project.activeSequence;
        for (var t = 0; t < seq.videoTracks.numTracks; t++) {
          var vt = seq.videoTracks[t];
          for (var c = vt.clips.numItems - 1; c >= 0; c--) {
            var clip = vt.clips[c];
            var isOurs = false;

            // 1. Check media path for our generated MOGRTs
            try {
              if (clip.projectItem && clip.projectItem.getMediaPath) {
                var mPath = clip.projectItem.getMediaPath() || "";
                if (mPath.indexOf("CaptionPositioner_Mogrts_") !== -1) {
                  isOurs = true;
                }
              }
            } catch (mpErr) {}

            // 2. Check tracked clip names from this session or legacy prefixes
            if (!isOurs && clip.name) {
              if (clip.name.indexOf("Caption_") === 0 ||
                  clip.name.indexOf("Word_") === 0 ||
                  lastCreatedClipNames[clip.name] === true) {
                // Only remove if it's an MGT/Graphic clip (never touch user's video footage)
                try {
                  if (clip.isMGT && clip.isMGT()) {
                    isOurs = true;
                  } else if (clip.components) {
                    for (var ci = 0; ci < clip.components.numItems; ci++) {
                      if ((clip.components[ci].displayName || "").toLowerCase() === "text") {
                        isOurs = true;
                        break;
                      }
                    }
                  }
                } catch (mgtChkErr) {}
              }
            }

            if (isOurs) {
              try {
                clip.remove(false, false);
                removedCount++;
              } catch (e) {}
            }
          }
        }
      }
      lastCreatedClipNames = {};
      return stringify({ success: true, host: "PPRO", removedCount: removedCount });
    }

    if (!app.project || !app.project.activeItem || !(app.project.activeItem instanceof CompItem)) {
      return stringify({ success: false, error: "No active comp in After Effects." });
    }

    var comp = app.project.activeItem;
    app.beginUndoGroup("Clear Captions");
    var toDelete = [];
    for (var i = 1; i <= comp.numLayers; i++) {
      var l = comp.layer(i);
      if ((l.comment && l.comment.indexOf(TAG_MARKER) !== -1) ||
          (l.name.indexOf("Caption_") === 0 || l.name.indexOf("Word_") === 0)) {
        toDelete.push(l);
      }
    }
    for (var j = 0; j < toDelete.length; j++) {
      try { toDelete[j].remove(); } catch (e) {}
    }
    app.endUndoGroup();

    return stringify({ success: true, host: "AEFT" });
  }

  function findMogrtPath() {
    var candidates = [];

    try {
      var scriptFile = new File($.fileName);
      var extRoot = scriptFile.parent.parent.fsName;
      candidates.push(extRoot + "/assets/Title.mogrt");
    } catch (e) {}

    candidates.push("C:/Program Files/Adobe/Adobe Premiere Pro 2027/Essential Graphics/Basic Title.mogrt");
    candidates.push("C:/Program Files/Adobe/Adobe Premiere Pro 2026/Essential Graphics/Basic Title.mogrt");
    candidates.push("C:/Program Files/Adobe/Adobe Premiere Pro 2025/Essential Graphics/Basic Title.mogrt");
    candidates.push("C:/Program Files/Adobe/Adobe Premiere Pro 2024/Essential Graphics/Basic Title.mogrt");

    try {
      candidates.push(Folder.userData.fsName + "/Adobe/Common/Essential Graphics/Basic Title.mogrt");
    } catch (e) {}

    for (var i = 0; i < candidates.length; i++) {
      var f = new File(candidates[i]);
      if (f.exists) {
        return f.fsName;
      }
    }
    return null;
  }

  /**
   * Build Captions in Premiere Pro:
   * Creates stacked Graphic text clips on video tracks (V1, V2, V3, V4, V5...)
   * with accurate word text and spatial coordinates.
   */
  function buildCaptionsPPro(layouts, style, anim) {
    if (!app.project || !app.project.activeSequence) {
      return stringify({
        success: false,
        error: "No active sequence found in Premiere Pro. Please open and click inside your sequence timeline."
      });
    }

    var seq = app.project.activeSequence;
    if (anim && anim.regenerate && !anim.skipClear) {
      clearExistingCaptions();
    }
    var mogrtPath = findMogrtPath();

    if (!mogrtPath) {
      return stringify({
        success: false,
        error: "Could not find Title.mogrt template. Please ensure Basic Title.mogrt is available."
      });
    }

    var logFile = null;
    try {
      logFile = new File(Folder.temp.fsName + "/caption_positioner_debug.log");
      logFile.open(anim && anim.appendLog ? "e" : "w");
      if (anim && anim.appendLog) {
        logFile.seek(0, 2);
      } else {
        logFile.writeln("=== Caption Positioner Premiere Pro Log ===");
        logFile.writeln("Sequence: " + seq.name + " (" + seq.frameSizeHorizontal + "x" + seq.frameSizeVertical + ")");
        logFile.writeln("MOGRT Path: " + mogrtPath);
      }
    } catch (lfErr) {}

    // Find the first track above any existing clips that overlap our caption time range (or use forcedBaseTrack)
    var baseTrack = (anim && typeof anim.baseTrack === "number") ? anim.baseTrack : 0;
    if ((!anim || typeof anim.baseTrack !== "number") && layouts.length > 0) {
      var rangeStart = layouts[0].start;
      var rangeEnd = layouts[layouts.length - 1].end;
      for (var t = 0; t < seq.videoTracks.numTracks; t++) {
        var vt = seq.videoTracks[t];
        var hasOverlap = false;
        for (var ci = 0; ci < vt.clips.numItems; ci++) {
          var existingClip = vt.clips[ci];
          var cStart = existingClip.start ? existingClip.start.seconds : 0;
          var cEnd = existingClip.end ? existingClip.end.seconds : 0;
          if (cEnd > rangeStart && cStart < rangeEnd) {
            hasOverlap = true;
            break;
          }
        }
        if (hasOverlap) {
          baseTrack = t + 1;
        }
      }
    }

    // Ensure we have enough empty video tracks above baseTrack
    var maxWords = (anim && typeof anim.forcedMaxWords === "number") ? anim.forcedMaxWords : 5;
    for (var mc = 0; mc < layouts.length; mc++) {
      if (layouts[mc].words && layouts[mc].words.length > maxWords) {
        maxWords = layouts[mc].words.length;
      }
    }

    try {
      app.enableQE();
      if (typeof qe !== "undefined" && qe.project && qe.project.getActiveSequence()) {
        var qeSeq = qe.project.getActiveSequence();
        var requiredTotalTracks = baseTrack + Math.min(16, maxWords);
        var tracksNeeded = requiredTotalTracks - seq.videoTracks.numTracks;
        if (tracksNeeded > 0) {
          qeSeq.addTracks(tracksNeeded, 0);
          if (logFile) logFile.writeln("Added " + tracksNeeded + " video tracks via QE DOM (baseTrack=V" + (baseTrack + 1) + ").");
        }
      }
    } catch (qeErr) {}

    var numVideoTracks = seq.videoTracks.numTracks;
    var seqW = seq.frameSizeHorizontal || 1920;
    var seqH = seq.frameSizeVertical || 1080;
    var totalWordsCreated = 0;

    for (var c = 0; c < layouts.length; c++) {
      var caption = layouts[c];
      var words = caption.words || [];
      var captionEndSec = (anim && typeof anim.forcedCaptionEnd === "number") ? anim.forcedCaptionEnd : caption.end;
      var availableTracks = Math.max(1, numVideoTracks - baseTrack);
      var topTrack = baseTrack + Math.min(availableTracks, words.length) - 1;

      for (var w = 0; w < words.length; w++) {
        var word = words[w];
        var trackIndex = topTrack - (w % availableTracks);
        if (anim && typeof anim.forcedTrackIndex === "number" && !isNaN(anim.forcedTrackIndex)) {
          trackIndex = Number(anim.forcedTrackIndex);
        } else if (anim && typeof anim.forcedTrackOffsetFromBase === "number" && !isNaN(anim.forcedTrackOffsetFromBase)) {
          trackIndex = Number(baseTrack) + Number(anim.forcedTrackOffsetFromBase);
        } else if (trackIndex < baseTrack) {
          trackIndex = baseTrack;
        }
        if (isNaN(trackIndex) || trackIndex < 0) {
          if (logFile) logFile.writeln("DEBUG NaN trackIndex: forcedTrackIndex=" + (anim ? anim.forcedTrackIndex : "no-anim") + ", baseTrack=" + baseTrack + ", topTrack=" + topTrack);
          trackIndex = baseTrack;
        }

        var wordStartSec = Math.max(0, word.visibleStart);
        var timeInTicks = String(Math.round(wordStartSec * TICKS_PER_SECOND));

        try {
          var itemMogrtPath = word.mogrtPath ? word.mogrtPath : mogrtPath;
          var trackItem = seq.importMGT(itemMogrtPath, timeInTicks, trackIndex, 0);
          // Brief yield so Premiere Pro finishes initializing the newly imported MOGRT
          try { $.sleep(15); } catch (slpErr) {}

          if (!trackItem) {
            if (logFile) logFile.writeln("WARNING: importMGT returned null for word '" + word.text + "' on V" + (trackIndex + 1) + " at " + wordStartSec.toFixed(2) + "s");
          } else {
            trackItem.name = word.text;
            lastCreatedClipNames[word.text] = true;

            // Trim clip end so all words in the caption end at the exact same time (caption.end)
            try {
              var targetEndSec = Math.max(wordStartSec + 0.1, word.visibleEnd || captionEndSec);
              var endTime = new Time();
              endTime.seconds = targetEndSec;
              trackItem.end = endTime;
              // Verify trim took effect; retry once if Premiere was still initializing the clip
              if (trackItem.end && Math.abs(trackItem.end.seconds - targetEndSec) > 0.1) {
                try { $.sleep(25); } catch (slpErr2) {}
                trackItem.end = endTime;
              }
              if (logFile) logFile.writeln("Word '" + word.text + "' track=V" + (trackIndex + 1) + ", start=" + wordStartSec.toFixed(2) + "s, end=" + trackItem.end.seconds.toFixed(2) + "s");
            } catch (endErr) {
              if (logFile) logFile.writeln("End trim error: " + endErr.toString());
            }

            // Only attempt ExtendScript text replacement if we didn't use a pre-baked per-word MOGRT
            if (!word.mogrtPath) {
              try {
                var mgtComp = trackItem.getMGTComponent();
                if (mgtComp && mgtComp.properties) {
                  for (var mp = 0; mp < mgtComp.properties.numItems; mp++) {
                    var mProp = mgtComp.properties[mp];
                    try { mProp.setValue(word.text, true); } catch (e1) {}
                  }
                }
              } catch (mgtErr) {}
            } else {
              if (logFile) logFile.writeln("Word '" + word.text + "' imported with pre-baked MOGRT: " + itemMogrtPath);
            }

            // 2. Position Word at Computed Coordinates
            try {
              if (trackItem.components) {
                for (var cp = 0; cp < trackItem.components.numItems; cp++) {
                  var compObj = trackItem.components[cp];
                  var compName = (compObj.displayName || "").toLowerCase();

                  if (compName === "text") {
                    for (var tp = 0; tp < compObj.properties.numItems; tp++) {
                      var tParam = compObj.properties[tp];
                      var tParamName = (tParam.displayName || "").toLowerCase();
                      if (tParamName === "scale" || tParamName === "horizontal scale") {
                        try { tParam.setValue(100, true); } catch (ts1) {
                          try { tParam.setValue(100); } catch (ts2) {}
                        }
                      } else if (tParamName === "position") {
                        try { tParam.setValue([0.5, 0.5], true); } catch (tp1) {}
                      }
                    }
                  } else if (compName === "motion") {
                    for (var pp = 0; pp < compObj.properties.numItems; pp++) {
                      var param = compObj.properties[pp];
                      var paramName = (param.displayName || "").toLowerCase();

                      if (paramName === "position") {
                        var currentPos = null;
                        try { currentPos = param.getValue(); } catch (cpe) {}

                        // Check if Position is normalized [0..1] or in Pixels
                        var targetPos = [word.x, word.y];
                        var isNormalized = false;
                        if (currentPos && currentPos.length >= 2) {
                          if (currentPos[0] <= 1.05 && currentPos[1] <= 1.05) {
                            isNormalized = true;
                          }
                        }

                        if (isNormalized) {
                          targetPos = [word.x / seqW, word.y / seqH];
                          if (logFile) logFile.writeln("  -> Position (NORMALIZED): [" + targetPos[0].toFixed(3) + ", " + targetPos[1].toFixed(3) + "]");
                        } else {
                          if (logFile) logFile.writeln("  -> Position (PIXELS): [" + targetPos[0] + ", " + targetPos[1] + "]");
                        }

                        try { param.setValue(targetPos); } catch (pv1) {
                          try { param.setValue(targetPos, true); } catch (pv2) {
                            try { param.setValue(targetPos, 1); } catch (pv3) {}
                          }
                        }
                      } else if (paramName === "scale") {
                        var targetScale = (word.scale || 1.0) * 100;
                        try { param.setValue(targetScale); } catch (sc1) {
                          try { param.setValue(targetScale, true); } catch (sc2) {}
                        }
                      }
                    }
                  }
                }
              }
            } catch (posErr) {
              if (logFile) logFile.writeln("Position error: " + posErr.toString());
            }

            totalWordsCreated++;
          }
        } catch (itemErr) {
          if (logFile) logFile.writeln("Item import error on word " + word.text + ": " + itemErr.toString());
        }
      }
    }

    if (logFile) {
      logFile.writeln("Finished. Total words created: " + totalWordsCreated);
      logFile.close();
    }

    return stringify({
      success: true,
      host: "PPRO",
      baseTrack: baseTrack,
      wordCount: totalWordsCreated,
      captionCount: layouts.length,
      message: "Success! Positioned " + totalWordsCreated + " word clips across video tracks (V" + (baseTrack + 1) + "..V" + Math.min(numVideoTracks, baseTrack + maxWords) + ")!"
    });
  }

  /**
   * Build Captions in After Effects
   */
  function buildCaptionsAE(layouts, style, anim) {
    if (!app.project || !app.project.activeItem || !(app.project.activeItem instanceof CompItem)) {
      return stringify({ success: false, error: "No active composition found in After Effects." });
    }

    var comp = app.project.activeItem;
    app.beginUndoGroup("Generate Video Captions");

    try {
      if (anim.regenerate) {
        clearExistingCaptions();
      }

      var totalWordsCreated = 0;
      var baseFontSize = Number(style.fontSize || 60);

      for (var c = 0; c < layouts.length; c++) {
        var caption = layouts[c];
        var captionWords = caption.words || [];

        var targetComp = comp;
        var captionPrecomp = null;

        if (anim.createPrecomps) {
          var precompName = "Caption_" + (c + 1) + "_" + caption.start.toFixed(2) + "s";
          captionPrecomp = app.project.items.addComp(
            precompName,
            comp.width,
            comp.height,
            comp.pixelAspect,
            Math.max(1, caption.end - caption.start + 1),
            comp.frameRate
          );
          targetComp = captionPrecomp;
        }

        for (var w = 0; w < captionWords.length; w++) {
          var word = captionWords[w];
          var layer = targetComp.layers.addText(word.text);
          layer.name = word.text;
          layer.comment = TAG_MARKER;

          var textProp = layer.property("Source Text");
          var textDoc = textProp.value;

          if (style.font) {
            try { textDoc.font = style.font; } catch (e) {}
          }
          var wordScale = word.wordScale || 1.0;
          textDoc.fontSize = baseFontSize * wordScale;

          if (style.tracking !== undefined) {
            textDoc.tracking = Number(style.tracking);
          }

          if (style.fillColor && style.fillColor.length === 3) {
            textDoc.applyFill = true;
            textDoc.fillColor = [
              style.fillColor[0] / 255,
              style.fillColor[1] / 255,
              style.fillColor[2] / 255
            ];
          }

          if (style.strokeWidth && Number(style.strokeWidth) > 0) {
            textDoc.applyStroke = true;
            textDoc.strokeWidth = Number(style.strokeWidth);
            if (style.strokeColor && style.strokeColor.length === 3) {
              textDoc.strokeColor = [
                style.strokeColor[0] / 255,
                style.strokeColor[1] / 255,
                style.strokeColor[2] / 255
              ];
            }
          } else {
            textDoc.applyStroke = false;
          }

          textProp.setValue(textDoc);

          var rect = layer.sourceRectAtTime(0, false);
          var anchorX = rect.left + rect.width / 2;
          var anchorY = rect.top + rect.height / 2;
          layer.property("Anchor Point").setValue([anchorX, anchorY]);
          layer.property("Position").setValue([word.x, word.y]);

          var wordIn = Math.max(0, word.visibleStart);
          var wordOut = Math.min(targetComp.duration, word.visibleEnd);
          if (anim.createPrecomps) {
            wordIn = Math.max(0, word.visibleStart - caption.start);
            wordOut = Math.min(targetComp.duration, word.visibleEnd - caption.start);
          }
          layer.inPoint = wordIn;
          layer.outPoint = Math.max(wordIn + 0.05, wordOut);

          var effectiveScalePct = (word.lineScale || 1.0) * 100;
          layer.property("Scale").setValue([effectiveScalePct, effectiveScalePct]);

          if (anim.enablePopIn) {
            var scaleProp = layer.property("Scale");
            var fps = targetComp.frameRate;
            var t0 = wordIn;
            var t1 = t0 + (3 / fps);
            var t2 = t0 + (6 / fps);

            scaleProp.setValueAtTime(t0, [0, 0]);
            scaleProp.setValueAtTime(t1, [effectiveScalePct * 1.15, effectiveScalePct * 1.15]);
            scaleProp.setValueAtTime(t2, [effectiveScalePct, effectiveScalePct]);

            try {
              var easeIn = new KeyframeEase(0, 33.33);
              var easeOut = new KeyframeEase(0, 33.33);
              for (var k = 1; k <= scaleProp.numKeys; k++) {
                scaleProp.setTemporalEaseAtKey(k, [easeIn, easeIn], [easeOut, easeOut]);
              }
            } catch (easeErr) {}
          }

          totalWordsCreated++;
        }

        if (anim.createPrecomps && captionPrecomp) {
          var precompLayer = comp.layers.add(captionPrecomp);
          precompLayer.startTime = caption.start;
          precompLayer.inPoint = caption.start;
          precompLayer.outPoint = caption.end;
          precompLayer.name = captionPrecomp.name;
          precompLayer.comment = TAG_MARKER;
        }
      }

      app.endUndoGroup();
      return stringify({
        success: true,
        host: "AEFT",
        wordCount: totalWordsCreated,
        captionCount: layouts.length
      });
    } catch (err) {
      app.endUndoGroup();
      return stringify({ success: false, error: err.toString() });
    }
  }

  /**
   * Verify all expected MOGRT word clips exist on their target tracks and are properly trimmed/positioned.
   * Re-imports any clip that Premiere Pro dropped during async loading.
   */
  function verifyAndRetryMogrts(expectedListJsonStr) {
    if (!app.project || !app.project.activeSequence) {
      return stringify({ success: false, error: "No active sequence found." });
    }

    var seq = app.project.activeSequence;
    var expectedList = parseJSON(expectedListJsonStr);
    var seqW = seq.frameSizeHorizontal || 1920;
    var seqH = seq.frameSizeVertical || 1080;
    var retriedCount = 0;
    var stillMissing = 0;

    for (var i = 0; i < expectedList.length; i++) {
      var item = expectedList[i];
      if (item.trackIndex < 0 || item.trackIndex >= seq.videoTracks.numTracks) continue;

      var vt = seq.videoTracks[item.trackIndex];
      var foundClip = null;

      for (var c = 0; c < vt.clips.numItems; c++) {
        var clip = vt.clips[c];
        if (clip.start && Math.abs(clip.start.seconds - item.startSec) < 0.08) {
          foundClip = clip;
          break;
        }
      }

      if (!foundClip) {
        // Re-import the missing word clip
        retriedCount++;
        var timeInTicks = String(Math.round(item.startSec * TICKS_PER_SECOND));
        try {
          var newClip = seq.importMGT(item.mogrtPath, timeInTicks, item.trackIndex, 0);
          try { $.sleep(50); } catch (sErr) {}
          if (newClip) {
            newClip.name = item.text;
            lastCreatedClipNames[item.text] = true;
            var endT = new Time();
            endT.seconds = item.endSec;
            newClip.end = endT;

            if (newClip.components) {
              for (var cp = 0; cp < newClip.components.numItems; cp++) {
                var compObj = newClip.components[cp];
                var compName = (compObj.displayName || "").toLowerCase();
                if (compName === "text") {
                  for (var tp = 0; tp < compObj.properties.numItems; tp++) {
                    var tParam = compObj.properties[tp];
                    var tParamName = (tParam.displayName || "").toLowerCase();
                    if (tParamName === "scale" || tParamName === "horizontal scale") {
                      try { tParam.setValue(100, true); } catch (e1) {}
                    } else if (tParamName === "position") {
                      try { tParam.setValue([0.5, 0.5], true); } catch (e2) {}
                    }
                  }
                } else if (compName === "motion") {
                  for (var pp = 0; pp < compObj.properties.numItems; pp++) {
                    var param = compObj.properties[pp];
                    var paramName = (param.displayName || "").toLowerCase();
                    if (paramName === "position") {
                      var curP = null;
                      try { curP = param.getValue(); } catch (cpe) {}
                      var tPos = (curP && curP.length >= 2 && curP[0] <= 1.05 && curP[1] <= 1.05)
                        ? [item.x / seqW, item.y / seqH]
                        : [item.x, item.y];
                      try { param.setValue(tPos, true); } catch (pe) {}
                    } else if (paramName === "scale") {
                      try { param.setValue((item.scale || 1.0) * 100, true); } catch (se) {}
                    }
                  }
                }
              }
            }
          } else {
            stillMissing++;
          }
        } catch (impErr) {
          stillMissing++;
        }
      } else {
        // Verify end trim on existing clip
        if (foundClip.end && Math.abs(foundClip.end.seconds - item.endSec) > 0.1) {
          try {
            var fixEnd = new Time();
            fixEnd.seconds = item.endSec;
            foundClip.end = fixEnd;
          } catch (feErr) {}
        }
      }
    }

    return stringify({
      success: true,
      verified: expectedList.length,
      retried: retriedCount,
      stillMissing: stillMissing
    });
  }

  return {
    getHostApp: getHostApp,
    getActiveComp: getActiveComp,
    measureWords: measureWords,
    verifyAndRetryMogrts: verifyAndRetryMogrts,
    buildCaptions: function (captionLayoutsJsonStr, styleConfigJsonStr, animConfigJsonStr) {
      var host = getHostApp();
      var layouts = parseJSON(captionLayoutsJsonStr);
      var style = parseJSON(styleConfigJsonStr);
      var anim = parseJSON(animConfigJsonStr);

      if (host === "PPRO") {
        return buildCaptionsPPro(layouts, style, anim);
      }
      return buildCaptionsAE(layouts, style, anim);
    },
    clearExistingCaptions: clearExistingCaptions
  };
})();
