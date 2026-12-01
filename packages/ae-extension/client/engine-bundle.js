/**
 * Standalone Client Bundle of Caption Engine
 * Exposes window.CaptionEngine for CEP browser context
 */
(function (global) {
  "use strict";

  var RTL_REGEX = /[\u0590-\u05FF\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
  var CJK_REGEX = /[\u3040-\u309F\u30A0-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uAC00-\uD7AF]/;
  var SENTENCE_PUNCTUATION_REGEX = /[.?!。？！]+$/;

  var DEFAULT_LAYOUT_CONFIG = {
    maxWordsPerLine: 6,
    maxLinesPerCaption: 2,
    safeAreaWidthPct: 80,
    lineHeight: 1.2,
    verticalAnchor: "middle",
    verticalOffsetPct: 0,
    pauseBreakMs: 500,
    breakOnPunctuation: true,
    direction: "ltr",
    scriptMode: "spaced",
    displayMode: "build"
  };

  function resolveDirection(words, direction) {
    if (direction === "ltr" || direction === "rtl") return direction;
    for (var i = 0; i < words.length; i++) {
      if (RTL_REGEX.test(words[i].text)) return "rtl";
    }
    return "ltr";
  }

  function endsWithSentencePunctuation(text) {
    return SENTENCE_PUNCTUATION_REGEX.test((text || "").trim());
  }

  function sanitizeWords(words) {
    var result = [];
    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      var text = (w.text || "").trim();
      if (!text) continue;

      var start = Math.max(0, Number(w.start) || 0);
      var end = Math.max(start, Number(w.end) || start + 0.05);
      if (end <= start) end = start + 0.05;

      result.push({
        text: text,
        start: start,
        end: end,
        style: w.style ? Object.assign({}, w.style) : undefined
      });
    }
    result.sort(function (a, b) { return a.start - b.start; });
    for (var j = 1; j < result.length; j++) {
      var prev = result[j - 1];
      var curr = result[j];
      if (curr.start < prev.end) {
        if (curr.start - prev.start >= 0.05) {
          prev.end = curr.start;
        } else {
          curr.start = prev.end;
          if (curr.end <= curr.start) curr.end = curr.start + 0.05;
        }
      }
    }
    return result;
  }

  function segmentWordsIntoCaptions(words, config) {
    if (!words || words.length === 0) return [];

    var captions = [];
    var currentCaption = [];
    var pauseBreakSec = config.pauseBreakMs / 1000;
    var maxWordsPerCaption = config.maxWordsPerLine * config.maxLinesPerCaption;

    for (var i = 0; i < words.length; i++) {
      var currentWord = words[i];
      var prevWord = currentCaption.length > 0 ? currentCaption[currentCaption.length - 1] : null;

      if (prevWord) {
        var gap = currentWord.start - prevWord.end;
        var isPause = gap >= pauseBreakSec;
        var isPunctuationSplit = config.breakOnPunctuation && endsWithSentencePunctuation(prevWord.text);
        var isCapacityReached = currentCaption.length >= maxWordsPerCaption;

        if (isPause || isPunctuationSplit || isCapacityReached) {
          captions.push(currentCaption);
          currentCaption = [];
        }
      }
      currentCaption.push(currentWord);
    }

    if (currentCaption.length > 0) captions.push(currentCaption);
    return captions;
  }

  function calculateLineWidth(words, spaceWidth) {
    if (!words || words.length === 0) return 0;
    var total = 0;
    for (var i = 0; i < words.length; i++) {
      total += words[i].width * words[i].scale;
      if (i < words.length - 1) total += spaceWidth;
    }
    return total;
  }

  function breakLines(measuredWords, safeAreaWidth, spaceWidth, config) {
    var n = measuredWords.length;
    if (n === 0) return { lines: [] };

    var maxWords = config.maxWordsPerLine || 6;
    var maxLines = config.maxLinesPerCaption || 2;

    if (n <= maxWords) {
      var initialWidth = calculateLineWidth(measuredWords, spaceWidth);
      if (initialWidth <= safeAreaWidth) {
        return { lines: [measuredWords] };
      }
    }

    var INF = 1e12;
    var dp = new Array(n + 1);
    var parent = new Array(n + 1);
    var lineCount = new Array(n + 1);

    for (var k = 0; k <= n; k++) {
      dp[k] = INF;
      parent[k] = -1;
      lineCount[k] = 0;
    }
    dp[0] = 0;

    for (var i = 0; i < n; i++) {
      if (dp[i] === INF) continue;

      for (var j = i + 1; j <= n; j++) {
        var wordCount = j - i;
        if (wordCount > maxWords) break;

        var slice = measuredWords.slice(i, j);
        var width = calculateLineWidth(slice, spaceWidth);

        var penalty = 0;
        if (width > safeAreaWidth) {
          penalty = 100000 + Math.pow(width - safeAreaWidth, 2);
        } else {
          var slack = safeAreaWidth - width;
          penalty = Math.pow(slack / 100, 2);
        }

        // Orphan penalty for 1-word trailing line
        if (j === n && i > 0 && wordCount === 1) {
          penalty += 200000;
        }

        var totalCost = dp[i] + penalty;
        if (totalCost < dp[j]) {
          var nextLines = lineCount[i] + 1;
          if (nextLines <= maxLines || dp[j] === INF) {
            dp[j] = totalCost;
            parent[j] = i;
            lineCount[j] = nextLines;
          }
        }
      }
    }

    if (parent[n] !== -1 && lineCount[n] <= maxLines) {
      var lines = [];
      var curr = n;
      while (curr > 0) {
        var p = parent[curr];
        lines.unshift(measuredWords.slice(p, curr));
        curr = p;
      }
      return { lines: lines };
    }

    // Fallback greedy
    var fallbackLines = [];
    var curL = [];
    var curW = 0;
    for (var m = 0; m < measuredWords.length; m++) {
      var mw = measuredWords[m];
      var wW = mw.width * mw.scale;
      var addW = curL.length > 0 ? spaceWidth + wW : wW;
      if (curL.length > 0 && (curW + addW > safeAreaWidth || curL.length >= maxWords)) {
        fallbackLines.push(curL);
        curL = [mw];
        curW = wW;
      } else {
        curL.push(mw);
        curW += addW;
      }
    }
    if (curL.length > 0) fallbackLines.push(curL);

    if (fallbackLines.length > 1) {
      var last = fallbackLines[fallbackLines.length - 1];
      var prev = fallbackLines[fallbackLines.length - 2];
      if (last.length === 1 && prev.length >= 3) {
        last.unshift(prev.pop());
      }
    }
    return { lines: fallbackLines };
  }

  function applyDisplayModeTiming(words, captionStart, captionEnd, displayMode) {
    for (var i = 0; i < words.length; i++) {
      var word = words[i];
      if (displayMode === "one-word") {
        word.visibleStart = word.start;
        word.visibleEnd = word.end;
      } else if (displayMode === "highlight") {
        word.visibleStart = captionStart;
        word.visibleEnd = captionEnd;
      } else {
        word.visibleStart = word.start;
        word.visibleEnd = captionEnd;
      }
    }
  }

  function layoutCaption(captionWords, captionIndex, measure, frame, config) {
    if (!captionWords || captionWords.length === 0) {
      return {
        captionIndex: captionIndex,
        start: 0,
        end: 0,
        lines: [],
        words: [],
        bbox: { x: 0, y: 0, width: 0, height: 0 }
      };
    }

    var captionStart = captionWords[0].start;
    var captionEnd = captionWords[captionWords.length - 1].end;
    var direction = resolveDirection(captionWords, config.direction);
    var safeAreaWidth = frame.width * (config.safeAreaWidthPct / 100);

    var measuredWords = [];
    for (var i = 0; i < captionWords.length; i++) {
      var cw = captionWords[i];
      var wScale = (cw.style && cw.style.scale) ? cw.style.scale : 1.0;
      var res = measure(cw.text, cw.style);
      measuredWords.push({
        input: cw,
        width: res.width,
        height: res.height,
        scale: wScale
      });
    }

    var spaceWidth = 0;
    if (config.scriptMode !== "cjk") {
      if (config.wordSpacing !== undefined) {
        spaceWidth = config.wordSpacing;
      } else {
        var spRes = measure(" ");
        spaceWidth = spRes.width > 0 ? spRes.width : 10;
      }
    }

    var broken = breakLines(measuredWords, safeAreaWidth, spaceWidth, config);
    var brokenLines = broken.lines;

    var lineHeights = [];
    var lineAutoFitScales = [];
    var lineWidths = [];

    for (var li = 0; li < brokenLines.length; li++) {
      var lWords = brokenLines[li];
      var rawLW = calculateLineWidth(lWords, spaceWidth);
      var autoFit = 1.0;
      if (rawLW > safeAreaWidth && rawLW > 0) {
        autoFit = safeAreaWidth / rawLW;
      }
      var maxH = 0;
      for (var mi = 0; mi < lWords.length; mi++) {
        if (lWords[mi].height > maxH) maxH = lWords[mi].height;
      }
      if (maxH === 0) maxH = 40;
      var scaledH = maxH * autoFit * config.lineHeight;

      lineHeights.push(scaledH);
      lineAutoFitScales.push(autoFit);
      lineWidths.push(rawLW * autoFit);
    }

    var totalHeight = 0;
    for (var h = 0; h < lineHeights.length; h++) totalHeight += lineHeights[h];

    var anchorBaseY = frame.height * 0.5;
    if (config.verticalAnchor === "top") anchorBaseY = frame.height * 0.1;
    if (config.verticalAnchor === "bottom") anchorBaseY = frame.height * 0.9;
    anchorBaseY += frame.height * (config.verticalOffsetPct / 100);

    var firstLineTopY = anchorBaseY - totalHeight / 2;
    if (config.verticalAnchor === "top") firstLineTopY = anchorBaseY;
    if (config.verticalAnchor === "bottom") firstLineTopY = anchorBaseY - totalHeight;

    var resultLines = [];
    var allWords = [];
    var curLineTop = firstLineTopY;

    for (var lineIdx = 0; lineIdx < brokenLines.length; lineIdx++) {
      var lineW = brokenLines[lineIdx];
      var afScale = lineAutoFitScales[lineIdx];
      var effLineWidth = lineWidths[lineIdx];
      var lineH = lineHeights[lineIdx];
      var lineCenterY = curLineTop + lineH / 2;
      var scaledSpace = spaceWidth * afScale;
      var lineWordsList = [];

      if (direction === "rtl") {
        var rightEdge = (frame.width + effLineWidth) / 2;
        var currX = rightEdge;
        for (var wIdx = 0; wIdx < lineW.length; wIdx++) {
          var mwRtl = lineW[wIdx];
          var sWidthR = mwRtl.width * mwRtl.scale * afScale;
          var cXR = currX - sWidthR / 2;
          var lwR = {
            text: mwRtl.input.text,
            start: mwRtl.input.start,
            end: mwRtl.input.end,
            x: Math.round(cXR * 100) / 100,
            y: Math.round(lineCenterY * 100) / 100,
            width: mwRtl.width,
            height: mwRtl.height,
            scale: Math.round(mwRtl.scale * afScale * 1000) / 1000,
            lineScale: Math.round(afScale * 1000) / 1000,
            wordScale: mwRtl.scale,
            style: mwRtl.input.style,
            isEmphasis: (mwRtl.input.style && mwRtl.input.style.isEmphasis) || (mwRtl.scale > 1.05),
            visibleStart: mwRtl.input.start,
            visibleEnd: captionEnd,
            lineIndex: lineIdx,
            wordIndexInLine: wIdx,
            captionIndex: captionIndex
          };
          lineWordsList.push(lwR);
          allWords.push(lwR);
          currX -= sWidthR + scaledSpace;
        }
      } else {
        var leftEdge = (frame.width - effLineWidth) / 2;
        var currXLtr = leftEdge;
        for (var wIdxL = 0; wIdxL < lineW.length; wIdxL++) {
          var mwLtr = lineW[wIdxL];
          var sWidthL = mwLtr.width * mwLtr.scale * afScale;
          var cXL = currXLtr + sWidthL / 2;
          var lwL = {
            text: mwLtr.input.text,
            start: mwLtr.input.start,
            end: mwLtr.input.end,
            x: Math.round(cXL * 100) / 100,
            y: Math.round(lineCenterY * 100) / 100,
            width: mwLtr.width,
            height: mwLtr.height,
            scale: Math.round(mwLtr.scale * afScale * 1000) / 1000,
            lineScale: Math.round(afScale * 1000) / 1000,
            wordScale: mwLtr.scale,
            style: mwLtr.input.style,
            isEmphasis: (mwLtr.input.style && mwLtr.input.style.isEmphasis) || (mwLtr.scale > 1.05),
            visibleStart: mwLtr.input.start,
            visibleEnd: captionEnd,
            lineIndex: lineIdx,
            wordIndexInLine: wIdxL,
            captionIndex: captionIndex
          };
          lineWordsList.push(lwL);
          allWords.push(lwL);
          currXLtr += sWidthL + scaledSpace;
        }
      }

      resultLines.push({
        lineIndex: lineIdx,
        words: lineWordsList,
        width: Math.round(effLineWidth * 100) / 100,
        height: Math.round(lineH * 100) / 100,
        scale: Math.round(afScale * 1000) / 1000,
        y: Math.round(lineCenterY * 100) / 100
      });

      curLineTop += lineH;
    }

    applyDisplayModeTiming(allWords, captionStart, captionEnd, config.displayMode);

    return {
      captionIndex: captionIndex,
      start: captionStart,
      end: captionEnd,
      lines: resultLines,
      words: allWords,
      bbox: {
        x: Math.round((frame.width - safeAreaWidth) / 2),
        y: Math.round(firstLineTopY),
        width: Math.round(safeAreaWidth),
        height: Math.round(totalHeight)
      }
    };
  }

  function computeCaptionLayout(words, measure, frame, config) {
    var merged = Object.assign({}, DEFAULT_LAYOUT_CONFIG, config);
    var sanitized = sanitizeWords(words);
    if (sanitized.length === 0) return [];

    var groups = segmentWordsIntoCaptions(sanitized, merged);
    var layouts = [];
    for (var i = 0; i < groups.length; i++) {
      layouts.push(layoutCaption(groups[i], i, measure, frame, merged));
    }
    return layouts;
  }

  function parseTranscriptJson(jsonStr) {
    var parsed = JSON.parse(jsonStr);
    if (Array.isArray(parsed)) {
      return parsed.map(function (item) {
        return {
          text: String(item.text || item.word || "").trim(),
          start: Number(item.start || 0),
          end: Number(item.end || item.start + 0.1),
          style: item.style
        };
      });
    }
    if (parsed && typeof parsed === "object") {
      if (Array.isArray(parsed.segments)) {
        var res = [];
        for (var s = 0; s < parsed.segments.length; s++) {
          var seg = parsed.segments[s];
          if (seg && Array.isArray(seg.words)) {
            for (var w = 0; w < seg.words.length; w++) {
              var wordObj = seg.words[w];
              res.push({
                text: String(wordObj.word || wordObj.text || "").trim(),
                start: Number(wordObj.start || 0),
                end: Number(wordObj.end || wordObj.start + 0.1)
              });
            }
          }
        }
        if (res.length > 0) return res;
      }
      if (Array.isArray(parsed.words)) {
        return parsed.words.map(function (w) {
          return {
            text: String(w.word || w.text || "").trim(),
            start: Number(w.start || 0),
            end: Number(w.end || w.start + 0.1)
          };
        });
      }
      if (Array.isArray(parsed.transcription)) {
        var cppRes = [];
        var hasLeadingSpace = false;
        for (var hi = 0; hi < parsed.transcription.length && !hasLeadingSpace; hi++) {
          var hSeg = parsed.transcription[hi];
          if (hSeg && Array.isArray(hSeg.tokens)) {
            for (var hk = 0; hk < hSeg.tokens.length; hk++) {
              if (/^\s+\S/.test(String(hSeg.tokens[hk].text || ""))) {
                hasLeadingSpace = true;
                break;
              }
            }
          }
        }
        for (var ti = 0; ti < parsed.transcription.length; ti++) {
          var segT = parsed.transcription[ti];
          if (segT && Array.isArray(segT.tokens)) {
            for (var tk = 0; tk < segT.tokens.length; tk++) {
              var tok = segT.tokens[tk];
              var rawTxt = String(tok.text || "");
              var txt = rawTxt.trim();
              if (!txt || /^\[.*\]$/.test(txt)) continue;
              var st = 0, en = 0;
              if (tok.offsets) {
                st = Number(tok.offsets.from || 0) / 1000;
                en = Number(tok.offsets.to || st * 1000 + 100) / 1000;
              }
              if (en <= st) en = st + 0.1;
              if (hasLeadingSpace && !/^\s/.test(rawTxt) && cppRes.length > 0) {
                var prevW = cppRes[cppRes.length - 1];
                prevW.text += txt;
                prevW.end = Math.round(Math.max(prevW.end, en) * 1000) / 1000;
              } else {
                cppRes.push({ text: txt, start: Math.round(st * 1000) / 1000, end: Math.round(en * 1000) / 1000 });
              }
            }
          }
        }
        if (cppRes.length > 0) return cppRes;
      }
    }
    throw new Error("Unrecognized JSON format. Expected an array of words or Whisper transcript.");
  }

  function parseSrt(srtStr) {
    var normalized = srtStr.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
    if (!normalized) return [];
    var blocks = normalized.split(/\n\s*\n/);
    var TIME_REGEX = /(\d{1,2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{3})/;
    var result = [];

    for (var b = 0; b < blocks.length; b++) {
      var lines = blocks[b].trim().split("\n");
      if (lines.length < 2) continue;

      var match = null;
      var timeLineIdx = -1;
      for (var li = 0; li < Math.min(3, lines.length); li++) {
        match = lines[li].match(TIME_REGEX);
        if (match) { timeLineIdx = li; break; }
      }
      if (!match || timeLineIdx === -1) continue;

      var cueStart = parseInt(match[1], 10) * 3600 + parseInt(match[2], 10) * 60 + parseInt(match[3], 10) + parseInt(match[4], 10) / 1000;
      var cueEnd = parseInt(match[5], 10) * 3600 + parseInt(match[6], 10) * 60 + parseInt(match[7], 10) + parseInt(match[8], 10) / 1000;

      var textLines = lines.slice(timeLineIdx + 1).join(" ");
      var clean = textLines.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      var tokens = clean.split(/\s+/).filter(function (t) { return t.length > 0; });
      if (tokens.length === 0) continue;

      var totalDuration = Math.max(0.05, cueEnd - cueStart);
      var totalChars = 0;
      for (var t = 0; t < tokens.length; t++) totalChars += tokens[t].length;

      var curStart = cueStart;
      for (var w = 0; w < tokens.length; w++) {
        var token = tokens[w];
        var dur = totalChars > 0 ? (token.length / totalChars) * totalDuration : totalDuration / tokens.length;
        var wEnd = (w === tokens.length - 1) ? cueEnd : (curStart + dur);
        result.push({
          text: token,
          start: Math.round(curStart * 1000) / 1000,
          end: Math.round(wEnd * 1000) / 1000
        });
        curStart = wEnd;
      }
    }
    return result;
  }

  global.CaptionEngine = {
    DEFAULT_LAYOUT_CONFIG: DEFAULT_LAYOUT_CONFIG,
    computeCaptionLayout: computeCaptionLayout,
    parseTranscriptJson: parseTranscriptJson,
    parseSrt: parseSrt
  };
})(typeof window !== "undefined" ? window : this);
