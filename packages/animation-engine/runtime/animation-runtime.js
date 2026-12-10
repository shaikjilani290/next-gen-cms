/*!
 * YourCMS animation runtime — platform-owned trusted code (no user JavaScript).
 *
 * Reads the per-page config JSON (#yc-anim-config: blockId -> AnimationConfig),
 * finds block elements by the renderer's id scheme ("yc-" + sanitized blockId)
 * and drives GSAP + ScrollTrigger through a FIXED preset table. Config values
 * were validated server-side against animationSchema before ever reaching here.
 *
 * Contracts:
 *  - Content is never hidden by CSS: from-states are applied by GSAP only, so
 *    pages render fully with JavaScript disabled or if this script fails.
 *  - prefers-reduced-motion: reduce => no animation setup at all.
 *  - No duplicate initialization: elements are marked data-yc-anim-init.
 *  - window.YCAnimations = { init, reinit, destroy, replay } for the builder
 *    canvas to re-initialize safely after document updates.
 */
(function () {
  "use strict";

  var CONFIG_ID = "yc-anim-config";
  var INIT_ATTR = "data-yc-anim-init";
  var WORD_CLASS = "yc-anim-word";

  var EASINGS = {
    "none": "none",
    "power1.out": "power1.out",
    "power2.out": "power2.out",
    "power3.out": "power3.out",
    "power4.out": "power4.out",
    "back.out(1.7)": "back.out(1.7)",
    "expo.out": "expo.out",
    "sine.inOut": "sine.inOut",
    "elastic.out(1,0.5)": "elastic.out(1,0.5)",
  };

  var state = {
    records: [], // { el, blockId, config, tweens, triggers, listeners }
    initialized: false,
  };

  function gsap() {
    return window.gsap;
  }

  function scrollTriggerPlugin() {
    return window.ScrollTrigger;
  }

  function sanitize(blockId) {
    return "yc-" + String(blockId).replace(/[^a-zA-Z0-9_-]/g, "");
  }

  function readConfig() {
    var el = document.getElementById(CONFIG_ID);
    if (!el) return {};
    try {
      var parsed = JSON.parse(el.textContent || "{}");
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (error) {
      return {};
    }
  }

  function prefersReducedMotion() {
    try {
      return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch (error) {
      return false;
    }
  }

  function num(value, fallback, min, max) {
    var parsed = typeof value === "number" && isFinite(value) ? value : fallback;
    if (typeof min === "number") parsed = Math.max(min, parsed);
    if (typeof max === "number") parsed = Math.min(max, parsed);
    return parsed;
  }

  function easingOf(config) {
    return EASINGS[config.easing] ? config.easing : "power2.out";
  }

  function scrollStartOf(config) {
    var fraction = num(config.scrollStart, 0.85, 0, 1);
    return "top " + Math.round(fraction * 100) + "%";
  }

  function triggerOptions(el, config) {
    var options = { trigger: el, start: scrollStartOf(config) };
    if (config.once === false) {
      options.toggleActions = "play none none reverse";
    } else {
      options.once = true;
    }
    return options;
  }

  /* ------------------------------------------------------------- presets */

  function entranceFromVars(preset, config) {
    var distance = num(config.distance, 40, 0, 1000);
    switch (preset) {
      case "fade-in":
        return { opacity: 0 };
      case "slide-up":
        return { opacity: 0, y: distance };
      case "slide-down":
        return { opacity: 0, y: -distance };
      case "slide-left":
        return { opacity: 0, x: distance };
      case "slide-right":
        return { opacity: 0, x: -distance };
      case "zoom-in":
        return { opacity: 0, scale: 0.85 };
      case "rotate":
        return { opacity: 0, rotation: config.direction === "left" ? 8 : -8 };
      case "scale":
        return { opacity: 0, scale: 0.92 };
      case "reveal":
        return { opacity: 0.4, clipPath: "inset(0% 0% 100% 0%)" };
      default:
        return { opacity: 0, y: distance / 2 };
    }
  }

  function exitToVars(preset) {
    switch (preset) {
      case "fade-out":
        return { opacity: 0 };
      case "zoom-out":
        return { opacity: 0, scale: 0.85 };
      default:
        return null;
    }
  }

  function hoverVars(preset) {
    switch (preset) {
      case "zoom-in":
      case "scale":
        return { scale: 1.04 };
      case "rotate":
        return { rotation: 2 };
      case "fade-in":
      case "fade-out":
        return { opacity: 0.85 };
      case "slide-up":
        return { y: -6 };
      case "slide-down":
        return { y: 6 };
      case "slide-left":
        return { x: -6 };
      case "slide-right":
        return { x: 6 };
      default:
        return { y: -6 };
    }
  }

  /** Idempotent word splitting for text-reveal (textContent only — never HTML). */
  function splitWords(el) {
    var existing = el.querySelectorAll("." + WORD_CLASS);
    if (existing.length > 0) return Array.prototype.slice.call(existing);

    var targets = [];
    if (/^(H[1-6]|P|BLOCKQUOTE|LI)$/.test(el.tagName)) {
      targets.push(el);
    } else {
      var found = el.querySelectorAll("h1,h2,h3,h4,h5,h6,p,blockquote,li");
      targets = found.length > 0 ? Array.prototype.slice.call(found) : [el];
    }

    var spans = [];
    targets.forEach(function (node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (child) {
        if (child.nodeType !== 3) return;
        var text = child.textContent || "";
        if (!text.trim()) return;
        var fragment = document.createDocumentFragment();
        text.split(/(\s+)/).forEach(function (word) {
          if (!word) return;
          if (/^\s+$/.test(word)) {
            fragment.appendChild(document.createTextNode(word));
            return;
          }
          var span = document.createElement("span");
          span.className = WORD_CLASS;
          span.style.display = "inline-block";
          span.style.willChange = "transform, opacity";
          span.textContent = word;
          fragment.appendChild(span);
          spans.push(span);
        });
        node.replaceChild(fragment, child);
      });
    });
    return spans;
  }

  function unsplitWords(el) {
    el.querySelectorAll("." + WORD_CLASS).forEach(function (span) {
      var parent = span.parentNode;
      if (!parent) return;
      parent.replaceChild(document.createTextNode(span.textContent || ""), span);
      parent.normalize();
    });
  }

  /** Count-up every numeric text run inside the element (first 12). */
  function runCounter(el, record, config, duration, delay, ease) {
    var library = gsap();
    if (!library) return;
    var entries = [];
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
    var node;
    while ((node = walker.nextNode())) {
      var match = (node.textContent || "").match(/(\d[\d,]*)(\.(\d+))?/);
      if (match) entries.push({ node: node, match: match });
      if (entries.length >= 12) break;
    }
    entries.forEach(function (entry, index) {
      var raw = entry.match[0];
      var target = parseFloat(raw.replace(/,/g, ""));
      if (!isFinite(target)) return;
      var decimals = entry.match[3] ? entry.match[3].length : 0;
      var hasComma = raw.indexOf(",") !== -1;
      var prefix = raw.slice(0, entry.match.index);
      var suffix = raw.slice(entry.match.index + raw.length);
      var proxy = { value: 0 };
      var tween = library.to(proxy, {
        value: target,
        duration: duration,
        delay: delay + index * 0.05,
        ease: ease,
        onUpdate: function () {
          var formatted = proxy.value.toFixed(decimals);
          if (hasComma) {
            formatted = Number(formatted).toLocaleString("en-US", {
              minimumFractionDigits: decimals,
              maximumFractionDigits: decimals,
            });
          }
          entry.node.textContent = prefix + formatted + suffix;
        },
      });
      record.tweens.push(tween);
    });
  }

  /* ------------------------------------------------------- record keeping */

  function findRecord(el) {
    for (var i = 0; i < state.records.length; i += 1) {
      if (state.records[i].el === el) return state.records[i];
    }
    return null;
  }

  function recordFor(el, blockId, config) {
    var record = findRecord(el);
    if (!record) {
      record = { el: el, blockId: blockId, config: config, tweens: [], triggers: [], listeners: [] };
      state.records.push(record);
    }
    return record;
  }

  function killRecord(record) {
    record.tweens.forEach(function (tween) {
      try { tween.kill(); } catch (error) { /* already dead */ }
    });
    record.triggers.forEach(function (trigger) {
      try { trigger.kill(); } catch (error) { /* already dead */ }
    });
    record.listeners.forEach(function (entry) {
      try { entry.el.removeEventListener(entry.type, entry.fn); } catch (error) { /* detached */ }
    });
    var index = state.records.indexOf(record);
    if (index !== -1) state.records.splice(index, 1);
    try { record.el.removeAttribute(INIT_ATTR); } catch (error) { /* detached */ }
  }

  /* ---------------------------------------------------------- init logic */

  function initElement(el, blockId, config) {
    var library = gsap();
    var plugin = scrollTriggerPlugin();
    if (!library) return;

    var record = recordFor(el, blockId, config);
    el.setAttribute(INIT_ATTR, "1");

    var preset = config.preset;
    if (!preset) return;
    var trigger = config.trigger || "on-scroll";
    var duration = num(config.duration, 0.8, 0.05, 10);
    var delay = num(config.delay, 0, 0, 10);
    var ease = easingOf(config);
    var repeat = num(config.repeat, 0, -1, 20);
    var yoyo = !!config.yoyo;
    var baseVars = { duration: duration, delay: delay, ease: ease, repeat: repeat, yoyo: yoyo, overwrite: "auto" };

    /* ---- hover interactions ---- */
    if (trigger === "on-hover") {
      var vars = hoverVars(preset);
      var originalOpacity = null;
      var onEnter = function () {
        if (originalOpacity === null) {
          originalOpacity = window.getComputedStyle(el).opacity;
        }
        record.tweens.push(library.to(el, Object.assign({ duration: 0.3, ease: "power2.out", overwrite: "auto" }, vars)));
      };
      var onLeave = function () {
        var back = { duration: 0.35, ease: "power2.out", overwrite: "auto", x: 0, y: 0, scale: 1, rotation: 0 };
        if (vars.opacity !== undefined && originalOpacity !== null) back.opacity = originalOpacity;
        record.tweens.push(library.to(el, back));
      };
      el.addEventListener("mouseenter", onEnter);
      el.addEventListener("mouseleave", onLeave);
      record.listeners.push({ el: el, type: "mouseenter", fn: onEnter }, { el: el, type: "mouseleave", fn: onLeave });
      return;
    }

    var withScroll = function (vars) {
      if (trigger === "on-load") return vars;
      if (!plugin) return vars;
      return Object.assign({}, vars, { scrollTrigger: triggerOptions(el, config) });
    };

    /* ---- scrub-linked scroll presets ---- */
    if (preset === "parallax" && plugin) {
      var amplitude = num(config.distance, 80, 0, 400) / 2;
      var up = config.direction === "up";
      record.tweens.push(
        library.fromTo(
          el,
          { y: up ? amplitude : -amplitude },
          Object.assign({ y: up ? -amplitude : amplitude, ease: "none", overwrite: "auto" }, {
            scrollTrigger: { trigger: el, start: "top bottom", end: "bottom top", scrub: true },
          }),
        ),
      );
      return;
    }
    if (preset === "scroll-progress" && plugin) {
      record.tweens.push(
        library.fromTo(
          el,
          { scaleX: 0 },
          Object.assign({ scaleX: 1, transformOrigin: "left center", ease: "none", overwrite: "auto" }, {
            scrollTrigger: { trigger: el, start: "top bottom", end: "bottom top", scrub: true },
          }),
        ),
      );
      return;
    }

    /* ---- staggered children ---- */
    if (preset === "stagger") {
      var children = el.children;
      if (children && children.length > 0) {
        record.tweens.push(
          library.from(
            children,
            Object.assign(withScroll({ y: 24, opacity: 0, stagger: num(config.stagger, 0.12, 0, 2) }), baseVars),
          ),
        );
        return;
      }
      // No children: behave like a slide-up entrance on the block itself.
    }

    /* ---- word-by-word text reveal ---- */
    if (preset === "text-reveal") {
      var spans = splitWords(el);
      if (spans.length > 0) {
        record.tweens.push(
          library.from(
            spans,
            Object.assign(withScroll({ y: 18, opacity: 0, stagger: num(config.stagger, 0.06, 0, 0.5) }), baseVars),
          ),
        );
        return;
      }
    }

    /* ---- counters ---- */
    if (preset === "counter") {
      var runNow = function () {
        runCounter(el, record, config, duration, delay, ease);
      };
      if (trigger === "on-load" || !plugin) {
        runNow();
      } else {
        record.triggers.push(plugin.create(Object.assign(triggerOptions(el, config), { onEnter: runNow })));
      }
      return;
    }

    /* ---- exit presets ---- */
    var exitVars = exitToVars(preset);
    if (exitVars) {
      record.tweens.push(library.to(el, Object.assign(withScroll(exitVars), baseVars)));
      return;
    }

    /* ---- entrances (reveal needs an interpolable end clip-path) ---- */
    if (preset === "reveal") {
      library.set(el, { clipPath: "inset(0% 0% 0% 0%)" });
    }
    record.tweens.push(library.from(el, Object.assign(withScroll(entranceFromVars(preset, config)), baseVars)));
  }

  function init(force) {
    if (state.initialized && !force) return;
    var library = gsap();
    if (!library) return; // vendor not ready; retried on window load
    var plugin = scrollTriggerPlugin();
    if (plugin) {
      try { library.registerPlugin(plugin); } catch (error) { /* already registered */ }
    }
    state.initialized = true;

    if (prefersReducedMotion()) return; // content stays in its natural visible state

    var config = readConfig();
    var blockIds = Object.keys(config);
    if (blockIds.length === 0) return;

    try {
      blockIds.forEach(function (blockId) {
        var el = document.getElementById(sanitize(blockId));
        if (!el || el.getAttribute(INIT_ATTR)) return;
        initElement(el, blockId, config[blockId]);
      });
    } catch (error) {
      // Safety net: never leave content hidden because of a runtime failure.
      try {
        blockIds.forEach(function (blockId) {
          var el = document.getElementById(sanitize(blockId));
          if (el) library.set(el, { clearProps: "opacity,transform,clipPath" });
        });
      } catch (ignored) { /* nothing more we can do */ }
    }
  }

  function destroy() {
    state.records.slice().forEach(killRecord);
    var plugin = scrollTriggerPlugin();
    if (plugin) {
      try {
        plugin.getAll().forEach(function (trigger) {
          try { trigger.kill(false); } catch (error) { /* already dead */ }
        });
      } catch (error) { /* ignore */ }
    }
    state.initialized = false;
  }

  function reinit() {
    destroy();
    init();
  }

  /**
   * Cheap refresh for the builder canvas: drop records whose elements were
   * replaced by a re-render, then initialise any newly configured elements.
   * Already-initialised live elements are untouched (no flicker), unlike a
   * full reinit().
   */
  function sync() {
    state.records = state.records.filter(function (record) {
      var alive = Boolean(record.el) && document.contains(record.el);
      if (!alive) killRecord(record);
      return alive;
    });
    init(true);
  }

  function replay(blockId) {
    var library = gsap();
    if (!library || !blockId) return;
    var el = document.getElementById(sanitize(blockId));
    if (!el) return;
    var record = findRecord(el);
    if (record) {
      killRecord(record);
      if (record.config && record.config.preset === "text-reveal") unsplitWords(el);
      try { library.set(el, { clearProps: "opacity,transform,clipPath" }); } catch (error) { /* ignore */ }
    }
    var config = readConfig()[blockId];
    if (config && !prefersReducedMotion()) {
      try { initElement(el, blockId, config); } catch (error) { /* ignore */ }
    }
  }

  window.YCAnimations = {
    version: "1.0.0",
    init: init,
    reinit: reinit,
    sync: sync,
    destroy: destroy,
    replay: replay,
  };

  function boot() {
    init();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
  // Safety net for unusual load orders (defer guarantees ordering normally).
  window.addEventListener("load", function () {
    if (!state.initialized) init();
  });
})();