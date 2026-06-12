/* ============================================================
   So Crousty — V2 Immersive : moteur de scrollytelling (additif)
   ------------------------------------------------------------
   Ne remplace PAS crousty-engine.js. Ajoute les primitives
   narratives propres à la V2 :

     [data-rail]            section haute (ex: height:340vh)
       └ .rail__stage       enfant sticky plein écran (le "cadre")
     --p                    variable 0→1 = progression dans le rail
     [data-at="0.3"]        élément révélé quand p≈0.3
       [data-until="0.6"]   …et masqué au-delà (crossfade)
     [data-track-y / -x / -scale / -rot / -opacity / -blur]
                            transform interpolé sur la progression
       [data-range="a,b"]   mappe l'effet sur un sous-intervalle
       [data-track-rel]     ajoute par-dessus data-base-transform

   IMPORTANT : opacité + transform des reveals sont pilotés
   IMAGE PAR IMAGE en style inline (pas de transition CSS), donc
   robustes même si le compositeur gèle les transitions, et
   parfaitement synchrones au scroll. Dégradé mobile / reduced :
   tout est révélé, rails en flux normal.
   ============================================================ */
(function () {
  "use strict";
  if (window.__croustyV2) return;
  window.__croustyV2 = true;

  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function smooth(a, b, p) { if (b <= a) return p >= b ? 1 : 0; var t = clamp01((p - a) / (b - a)); return t * t * (3 - 2 * t); }

  var rails = [];

  function parseRange(el) {
    var r = el.getAttribute("data-range");
    if (!r) return [0, 1];
    var p = r.split(",").map(parseFloat);
    return [isNaN(p[0]) ? 0 : p[0], isNaN(p[1]) ? 1 : p[1]];
  }
  function parseTrack(el, name) {
    var raw = el.getAttribute("data-track-" + name);
    if (raw == null) return null;
    var p = raw.split(",").map(parseFloat);
    return [p[0] || 0, p.length > 1 ? p[1] : 0];
  }
  function collectTracks(stage) {
    var nodes = stage.querySelectorAll(
      "[data-track-y],[data-track-x],[data-track-scale],[data-track-rot],[data-track-opacity],[data-track-blur]"
    );
    return [].map.call(nodes, function (el) {
      return {
        el: el, rel: el.hasAttribute("data-track-rel"), range: parseRange(el),
        y: parseTrack(el, "y"), x: parseTrack(el, "x"), scale: parseTrack(el, "scale"),
        rot: parseTrack(el, "rot"), opacity: parseTrack(el, "opacity"), blur: parseTrack(el, "blur"),
        base: el.getAttribute("data-base-transform") || ""
      };
    });
  }
  function collectAts(rail) {
    return [].map.call(rail.querySelectorAll("[data-at]"), function (el) {
      var kind = el.classList.contains("beat") ? "beat"
        : el.classList.contains("pop-at") ? "pop"
        : el.classList.contains("dot") ? "dot" : "fade";
      return {
        el: el, kind: kind,
        at: parseFloat(el.getAttribute("data-at")) || 0,
        until: el.hasAttribute("data-until") ? parseFloat(el.getAttribute("data-until")) : 2,
        pr: parseFloat(el.style.getPropertyValue("--pr")) || 0
      };
    });
  }

  function initRails() {
    document.querySelectorAll("[data-rail]").forEach(function (rail) {
      var stage = rail.querySelector(".rail__stage");
      if (!stage) return;
      rails.push({ rail: rail, stage: stage, ats: collectAts(rail), tracks: collectTracks(stage) });
    });
  }

  /* -------------------------------------------------- reveals (frame-driven) */
  var WIN = 0.05; // fenêtre de fondu (en progression)
  function applyAt(a, p) {
    if (a.kind === "dot") {
      a.el.classList.toggle("is-on", p >= a.at && p < a.until);
      return;
    }
    var inA = smooth(a.at, a.at + WIN, p);
    var outA = a.until < 2 ? 1 - smooth(a.until - WIN, a.until, p) : 1;
    var op = inA * outA;
    a.el.style.opacity = op.toFixed(3);
    a.el.classList.toggle("is-on", op > 0.02);
    var tr;
    if (a.kind === "pop") tr = "translateY(" + ((1 - inA) * 38).toFixed(1) + "px) scale(" + (0.72 + 0.28 * inA).toFixed(3) + ") rotate(" + a.pr + "deg)";
    else if (a.kind === "beat") tr = "translateY(" + ((1 - inA) * 30).toFixed(1) + "px) scale(" + (0.985 + 0.015 * inA).toFixed(3) + ")";
    else tr = "translateY(" + ((1 - inA) * 22).toFixed(1) + "px)";
    a.el.style.transform = tr;
  }

  function applyTrack(t, p) {
    var lp = clamp01((p - t.range[0]) / (t.range[1] - t.range[0] || 1));
    var e = ease(lp);
    var tr = "";
    if (t.y) tr += " translateY(" + lerp(t.y[0], t.y[1], e).toFixed(2) + "px)";
    if (t.x) tr += " translateX(" + lerp(t.x[0], t.x[1], e).toFixed(2) + "px)";
    if (t.scale) tr += " scale(" + lerp(t.scale[0], t.scale[1], e).toFixed(4) + ")";
    if (t.rot) tr += " rotate(" + lerp(t.rot[0], t.rot[1], e).toFixed(2) + "deg)";
    t.el.style.transform = (t.rel && t.base ? t.base : "") + tr;
    if (t.opacity) t.el.style.opacity = lerp(t.opacity[0], t.opacity[1], e).toFixed(3);
    if (t.blur) { var b = lerp(t.blur[0], t.blur[1], e); t.el.style.filter = b > 0.05 ? "blur(" + b.toFixed(2) + "px)" : "none"; }
  }

  function revealAll(r) {
    r.stage.style.setProperty("--p", "1");
    r.ats.forEach(function (a) {
      if (a.kind === "dot") return;
      a.el.style.opacity = "1"; a.el.style.transform = a.kind === "pop" ? "rotate(" + a.pr + "deg)" : "none";
      a.el.classList.add("is-on");
    });
    r.tracks.forEach(function (t) { t.el.style.transform = t.rel && t.base ? t.base : ""; t.el.style.opacity = ""; t.el.style.filter = ""; });
  }

  function updateRail(r, vh) {
    var pos = getComputedStyle(r.stage).position;
    if (pos !== "sticky" && pos !== "-webkit-sticky") { revealAll(r); return; }
    var rect = r.rail.getBoundingClientRect();
    var span = rect.height - vh;
    var p = span > 0 ? clamp01(-rect.top / span) : (rect.top <= 0 ? 1 : 0);
    r.stage.style.setProperty("--p", p.toFixed(4));
    r.rail.toggleAttribute("data-rail-active", rect.top < vh && rect.bottom > 0);
    for (var i = 0; i < r.ats.length; i++) applyAt(r.ats[i], p);
    for (var j = 0; j < r.tracks.length; j++) applyTrack(r.tracks[j], p);
  }

  /* -------------------------------------------------- loop */
  var ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () {
      var vh = window.innerHeight;
      for (var i = 0; i < rails.length; i++) updateRail(rails[i], vh);
      ticking = false;
    });
  }

  /* -------------------------------------------------- magnetic buttons */
  function initMagnetic() {
    if (reduce) return;
    document.querySelectorAll("[data-magnetic]").forEach(function (btn) {
      btn.addEventListener("mousemove", function (e) {
        var r = btn.getBoundingClientRect();
        var mx = (e.clientX - r.left - r.width / 2) / r.width;
        var my = (e.clientY - r.top - r.height / 2) / r.height;
        btn.style.transform = "translate(" + (mx * 8).toFixed(1) + "px," + (my * 8).toFixed(1) + "px)";
      });
      btn.addEventListener("mouseleave", function () { btn.style.transform = ""; });
    });
  }

  /* -------------------------------------------------- boot */
  function boot() {
    initRails();
    initMagnetic();
    if (reduce) { rails.forEach(revealAll); return; }
    document.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    onScroll();
    setTimeout(onScroll, 120);
    setTimeout(onScroll, 500);
    window.addEventListener("load", onScroll);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
