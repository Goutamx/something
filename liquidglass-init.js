/*
 * Enable the pinned LiquidGlass WebGL material across StudyLeague's major UI
 * surfaces. Each glass target is grouped with its direct siblings because the
 * library requires glass elements to be direct children of an instance root.
 * CSS glass remains the fallback when WebGL or module loading is unavailable.
 */
(function () {
  'use strict';

  var html = document.documentElement;
  var body = null;
  var main = null;
  var dock = null;
  var library = null;
  var navInstance = null;
  var pageGroups = [];
  var pageObserver = null;
  var observedOverlays = new WeakSet();
  var pageBuildTimer = 0;
  var pageBuildRunning = false;
  var queuedPageGroups = null;
  var sceneRenderTimer = 0;
  var navigationSceneCanvas = null;
  var sceneRefreshTimer = 0;
  var sceneRefreshRunning = false;
  var sceneRefreshQueued = false;

  /* The dock shader is off too. Verified in Chromium: this renderer's scene
     is captured from #main, and the integration deliberately flattens #main to
     a single page colour while the shader is live (sitewide-glass.css), so the
     refraction only ever bends a flat fill — and every content panel lost the
     page wash it needs to diffuse. CSS matte glass over the real wash reads as
     a better material on both the dock and the panels. The whole pipeline is
     kept here so the shader can be re-enabled after a GPU pass that samples
     real page content; nothing else depends on it. */
  var ENABLE_NAV_SHADER = false;

  /* Page-group WebGL is off: visual verification showed converted panels
     render as flatter shader surfaces than the shared CSS glass (which is
     consistent across every route) and cost repeated DOM captures. The
     dock keeps its single shader surface; every panel uses CSS glass.
     Re-enable only after a capture pipeline that samples real content
     (not a flat page colour) is verified on a real GPU. */
  var ENABLE_PAGE_GROUPS = false;
  var MAX_PAGE_GLASS_ROOTS = 5;
  var MAX_GLASS_SURFACES_PER_ROOT = 14;
  var MAX_PAGE_GLASS_SURFACES = 32;
  var PAGE_GLASS_VIEW_MARGIN = 160;
  /* Preserve CSS glass on fast-changing timers, feeds, and form-heavy cards;
     shader captures are reserved for stable visual panels. */
  var PAGE_SURFACE_SELECTOR = [
    '#main .card:not(.chapter-row):not(.timer-card):not(.focus-card):not(.todo-column):not(.sl-chat-card):not(.sl-dm-card):not(.sl-msgr):not(.note-card)',

    '#main .subject-card',
    '#main .v2-stat',
    '#main .overview-card',
    '#main .exam-card',
    '#main .insights-card',
    '#main .settings-card',
    '#main .v2-subject',
    '#main .v2-quick-card',
    '#main .v2-profile-head',
    '#main .sl-signin-card',
    '#main .sl-gate-card',
    '#main #slGroupChat',
    '#main .v2-notice',
    '#main .notes-head',
    '.modal-content',
    '.sl-gate-card'
  ].join(',');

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

  function saveInlineProperties(el, properties) {
    var saved = {};
    properties.forEach(function (property) {
      saved[property] = {
        value: el.style.getPropertyValue(property),
        priority: el.style.getPropertyPriority(property)
      };
    });
    return saved;
  }

  function restoreInlineProperties(el, saved) {
    if (!el || !saved) return;
    Object.keys(saved).forEach(function (property) {
      var item = saved[property];
      if (item.value) el.style.setProperty(property, item.value, item.priority);
      else el.style.removeProperty(property);
    });
  }

  function isDarkTheme() {
    return html.getAttribute('data-theme') === 'dark';
  }

  function radiusFor(el, fallback) {
    var style = window.getComputedStyle(el);
    var radius = parseFloat(style.borderTopLeftRadius) || parseFloat(style.borderRadius) || fallback;
    return Math.max(8, Math.min(32, radius));
  }

  function navConfig(el, isDock) {
    var dark = isDarkTheme();
    return {
      /* Matte tuning: diffuse the backdrop instead of polishing it. Blur is
         higher, refraction/chroma-split/specular are all pulled well below
         the glossy defaults so the dock reads as satin, not chrome. */
      blurAmount: 0.15,
      refraction: isDock ? 0.3 : 0.24,
      chromAberration: isDock ? 0.004 : 0.003,
      edgeHighlight: 0.05,
      specular: 0.02,
      fresnel: 0.32,
      distortion: 0.0015,
      cornerRadius: radiusFor(el, isDock && window.innerWidth <= 700 ? 22 : 20),
      zRadius: 11,
      opacity: 1,
      saturation: 0.03,
      tintStrength: dark ? 0.1 : 0.06,
      brightness: 0,
      shadowOpacity: dark ? (isDock ? 0.28 : 0.19) : (isDock ? 0.16 : 0.10),
      shadowSpread: 6,
      shadowOffsetY: 2,
      button: false,
      floating: false
    };
  }

  function surfaceConfig(el) {
    var dark = isDarkTheme();
    var radius = radiusFor(el, 22);
    return {
      blurAmount: 0.14,
      refraction: 0.24,
      chromAberration: 0.003,
      edgeHighlight: 0.05,
      specular: 0.02,
      fresnel: 0.3,
      distortion: 0.001,
      cornerRadius: radius,
      zRadius: Math.max(6, Math.round(radius * 0.42)),
      opacity: 1,
      saturation: 0.03,
      tintStrength: dark ? 0.1 : 0.055,
      brightness: 0,
      shadowOpacity: dark ? 0.20 : 0.10,
      shadowSpread: 5,
      shadowOffsetY: 2,
      button: false,
      floating: false
    };
  }

  function setElementConfig(el, config) {
    el.dataset.config = JSON.stringify(config);
  }

  function updateNavConfigs() {
    if (dock) setElementConfig(dock, navConfig(dock, true));
  }

  function updatePageConfigs() {
    pageGroups.forEach(function (group) {
      group.targets.forEach(function (target) {
        setElementConfig(target, surfaceConfig(target));
      });
    });
  }

  function pageBackgroundColor() {
    var color = main ? window.getComputedStyle(main).backgroundColor : '';
    if (color && color !== 'rgba(0, 0, 0, 0)') return color;
    return isDarkTheme() ? '#0e0f16' : '#f4f1eb';
  }

  function sceneResolution(rect) {
    var dpr = Math.max(1, window.devicePixelRatio || 1);
    dpr = Math.min(dpr, 2);
    var area = Math.max(1, rect.width * rect.height);
    var maxPixels = 4000000;
    if (area * dpr * dpr > maxPixels) dpr = Math.sqrt(maxPixels / area);
    return Math.max(0.5, dpr);
  }

  function paintBaseScene(canvas, root) {
    var rect = root.getBoundingClientRect();
    var scale = sceneResolution(rect);
    var width = Math.max(1, Math.round(rect.width * scale));
    var height = Math.max(1, Math.round(rect.height * scale));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    var context = canvas.getContext('2d');
    if (!context) return null;
    context.clearRect(0, 0, width, height);
    context.fillStyle = pageBackgroundColor();
    context.fillRect(0, 0, width, height);
    var rootColor = window.getComputedStyle(root).backgroundColor;
    if (rootColor && rootColor !== 'rgba(0, 0, 0, 0)' && rootColor !== 'transparent') {
      context.fillStyle = rootColor;
      context.fillRect(0, 0, width, height);
    }
    return { context: context, width: width, height: height, rect: rect };
  }

  function hasSceneContributors(group) {
    var targets = new Set(group.targets);
    var ignored = new Set(group.ignored || []);
    var rootStyle = window.getComputedStyle(group.root);
    if (rootStyle.backgroundImage && rootStyle.backgroundImage !== 'none') return true;
    return Array.prototype.some.call(group.root.children, function (child) {
      return child !== group.scene && !targets.has(child) && !ignored.has(child);
    });
  }

  async function refreshGroupScene(group) {
    if (!group || !group.instance || !group.scene || !group.root.isConnected) return;
    var painted = paintBaseScene(group.scene, group.root);
    if (!painted) return;
    if (!hasSceneContributors(group)) {
      group.instance.markChanged(group.scene);
      return;
    }

    var hiddenNodes = group.targets.concat(group.ignored || []);
    hiddenNodes.push(group.scene);
    try {
      var snapshot = await group.instance.capture.captureToCanvas(
        group.root,
        painted.rect.width,
        painted.rect.height,
        hiddenNodes
      );
      if (snapshot) {
        painted.context.drawImage(snapshot, 0, 0, painted.width, painted.height);
        group.instance.markChanged(group.scene);
      }
    } catch (_error) {
      /* Keep the page-color scene if DOM capture is unavailable in this view. */
    }
  }

  function scheduleGroupSceneRefresh(group) {
    if (!group || !group.instance) return;
    window.clearTimeout(group.sceneRefreshTimer);
    group.sceneRefreshTimer = window.setTimeout(function () {
      refreshGroupScene(group);
    }, 240);
  }

  function scheduleAllPageSceneRefresh() {
    window.clearTimeout(sceneRefreshTimer);
    sceneRefreshTimer = window.setTimeout(async function () {
      if (sceneRefreshRunning) {
        sceneRefreshQueued = true;
        return;
      }
      sceneRefreshRunning = true;
      for (var i = 0; i < pageGroups.length; i++) {
        await refreshGroupScene(pageGroups[i]);
      }
      sceneRefreshRunning = false;
      if (sceneRefreshQueued) {
        sceneRefreshQueued = false;
        scheduleAllPageSceneRefresh();
      }
    }, 260);
  }

  function hasVisibleBox(el) {
    if (!el || !el.isConnected) return false;
    var style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    var rect = el.getBoundingClientRect();
    return rect.width >= 72 && rect.height >= 44;
  }

  function isNearGlassViewport(el) {
    if (!el || !el.isConnected) return false;
    var rect = el.getBoundingClientRect();
    var viewTop = 0;
    var viewBottom = window.innerHeight;
    var viewLeft = 0;
    var viewRight = window.innerWidth;
    if (main && main.contains(el)) {
      var mainRect = main.getBoundingClientRect();
      viewTop = Math.max(viewTop, mainRect.top);
      viewBottom = Math.min(viewBottom, mainRect.bottom);
      viewLeft = Math.max(viewLeft, mainRect.left);
      viewRight = Math.min(viewRight, mainRect.right);
    }
    if (viewBottom <= viewTop || viewRight <= viewLeft) return false;
    var margin = PAGE_GLASS_VIEW_MARGIN;
    return rect.bottom >= viewTop - margin && rect.top <= viewBottom + margin &&
      rect.right >= viewLeft - margin && rect.left <= viewRight + margin;
  }

  function groupNearGlassViewport(group) {
    return !!group && group.targets.some(isNearGlassViewport);
  }

  function activeViewportGroup(groups) {
    var i;
    var visible = [];
    var mainRect = main && main.getBoundingClientRect();
    var viewTop = Math.max(0, mainRect ? mainRect.top : 0);
    var viewBottom = Math.min(window.innerHeight, mainRect ? mainRect.bottom : window.innerHeight);
    var viewLeft = Math.max(0, mainRect ? mainRect.left : 0);
    var viewRight = Math.min(window.innerWidth, mainRect ? mainRect.right : window.innerWidth);

    for (i = 0; i < groups.length; i++) {
      var group = groups[i];
      if (group.failed || !groupNearGlassViewport(group)) continue;
      var isOverlay = group.targets.some(function (target) {
        return !!target.closest('.modal, .sl-gate-overlay, [data-sl-gate-overlay]');
      });
      if (isOverlay) return group;

      var bottom = -Infinity;
      group.targets.forEach(function (target) {
        var rect = target.getBoundingClientRect();
        if (rect.right <= viewLeft || rect.left >= viewRight ||
            rect.bottom <= viewTop || rect.top >= viewBottom) return;
        bottom = Math.max(bottom, rect.bottom);
      });
      if (bottom > -Infinity) visible.push({ group: group, bottom: bottom });
    }
    if (visible.length) {
      visible.sort(function (a, b) { return b.bottom - a.bottom; });
      return visible[0].group;
    }
    for (i = 0; i < groups.length; i++) {
      if (!groups[i].failed && groupNearGlassViewport(groups[i])) return groups[i];
    }
    return null;
  }

  function pausePageGroup(group) {
    if (!group || !group.instance || group.paused) return;
    var instance = group.instance;
    if (instance._running) {
      instance._running = false;
      window.cancelAnimationFrame(instance._rafId);
    }
    group.paused = true;
  }

  function resumePageGroup(group) {
    if (!group || !group.instance || !group.paused) return;
    var instance = group.instance;
    instance._globalDirty = true;
    instance._running = true;
    instance._rafId = window.requestAnimationFrame(function () {
      instance._renderLoop();
    });
    group.paused = false;
  }

  function hasSurfaceAncestor(el, candidateSet) {
    var parent = el.parentElement;
    while (parent && parent !== body) {
      if (candidateSet.has(parent)) return true;
      parent = parent.parentElement;
    }
    return false;
  }

  function sameTargets(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  function overlapsWithShadow(childRect, targetRect) {
    var pad = 20;
    return childRect.left < targetRect.right + pad &&
      childRect.right > targetRect.left - pad &&
      childRect.top < targetRect.bottom + pad &&
      childRect.bottom > targetRect.top - pad;
  }

  function ignoredSceneSiblings(root, targets) {
    var ignored = [];
    var targetSet = new Set(targets);
    var children = Array.prototype.slice.call(root.children);
    for (var i = 0; i < children.length; i++) {
      var child = children[i];
      if (targetSet.has(child) || child.classList.contains('sl-liquidglass-scene')) continue;
      var childRect = child.getBoundingClientRect();
      var contributes = targets.some(function (target) {
        return overlapsWithShadow(childRect, target.getBoundingClientRect());
      });
      if (!contributes) {
        ignored.push(child);
        continue;
      }
      var nestedCount = child.querySelectorAll('*').length;
      if (nestedCount > 100 || childRect.width * childRect.height > 900000) return null;
    }
    return ignored;
  }

  function sameGroups(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i].root !== b[i].root || !sameTargets(a[i].targets, b[i].targets) || !sameTargets(a[i].ignored, b[i].ignored)) return false;
    }
    return true;
  }

  function collectPageGroups() {
    var candidates = Array.prototype.slice.call(document.querySelectorAll(PAGE_SURFACE_SELECTOR)).filter(function (el) {
      if (el.closest('#sidebar, #v2TopBar, #app-loader')) return false;
      return hasVisibleBox(el);
    });
    var candidateSet = new Set(candidates);
    candidates = candidates.filter(function (el) {
      return !hasSurfaceAncestor(el, candidateSet);
    });

    var byRoot = new Map();
    candidates.forEach(function (target) {
      var root = target.parentElement;
      if (!root || root === body || !root.isConnected) return;
      var rect = root.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      if (!byRoot.has(root)) byRoot.set(root, []);
      byRoot.get(root).push(target);
    });

    var groups = [];
    var total = 0;
    byRoot.forEach(function (targets, root) {
      if (groups.length >= MAX_PAGE_GLASS_ROOTS || total >= MAX_PAGE_GLASS_SURFACES) return;
      var remaining = MAX_PAGE_GLASS_SURFACES - total;
      targets = targets.slice(0, Math.min(MAX_GLASS_SURFACES_PER_ROOT, remaining));
      if (!targets.length) return;
      var ignored = ignoredSceneSiblings(root, targets);
      if (!ignored) return;
      var sceneNodes = ignored.reduce(function (count, node) {
        return count + node.querySelectorAll('*').length;
      }, 0);
      if (sceneNodes > 220) return;
      groups.push({ root: root, targets: targets, ignored: ignored });
      total += targets.length;
    });
    return groups;
  }

  function isWithinGlassTarget(node, targets) {
    for (var i = 0; i < targets.length; i++) {
      if (targets[i] === node || targets[i].contains(node)) return true;
    }
    return false;
  }

  function isWithinCaptureExcludedNode(node, group) {
    return isWithinGlassTarget(node, group.targets) ||
      isWithinGlassTarget(node, group.ignored || []);
  }

  function watchGroupScene(group) {
    if (!window.MutationObserver) return;
    group.sceneObserver = new MutationObserver(function (changes) {
      var needsRefresh = changes.some(function (change) {
        return !isWithinCaptureExcludedNode(change.target, group) && change.target !== group.scene;
      });
      if (needsRefresh) scheduleGroupSceneRefresh(group);
    });
    group.sceneObserver.observe(group.root, {
      childList: true,
      characterData: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style']
    });
  }

  function makePageGroup(root, targets, ignored) {
    return {
      root: root,
      targets: targets,
      ignored: ignored || [],
      instance: null,
      scene: null,
      rootStyles: null,
      rootSelection: null,
      targetStyles: null,
      ignoredAttributes: null,
      sceneObserver: null,
      sceneRefreshTimer: 0,
      failed: false,
      paused: false
    };
  }

  function markIgnoredNodesForPrewarm(group) {
    /* The pinned library skips these during its initial static-child prewarm.
       Restore the attributes immediately after init and refresh its cached flag. */
    group.ignoredAttributes = new Map();
    (group.ignored || []).forEach(function (node) {
      var hadAttribute = node.hasAttribute('data-dynamic');
      group.ignoredAttributes.set(node, {
        hadAttribute: hadAttribute,
        value: hadAttribute ? node.getAttribute('data-dynamic') : null
      });
      if (!hadAttribute) node.setAttribute('data-dynamic', '');
    });
  }

  function restoreIgnoredNodeAttributes(group, refreshDynamicState) {
    if (!group || !group.ignoredAttributes) return;
    group.ignoredAttributes.forEach(function (saved, node) {
      if (!node) return;
      if (saved.hadAttribute) node.setAttribute('data-dynamic', saved.value === null ? '' : saved.value);
      else node.removeAttribute('data-dynamic');
    });
    group.ignoredAttributes = null;
    if (refreshDynamicState && group.instance && typeof group.instance._detectDynamic === 'function') {
      group.instance._hasDynamic = group.instance._detectDynamic();
    }
  }

  function cleanupPageGroup(group) {
    window.clearTimeout(group.sceneRefreshTimer);
    if (group.sceneObserver) group.sceneObserver.disconnect();
    group.sceneObserver = null;
    if (group.instance && typeof group.instance.destroy === 'function') {
      try { group.instance.destroy(); } catch (_error) {}
    }
    group.instance = null;
    group.paused = false;
    restoreIgnoredNodeAttributes(group, false);

    group.targets.forEach(function (target) {
      target.classList.remove('sl-liquidglass-preparing-surface', 'sl-liquidglass-surface');
      restoreInlineProperties(target, group.targetStyles && group.targetStyles.get(target));
    });
    if (group.scene) group.scene.remove();
    group.scene = null;
    restoreInlineProperties(group.root, group.rootStyles);
    restoreSelectionStyles(group.root, group.rootSelection || saveSelectionStyles(group.root));
  }

  async function initPageGroup(group) {
    var root = group.root;
    if (!root.isConnected || !group.targets.length) return false;
    var rect = root.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return false;

    group.rootStyles = saveInlineProperties(root, ['position']);
    group.rootSelection = saveSelectionStyles(root);
    if (window.getComputedStyle(root).position === 'static') root.style.setProperty('position', 'relative');

    group.targetStyles = new Map();
    group.targets.forEach(function (target) {
      group.targetStyles.set(target, saveInlineProperties(target, ['position', 'overflow', 'touch-action']));
      target.classList.add('sl-liquidglass-preparing-surface');
      setElementConfig(target, surfaceConfig(target));
    });
    var scene = document.createElement('canvas');
    scene.className = 'sl-liquidglass-scene';
    scene.setAttribute('aria-hidden', 'true');
    scene.tabIndex = -1;
    scene.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;opacity:0;pointer-events:none;z-index:-1;';
    group.scene = scene;
    root.insertBefore(scene, root.firstChild);
    paintBaseScene(scene, root);

    try {
      markIgnoredNodesForPrewarm(group);
      group.instance = await library.LiquidGlass.init({
        root: root,
        glassElements: group.targets,
        defaults: surfaceConfig(group.targets[0])
      });
      restoreIgnoredNodeAttributes(group, true);
      restoreSelectionStyles(root, group.rootSelection);
      if (group.instance.glassSet.size !== group.targets.length) {
        throw new Error('LiquidGlass skipped one or more page surfaces');
      }
      group.targets.forEach(function (target) {
        target.classList.remove('sl-liquidglass-preparing-surface');
        target.classList.add('sl-liquidglass-surface');
      });
      if (group.instance.glassCanvases && typeof group.instance.glassCanvases.forEach === 'function') {
        group.instance.glassCanvases.forEach(function (canvas) {
          canvas.classList.add('sl-liquidglass-page-canvas');
        });
      }
      await refreshGroupScene(group);
      watchGroupScene(group);
      return true;
    } catch (_error) {
      cleanupPageGroup(group);
      group.failed = true;
      return false;
    }
  }

  async function reconcilePageGroups(desired) {
    var previous = pageGroups.slice();
    var reused = new Set();
    var next = desired.map(function (candidate) {
      for (var i = 0; i < previous.length; i++) {
        var existing = previous[i];
        if (!reused.has(existing) && existing.root === candidate.root && sameTargets(existing.targets, candidate.targets) && sameTargets(existing.ignored, candidate.ignored)) {
          reused.add(existing);
          return existing;
        }
      }
      return makePageGroup(candidate.root, candidate.targets, candidate.ignored);
    });

    previous.forEach(function (group) {
      if (!reused.has(group)) cleanupPageGroup(group);
    });
    pageGroups = next;
    window.__slLiquidGlassSurfaceGroups = pageGroups;

    var activeGroup = activeViewportGroup(pageGroups);
    pageGroups.forEach(function (group) {
      if (group !== activeGroup) pausePageGroup(group);
    });
    if (activeGroup && !queuedPageGroups) {
      if (!activeGroup.instance && !activeGroup.failed) await initPageGroup(activeGroup);
      else resumePageGroup(activeGroup);
    }
  }

  async function syncPageGroups(desired) {
    if (pageBuildRunning) {
      queuedPageGroups = desired;
      return;
    }
    pageBuildRunning = true;
    var next = desired;
    try {
      while (next) {
        queuedPageGroups = null;
        await reconcilePageGroups(next);
        next = queuedPageGroups;
      }
    } finally {
      pageBuildRunning = false;
      window.__slLiquidGlassSurfaceGroups = pageGroups;
    }
  }

  function requestPageGroupSync() {
    if (!library || !navInstance) return;
    window.clearTimeout(pageBuildTimer);
    pageBuildTimer = window.setTimeout(function () {
      var desired = collectPageGroups();
      var activeCandidate = activeViewportGroup(pageGroups);
      var currentActive = pageGroups.find(function (group) {
        return group.instance && !group.paused;
      }) || null;
      var hasVisiblePendingGroup = !!activeCandidate && !activeCandidate.instance;
      var activeSelectionChanged = currentActive !== activeCandidate;
      if (sameGroups(desired, pageGroups) && !hasVisiblePendingGroup && !activeSelectionChanged) return;
      if (pageBuildRunning) queuedPageGroups = desired;
      else syncPageGroups(desired);
    }, 180);
  }

  function observeOverlayRoots() {
    if (!pageObserver) return;
    document.querySelectorAll('.modal, .sl-gate-overlay, [data-sl-gate-overlay]').forEach(function (root) {
      if (observedOverlays.has(root)) return;
      observedOverlays.add(root);
      pageObserver.observe(root, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class', 'style']
      });
    });
  }

  function watchPageSurfaces() {
    if (!window.MutationObserver) return;
    pageObserver = new MutationObserver(function () {
      observeOverlayRoots();
      requestPageGroupSync();
    });
    pageObserver.observe(main, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style']
    });
    pageObserver.observe(body, { childList: true });
    observeOverlayRoots();
    main.addEventListener('scroll', requestPageGroupSync, { passive: true });
    requestPageGroupSync();
  }

  function optimizeNavigationSceneCapture() {
    var prototype = library && library.LiquidGlass && library.LiquidGlass.prototype;
    if (!prototype || prototype.__slNavigationScenePatched) return;

    var originalPrewarm = prototype._prewarmStaticCaptures;
    if (typeof originalPrewarm === 'function') {
      prototype._prewarmStaticCaptures = function () {
        /* #main ends above the fixed dock, leaving only the page wash beneath
           it. Skip html-to-image's full-page prewarm for this body-root scene. */
        if (this.root === body) return Promise.resolve();
        return originalPrewarm.apply(this, arguments);
      };
    }

    var originalPrepareScene = prototype._prepareSceneCanvas;
    if (typeof originalPrepareScene === 'function') {
      prototype._prepareSceneCanvas = function (width, height) {
        originalPrepareScene.apply(this, arguments);
        if (this.root === body && this._sceneCtx) {
          this._sceneCtx.fillStyle = pageBackgroundColor();
          this._sceneCtx.fillRect(0, 0, width, height);
        }
      };
    }

    var originalDrawChild = prototype._drawNonGlassChildToScene;
    if (typeof originalDrawChild === 'function') {
      prototype._drawNonGlassChildToScene = function (child, sampleRect, rootRect, dpr) {
        if (this.root === body && child === main) {
          if (navigationSceneCanvas) {
            var mainRect = main.getBoundingClientRect();
            var mainPixels = this._getPixelRect(mainRect, rootRect, dpr);
            this._sceneCtx.drawImage(
              navigationSceneCanvas,
              0, 0, navigationSceneCanvas.width, navigationSceneCanvas.height,
              mainPixels.x - sampleRect.x,
              mainPixels.y - sampleRect.y,
              mainPixels.w,
              mainPixels.h
            );
          }
          return;
        }
        return originalDrawChild.apply(this, arguments);
      };
    }

    prototype.__slNavigationScenePatched = true;
  }

  function captureNavigationScene() {
    if (!main) return;
    var rect = main.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;

    var scale = sceneResolution(rect);
    var width = Math.max(1, Math.round(rect.width * scale));
    var height = Math.max(1, Math.round(rect.height * scale));
    if (!navigationSceneCanvas) navigationSceneCanvas = document.createElement('canvas');
    if (navigationSceneCanvas.width !== width) navigationSceneCanvas.width = width;
    if (navigationSceneCanvas.height !== height) navigationSceneCanvas.height = height;
    var context = navigationSceneCanvas.getContext('2d');
    if (!context) return;
    context.clearRect(0, 0, width, height);
    context.fillStyle = pageBackgroundColor();
    context.fillRect(0, 0, width, height);
    if (navInstance) navInstance.markChanged(main);
  }

  function refreshScene() {
    if (!navInstance || !main) return;
    window.clearTimeout(sceneRenderTimer);
    sceneRenderTimer = window.setTimeout(function () {
      if (!document.hidden) captureNavigationScene();
    }, 120);
  }

  function glassContentImagesAreNeeded(instance) {
    var targets = instance && instance.glassSet ? Array.from(instance.glassSet) : [];
    for (var i = 0; i < targets.length; i++) {
      var earlier = targets[i].getBoundingClientRect();
      for (var j = i + 1; j < targets.length; j++) {
        var later = targets[j].getBoundingClientRect();
        if (earlier.left < later.right && earlier.right > later.left &&
            earlier.top < later.bottom && earlier.bottom > later.top) {
          return true;
        }
      }
    }
    return false;
  }

  function optimizePageGlassContentCapture() {
    var prototype = library && library.LiquidGlass && library.LiquidGlass.prototype;
    if (!prototype || prototype.__slPageCapturePatched || typeof prototype._captureGlassContent !== 'function') return;
    var originalCapture = prototype._captureGlassContent;
    prototype._captureGlassContent = function (targets) {
      if (this.root === body || glassContentImagesAreNeeded(this)) {
        return originalCapture.apply(this, arguments);
      }
      /* The library uses these snapshots only to composite one glass target
         behind another overlapping target. For disjoint page panels the live
         DOM already paints text above its shader canvas, so skip costly raster captures. */
      if (this._glassContentDirty) this._glassContentDirty.clear();
      return Promise.resolve();
    };
    prototype.__slPageCapturePatched = true;
  }

  function watchScene() {
    if (window.MutationObserver) {
      new MutationObserver(function (changes) {
        if (changes.some(function (change) { return change.attributeName === 'data-theme'; })) {
          updateNavConfigs();
          updatePageConfigs();
          refreshScene();
          scheduleAllPageSceneRefresh();
        }
      }).observe(html, { attributes: true, attributeFilter: ['data-theme'] });
    }

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) refreshScene();
    });
    window.addEventListener('resize', function () {
      updateNavConfigs();
      updatePageConfigs();
      refreshScene();
      scheduleAllPageSceneRefresh();
      requestPageGroupSync();
    }, { passive: true });
  }

  async function start() {
    if (navInstance) return;
    /* Accessibility first: the CSS glass material in liquid-glass.css is
       the full fallback. Reduced transparency removes glass entirely, so
       never spin up WebGL then. Reduced motion keeps the static dock
       shader (it paints once and only repaints on change — no animation),
       but page groups are skipped: their repeated DOM captures re-render
       content behind glass, which is motion-like repainting; the CSS
       panels stay as static glass instead. */
    if (!ENABLE_NAV_SHADER && !ENABLE_PAGE_GROUPS) return;
    if (window.matchMedia &&
        window.matchMedia('(prefers-reduced-transparency: reduce)').matches) {
      return;
    }
    var reducedMotion = !!(window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (document.hidden) return;
    body = document.body;
    dock = document.getElementById('sidebar');
    main = document.getElementById('main');
    if (!body || !dock || !main || dock.parentElement !== body || !window.WebGLRenderingContext) return;

    var savedSelection = saveSelectionStyles(body);
    try {
      library = await import('./vendor/ybouane-liquidglass-1.0.3.js');
      optimizePageGlassContentCapture();
      optimizeNavigationSceneCapture();
      html.classList.add('sl-liquidglass-preparing');
      updateNavConfigs();
      navInstance = await library.LiquidGlass.init({
        root: body,
        glassElements: [dock],
        defaults: navConfig(dock, true)
      });
      restoreSelectionStyles(body, savedSelection);
      if (navInstance.glassSet.size !== 1) throw new Error('LiquidGlass skipped the navigation dock');
      window.__slLiquidGlass = navInstance;
      await new Promise(function (resolve) {
        requestAnimationFrame(function () { requestAnimationFrame(resolve); });
      });
      html.classList.remove('sl-liquidglass-preparing');
      html.classList.add('sl-liquidglass-active');
      watchScene();
      if (!reducedMotion && ENABLE_PAGE_GROUPS) watchPageSurfaces();
    } catch (_error) {
      restoreSelectionStyles(body, savedSelection);
      html.classList.remove('sl-liquidglass-preparing', 'sl-liquidglass-active');
      if (navInstance && typeof navInstance.destroy === 'function') navInstance.destroy();
      navInstance = null;
      library = null;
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
