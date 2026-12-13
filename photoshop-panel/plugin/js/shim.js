/* Photoshop Plugins (UXP) kennen nicht alle Browser Objekte. Die Gesichtserkennung prüft nur, ob es sie gibt,
   benutzt sie aber nicht, weil wir ihr die Pixel direkt als Zahlen geben. Deshalb reichen leere Platzhalter. */
(function () {
  var g = typeof window !== "undefined" ? window : this;
  ["HTMLImageElement", "HTMLCanvasElement", "HTMLVideoElement", "ImageData", "CanvasRenderingContext2D"].forEach(function (n) {
    if (typeof g[n] === "undefined") g[n] = function () {};
  });
  if (typeof g.fetch === "undefined") g.fetch = function () { return Promise.reject(new Error("fetch nicht verfügbar")); };
})();
