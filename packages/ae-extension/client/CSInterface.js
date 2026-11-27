/**
 * Minimal CSInterface library for Adobe CEP panels.
 * Provides communication bridge between CEF browser and ExtendScript host.
 */
function CSInterface() {}

CSInterface.prototype.evalScript = function (script, callback) {
  if (typeof window.__adobe_cep__ !== "undefined") {
    window.__adobe_cep__.evalScript(script, callback || function () {});
  } else {
    console.warn("[CSInterface Mock] evalScript called outside CEP environment:\n", script);
    if (callback) {
      // Simulate mock environment responses if running in standalone browser
      if (script.indexOf("getActiveComp") !== -1) {
        callback(
          JSON.stringify({
            success: true,
            comp: { name: "Preview Comp (1080x1920)", width: 1080, height: 1920, frameRate: 30, duration: 30 }
          })
        );
      } else if (script.indexOf("measureWords") !== -1) {
        // Return simulated measurements based on string length
        callback(
          JSON.stringify({
            success: true,
            measurements: []
          })
        );
      } else {
        callback(JSON.stringify({ success: true, count: 0 }));
      }
    }
  }
};

CSInterface.prototype.closeExtension = function () {
  if (typeof window.__adobe_cep__ !== "undefined") {
    window.__adobe_cep__.closeExtension();
  }
};
