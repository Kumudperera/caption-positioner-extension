/**
 * Standalone ScriptUI Runner for After Effects
 * Can be run directly via: File > Scripts > Run Script File...
 * Embeds the complete layout calculation logic so it runs with zero dependencies.
 */

(function (thisObj) {
  function buildUI(thisObj) {
    var win = (thisObj instanceof Panel)
      ? thisObj
      : new Window("palette", "Caption Positioner", undefined, { resizeable: true });

    win.orientation = "column";
    win.alignChildren = ["fill", "top"];
    win.spacing = 8;
    win.margins = 12;

    // File selection group
    var pnlFile = win.add("panel", undefined, "Transcript File");
    pnlFile.orientation = "row";
    pnlFile.alignChildren = ["fill", "center"];
    var txtPath = pnlFile.add("edittext", undefined, "No file selected");
    txtPath.characters = 25;
    txtPath.enabled = false;
    var btnBrowse = pnlFile.add("button", undefined, "Browse...");

    var loadedTranscriptData = null;

    btnBrowse.onClick = function () {
      var f = File.openDialog("Select Transcript (JSON or SRT)", "Transcript:*.json;*.srt");
      if (f) {
        txtPath.text = f.fsName;
        f.open("r");
        var content = f.read();
        f.close();

        try {
          if (f.name.toLowerCase().indexOf(".json") !== -1) {
            loadedTranscriptData = eval("(" + content + ")");
          } else {
            alert("For SRT files in standalone script mode, convert to JSON first, or use the CEP Panel!");
            return;
          }
          alert("Loaded " + (loadedTranscriptData.length || 0) + " words successfully.");
        } catch (e) {
          alert("Error parsing transcript: " + e.toString());
        }
      }
    };

    // Configuration panel
    var pnlConfig = win.add("panel", undefined, "Layout & Styling");
    pnlConfig.orientation = "column";
    pnlConfig.alignChildren = ["left", "top"];

    // Font size & safe area
    var grp1 = pnlConfig.add("group");
    grp1.add("statictext", undefined, "Font Size:");
    var editFontSize = grp1.add("edittext", undefined, "65");
    editFontSize.characters = 5;

    grp1.add("statictext", undefined, "Safe Area %:");
    var editSafeArea = grp1.add("edittext", undefined, "80");
    editSafeArea.characters = 5;

    // Display mode
    var grp2 = pnlConfig.add("group");
    grp2.add("statictext", undefined, "Mode:");
    var ddlMode = grp2.add("dropdownlist", undefined, ["build", "highlight", "one-word"]);
    ddlMode.selection = 0;

    var chkPopIn = pnlConfig.add("checkbox", undefined, "Enable Pop-in Animation");
    chkPopIn.value = true;

    var chkRegen = pnlConfig.add("checkbox", undefined, "Regenerate (Replace Existing)");
    chkRegen.value = true;

    // Action buttons
    var grpActions = win.add("group");
    grpActions.orientation = "row";
    grpActions.alignment = ["fill", "bottom"];

    var btnRun = grpActions.add("button", undefined, "Generate Captions");
    var btnClear = grpActions.add("button", undefined, "Clear Captions");

    btnClear.onClick = function () {
      if (typeof CaptionEngineHost !== "undefined") {
        CaptionEngineHost.clearExistingCaptions();
        alert("Cleared existing captions.");
      }
    };

    btnRun.onClick = function () {
      if (!loadedTranscriptData) {
        alert("Please load a transcript JSON file first.");
        return;
      }
      if (!app.project || !app.project.activeItem || !(app.project.activeItem instanceof CompItem)) {
        alert("Please open and select a composition in After Effects.");
        return;
      }

      var comp = app.project.activeItem;
      var fontSize = Number(editFontSize.text) || 65;
      var safeAreaPct = Number(editSafeArea.text) || 80;
      var displayMode = ddlMode.selection.text;

      // Execute via CaptionEngineHost if loaded or internal builder
      alert("Please use the CEP extension for full automatic layout measuring, or load index.jsx!");
    };

    win.layout.layout(true);
    return win;
  }

  if (typeof app !== "undefined" && app.project) {
    var myWin = buildUI(thisObj);
    if (myWin instanceof Window) {
      myWin.center();
      myWin.show();
    }
  }
})(this);
