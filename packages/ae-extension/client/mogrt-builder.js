/**
 * Dynamic MOGRT Builder for Premiere Pro (Node.js in CEP)
 * Generates per-word .mogrt files from Title.mogrt template with exact text,
 * font size, colors, and unique capsuleIDs so Premiere Pro renders every word cleanly.
 */
(function (global) {
  "use strict";

  function createCrc32Table() {
    var table = new Uint32Array(256);
    for (var i = 0; i < 256; i++) {
      var c = i;
      for (var k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[i] = c >>> 0;
    }
    return table;
  }

  var CRC_TABLE = createCrc32Table();

  function crc32(buf) {
    var crc = 0xffffffff;
    for (var i = 0; i < buf.length; i++) {
      crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  /**
   * Minimal zero-dependency ZIP writer using STORE (compression method 0) or DEFLATE (method 8).
   */
  function buildZip(entries, zlib, NodeBuffer) {
    var localChunks = [];
    var centralChunks = [];
    var offset = 0;

    for (var i = 0; i < entries.length; i++) {
      var entry = entries[i];
      var nameBuf = NodeBuffer.from(entry.name, "utf8");
      var rawBuf = NodeBuffer.isBuffer(entry.data) ? entry.data : NodeBuffer.from(entry.data, "utf8");
      var crc = crc32(rawBuf);
      var compressed = zlib ? zlib.deflateRawSync(rawBuf) : rawBuf;
      var method = zlib ? 8 : 0;

      // Local file header (30 bytes + name)
      var localHdr = NodeBuffer.alloc(30);
      localHdr.writeUInt32LE(0x04034b50, 0);
      localHdr.writeUInt16LE(20, 4);           // version needed
      localHdr.writeUInt16LE(0, 6);            // flags
      localHdr.writeUInt16LE(method, 8);       // compression
      localHdr.writeUInt16LE(0, 10);           // mod time
      localHdr.writeUInt16LE(0, 12);           // mod date
      localHdr.writeUInt32LE(crc, 14);         // crc-32
      localHdr.writeUInt32LE(compressed.length, 18);
      localHdr.writeUInt32LE(rawBuf.length, 22);
      localHdr.writeUInt16LE(nameBuf.length, 26);
      localHdr.writeUInt16LE(0, 28);           // extra len

      localChunks.push(localHdr, nameBuf, compressed);

      // Central directory header (46 bytes + name)
      var centralHdr = NodeBuffer.alloc(46);
      centralHdr.writeUInt32LE(0x02014b50, 0);
      centralHdr.writeUInt16LE(20, 4);         // version made by
      centralHdr.writeUInt16LE(20, 6);         // version needed
      centralHdr.writeUInt16LE(0, 8);          // flags
      centralHdr.writeUInt16LE(method, 10);    // compression
      centralHdr.writeUInt16LE(0, 12);         // mod time
      centralHdr.writeUInt16LE(0, 14);         // mod date
      centralHdr.writeUInt32LE(crc, 16);
      centralHdr.writeUInt32LE(compressed.length, 20);
      centralHdr.writeUInt32LE(rawBuf.length, 24);
      centralHdr.writeUInt16LE(nameBuf.length, 28);
      centralHdr.writeUInt16LE(0, 30);         // extra len
      centralHdr.writeUInt16LE(0, 32);         // comment len
      centralHdr.writeUInt16LE(0, 34);         // disk start
      centralHdr.writeUInt16LE(0, 36);         // internal attr
      centralHdr.writeUInt32LE(0, 38);         // external attr
      centralHdr.writeUInt32LE(offset, 42);    // local header offset

      centralChunks.push(centralHdr, nameBuf);
      offset += localHdr.length + nameBuf.length + compressed.length;
    }

    var centralDir = NodeBuffer.concat(centralChunks);
    var eocd = NodeBuffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(entries.length, 8);
    eocd.writeUInt16LE(entries.length, 10);
    eocd.writeUInt32LE(centralDir.length, 12);
    eocd.writeUInt32LE(offset, 16);
    eocd.writeUInt16LE(0, 20);

    return NodeBuffer.concat(localChunks.concat([centralDir, eocd]));
  }

  /**
   * Minimal ZIP reader to extract a specific entry from a Buffer.
   */
  function extractZipEntry(zipBuf, targetName, zlib, NodeBuffer) {
    var offset = 0;
    while (offset + 30 < zipBuf.length) {
      var sig = zipBuf.readUInt32LE(offset);
      if (sig !== 0x04034b50) break;

      var flags = zipBuf.readUInt16LE(offset + 6);
      var method = zipBuf.readUInt16LE(offset + 8);
      var compSize = zipBuf.readUInt32LE(offset + 18);
      var nameLen = zipBuf.readUInt16LE(offset + 26);
      var extraLen = zipBuf.readUInt16LE(offset + 28);
      var name = zipBuf.subarray(offset + 30, offset + 30 + nameLen).toString("utf8");
      var dataStart = offset + 30 + nameLen + extraLen;

      // If bit 3 (data descriptor) is set and compSize is 0, find next signature
      if ((flags & 0x08) && compSize === 0) {
        var nextPos = zipBuf.indexOf(NodeBuffer.from([0x50, 0x4b, 0x03, 0x04]), dataStart);
        if (nextPos === -1) nextPos = zipBuf.indexOf(NodeBuffer.from([0x50, 0x4b, 0x01, 0x02]), dataStart);
        compSize = nextPos - dataStart - 16;
      }

      var dataEnd = dataStart + compSize;
      if (name === targetName) {
        var slice = zipBuf.subarray(dataStart, dataEnd);
        return method === 8 ? zlib.inflateRawSync(slice) : slice;
      }

      offset = dataEnd + ((flags & 0x08) ? 16 : 0);
    }
    return null;
  }

  function escapeXml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  function rgbArrayToInt(rgb) {
    if (!rgb || rgb.length < 3) return 16777215;
    return ((rgb[0] & 0xff) << 16) | ((rgb[1] & 0xff) << 8) | (rgb[2] & 0xff);
  }

  function generateUuid() {
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0;
      var v = c === "x" ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  /**
   * Loads Title.mogrt once and generates customized per-word .mogrt files in tempDir.
   */
  function generateWordMogrts(layouts, styleConfig, templateMogrtPath, nodeRequire) {
    var fs = nodeRequire("fs");
    var path = nodeRequire("path");
    var os = nodeRequire("os");
    var zlib = nodeRequire("zlib");
    var NodeBuffer = (typeof Buffer !== "undefined") ? Buffer : nodeRequire("buffer").Buffer;

    var mogrtBuf = fs.readFileSync(templateMogrtPath);
    var defBuf = extractZipEntry(mogrtBuf, "definition.json", zlib, NodeBuffer);
    var prgBuf = extractZipEntry(mogrtBuf, "project.prgraphic", zlib, NodeBuffer);

    if (!defBuf || !prgBuf) {
      throw new Error("Invalid Title.mogrt template: missing definition.json or project.prgraphic");
    }

    var prprojGz = extractZipEntry(prgBuf, "PPro_Mogrts_CC2019_13.0x162_Delivery.prproj", zlib, NodeBuffer);
    if (!prprojGz) {
      throw new Error("Invalid project.prgraphic: missing .prproj");
    }

    var templateDef = JSON.parse(defBuf.toString("utf8"));
    var templatePrprojXml = zlib.gunzipSync(prprojGz).toString("utf8");

    // Extract Source Text StartKeyframeValue template
    var srcMatch = templatePrprojXml.match(/(<Name>Source Text<\/Name>[\s\S]*?<StartKeyframeValue[^>]*>)([^<]+)(<\/StartKeyframeValue>)/);
    if (!srcMatch) {
      throw new Error("Could not locate Source Text StartKeyframeValue in template");
    }

    var base64Payload = srcMatch[2].trim();
    var payloadBuf = NodeBuffer.from(base64Payload, "base64");
    var templateTextJson = JSON.parse(payloadBuf.subarray(8).toString("utf16le"));

    var outDir = path.join(os.tmpdir(), "CaptionPositioner_Mogrts_" + Date.now());
    fs.mkdirSync(outDir, { recursive: true });

    var wordCounter = 0;
    for (var c = 0; c < layouts.length; c++) {
      var words = layouts[c].words || [];
      for (var w = 0; w < words.length; w++) {
        var word = words[w];
        wordCounter++;

        // 1. Customize definition.json with unique capsuleID & text
        var defObj = JSON.parse(JSON.stringify(templateDef));
        defObj.capsuleID = generateUuid();
        defObj.capsuleName = word.text;
        if (defObj.clientControls && defObj.clientControls[0] && defObj.clientControls[0].value && defObj.clientControls[0].value.strDB) {
          for (var s = 0; s < defObj.clientControls[0].value.strDB.length; s++) {
            defObj.clientControls[0].value.strDB[s].str = word.text;
          }
        }

        // 2. Customize Source Text binary UTF-16LE JSON
        var textObj = JSON.parse(JSON.stringify(templateTextJson));
        var ss = textObj.mTextParam.mStyleSheet;
        ss.mText = word.text;

        if (styleConfig.font) {
          ss.mFontName.mParamValues = [[0, String(styleConfig.font)]];
        }
        if (styleConfig.fontSize) {
          ss.mFontSize.mParamValues = [[0, Number(styleConfig.fontSize) * (word.wordScale || 1.0)]];
        }
        if (styleConfig.fillColor) {
          ss.mFillColor.mParamValues = [[0, rgbArrayToInt(styleConfig.fillColor)]];
        }
        if (styleConfig.strokeWidth && Number(styleConfig.strokeWidth) > 0) {
          ss.mStrokeVisible.mParamValues = [[0, true]];
          ss.mStrokeWidth.mParamValues = [[0, Number(styleConfig.strokeWidth)]];
          if (styleConfig.strokeColor) {
            ss.mStrokeColor.mParamValues = [[0, rgbArrayToInt(styleConfig.strokeColor)]];
          }
        }
        if (styleConfig.tracking !== undefined) {
          ss.mTracking.mParamValues = [[0, Number(styleConfig.tracking)]];
        }

        var utf16Buf = NodeBuffer.from(JSON.stringify(textObj), "utf16le");
        var hdr = NodeBuffer.alloc(8);
        hdr.writeUInt32LE(utf16Buf.length, 0);
        var newBase64 = NodeBuffer.concat([hdr, utf16Buf]).toString("base64");

        // 3. Update .prproj XML
        var newXml = templatePrprojXml.replace(
          "<InstanceName>Your Title Here</InstanceName>",
          "<InstanceName>" + escapeXml(word.text) + "</InstanceName>"
        );
        newXml = newXml.replace(
          srcMatch[0],
          srcMatch[1] + newBase64 + srcMatch[3]
        );

        var newPrprojGz = zlib.gzipSync(NodeBuffer.from(newXml, "utf8"));
        var newPrgraphic = buildZip([
          { name: "PPro_Mogrts_CC2019_13.0x162_Delivery.prproj", data: newPrprojGz }
        ], zlib, NodeBuffer);

        var newMogrtBuf = buildZip([
          { name: "definition.json", data: NodeBuffer.from(JSON.stringify(defObj), "utf8") },
          { name: "project.prgraphic", data: newPrgraphic }
        ], zlib, NodeBuffer);

        var mogrtFilePath = path.join(outDir, "word_" + wordCounter + ".mogrt");
        fs.writeFileSync(mogrtFilePath, newMogrtBuf);

        // Attach generated mogrt path directly to word object
        word.mogrtPath = mogrtFilePath;
      }
    }

    return outDir;
  }

  global.MogrtBuilder = {
    generateWordMogrts: generateWordMogrts
  };
})(typeof window !== "undefined" ? window : this);
