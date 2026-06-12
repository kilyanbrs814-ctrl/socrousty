/* ============================================================
   So Crousty — scrolltelling engine (vanilla, framework-agnostic)
   Everything here maps 1:1 to React + Framer Motion later:
     - data-reveal           -> whileInView / useInView
     - data-parallax="0.2"   -> useScroll + useTransform on y
     - .scene + .step        -> pinned section + scroll progress steps
     - countUp               -> animate(0, target)
   ============================================================ */
(function () {
  "use strict";
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- 1. reveal on scroll (rect-based for robustness) ---------- */
  var revealEls = [];
  function initReveal() {
    revealEls = [].slice.call(document.querySelectorAll("[data-reveal]"));
    revealEls.forEach(function (e) {
      var d = e.getAttribute("data-delay");
      if (d) e.style.setProperty("--rd", d + "ms");
    });
    if (reduce) { revealEls.forEach(function (e) { e.classList.add("is-in"); }); revealEls = []; return; }
    checkReveal();
  }
  function checkReveal() {
    if (!revealEls.length) return;
    var vh = window.innerHeight;
    var trigger = vh * 0.9;
    var still = [];
    for (var i = 0; i < revealEls.length; i++) {
      var el = revealEls[i];
      var rect = el.getBoundingClientRect();
      if (rect.top < trigger && rect.bottom > 0) {
        el.classList.add("is-in");
      } else {
        still.push(el);
      }
    }
    revealEls = still;
  }

  /* auto-stagger: children of [data-stagger] get incremental delays */
  function initStagger() {
    document.querySelectorAll("[data-stagger]").forEach(function (group) {
      var step = parseInt(group.getAttribute("data-stagger"), 10) || 90;
      var kids = group.querySelectorAll("[data-reveal]");
      kids.forEach(function (k, i) {
        if (!k.getAttribute("data-delay")) k.style.setProperty("--rd", (i * step) + "ms");
      });
    });
  }

  /* ---------- 2. scroll progress bar ---------- */
  function initProgress() {
    var bar = document.querySelector(".scroll-progress__bar");
    if (!bar) return;
    function upd() {
      var h = document.documentElement;
      var max = h.scrollHeight - h.clientHeight;
      var p = max > 0 ? (h.scrollTop || window.pageYOffset) / max : 0;
      bar.style.width = (p * 100).toFixed(2) + "%";
    }
    document.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", upd);
    upd();
    _progressUpd = upd;
  }

  /* ---------- 3. parallax floaters ---------- */
  var parallaxEls = [];
  function initParallax() {
    if (reduce) return;
    parallaxEls = [].slice.call(document.querySelectorAll("[data-parallax]"));
  }
  function updParallax() {
    if (!parallaxEls.length) return;
    var vh = window.innerHeight;
    for (var i = 0; i < parallaxEls.length; i++) {
      var el = parallaxEls[i];
      var speed = parseFloat(el.getAttribute("data-parallax")) || 0.15;
      var rect = el.getBoundingClientRect();
      var center = rect.top + rect.height / 2;
      var off = (center - vh / 2) * -speed;
      var rot = el.getAttribute("data-prot");
      el.style.transform = "translate3d(0," + off.toFixed(1) + "px,0)" + (rot ? " rotate(" + rot + "deg)" : "");
    }
  }

  /* ---------- 4. pinned scenes with discrete steps ---------- */
  var scenes = [];
  function initScenes() {
    document.querySelectorAll("[data-scene]").forEach(function (scene) {
      var steps = [].slice.call(scene.querySelectorAll(".step"));
      scenes.push({ el: scene, steps: steps });
    });
  }
  function updScenes() {
    var vh = window.innerHeight;
    scenes.forEach(function (s) {
      var rect = s.el.getBoundingClientRect();
      var total = rect.height - vh;
      var prog = total > 0 ? Math.min(1, Math.max(0, -rect.top / total)) : 0;
      var n = s.steps.length;
      if (!n) return;
      // active step index based on progress
      var active = Math.min(n - 1, Math.floor(prog * n + 0.0001));
      s.steps.forEach(function (st, i) {
        st.classList.toggle("is-active", i === active);
        st.classList.toggle("is-past", i < active);
      });
      // optional progress-bound element
      var fill = s.el.querySelector("[data-scene-fill]");
      if (fill) fill.style.transform = "scaleX(" + prog.toFixed(3) + ")";
    });
  }

  /* ---------- rAF scroll loop ---------- */
  var ticking = false, _progressUpd = null;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () {
      if (_progressUpd) _progressUpd();
      checkReveal();
      checkCounters();
      updParallax();
      updScenes();
      ticking = false;
    });
  }

  /* ---------- 5. count-up numbers (rect-based trigger) ---------- */
  var counterEls = [];
  function initCounters() {
    counterEls = [].slice.call(document.querySelectorAll("[data-count]"));
    checkCounters();
  }
  function runCounter(el) {
    var target = parseFloat(el.getAttribute("data-count"));
    var suffix = el.getAttribute("data-suffix") || "";
    var prefix = el.getAttribute("data-prefix") || "";
    var dec = parseInt(el.getAttribute("data-dec") || "0", 10);
    if (reduce) { el.textContent = prefix + target.toFixed(dec) + suffix; return; }
    var dur = 1300, t0 = performance.now();
    function tick(now) {
      var p = Math.min(1, (now - t0) / dur);
      var eased = 1 - Math.pow(1 - p, 3);
      el.textContent = prefix + (target * eased).toFixed(dec) + suffix;
      if (p < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }
  function checkCounters() {
    if (!counterEls.length) return;
    var vh = window.innerHeight;
    var still = [];
    for (var i = 0; i < counterEls.length; i++) {
      var el = counterEls[i];
      var rect = el.getBoundingClientRect();
      if (rect.top < vh * 0.85 && rect.bottom > 0) runCounter(el);
      else still.push(el);
    }
    counterEls = still;
  }

  /* ---------- 6. simple cart (V3) ---------- */
  var cart = {};
  function money(p) { return p; }
  window.CroustyCart = {
    add: function (id, name, price) {
      cart[id] = cart[id] || { name: name, price: price, qty: 0 };
      cart[id].qty++;
      this._render();
    },
    remove: function (id) {
      if (!cart[id]) return;
      cart[id].qty--;
      if (cart[id].qty <= 0) delete cart[id];
      this._render();
    },
    count: function () { return Object.values(cart).reduce(function (a, b) { return a + b.qty; }, 0); },
    total: function () {
      return Object.values(cart).reduce(function (a, b) {
        var n = parseFloat(String(b.price).replace(",", ".").replace(/[^\d.]/g, "")) || 0;
        return a + n * b.qty;
      }, 0);
    },
    _render: function () {
      var c = this.count();
      var t = this.total();
      document.querySelectorAll("[data-cart-count]").forEach(function (el) { el.textContent = c; });
      document.querySelectorAll("[data-cart-total]").forEach(function (el) {
        el.textContent = t.toFixed(2).replace(".", ",") + " €";
      });
      var bar = document.querySelector(".orderbar");
      if (bar) bar.classList.toggle("is-show", c > 0);
      document.querySelectorAll("[data-cart-list]").forEach(function (list) {
        list.innerHTML = Object.keys(cart).map(function (id) {
          var it = cart[id];
          return '<div class="cart-line"><span>' + it.qty + '× ' + it.name + '</span><span>' + it.price + '</span></div>';
        }).join("") || '<div class="cart-empty">Ton panier est vide.</div>';
      });
    }
  };

  /* add-to-cart buttons: [data-add] [data-id] [data-name] [data-price] */
  function initAddButtons() {
    document.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-add]");
      if (!btn) return;
      window.CroustyCart.add(btn.getAttribute("data-id"), btn.getAttribute("data-name"), btn.getAttribute("data-price"));
      var label = btn.querySelector("[data-add-label]") || btn;
      var orig = label.textContent;
      btn.classList.add("added");
      label.textContent = "✓ Ajouté";
      setTimeout(function () { btn.classList.remove("added"); label.textContent = orig; }, 1100);
    });
  }

  /* ---------- 7. mobile nav toggle ---------- */
  function initNav() {
    document.querySelectorAll("[data-nav-toggle]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var menu = document.querySelector(btn.getAttribute("data-nav-toggle"));
        if (menu) menu.classList.toggle("is-open");
      });
    });
    // close mobile menu on link click
    document.querySelectorAll("[data-nav-menu] a").forEach(function (a) {
      a.addEventListener("click", function () {
        a.closest("[data-nav-menu]").classList.remove("is-open");
      });
    });
  }

  /* ---------- boot ---------- */
  function boot() {
    initStagger();
    initReveal();
    initProgress();
    initParallax();
    initScenes();
    initCounters();
    initAddButtons();
    initNav();
    onScroll();
    // a few passes after fonts/layout settle
    setTimeout(onScroll, 120);
    setTimeout(onScroll, 400);
    setTimeout(onScroll, 900);
    window.addEventListener("load", onScroll);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
