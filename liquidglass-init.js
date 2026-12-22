/*
 * Enable the pinned LiquidGlass WebGL lens on the floating navigation dock.
 * The CSS material remains active as the no-WebGL / load-failure fallback.
 */
(function () {
  'use strict';

  var html = document.documentElement;
  var started = false;
  var instance = null;
  var main = null;
  var dock = null;
  var captureTimer = 0;
  var captureBusy = false;
  var captureAgain = false;

  function saveSelectionStyles(el) {
    return {
      userSelect: el.style.getPropertyValue('user-select'),
      userSelectPriority: el.style.getPropertyPriority('user-select'),
      webkitUserSelect: el.style.getPropertyValue('-webkit-user-select'),
      webkitUserSelectPriority: el.style.getPropertyPriority('-webkit-user-select')
    };
  }

  function restoreSelectionStyles(el, saved) {
    if (saved.userSelect) el.style.setProperty('user-select', saved.userSelect, saved.userSelectPriority);
    else el.style.removeProperty('user-select');
    if (saved.webkitUserSelect) el.style.setProperty('-webkit-user-select', saved.webkitUserSelect, saved.webkitUserSelectPriority);
    else el.style.removeProperty('-webkit-user-select');
  }

  function glassConfig() {
    var dark = html.getAttribute('data-theme') === 'dark';
    return {
      blurAmount: 0.08,
      refraction: 0.55,
      chromAberration: 0.018,
      edgeHighlight: 0.15,
      specular: 0.12,
      fresnel: 0.68,
      distortion: 0.003,
      cornerRadius: window.innerWidth <= 700 ? 22 : 26,
      zRadius: 11,
      opacity: 1,
      saturation: 0.08,
      tintStrength: dark ? 0.06 : 0.035,
      brightness: 0,
      shadowOpacity: dark ? 0.28 : 0.16,
      shadowSpread: 6,
      shadowOffsetY: 2,
      button: false,
      floating: false
    };
  }

  function updateGlassConfig() {
    if (!dock) return;
    dock.dataset.config = JSON.stringify(glassConfig());
  }

  function refreshScene() {
    if (!instance || !main) return;
    window.clearTimeout(captureTimer);
    captureTimer = window.setTimeout(function () {
      if (document.hidden) return;
      if (captureBusy) {
        captureAgain = true;
        return;
      }
      captureBusy = true;
      Promise.resolve(instance.capture.captureElement(main, true))
        .catch(function () {})
        .finally(function () {
          captureBusy = false;
          if (captureAgain) {
            captureAgain = false;
            refreshScene();
          }
        });
    }, 260);
  }

  function watchScene() {
    var list = document.getElementById('chapterList');
    var heading = document.querySelector('#main h1');

    if (list && window.MutationObserver) {
      new MutationObserver(refreshScene).observe(list, { childList: true });
    }
    if (heading && window.MutationObserver) {
      new MutationObserver(refreshScene).observe(heading, {
        childList: true,
        characterData: true,
        subtree: true
      });
    }
    if (window.MutationObserver) {
      new MutationObserver(function (changes) {
        if (changes.some(function (change) { return change.attributeName === 'data-theme'; })) {
          updateGlassConfig();
          refreshScene();
        }
      }).observe(html, { attributes: true, attributeFilter: ['data-theme'] });
    }

    main.addEventListener('scroll', refreshScene, { passive: true });
    main.addEventListener('click', refreshScene);
    main.addEventListener('input', refreshScene);
    main.addEventListener('change', refreshScene);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) refreshScene();
    });
    window.addEventListener('resize', function () {
      updateGlassConfig();
      refreshScene();
    }, { passive: true });
  }

  async function start() {
    if (started) return;
    started = true;

    var root = document.body;
    dock = document.getElementById('sidebar');
    main = document.getElementById('main');
    if (!root || !dock || !main || dock.parentElement !== root || !window.WebGLRenderingContext) return;

    var savedSelection = saveSelectionStyles(root);
    try {
      var mod = await import('./vendor/ybouane-liquidglass-1.0.3.js');
      html.classList.add('sl-liquidglass-preparing');
      updateGlassConfig();
      instance = await mod.LiquidGlass.init({
        root: root,
        glassElements: [dock],
        defaults: {
          blurAmount: 0.08,
          refraction: 0.55,
          chromAberration: 0.018,
          edgeHighlight: 0.15,
          specular: 0.12,
          fresnel: 0.68,
          distortion: 0.003,
          cornerRadius: 26,
          zRadius: 11,
          opacity: 1,
          saturation: 0.08,
          tintStrength: 0.04,
          brightness: 0,
          shadowOpacity: 0.16,
          shadowSpread: 6,
          shadowOffsetY: 2,
          button: false,
          floating: false
        }
      });
      restoreSelectionStyles(root, savedSelection);
      window.__slLiquidGlass = instance;
      await new Promise(function (resolve) {
        requestAnimationFrame(function () { requestAnimationFrame(resolve); });
      });
      html.classList.remove('sl-liquidglass-preparing');
      html.classList.add('sl-liquidglass-active');
      watchScene();
    } catch (_error) {
      restoreSelectionStyles(root, savedSelection);
      html.classList.remove('sl-liquidglass-preparing', 'sl-liquidglass-active');
      if (instance && typeof instance.destroy === 'function') instance.destroy();
      instance = null;
    }
  }

  function waitForApp() {
    function check() {
      var loader = document.getElementById('app-loader');
      var ready = document.getElementById('sidebar') && document.getElementById('main');
      var appBooted = typeof window.__v2go === 'function';
      var loaderHidden = !loader || window.getComputedStyle(loader).display === 'none' ||
        window.getComputedStyle(loader).visibility === 'hidden';
      if (ready && appBooted && loaderHidden) {
        requestAnimationFrame(function () { requestAnimationFrame(start); });
      } else {
        window.setTimeout(check, 100);
      }
    }
    check();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', waitForApp, { once: true });
  else waitForApp();
})();
