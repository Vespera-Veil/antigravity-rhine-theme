/* ============================================================================
 * agy-rhine-theme — Renderer Orchestrator (v1.0.0)
 * Handles:
 *   1. Live Rhine Lab / Obsidian / Endfield theme token sync + Compat Mode
 *   2. Windows titleBarOverlay seamless sync during & after splash
 *   3. Dual startup splash launch (access interactive / rhine terminal)
 *   4. Window resume effects (rhine / scan / iris / glitch) + 0fps idle gating
 *   5. Live AI agent execution beam, toast, chime & mini-game bridge
 *   6. Corner badges + 4-tab Rhine Dock workbench (Alt+Shift+R / Alt+Shift+G)
 * ========================================================================== */
(function () {
  'use strict';

  if (window.__AGY_RHINE_RENDERER_LOADED__) {
    if (window.__AGY_RHINE_API__ && window.__AGY_RHINE_BOOT__) {
      window.__AGY_RHINE_API__.updateConfig(window.__AGY_RHINE_BOOT__.config, false);
    }
    return;
  }
  window.__AGY_RHINE_RENDERER_LOADED__ = true;

  var D = window.__AGY_RHINE_DEFAULTS__ || {};
  var normalizeConfig = D.normalizeConfig || function (x) { return Object.assign({}, x); };
  var resolveAccentColors = D.resolveAccentColors || function () { return { light: '#e46f24', dark: '#f0893e' }; };
  var ACCENTS = D.ACCENTS || {
    rhine: { name: '莱茵橙', light: '#e46f24', dark: '#f0893e' },
    endfield: { name: '终末地金', light: '#c99700', dark: '#ffe100' },
    life: { name: '生命绿', light: '#5f9420', dark: '#7fb23a' },
    ocean: { name: '深海蓝', light: '#2f6bd8', dark: '#5a8ef0' },
    crimson: { name: '绯红', light: '#d63a4f', dark: '#e8606f' },
  };

  var boot = window.__AGY_RHINE_BOOT__ || {};
  // Safety guard: in real Antigravity (non-preview), only activate inside the
  // trusted Hub window (which exposes window.electronNative), never a guest tab.
  if (!boot.isPreview && !window.electronNative) {
    return;
  }

  var state = {
    config: normalizeConfig(boot.config || {}),
    assets: boot.assets || { audio: {}, images: {} },
    appVersion: boot.appVersion || '2.41',
    isPreview: Boolean(boot.isPreview),
    supportsNativeRhineOverlay: Boolean(boot.supportsNativeRhineOverlay),
    overlayActive: Boolean(boot.overlaySplashActive),
    overlayWatchdog: null,
    pendingOverlayRequest: null,
    requestedAssets: { audio: false, images: false },
    assetWaiters: [],
    requestedBundles: { access: false, rhine: false, minigames: false },
    bundleWaiters: [],
    splashActive: false,
    splashHandle: null,
    titleBarWatchdog: null,
    lastResumeKind: '',
    lastResumeAt: 0,
    resolvedBg: '',
    resolvedSceneUrl: '',
    agentCount: 0,
    taskBusy: false,
    taskStartedAt: 0,
    taskJustFinished: false,
    taskTimer: null,
    taskDoneClearTimer: null,
    activeDockTab: 'theme',
    lastNonZeroEffort: 2,
  };

  var EFFORT_META = [
    { key: 'off',  label: '即答', hint: '跳过冗长推演，快速直答', directive: '[思考强度: 即答 — 请跳过冗长步骤直接简明作答]' },
    { key: 'low',  label: '低',   hint: '轻度推演，高效响应',     directive: '[思考强度: 低 — 请简洁推演核心步骤后作答]' },
    { key: 'high', label: '高',   hint: '深度分步推演（默认）',   directive: '[思考强度: 高 — 请严谨分步分析并验证关键逻辑]' },
    { key: 'max',  label: '最高', hint: '全力推演与交叉核验',     directive: '[思考强度: 最高 — 请全面多角度深度推演并严格交叉验证所有边界条件]' },
  ];

  function hasAssetKind(kind) {
    var A = state.assets || {};
    if (kind === 'audio') {
      return Boolean(A.audioBaseUrl || (A.audio && Object.keys(A.audio).length > 0));
    }
    if (kind === 'images') {
      return Boolean(A.images && (A.images.barsLight || A.images.barsDark));
    }
    return true;
  }

  function ensureAssets(kind, cb) {
    if (state.isPreview || hasAssetKind(kind)) {
      if (typeof cb === 'function') cb();
      return;
    }
    var done = false;
    var finish = function () {
      if (done) return;
      done = true;
      if (typeof cb === 'function') cb();
    };
    state.assetWaiters.push({ kind: kind, fn: finish });
    setTimeout(finish, 700);
    if (!state.requestedAssets[kind]) {
      state.requestedAssets[kind] = true;
      try { console.debug('__AGY_RHINE_NEED_ASSETS__' + kind); } catch (_) {}
    }
  }

  var inlinePackRequested = false;
  function requestInlinePack() {
    if (state.isPreview || inlinePackRequested) return;
    inlinePackRequested = true;
    try { console.debug('__AGY_RHINE_NEED_ASSETS__pack_inline'); } catch (_) {}
  }

  function receiveAssets(patch) {
    if (!patch || typeof patch !== 'object') return;
    if (!state.assets) state.assets = { audio: {}, images: {} };
    if (patch.audio) {
      state.assets.audio = Object.assign({}, state.assets.audio || {}, patch.audio);
    }
    if (patch.images) {
      state.assets.images = Object.assign({}, state.assets.images || {}, patch.images);
    }
    if (patch.packBaseUrl) {
      state.assets.packBaseUrl = patch.packBaseUrl;
    }
    if (patch.pack) {
      state.assets.pack = patch.pack;
      state.resolvedSceneUrl = '';
    }
    if (patch.packDataUrls) {
      state.assets.packDataUrls = Object.assign({}, state.assets.packDataUrls || {}, patch.packDataUrls);
    }
    var remaining = [];
    var readyFns = [];
    state.assetWaiters.forEach(function (w) {
      if (hasAssetKind(w.kind)) readyFns.push(w.fn);
      else remaining.push(w);
    });
    state.assetWaiters = remaining;
    readyFns.forEach(function (fn) { try { fn(); } catch (_) {} });
    if (patch.pack || patch.packDataUrls || patch.images) {
      renderChatCanvas();
      syncDockPackStatus();
      pushGameContext();
    }
  }

  function hasBundleKind(kind) {
    if (kind === 'access') return Boolean(window.__AGY_SPLASH_ACCESS__ && typeof window.__AGY_SPLASH_ACCESS__.mount === 'function');
    if (kind === 'rhine') return Boolean(window.__AGY_SPLASH_RHINE__ && typeof window.__AGY_SPLASH_RHINE__.mount === 'function');
    if (kind === 'minigames') return Boolean(window.__AGY_RHINE_GAMES__ && typeof window.__AGY_RHINE_GAMES__.toggle === 'function');
    return true;
  }

  function ensureBundle(kind, cb) {
    if (state.isPreview || hasBundleKind(kind)) {
      if (typeof cb === 'function') cb();
      return;
    }
    var done = false;
    var finish = function () {
      if (done) return;
      done = true;
      if (typeof cb === 'function') cb();
    };
    state.bundleWaiters.push({ kind: kind, fn: finish });
    setTimeout(finish, 900);
    if (!state.requestedBundles[kind]) {
      state.requestedBundles[kind] = true;
      try { console.debug('__AGY_RHINE_NEED_BUNDLE__' + kind); } catch (_) {}
    }
  }

  function receiveBundle(kind) {
    if (kind === 'access' || kind === 'rhine' || kind === 'minigames') {
      state.requestedBundles[kind] = false;
    }
    var remaining = [];
    var readyFns = [];
    state.bundleWaiters.forEach(function (w) {
      if (hasBundleKind(w.kind)) readyFns.push(w.fn);
      else remaining.push(w);
    });
    state.bundleWaiters = remaining;
    readyFns.forEach(function (fn) { try { fn(); } catch (_) {} });
  }

  var doc = document;
  var html = doc.documentElement;

  /* ── Theme Detection & Application ──────────────────────────────────────── */
  function detectDarkMode() {
    var body = doc.body;
    if (body) {
      if (body.classList.contains('theme-dark') || body.classList.contains('dark') || body.classList.contains('dark-theme')) return true;
      if (body.classList.contains('theme-light')) return false;
    }
    var cs = html.style.colorScheme;
    if (cs === 'dark') return true;
    if (cs === 'light') return false;
    try { return window.matchMedia('(prefers-color-scheme: dark)').matches; } catch (_) { return true; }
  }

  function currentPaletteHex(dark, base) {
    if (base === 'warm') {
      return dark ? { bg: '#171715', fg: '#eceae4' } : { bg: '#f5f4ef', fg: '#181715' };
    }
    if (base === 'obsidian') {
      return dark ? { bg: '#0d0e11', fg: '#f0eee8' } : { bg: '#f2f3f5', fg: '#14161a' };
    }
    if (base === 'endfield') {
      return dark ? { bg: '#111215', fg: '#f2f2ee' } : { bg: '#f4f4f1', fg: '#15171c' };
    }
    if (base === 'neutral') {
      return dark ? { bg: '#161616', fg: '#ebebeb' } : { bg: '#f5f5f5', fg: '#161616' };
    }
    return dark ? { bg: '#131313', fg: '#fafafa' } : { bg: '#fafafa', fg: '#383a42' };
  }

  function syncTitleBarOverlay(mode) {
    var api = window.electronNative;
    if (!api || typeof api.setTitleBarOverlay !== 'function') return;
    try {
      if (mode === 'hide') {
        api.setTitleBarOverlay({ color: '#00000000', symbolColor: '#00000000' });
        if (state.titleBarWatchdog) clearTimeout(state.titleBarWatchdog);
        state.titleBarWatchdog = setTimeout(function () { syncTitleBarOverlay('theme'); }, 60000);
      } else {
        if (state.titleBarWatchdog) { clearTimeout(state.titleBarWatchdog); state.titleBarWatchdog = null; }
        var dark = detectDarkMode();
        var activeBase = (state.config.uiTheme && !state.config.compatMode) ? state.config.base : 'official';
        var pal = currentPaletteHex(dark, activeBase);
        api.setTitleBarOverlay({ color: pal.bg, symbolColor: pal.fg });
      }
    } catch (_) {}
  }

  function updateIdleAttr() {
    var idle = Boolean(doc.hidden || (typeof doc.hasFocus === 'function' && !doc.hasFocus()));
    html.setAttribute('data-agy-idle', idle ? '1' : '0');
  }

  function fmtElapsed(sec) {
    var m = Math.floor(sec / 60);
    var s = Math.floor(sec % 60);
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  function syncWatermarkText() {
    var wm = doc.getElementById('agy-rhine-watermark');
    if (!wm) return;
    var tx = wm.querySelector('span');
    var showBusy = Boolean(state.taskBusy && state.config.taskFeedback);
    wm.setAttribute('data-busy', showBusy ? '1' : '0');
    if (tx) {
      if (showBusy) {
        var sec = Math.max(0, Math.floor((Date.now() - state.taskStartedAt) / 1000));
        tx.textContent = 'AGENT EXECUTING // ' + fmtElapsed(sec);
      } else {
        var effSuffix = Number(state.config.effortLevel) === 3 ? ' · EFFORT MAX' : '';
        tx.textContent = (state.config.rhineCode || 'RL-AGY/1.2') + ' · TERMINAL READY' + effSuffix;
      }
    }
  }

  function applyTheme() {
    var cfg = state.config;
    var dark = detectDarkMode();
    var themeOn = Boolean(cfg.uiTheme && !cfg.compatMode);
    var effIdx = Math.min(3, Math.max(0, Math.round(Number(cfg.effortLevel != null ? cfg.effortLevel : 2))));
    var effMeta = EFFORT_META[effIdx] || EFFORT_META[2];

    html.setAttribute('data-agy-mode', dark ? 'dark' : 'light');
    html.setAttribute('data-agy-accent', cfg.accent || 'rhine');
    html.setAttribute('data-agy-effort', effMeta.key);
    html.setAttribute('data-agy-glass', (themeOn && cfg.uiGlass) ? '1' : '0');
    if (cfg.accent === 'custom') {
      html.style.setProperty('--agy-rl-custom-accent', cfg.accentColor || '#e46f24');
    } else {
      html.style.removeProperty('--agy-rl-custom-accent');
    }

    if (themeOn) {
      html.setAttribute('data-agy-rhine', '1');
      html.setAttribute('data-agy-base', cfg.base || 'warm');
      html.setAttribute('data-agy-details', cfg.uiDetails ? '1' : '0');
      html.setAttribute('data-agy-bg', cfg.chatBackground || 'lone-trail');
      html.style.setProperty('--rc-intensity', String(cfg.bgOpacity != null ? cfg.bgOpacity : 0.85));
      html.style.setProperty('--rc-scene-blur', String(cfg.bgBlur != null ? cfg.bgBlur : 2) + 'px');
    } else {
      html.removeAttribute('data-agy-rhine');
      html.removeAttribute('data-agy-details');
      html.setAttribute('data-agy-bg', 'off');
    }

    html.setAttribute('data-agy-busy', (state.taskBusy && cfg.taskFeedback) ? '1' : '0');
    updateIdleAttr();

    if (!state.splashActive) {
      renderChatCanvas();
      syncParticles();
      scheduleEnhanceNativeUi();
    }

    syncWatermarkText();

    if (effortBtnEl) {
      effortBtnEl.hidden = !(cfg.showBadge && cfg.effortSlider);
      syncEffortBtn();
    }
    syncEffortPop();
    var badge = doc.getElementById('agy-rhine-badge');
    if (badge) badge.hidden = !cfg.showBadge;
    var gameBtn = doc.getElementById('agy-rhine-game-btn');
    if (gameBtn) gameBtn.hidden = !(cfg.showBadge && cfg.miniGameEnabled);

    pushGameContext();
    if (!state.splashActive) syncTitleBarOverlay('theme');
  }

  function resolvePackUrl(rel) {
    if (!rel) return '';
    var inlineMap = state.assets && state.assets.packDataUrls;
    if (inlineMap && inlineMap[rel]) return inlineMap[rel];
    var base = (state.assets && state.assets.packBaseUrl) ? state.assets.packBaseUrl : '/assets/packs/';
    return base + rel.split('/').map(encodeURIComponent).join('/');
  }

  function resolveCustomWallpaperUrl() {
    var pack = (state.assets && state.assets.pack) || {};
    var customBgs = Array.isArray(pack.customBgs) ? pack.customBgs : [];
    if (!customBgs.length) return '';
    if (!state.resolvedSceneUrl || customBgs.indexOf(state.resolvedSceneUrl) < 0) {
      state.resolvedSceneUrl = customBgs[Math.floor(Math.random() * customBgs.length)];
    }
    return resolvePackUrl(state.resolvedSceneUrl);
  }

  function renderChatCanvas() {
    if (!doc.body) return;
    var cfg = state.config;
    var canvas = doc.getElementById('agy-rhine-canvas');
    if (!cfg.uiTheme || cfg.compatMode || cfg.chatBackground === 'off') {
      if (canvas) canvas.innerHTML = '';
      return;
    }
    if (!canvas) {
      canvas = doc.createElement('div');
      canvas.id = 'agy-rhine-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      doc.body.appendChild(canvas);
    }

    var customUrl = resolveCustomWallpaperUrl();
    var mode = cfg.chatBackground || 'lone-trail';
    if (mode === 'scene') mode = 'lone-trail';
    if (mode === 'random') {
      if (!state.resolvedBg) {
        var opts = ['lone-trail', 'diagonal', 'grid', 'prism', 'endfield', 'horizon'];
        if (customUrl) opts.push('custom');
        state.resolvedBg = opts[Math.floor(Math.random() * opts.length)];
      }
      mode = state.resolvedBg;
    } else {
      state.resolvedBg = mode;
    }

    if (mode === 'custom' && !customUrl) {
      mode = 'lone-trail';
    }

    var dark = detectDarkMode();
    var code = cfg.rhineCode || 'RL-AGY/1.1';
    var word = (cfg.rhineTitle || 'ANTIGRAVITY').split(/\s+/)[0];
    var pack = (state.assets && state.assets.pack) || {};
    var rhineLogoRel = pack.factions && pack.factions.logo_rhine;
    var logoHtml = rhineLogoRel ? '<img class="rc-rhine-logo" src="' + resolvePackUrl(rhineLogoRel) + '" alt="" decoding="async">' : '';
    var imgUrl = state.assets && state.assets.images
      ? (dark ? state.assets.images.barsDark : state.assets.images.barsLight)
      : '';
    if (!imgUrl && !state.isPreview && !state.requestedAssets.images && (mode === 'lone-trail' || mode === 'diagonal' || mode === 'grid')) {
      ensureAssets('images', renderChatCanvas);
    }
    var barsStyle = imgUrl ? ' style="background-image:url(\'' + imgUrl + '\')"' : '';
    var baseFrame =
      '<i class="rc-halo"></i>' +
      '<i class="rc-grid"></i>' +
      '<i class="rc-corner rc-c-tl"></i><i class="rc-corner rc-c-tr"></i>' +
      '<i class="rc-corner rc-c-bl"></i><i class="rc-corner rc-c-br"></i>' +
      '<i class="rc-ruler"></i>';

    if (mode === 'custom') {
      canvas.innerHTML =
        '<div class="rc-scene-wrap">' +
          '<img class="rc-scene-img" src="' + customUrl + '" alt="" decoding="async">' +
          '<div class="rc-scene-scrim"></div>' +
        '</div>' +
        baseFrame +
        logoHtml +
        '<div class="rc-panel-tag">CUSTOM ARCHIVE WALLPAPER</div>' +
        '<div class="rc-wordmark">' + word + '</div>';
    } else if (mode === 'lone-trail') {
      canvas.innerHTML =
        baseFrame +
        '<i class="rc-lt-glow"></i>' +
        '<i class="rc-bars"' + barsStyle + ' style="' + (imgUrl ? 'background-image:url(\'' + imgUrl + '\');opacity:0.15;' : 'opacity:0.15;') + '"></i>' +
        '<svg class="rc-lt-svg" viewBox="0 0 1600 900" preserveAspectRatio="none" fill="none">' +
          '<circle cx="1220" cy="190" r="360" stroke="var(--rc-ink-strong)" stroke-width="1" stroke-dasharray="5 5" opacity="0.55"/>' +
          '<circle cx="1220" cy="190" r="245" stroke="var(--rc-accent)" stroke-width="1.15" opacity="0.52"/>' +
          '<circle cx="1220" cy="190" r="118" stroke="var(--rc-ink-strong)" stroke-width="0.9" opacity="0.55"/>' +
          '<path d="M220 820 Q 790 610 1480 40" stroke="var(--rc-accent)" stroke-width="1.3" opacity="0.72"/>' +
          '<line x1="1080" y1="0" x2="780" y2="900" stroke="var(--rc-accent)" stroke-width="1.05" opacity="0.48"/>' +
          '<rect x="927" y="447" width="6" height="6" fill="var(--rc-accent)" opacity="0.88"/>' +
          '<rect x="1217" y="187" width="6" height="6" fill="var(--rc-accent)" opacity="0.88"/>' +
          '<circle cx="640" cy="602" r="4" stroke="var(--rc-accent)" stroke-width="1.4" opacity="0.8"/>' +
        '</svg>' +
        logoHtml +
        '<div class="rc-lt-tag"><div><b>LONE TRAIL</b> // ORBITAL TELEMETRY</div><div>ALTITUDE 6000M · FIRMAMENT · ' + code + '</div></div>' +
        '<div class="rc-wordmark">' + word + '</div>';
    } else if (mode === 'prism') {
      canvas.innerHTML =
        baseFrame +
        '<i class="rc-prism-aurora"></i>' +
        '<svg class="rc-prism-svg" viewBox="0 0 1600 900" preserveAspectRatio="none" fill="none">' +
          '<line x1="360" y1="900" x2="1240" y2="0" stroke="var(--rc-accent)" stroke-width="1.15" opacity="0.55"/>' +
          '<line x1="450" y1="900" x2="1330" y2="0" stroke="var(--rc-ink-strong)" stroke-width="0.8" opacity="0.48"/>' +
          '<line x1="880" y1="900" x2="1560" y2="210" stroke="var(--rc-ink-strong)" stroke-width="0.8" stroke-dasharray="4 6" opacity="0.45"/>' +
          '<circle cx="1180" cy="240" r="88" stroke="var(--rc-accent)" stroke-width="1" opacity="0.4"/>' +
          '<circle cx="1180" cy="240" r="144" stroke="var(--rc-ink-strong)" stroke-width="0.7" opacity="0.32"/>' +
          '<rect x="945" y="297" width="6" height="6" fill="var(--rc-accent)" opacity="0.82"/>' +
        '</svg>' +
        '<div class="rc-panel-tag">OBSIDIAN PRISM // OPTICAL DISPERSION</div>' +
        '<div class="rc-wordmark">' + word + '</div>';
    } else if (mode === 'grid') {
      var cols = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'].map(function (c) { return '<span>' + c + '</span>'; }).join('');
      var rows = ['02', '03', '04', '05', '06', '07'].map(function (r) { return '<span>' + r + '</span>'; }).join('');
      var sealSvg =
        '<svg class="rc-seal" viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg">' +
          '<circle cx="60" cy="60" r="52" stroke="currentColor" stroke-width="1.2"/>' +
          '<circle cx="60" cy="60" r="44" stroke="currentColor" stroke-width="0.9" stroke-dasharray="3 3"/>' +
          '<path d="M78 49.5V70.5L60 81L42 70.5V49.5L60 39" stroke="currentColor" stroke-width="2.4" stroke-linejoin="miter"/>' +
          '<rect x="56" y="56" width="8" height="8" fill="currentColor"/>' +
        '</svg>';
      canvas.innerHTML =
        baseFrame +
        '<i class="rc-bars"' + (imgUrl ? ' style="background-image:url(\'' + imgUrl + '\');opacity:0.11;"' : ' style="opacity:0.11;"') + '></i>' +
        '<div class="rc-cols">' + cols + '</div>' +
        '<div class="rc-rows">' + rows + '</div>' +
        '<div class="rc-b02"></div>' +
        '<div class="rc-archive-hdr">' +
          sealSvg +
          '<div class="rc-meta-blk">' +
            '<div>RHINE LAB · ARCHIVE GRID</div>' +
            '<div>FILE RL-07 · SHEET 01/01</div>' +
            '<div>CLASS OPEN · REV A</div>' +
            '<div class="rc-meta-barcode"></div>' +
            '<div>' + code + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="rc-wordmark">' + word + '</div>';
    } else if (mode === 'diagonal') {
      canvas.innerHTML =
        baseFrame +
        '<i class="rc-bars"' + barsStyle + '></i>' +
        '<svg class="rc-diag-svg" viewBox="0 0 1600 900" preserveAspectRatio="none" fill="none">' +
          '<line x1="1060" y1="0" x2="770" y2="900" stroke="var(--rc-accent)" stroke-width="1.25" opacity="0.72"/>' +
          '<line x1="1120" y1="0" x2="880" y2="900" stroke="var(--rc-ink-strong)" stroke-width="0.75" opacity="0.45"/>' +
          '<line x1="1060" y1="0" x2="1600" y2="330" stroke="var(--rc-ink-strong)" stroke-width="0.85" opacity="0.5"/>' +
          '<rect x="912" y="447" width="6" height="6" fill="var(--rc-accent)" opacity="0.86"/>' +
          '<rect x="1312" y="154" width="5" height="5" fill="var(--rc-ink-strong)" opacity="0.68"/>' +
        '</svg>' +
        logoHtml +
        '<div class="rc-panel-tag">PANEL 07 · STRUCTURE // SLOPE 0.30</div>' +
        '<div class="rc-wordmark">' + word + '</div>';
    } else if (mode === 'horizon') {
      canvas.innerHTML =
        baseFrame +
        '<svg class="rc-horizon-svg" viewBox="0 0 1600 900" preserveAspectRatio="none" fill="none">' +
          '<line x1="250" y1="640" x2="1580" y2="640" stroke="var(--rc-accent)" stroke-width="1.2" opacity="0.7"/>' +
          '<circle cx="520" cy="640" r="46" stroke="var(--rc-accent)" stroke-width="1" opacity="0.55"/>' +
          '<circle cx="520" cy="640" r="68" stroke="var(--rc-ink-strong)" stroke-width="0.8" stroke-dasharray="4 4" opacity="0.5"/>' +
          '<path d="M492 640 A28 28 0 0 1 548 640 Z" fill="var(--rc-accent)" opacity="0.22"/>' +
          '<line x1="520" y1="640" x2="260" y2="880" stroke="var(--rc-ink)" stroke-width="0.9"/>' +
          '<line x1="520" y1="640" x2="520" y2="900" stroke="var(--rc-ink)" stroke-width="0.9"/>' +
          '<line x1="520" y1="640" x2="860" y2="900" stroke="var(--rc-ink)" stroke-width="0.9"/>' +
          '<line x1="520" y1="640" x2="1240" y2="900" stroke="var(--rc-ink)" stroke-width="0.9"/>' +
          '<line x1="520" y1="640" x2="1580" y2="820" stroke="var(--rc-ink)" stroke-width="0.9"/>' +
          '<line x1="250" y1="690" x2="1580" y2="690" stroke="var(--rc-ink-faint)" stroke-width="1"/>' +
          '<line x1="250" y1="760" x2="1580" y2="760" stroke="var(--rc-ink-faint)" stroke-width="1"/>' +
          '<line x1="250" y1="850" x2="1580" y2="850" stroke="var(--rc-ink-faint)" stroke-width="1"/>' +
        '</svg>' +
        '<div class="rc-panel-tag">PANEL 07 · HORIZON // AZ 248.4°</div>';
    } else if (mode === 'endfield') {
      canvas.innerHTML =
        baseFrame +
        '<div class="rc-ef-hazard"></div>' +
        '<div class="rc-ef-tag">' +
          '<div>ENDFIELD // PROTOCOL D-04</div>' +
          '<div>SECTOR TALOS-II · ' + code + '</div>' +
        '</div>' +
        '<svg class="rc-ef-svg" viewBox="0 0 1600 900" preserveAspectRatio="none" fill="none">' +
          '<polygon points="1180,140 1340,140 1380,180 1380,340 1220,340 1180,300" stroke="var(--rc-ink-strong)" stroke-width="1" opacity="0.6"/>' +
          '<line x1="1150" y1="240" x2="1410" y2="240" stroke="var(--rc-accent)" stroke-width="1" stroke-dasharray="6 4" opacity="0.72"/>' +
          '<line x1="1280" y1="110" x2="1280" y2="370" stroke="var(--rc-accent)" stroke-width="1" stroke-dasharray="6 4" opacity="0.72"/>' +
          '<rect x="1274" y="234" width="12" height="12" stroke="var(--rc-accent)" stroke-width="1.4" opacity="0.9"/>' +
          '<polyline points="280,740 520,740 560,700 960,700" stroke="var(--rc-ink-strong)" stroke-width="1" opacity="0.48"/>' +
        '</svg>' +
        '<div class="rc-ef-bar"><i></i><span>ORBITAL LINK // ' + word + '</span></div>' +
        '<div class="rc-wordmark">' + word + '</div>';
    } else {
      // plain
      canvas.innerHTML = baseFrame + '<div class="rc-wordmark">' + word + '</div>';
    }
    canvas.querySelectorAll('.rc-rhine-logo').forEach(function (im) {
      im.addEventListener('error', requestInlinePack, { once: true });
    });
  }

  function persistConfig() {
    if (state.isPreview) {
      try { localStorage.setItem('agy-rhine-preview:config', JSON.stringify(state.config)); } catch (_) {}
      return;
    }
    try {
      console.debug('__AGY_RHINE_SAVE__' + JSON.stringify(state.config));
    } catch (_) {}
  }

  function updateConfig(patch, shouldSave) {
    state.config = normalizeConfig(Object.assign({}, state.config, patch || {}));
    applyTheme();
    syncPanelInputs();
    if (shouldSave !== false) persistConfig();
  }

  /* ── Ambient Originium Dust Particle Overlay (strict 0fps when idle) ───── */
  var partState = {
    canvas: null,
    ctx: null,
    rafId: 0,
    lastTs: 0,
    motes: [],
    mx: 0.5,
    my: 0.5,
    pointerBound: false,
  };

  function initMotes(w, h) {
    var arr = [];
    for (var i = 0; i < 24; i++) {
      arr.push({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 10,
        vy: -5 - Math.random() * 11,
        size: 1.5 + Math.random() * 2.6,
        alpha: 0.16 + Math.random() * 0.32,
        phase: Math.random() * Math.PI * 2,
        rot: Math.random() * Math.PI,
      });
    }
    partState.motes = arr;
  }

  function stopParticles() {
    if (partState.rafId) {
      cancelAnimationFrame(partState.rafId);
      partState.rafId = 0;
    }
    partState.lastTs = 0;
    if (partState.canvas) {
      partState.canvas.hidden = true;
    }
  }

  function syncParticles() {
    if (!doc.body) return;
    var cfg = state.config;
    var reduced = false;
    try { reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) {}
    var active = Boolean(
      cfg.uiTheme &&
      !cfg.compatMode &&
      cfg.bgParticles &&
      !state.splashActive &&
      !reduced &&
      !doc.hidden &&
      (typeof doc.hasFocus !== 'function' || doc.hasFocus())
    );
    if (!active) {
      stopParticles();
      return;
    }

    if (!partState.canvas) {
      var c = doc.createElement('canvas');
      c.id = 'agy-rhine-particles';
      c.setAttribute('aria-hidden', 'true');
      doc.body.appendChild(c);
      partState.canvas = c;
      partState.ctx = c.getContext('2d');
      if (!partState.pointerBound) {
        partState.pointerBound = true;
        window.addEventListener('pointermove', function (ev) {
          partState.mx = ev.clientX / Math.max(1, window.innerWidth);
          partState.my = ev.clientY / Math.max(1, window.innerHeight);
        }, { passive: true });
      }
    }

    partState.canvas.hidden = false;
    if (partState.rafId) return;

    var tick = function (ts) {
      if (!partState.canvas || partState.canvas.hidden) {
        partState.rafId = 0;
        return;
      }
      if (partState.lastTs && ts - partState.lastTs < 32) {
        partState.rafId = requestAnimationFrame(tick);
        return;
      }
      var dt = partState.lastTs ? Math.min(0.08, (ts - partState.lastTs) / 1000) : 0.032;
      partState.lastTs = ts;

      var w = window.innerWidth || 1280;
      var h = window.innerHeight || 800;
      if (partState.canvas.width !== w || partState.canvas.height !== h) {
        partState.canvas.width = w;
        partState.canvas.height = h;
      }
      if (!partState.motes.length) initMotes(w, h);

      var ctx = partState.ctx;
      var acc = resolveAccentColors(state.config);
      var dark = detectDarkMode();
      var hex = dark ? acc.dark : acc.light;

      ctx.clearRect(0, 0, w, h);
      var offX = (partState.mx - 0.5) * -18;
      var offY = (partState.my - 0.5) * -12;

      for (var i = 0; i < partState.motes.length; i++) {
        var m = partState.motes[i];
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        m.phase += dt * 1.8;
        m.rot += dt * 0.45;
        if (m.y < -12) { m.y = h + 12; m.x = Math.random() * w; }
        if (m.x < -12) m.x = w + 12;
        if (m.x > w + 12) m.x = -12;

        var px = m.x + offX * (m.size * 0.25);
        var py = m.y + offY * (m.size * 0.25);
        var pulse = 0.6 + 0.4 * Math.sin(m.phase);
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(m.rot);
        ctx.globalAlpha = m.alpha * pulse * (dark ? 0.9 : 0.65);
        ctx.fillStyle = i % 3 === 0 ? hex : (dark ? '#e8e4dc' : '#4a4740');
        ctx.fillRect(-m.size * 0.5, -m.size * 0.5, m.size, m.size);
        ctx.restore();
      }
      partState.rafId = requestAnimationFrame(tick);
    };
    partState.rafId = requestAnimationFrame(tick);
  }

  /* ── Unified Pointer Click Reticle & Cursor Trail FX (0fps when idle) ───── */
  var fxState = {
    canvas: null,
    ctx: null,
    rafId: 0,
    lastTs: 0,
    bursts: [],
    trail: [],
    dust: [],
    lastMoveX: -999,
    lastMoveY: -999,
    bound: false,
  };

  function clearPointerFx() {
    fxState.bursts.length = 0;
    fxState.trail.length = 0;
    fxState.dust.length = 0;
    if (fxState.rafId) {
      cancelAnimationFrame(fxState.rafId);
      fxState.rafId = 0;
    }
    fxState.lastTs = 0;
    if (fxState.ctx && fxState.canvas) {
      fxState.ctx.clearRect(0, 0, fxState.canvas.width, fxState.canvas.height);
    }
  }

  function ensureFxCanvas() {
    if (fxState.canvas && doc.getElementById('agy-rhine-fx')) return true;
    if (!doc.body) return false;
    var c = doc.createElement('canvas');
    c.id = 'agy-rhine-fx';
    c.setAttribute('aria-hidden', 'true');
    doc.body.appendChild(c);
    fxState.canvas = c;
    fxState.ctx = c.getContext('2d');
    return true;
  }

  function wakePointerFx() {
    if (fxState.rafId || doc.hidden) return;
    if (!fxState.bursts.length && !fxState.trail.length && !fxState.dust.length) return;
    if (!ensureFxCanvas()) return;
    fxState.lastTs = 0;
    fxState.rafId = requestAnimationFrame(stepPointerFx);
  }

  function stepPointerFx(ts) {
    if (doc.hidden || (!fxState.bursts.length && !fxState.trail.length && !fxState.dust.length)) {
      fxState.rafId = 0;
      if (fxState.ctx && fxState.canvas) fxState.ctx.clearRect(0, 0, fxState.canvas.width, fxState.canvas.height);
      return;
    }
    var dt = fxState.lastTs ? Math.min(0.05, (ts - fxState.lastTs) / 1000) : 0.016;
    fxState.lastTs = ts;

    var w = window.innerWidth || 1280;
    var h = window.innerHeight || 800;
    if (fxState.canvas.width !== w || fxState.canvas.height !== h) {
      fxState.canvas.width = w;
      fxState.canvas.height = h;
    }

    var ctx = fxState.ctx;
    ctx.clearRect(0, 0, w, h);

    var acc = resolveAccentColors(state.config);
    var hex = detectDarkMode() ? acc.dark : acc.light;

    // 1. Cursor Ribbon / Trail
    for (var ti = fxState.trail.length - 1; ti >= 0; ti--) {
      fxState.trail[ti].life -= dt;
      if (fxState.trail[ti].life <= 0) fxState.trail.splice(ti, 1);
    }
    if (fxState.trail.length >= 2) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (var i = 1; i < fxState.trail.length; i++) {
        var p0 = fxState.trail[i - 1];
        var p1 = fxState.trail[i];
        var alpha = Math.max(0, p1.life / p1.max);
        ctx.strokeStyle = hex;
        ctx.globalAlpha = alpha * (state.config.cursorTrail === 'stardust' ? 0.35 : 0.68);
        ctx.lineWidth = Math.max(0.8, 3.2 * alpha);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2. Stardust trail diamonds
    for (var di = fxState.dust.length - 1; di >= 0; di--) {
      var d = fxState.dust[di];
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.rot += dt * 2.2;
      d.life -= dt;
      if (d.life <= 0) {
        fxState.dust.splice(di, 1);
        continue;
      }
      var da = d.life / d.max;
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.rot);
      ctx.globalAlpha = da * 0.85;
      ctx.fillStyle = di % 2 === 0 ? hex : '#ffffff';
      ctx.fillRect(-d.size * 0.5, -d.size * 0.5, d.size, d.size);
      ctx.restore();
    }

    // 3. Rhine Hexagonal Reticle Click Bursts
    for (var bi = fxState.bursts.length - 1; bi >= 0; bi--) {
      var b = fxState.bursts[bi];
      b.life -= dt;
      if (b.life <= 0) {
        fxState.bursts.splice(bi, 1);
        continue;
      }
      var p = 1 - b.life / b.max;
      var ease = 1 - Math.pow(1 - p, 3);
      var rad = 6 + ease * 26;
      var ba = 1 - p;

      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.rot + ease * 0.35);
      ctx.globalAlpha = ba * 0.9;
      ctx.strokeStyle = hex;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (var k = 0; k < 6; k++) {
        var ang = (Math.PI / 3) * k;
        var hx = Math.cos(ang) * rad;
        var hy = Math.sin(ang) * rad;
        if (k === 0) ctx.moveTo(hx, hy);
        else ctx.lineTo(hx, hy);
      }
      ctx.closePath();
      ctx.stroke();

      // 4 orthogonal tactical crosshair ticks
      for (var t = 0; t < 4; t++) {
        var ta = (Math.PI / 2) * t;
        var rIn = rad + 3;
        var rOut = rad + 7.5;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ta) * rIn, Math.sin(ta) * rIn);
        ctx.lineTo(Math.cos(ta) * rOut, Math.sin(ta) * rOut);
        ctx.stroke();
      }
      ctx.restore();

      for (var si = 0; si < b.sparks.length; si++) {
        var sp = b.sparks[si];
        var sx = b.x + sp.vx * ease * 0.36;
        var sy = b.y + sp.vy * ease * 0.36;
        ctx.save();
        ctx.globalAlpha = ba;
        ctx.fillStyle = si % 2 === 0 ? hex : '#ffffff';
        ctx.fillRect(sx - 1.5, sy - 1.5, 3, 3);
        ctx.restore();
      }
    }

    if (fxState.bursts.length || fxState.trail.length || fxState.dust.length) {
      fxState.rafId = requestAnimationFrame(stepPointerFx);
    } else {
      fxState.rafId = 0;
    }
  }

  function initPointerFx() {
    if (fxState.bound) return;
    fxState.bound = true;

    window.addEventListener('pointerdown', function (ev) {
      if (state.splashActive || doc.hidden) return;
      if (!state.config.clickFx) return;
      try { if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch (_) {}
      var sparks = [];
      for (var i = 0; i < 6; i++) {
        var a = (Math.PI / 3) * i + (Math.random() - 0.5) * 0.45;
        var spd = 48 + Math.random() * 48;
        sparks.push({ vx: Math.cos(a) * spd, vy: Math.sin(a) * spd });
      }
      fxState.bursts.push({
        x: ev.clientX,
        y: ev.clientY,
        life: 0.42,
        max: 0.42,
        rot: Math.random() * 0.5,
        sparks: sparks,
      });
      wakePointerFx();
    }, { passive: true });

    window.addEventListener('pointermove', function (ev) {
      if (state.splashActive || doc.hidden) return;
      var mode = state.config.cursorTrail;
      if (!mode || mode === 'off') return;
      try { if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch (_) {}
      var dist = Math.hypot(ev.clientX - fxState.lastMoveX, ev.clientY - fxState.lastMoveY);
      if (dist < 4) return;
      fxState.lastMoveX = ev.clientX;
      fxState.lastMoveY = ev.clientY;
      fxState.trail.push({ x: ev.clientX, y: ev.clientY, life: 0.24, max: 0.24 });
      if (fxState.trail.length > 28) fxState.trail.shift();
      if (mode === 'stardust' && fxState.dust.length < 36) {
        fxState.dust.push({
          x: ev.clientX + (Math.random() - 0.5) * 6,
          y: ev.clientY + (Math.random() - 0.5) * 6,
          vx: (Math.random() - 0.5) * 26,
          vy: 14 + Math.random() * 24,
          size: 2.2 + Math.random() * 2.4,
          rot: Math.random() * Math.PI,
          life: 0.48,
          max: 0.48,
        });
      }
      wakePointerFx();
    }, { passive: true });
  }

  /* ── Live AI Task Execution Telemetry, Chime & Toast ────────────────────── */
  var toastTimer = null;
  function showToast(tag, msg, sub) {
    if (!doc.body) return;
    var old = doc.getElementById('agy-rhine-toast');
    if (old) old.remove();
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }

    var toast = doc.createElement('div');
    toast.id = 'agy-rhine-toast';
    toast.innerHTML =
      '<div class="agyrt-tag">' + tag + '</div>' +
      '<div class="agyrt-msg">' + msg + '</div>' +
      '<div class="agyrt-sub">' + sub + '</div>';

    var dismiss = function () {
      if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
      toast.classList.add('is-leaving');
      setTimeout(function () { if (toast.parentNode) toast.remove(); }, 220);
    };
    toast.addEventListener('click', dismiss);
    doc.body.appendChild(toast);
    toastTimer = setTimeout(dismiss, 4200);
  }

  function showTaskToast(elapsedSec) {
    showToast(
      'TASK TELEMETRY // DONE',
      'AI 任务已完成' + (elapsedSec >= 1 ? '（用时 ' + fmtElapsed(elapsedSec) + '）' : ''),
      '点击收起提示 · RHINE LAB TERMINAL'
    );
  }

  function playTaskChime() {
    if (doc.hidden) return;
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      var ctx = new Ctx();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(function () {});
      }
      var now = ctx.currentTime;
      var notes = [880, 1318.51]; // A5 -> E6 clean harmonic chime
      notes.forEach(function (freq, idx) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = idx === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.1);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.1);
        gain.gain.exponentialRampToValueAtTime(0.045, now + idx * 0.1 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.1 + 0.34);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.1);
        osc.stop(now + idx * 0.1 + 0.36);
      });
      setTimeout(function () { try { ctx.close(); } catch (_) {} }, 900);
    } catch (_) {}
  }

  function pushGameTaskState() {
    if (window.__AGY_RHINE_GAMES__ && typeof window.__AGY_RHINE_GAMES__.setTaskState === 'function') {
      var sec = state.taskBusy ? Math.max(0, Math.floor((Date.now() - state.taskStartedAt) / 1000)) : 0;
      window.__AGY_RHINE_GAMES__.setTaskState(state.taskBusy, sec, state.taskJustFinished);
    }
  }

  function onAgentCount(count) {
    var n = Math.max(0, Number(count) || 0);
    state.agentCount = n;
    var nextBusy = n > 0;
    if (nextBusy === state.taskBusy) return;

    if (state.taskDoneClearTimer) {
      clearTimeout(state.taskDoneClearTimer);
      state.taskDoneClearTimer = null;
    }

    if (nextBusy) {
      state.taskBusy = true;
      state.taskStartedAt = Date.now();
      state.taskJustFinished = false;
      html.setAttribute('data-agy-busy', state.config.taskFeedback ? '1' : '0');
      syncWatermarkText();
      pushGameTaskState();
      if (state.taskTimer) clearInterval(state.taskTimer);
      state.taskTimer = setInterval(function () {
        if (!state.taskBusy) return;
        if (!doc.hidden) {
          syncWatermarkText();
          pushGameTaskState();
        }
      }, 1000);
    } else {
      if (state.taskTimer) { clearInterval(state.taskTimer); state.taskTimer = null; }
      var elapsedSec = state.taskStartedAt ? Math.max(0, Math.round((Date.now() - state.taskStartedAt) / 1000)) : 0;
      state.taskBusy = false;
      state.taskJustFinished = true;
      html.setAttribute('data-agy-busy', '0');
      syncWatermarkText();
      pushGameTaskState();

      if (state.config.taskFeedback) {
        showTaskToast(elapsedSec);
      }
      if (state.config.taskSound) {
        playTaskChime();
      }
      state.taskDoneClearTimer = setTimeout(function () {
        state.taskJustFinished = false;
        pushGameTaskState();
      }, 15000);
    }
  }

  /* ── Startup Splash Launcher ────────────────────────────────────────────── */
  function resolveSplashDark(cfg) {
    if (cfg.splashTheme === 'dark') return true;
    if (cfg.splashTheme === 'light') return false;
    return detectDarkMode();
  }

  function clearOverlayWatchdog() {
    if (state.overlayWatchdog) {
      clearTimeout(state.overlayWatchdog);
      state.overlayWatchdog = null;
    }
  }

  function onOverlaySplashDone() {
    clearOverlayWatchdog();
    state.overlayActive = false;
    state.splashActive = false;
    state.pendingOverlayRequest = null;
    state.lastResumeAt = Date.now();
    syncTitleBarOverlay('theme');
    setTimeout(function () {
      if (state.splashActive) return;
      renderChatCanvas();
      syncParticles();
      scheduleEnhanceNativeUi();
      if (!badgeEl) mountChrome();
    }, 80);
  }

  function mountLocalSplash(style, runtimeCfg) {
    var hooks = {
      deferUntilSmooth: !state.isPreview,
      onStart: function () {
        state.splashActive = true;
        stopParticles();
        syncTitleBarOverlay('hide');
        try { console.debug('__AGY_RHINE_READY__'); } catch (_) {}
      },
      onDone: function () {
        state.splashActive = false;
        state.splashHandle = null;
        syncTitleBarOverlay('theme');
        renderChatCanvas();
        syncParticles();
        scheduleEnhanceNativeUi();
        if (!badgeEl) mountChrome();
      },
    };

    var launcher = style === 'rhine' ? window.__AGY_SPLASH_RHINE__ : window.__AGY_SPLASH_ACCESS__;
    if (!launcher || typeof launcher.mount !== 'function') {
      state.splashActive = false;
      syncTitleBarOverlay('theme');
      renderChatCanvas();
      if (!badgeEl) mountChrome();
      try { console.debug('__AGY_RHINE_READY__'); } catch (_) {}
      return null;
    }
    state.splashHandle = launcher.mount(runtimeCfg, state.assets, hooks);
    return state.splashHandle;
  }

  function onOverlaySplashFallback() {
    clearOverlayWatchdog();
    state.overlayActive = false;
    var req = state.pendingOverlayRequest;
    state.pendingOverlayRequest = null;
    if (!req) {
      onOverlaySplashDone();
      return;
    }
    ensureBundle('rhine', function () {
      ensureAssets('images', function () {
        mountLocalSplash('rhine', req.runtimeCfg);
      });
    });
  }

  function playSplash(overrideStyle, overrideOpts) {
    var cfg = Object.assign({}, state.config, overrideOpts || {});
    var style = overrideStyle || cfg.splashStyle || 'access';
    var dark = resolveSplashDark(cfg);
    var acc = resolveAccentColors(cfg);
    var runtimeCfg = Object.assign({}, cfg, {
      appVersion: state.appVersion,
      resolvedDark: dark,
      resolvedAccent: dark ? acc.dark : acc.light,
    });

    if (state.splashHandle) {
      try { state.splashHandle.dispose(); } catch (_) {}
      state.splashHandle = null;
    }

    if (style === 'rhine' && !state.isPreview && state.supportsNativeRhineOverlay) {
      state.splashActive = true;
      state.overlayActive = true;
      state.pendingOverlayRequest = { runtimeCfg: runtimeCfg };
      syncTitleBarOverlay('hide');
      clearOverlayWatchdog();
      var dur = Math.min(15000, Math.max(1500, Number(runtimeCfg.rhineDuration) || 4500));
      state.overlayWatchdog = setTimeout(onOverlaySplashDone, dur + 5000);
      try {
        console.debug('__AGY_RHINE_PLAY_OVERLAY__' + JSON.stringify({
          dark: dark,
          overrideOpts: overrideOpts || {},
        }));
      } catch (_) {
        onOverlaySplashFallback();
      }
      return { skip: function () {}, dispose: onOverlaySplashDone };
    }

    var needBundle = !state.isPreview && !hasBundleKind(style);
    var needAudio = style === 'access' && !state.isPreview && (cfg.sound || cfg.voice) && !hasAssetKind('audio');
    var needImages = style === 'rhine' && !state.isPreview && !hasAssetKind('images');
    if (needBundle || needAudio || needImages) {
      state.splashActive = true;
      ensureBundle(style, function () {
        if (needAudio) {
          ensureAssets('audio', function () { mountLocalSplash('access', runtimeCfg); });
        } else if (needImages) {
          ensureAssets('images', function () { mountLocalSplash('rhine', runtimeCfg); });
        } else {
          mountLocalSplash(style, runtimeCfg);
        }
      });
      return null;
    }

    return mountLocalSplash(style, runtimeCfg);
  }

  /* ── Window Resume Effects (scan / iris / glitch / rhine) ──────────────── */
  var RESUME_MS = { scan: 980, iris: 1240, glitch: 620 };
  function buildResumeLayer(kind) {
    var mk = function (tag, cls, parent, vars) {
      var n = doc.createElement(tag);
      if (cls) n.className = cls;
      if (vars) Object.keys(vars).forEach(function (k) { n.style.setProperty(k, vars[k]); });
      parent.appendChild(n);
      return n;
    };
    var mkSvg = function (cls, vb, inner, parent) {
      var n = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
      n.setAttribute('class', cls);
      n.setAttribute('viewBox', vb);
      n.innerHTML = inner;
      parent.appendChild(n);
    };
    var mkLabel = function (cls, text, parent, rule) {
      var n = mk('span', 'rl-rs-label ' + cls, parent);
      mk('b', '', n);
      n.appendChild(doc.createTextNode(text));
      if (rule) mk('i', 'rl-rs-rule', n);
      return n;
    };

    var root = doc.createElement('div');
    root.className = 'rl-resume rl-resume--' + kind;
    root.setAttribute('aria-hidden', 'true');

    if (kind === 'scan') {
      mk('i', 'rl-rs-grid', root);
      mk('i', 'rl-rs-line', root);
      ['tl', 'tr', 'bl', 'br'].forEach(function (c) { mk('i', 'rl-rs-c rl-rs-c--' + c, root); });
      mkLabel('rl-rs-tag', 'LINK RESTORED', root, true);
    } else if (kind === 'iris') {
      var reach = Math.hypot((window.innerWidth || 1600) / 2, (window.innerHeight || 1000) / 2);
      root.style.setProperty('--rl-ri-max', String(reach / 0.866 / 100 + 0.3));
      var veil = mk('i', 'rl-ri-veil', root);
      mkSvg('rl-ri-emblem', '0 0 220 220',
        '<circle class="rl-ri-ticks" cx="110" cy="110" r="104"/>' +
        '<circle class="rl-ri-disc" cx="110" cy="110" r="90" pathLength="1" transform="rotate(-90 110 110)"/>' +
        '<path class="rl-ri-hex" pathLength="1" d="M151.57 86V134L110 158L68.43 134V86L110 62"/>' +
        '<path class="rl-ri-seal" pathLength="1" d="M110 62L151.57 86"/><rect x="102" y="102" width="16" height="16"/>',
        veil);
      mkLabel('rl-ri-cap', 'RHINE LAB · RESUMING', veil, true);
      mkSvg('rl-ri-ring', '-100 -100 200 200',
        '<polygon points="0,-100 86.6,-50 86.6,50 0,100 -86.6,50 -86.6,-50"/>' +
        '<polygon class="rl-ri-inner" points="0,-93 80.5,-46.5 80.5,46.5 0,93 -80.5,46.5 -80.5,-46.5"/>',
        root);
    } else if (kind === 'glitch') {
      mk('i', 'rl-rg-lines', root);
      [
        ['hi', '14%', '3.2%', '0%', '100%', '18px', '-10px', '4px', '0s'],
        ['dim', '27%', '6%', '18%', '82%', '-26px', '12px', '-4px', '.04s'],
        ['tint', '41%', '1.4%', '0%', '62%', '34px', '-16px', '8px', '.02s'],
        ['hi', '56%', '2.2%', '30%', '70%', '-22px', '14px', '-6px', '.06s'],
        ['dim', '68%', '4.5%', '0%', '74%', '16px', '-24px', '6px', '.03s'],
        ['tint', '83%', '1%', '40%', '60%', '-30px', '18px', '-10px', '.08s'],
      ].forEach(function (s) {
        mk('i', 'rl-rg-s rl-rg-s--' + s[0], root, { '--y': s[1], '--h': s[2], '--x': s[3], '--w': s[4], '--a': s[5], '--b': s[6], '--c': s[7], '--d': s[8] });
      });
      [
        ['22%', '0%', '58%', '-30px', '20px', '0s'],
        ['49%', '36%', '64%', '24px', '-14px', '.05s'],
        ['77%', '6%', '48%', '-12px', '26px', '.09s'],
      ].forEach(function (l) {
        mk('b', 'rl-rg-l', root, { '--y': l[0], '--x': l[1], '--w': l[2], '--a': l[3], '--b': l[4], '--c': '0px', '--d': l[5] });
      });
      mkLabel('rl-rg-tag', 'SIGNAL RESYNC', root);
    }
    return root;
  }

  function playResumeEffect(forcedKind) {
    if (state.splashActive) return;
    var now = Date.now();
    if (!forcedKind && now - state.lastResumeAt < 1500) return;
    state.lastResumeAt = now;
    try { if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch (_) {}
    var mode = forcedKind || state.config.resumeEffect;
    if (!mode || mode === 'off') return;
    if (mode === 'rhine') {
      playSplash('rhine', { rhineDuration: Math.min(state.config.rhineDuration || 4500, 3800) });
      return;
    }
    var kinds = ['scan', 'iris', 'glitch'];
    var kind = kinds.includes(mode) ? mode : kinds.filter(function (k) { return k !== state.lastResumeKind; })[Math.floor(Math.random() * 2)];
    state.lastResumeKind = kind;
    var prev = doc.querySelector('.rl-resume');
    if (prev) prev.remove();
    var layer = buildResumeLayer(kind);
    doc.body.appendChild(layer);
    setTimeout(function () { if (layer.parentNode) layer.remove(); }, (RESUME_MS[kind] || 1000) + 260);
  }

  function onTrayRestore() {
    if (state.splashActive) return;
    var trig = state.config.resumeTrigger;
    if (trig === 'hidden' || trig === 'always' || trig === 'away') {
      playResumeEffect();
    }
  }

  (function wireResumeTrigger() {
    var hiddenAt = 0;
    var blurredAt = 0;
    doc.addEventListener('visibilitychange', function () {
      updateIdleAttr();
      syncParticles();
      syncEffortMatrix();
      if (doc.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        clearPointerFx();
      } else if (doc.visibilityState === 'visible') {
        if (state.taskBusy) {
          syncWatermarkText();
          pushGameTaskState();
        }
        if (hiddenAt > 0) {
          var awayMs = Date.now() - hiddenAt;
          hiddenAt = 0;
          var trig = state.config.resumeTrigger;
          if (trig === 'hidden' || trig === 'always' || (trig === 'away' && awayMs >= 30000)) {
            requestAnimationFrame(function () { requestAnimationFrame(function () { setTimeout(function () { playResumeEffect(); }, 60); }); });
          }
        }
      }
    });
    window.addEventListener('blur', function () {
      blurredAt = Date.now();
      updateIdleAttr();
      syncParticles();
      clearPointerFx();
      syncEffortMatrix();
    });
    window.addEventListener('focus', function () {
      updateIdleAttr();
      syncParticles();
      syncEffortMatrix();
      if (!blurredAt) return;
      var awayMs = Date.now() - blurredAt;
      blurredAt = 0;
      var trig = state.config.resumeTrigger;
      if (trig === 'always' || (trig === 'away' && awayMs >= 30000)) {
        requestAnimationFrame(function () { requestAnimationFrame(function () { setTimeout(function () { playResumeEffect(); }, 60); }); });
      }
    });
  })();

  /* ── Chrome: Watermark, Unified Corner Bar, Particle Effort Slider & Dock ── */
  var dockEl = null;
  var cornerBarEl = null;
  var badgeEl = null;
  var gameBtnEl = null;
  var effortBtnEl = null;
  var effortPopEl = null;
  var effortPopSlider = null;
  var activeSparkWidgets = [];
  var enhanceQueued = false;

  function syncGameBtn(isOpen) {
    if (gameBtnEl) {
      gameBtnEl.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    }
  }

  function currentEffortIdx() {
    var raw = state.config.effortLevel != null ? Number(state.config.effortLevel) : 2;
    return Math.min(3, Math.max(0, Math.round(raw)));
  }

  function setEffortLevel(lvl) {
    var next = Math.min(3, Math.max(0, Math.round(Number(lvl) || 0)));
    if (next > 0) state.lastNonZeroEffort = next;
    updateConfig({ effortLevel: next }, true);
  }

  function syncEffortBtn() {
    if (!effortBtnEl) return;
    var lvl = currentEffortIdx();
    var meta = EFFORT_META[lvl] || EFFORT_META[2];
    effortBtnEl.setAttribute('data-max', lvl === 3 ? '1' : '0');
    effortBtnEl.querySelectorAll('.agyre-pips i').forEach(function (pip, idx) {
      pip.setAttribute('data-on', idx <= lvl ? '1' : '0');
    });
    var lb = effortBtnEl.querySelector('.agyre-label');
    if (lb) lb.textContent = meta.label;
  }

  function wakeAllSparkWidgets() {
    activeSparkWidgets = activeSparkWidgets.filter(function (w) { return w && w.el && w.el.isConnected; });
    activeSparkWidgets.forEach(function (w) { w.syncSparks(); });
  }

  function syncEffortMatrix() {
    wakeAllSparkWidgets();
  }

  function createParticleEffortSlider(opts) {
    var levels = (opts && Array.isArray(opts.levels) && opts.levels.length >= 2) ? opts.levels : EFFORT_META;
    var maxIdx = levels.length - 1;
    var curIdx = Math.min(maxIdx, Math.max(0, Math.round(Number(opts && opts.value) || 0)));
    var onChange = (opts && typeof opts.onChange === 'function') ? opts.onChange : function () {};

    var card = doc.createElement('div');
    card.className = 'agyre-glow-card';
    var stopsHtml = levels.map(function (lv, i) {
      return '<span data-sidx="' + i + '"' + (i === curIdx ? ' data-on="1"' : '') + '>' + lv.label + '</span>';
    }).join('');
    card.innerHTML =
      '<div class="agyre-glow-top">' +
        '<span class="agyre-glow-title"><i></i><span>' + ((opts && opts.title) || '推理等级') + '</span></span>' +
        '<span class="agyre-glow-badge">' + (levels[curIdx] ? levels[curIdx].label : '') + '</span>' +
      '</div>' +
      '<div class="agyre-glow-track" tabindex="0" role="slider" aria-valuemin="0" aria-valuemax="' + maxIdx + '" aria-valuenow="' + curIdx + '">' +
        '<div class="agyre-glow-fill"><canvas class="agyre-sparks"></canvas></div>' +
        '<i class="agyre-glow-thumb"></i>' +
      '</div>' +
      '<div class="agyre-glow-stops">' + stopsHtml + '</div>';

    var track = card.querySelector('.agyre-glow-track');
    var badge = card.querySelector('.agyre-glow-badge');
    var canvas = card.querySelector('.agyre-sparks');
    var ctx = canvas.getContext('2d');
    var rafId = 0;
    var lastTs = 0;
    var sparks = [];
    for (var i = 0; i < 18; i++) {
      sparks.push({
        x: Math.random(),
        y: 0.14 + Math.random() * 0.72,
        vx: 0.04 + Math.random() * 0.1,
        vy: (Math.random() - 0.5) * 0.16,
        r: 0.9 + Math.random() * 1.5,
        phase: Math.random() * Math.PI * 2,
      });
    }

    function applyVisual(idx) {
      curIdx = Math.min(maxIdx, Math.max(0, Math.round(idx)));
      var p = maxIdx > 0 ? curIdx / maxIdx : 1;
      track.style.setProperty('--agyre-p', String(p));
      track.setAttribute('aria-valuenow', String(curIdx));
      if (badge && levels[curIdx]) badge.textContent = levels[curIdx].label;
      card.querySelectorAll('.agyre-glow-stops span').forEach(function (sp, k) {
        sp.setAttribute('data-on', k === curIdx ? '1' : '0');
      });
    }

    function syncSparks() {
      var reduced = false;
      try { reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) {}
      var visible = Boolean(card.isConnected && !doc.hidden && !reduced && card.offsetParent !== null);
      if (!visible) {
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
        lastTs = 0;
        return;
      }
      if (rafId) return;
      var step = function (ts) {
        if (!card.isConnected || doc.hidden || card.offsetParent === null) {
          rafId = 0;
          lastTs = 0;
          return;
        }
        var dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
        lastTs = ts;
        var w = canvas.clientWidth || 160;
        var h = canvas.clientHeight || 28;
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        ctx.clearRect(0, 0, w, h);
        for (var j = 0; j < sparks.length; j++) {
          var s = sparks[j];
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          s.phase += dt * 4.2;
          if (s.x > 1.04) { s.x = -0.02; s.y = 0.14 + Math.random() * 0.72; }
          if (s.y < 0.12 || s.y > 0.88) s.vy *= -1;
          var alpha = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(s.phase));
          ctx.fillStyle = j % 3 === 0 ? 'rgba(255, 255, 255, ' + alpha.toFixed(2) + ')' : 'rgba(255, 232, 148, ' + (alpha * 0.9).toFixed(2) + ')';
          ctx.beginPath();
          ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
        rafId = requestAnimationFrame(step);
      };
      rafId = requestAnimationFrame(step);
    }

    function setValue(idx, emit) {
      applyVisual(idx);
      syncSparks();
      if (emit) onChange(curIdx);
    }

    var pickFromX = function (clientX) {
      var rect = track.getBoundingClientRect();
      var ratio = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
      var next = Math.round(ratio * maxIdx);
      if (next !== curIdx) setValue(next, true);
      else applyVisual(next);
    };
    track.addEventListener('pointerdown', function (ev) {
      ev.preventDefault();
      pickFromX(ev.clientX);
      var onMove = function (e2) { pickFromX(e2.clientX); };
      var onUp = function () {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
    track.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowLeft' || ev.key === 'ArrowDown') { ev.preventDefault(); setValue(curIdx - 1, true); }
      else if (ev.key === 'ArrowRight' || ev.key === 'ArrowUp') { ev.preventDefault(); setValue(curIdx + 1, true); }
    });
    card.querySelectorAll('.agyre-glow-stops span').forEach(function (sp) {
      sp.addEventListener('click', function () {
        setValue(Number(sp.getAttribute('data-sidx')), true);
      });
    });

    applyVisual(curIdx);
    var widget = { el: card, setValue: function (idx) { setValue(idx, false); }, syncSparks: syncSparks };
    card.__agySliderWidget = widget;
    activeSparkWidgets.push(widget);
    requestAnimationFrame(syncSparks);
    return widget;
  }

  /* ── Native Antigravity UI Enhancer (In-Place Liquid Glass & Effort Slider) */
  var TIER_RE = /^(?:minimal|off|fast|instant|low|medium|med|high|extra|max|极速|关闭|即答|低|中|高|最高|超高)$/i;
  function enhanceNativeUi() {
    enhanceQueued = false;
    if (!doc.body) return;
    var cfg = state.config;
    var enable = Boolean(cfg.uiTheme && !cfg.compatMode);

    // 1. Tag active chat composer containers for optical Liquid Glass
    doc.querySelectorAll('textarea, [contenteditable="true"], .mock-composer').forEach(function (el) {
      if (el.closest('#agy-rhine-dock') || el.closest('#agy-rhine-game') || el.closest('#agy-rhine-effort-pop')) return;
      if (el.offsetParent === null) return;
      var box = el.classList.contains('mock-composer') ? el : null;
      if (!box) {
        var cur = el.parentElement;
        for (var step = 0; step < 5 && cur && cur !== doc.body; step++) {
          var r = cur.getBoundingClientRect();
          if (r.width >= 300 && r.height >= 44 && r.height <= 420) {
            box = cur;
          }
          cur = cur.parentElement;
        }
      }
      if (box) {
        if (enable && cfg.uiGlass) box.setAttribute('data-agy-glass-composer', '1');
        else box.removeAttribute('data-agy-glass-composer');
      }
    });

    // 2. Tag open native popovers / dialogs / menus for optical Liquid Glass
    doc.querySelectorAll('[role="dialog"], [role="menu"], [role="listbox"], [data-radix-popper-content-wrapper] > *, .mock-native-pop').forEach(function (pop) {
      if (pop.id && pop.id.indexOf('agy-rhine') === 0) return;
      if (pop.offsetParent === null) return;
      if (enable && cfg.uiGlass) pop.setAttribute('data-agy-glass-pop', '1');
      else pop.removeAttribute('data-agy-glass-pop');
    });

    // 3. Detect & replace native Reasoning Effort button groups in-place (preserving React nodes!)
    if (!enable || !cfg.effortSlider) return;
    var hosts = [];
    doc.querySelectorAll('[data-agy-effort-host], [data-agy-glass-pop="1"]').forEach(function (container) {
      if (container.offsetParent === null || container.getAttribute('data-agy-effort-mounted') === '1') return;
      hosts.push(container);
    });

    hosts.forEach(function (host) {
      var targetGroup = host.hasAttribute('data-agy-effort-host') ? host : null;
      var btns = [];
      if (targetGroup) {
        btns = Array.prototype.slice.call(targetGroup.querySelectorAll('button, [role="radio"], [role="option"]'));
      } else {
        // Auto-detect a horizontal button/radio cluster with 3-5 reasoning tier labels
        var candidates = host.querySelectorAll('div, fieldset');
        for (var i = 0; i < candidates.length; i++) {
          var kids = Array.prototype.slice.call(candidates[i].children).filter(function (c) {
            return c.tagName === 'BUTTON' || c.getAttribute('role') === 'radio' || c.getAttribute('role') === 'option';
          });
          if (kids.length >= 3 && kids.length <= 5 && kids.every(function (k) { return TIER_RE.test((k.textContent || '').trim()); })) {
            targetGroup = candidates[i];
            btns = kids;
            break;
          }
        }
      }
      if (!targetGroup || btns.length < 3 || btns.length > 5) return;

      host.setAttribute('data-agy-effort-mounted', '1');
      var levels = btns.map(function (b) {
        var txt = (b.textContent || '').trim();
        return { label: txt || '·' };
      });
      var activeIdx = btns.findIndex(function (b) {
        return b.getAttribute('aria-selected') === 'true' ||
          b.getAttribute('aria-checked') === 'true' ||
          b.getAttribute('data-state') === 'checked' ||
          b.getAttribute('data-active') === '1' ||
          b.getAttribute('aria-pressed') === 'true';
      });
      if (activeIdx < 0) activeIdx = Math.min(levels.length - 1, currentEffortIdx());

      targetGroup.setAttribute('data-agy-native-hidden', '1');
      var widget = createParticleEffortSlider({
        title: host.getAttribute('data-agy-effort-title') || '推理等级',
        levels: levels,
        value: activeIdx,
        onChange: function (idx) {
          var targetBtn = btns[idx];
          if (targetBtn && typeof targetBtn.click === 'function') {
            try { targetBtn.click(); } catch (_) {}
          }
          var scaled = levels.length <= 1 ? 2 : Math.round((idx / (levels.length - 1)) * 3);
          setEffortLevel(scaled);
        },
      });
      targetGroup.parentNode.insertBefore(widget.el, targetGroup.nextSibling);
    });
  }

  var uiObserver = null;
  function scheduleEnhanceNativeUi() {
    if (uiObserver === null && doc.body && typeof MutationObserver === 'function') {
      uiObserver = new MutationObserver(function (muts) {
        var relevant = muts.some(function (m) {
          var t = m.target;
          if (!t || !t.closest) return false;
          return !t.closest('#agy-rhine-dock') && !t.closest('#agy-rhine-game') && !t.closest('#agy-rhine-effort-pop') && !t.closest('#agy-rhine-corner-bar');
        });
        if (!relevant || enhanceQueued) return;
        enhanceQueued = true;
        requestAnimationFrame(enhanceNativeUi);
      });
      uiObserver.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'data-state', 'aria-expanded'] });
    }
    if (!enhanceQueued) {
      enhanceQueued = true;
      requestAnimationFrame(enhanceNativeUi);
    }
  }

  function injectEffortDirective() {
    var lvl = currentEffortIdx();
    var meta = EFFORT_META[lvl] || EFFORT_META[2];
    var prefixRe = /^\[思考强度:[^\]]*\]\s*/;

    var candidates = Array.prototype.slice.call(doc.querySelectorAll(
      '.mock-composer input, textarea, [contenteditable="true"]'
    )).filter(function (el) {
      return !el.closest('#agy-rhine-dock') && !el.closest('#agy-rhine-effort-pop') && el.offsetParent !== null;
    });
    var target = candidates[0] || null;

    if (target) {
      if (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT') {
        var cur = String(target.value || '').replace(prefixRe, '');
        target.value = meta.directive + ' ' + cur;
        target.dispatchEvent(new Event('input', { bubbles: true }));
      } else {
        var txt = String(target.textContent || '').replace(prefixRe, '');
        target.textContent = meta.directive + ' ' + txt;
        target.dispatchEvent(new Event('input', { bubbles: true }));
      }
      try { target.focus(); } catch (_) {}
      showToast('EFFORT // ' + meta.label.toUpperCase(), '已将「' + meta.label + '」思考指令写入输入框', meta.directive);
      return;
    }

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(meta.directive).catch(function () {});
    }
    showToast('EFFORT // ' + meta.label.toUpperCase(), '已复制「' + meta.label + '」思考指令到剪贴板', meta.directive);
  }

  function ensureEffortPopMounted() {
    if (!doc.body) return;
    if (effortPopEl && doc.getElementById('agy-rhine-effort-pop')) return;

    effortPopEl = doc.createElement('div');
    effortPopEl.id = 'agy-rhine-effort-pop';
    effortPopEl.hidden = true;
    effortPopEl.innerHTML =
      '<div class="agyre-head">' +
        '<span class="agyre-title"><i></i><span>思考强度 // REASONING</span></span>' +
        '<button type="button" class="agyrd-close agyre-close" title="关闭">×</button>' +
      '</div>' +
      '<div class="agyre-quick-row">' +
        '<button type="button" class="agyre-instant" aria-pressed="false">⚡ 即答</button>' +
        '<span class="agyre-desc">深度分步推演（默认）</span>' +
      '</div>' +
      '<div class="agyre-slider-slot"></div>' +
      '<div class="agyre-foot">' +
        '<button type="button" class="agyre-inject-btn">应用指令到对话</button>' +
        '<span class="agyre-hint">Alt+Shift+E</span>' +
      '</div>';

    effortPopSlider = createParticleEffortSlider({
      title: '推理等级',
      levels: EFFORT_META,
      value: currentEffortIdx(),
      onChange: setEffortLevel,
    });
    effortPopEl.querySelector('.agyre-slider-slot').appendChild(effortPopSlider.el);

    effortPopEl.querySelector('.agyre-close').addEventListener('click', function () { setEffortPopOpen(false); });
    effortPopEl.querySelector('.agyre-instant').addEventListener('click', function () {
      var cur = currentEffortIdx();
      setEffortLevel(cur === 0 ? (state.lastNonZeroEffort || 2) : 0);
    });
    effortPopEl.querySelector('.agyre-inject-btn').addEventListener('click', function () {
      injectEffortDirective();
      setEffortPopOpen(false);
    });

    doc.body.appendChild(effortPopEl);
    syncEffortPop();
  }

  function syncEffortPop() {
    if (!effortPopEl) return;
    var lvl = currentEffortIdx();
    var meta = EFFORT_META[lvl] || EFFORT_META[2];
    effortPopEl.querySelector('.agyre-desc').textContent = meta.hint;
    effortPopEl.querySelector('.agyre-instant').setAttribute('aria-pressed', lvl === 0 ? 'true' : 'false');
    if (effortPopSlider) effortPopSlider.setValue(lvl);
  }

  function setEffortPopOpen(open) {
    if (open) ensureEffortPopMounted();
    if (!effortPopEl) return;
    effortPopEl.hidden = !open;
    if (effortBtnEl) effortBtnEl.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {
      if (dockEl && !dockEl.hidden) setDockOpen(false);
      syncEffortPop();
    } else {
      wakeAllSparkWidgets();
    }
  }

  function toggleEffortPop() {
    if (!cornerBarEl) mountChrome();
    ensureEffortPopMounted();
    setEffortPopOpen(effortPopEl ? effortPopEl.hidden : false);
  }

  function pushGameContext() {
    if (window.__AGY_RHINE_GAMES__ && typeof window.__AGY_RHINE_GAMES__.setContext === 'function') {
      window.__AGY_RHINE_GAMES__.setContext({
        assets: state.assets,
        config: state.config,
      });
    }
  }

  function openGames(tab) {
    ensureBundle('minigames', function () {
      var G = window.__AGY_RHINE_GAMES__;
      if (!G) return;
      pushGameContext();
      if (typeof G.setTaskState === 'function') {
        var sec = state.taskBusy ? Math.max(0, Math.floor((Date.now() - state.taskStartedAt) / 1000)) : 0;
        G.setTaskState(state.taskBusy, sec, state.taskJustFinished);
      }
      G.open(tab || 'td');
    });
  }

  function toggleGames(tab) {
    ensureBundle('minigames', function () {
      var G = window.__AGY_RHINE_GAMES__;
      if (!G) return;
      pushGameContext();
      if (typeof G.setTaskState === 'function') {
        var sec = state.taskBusy ? Math.max(0, Math.floor((Date.now() - state.taskStartedAt) / 1000)) : 0;
        G.setTaskState(state.taskBusy, sec, state.taskJustFinished);
      }
      G.toggle(tab);
    });
  }

  function syncDockPackStatus() {
    if (!dockEl) return;
    var el = dockEl.querySelector('#agyrd-pack-status-text');
    if (!el) return;
    var cnt = (state.assets && state.assets.pack && state.assets.pack.count) || 0;
    el.innerHTML = cnt > 0
      ? '素材包已就绪 <b>' + cnt + ' 项</b>（含自定义）'
      : '未安装素材包 · 可运行 <b>下载明日方舟素材包.cmd</b>';
  }

  function mountChrome() {
    if (!doc.body) return;

    if (!doc.getElementById('agy-rhine-watermark')) {
      var wm = doc.createElement('div');
      wm.id = 'agy-rhine-watermark';
      wm.setAttribute('aria-hidden', 'true');
      wm.innerHTML = '<i></i><span></span>';
      doc.body.appendChild(wm);
    }

    if (!doc.getElementById('agy-rhine-corner-bar')) {
      cornerBarEl = doc.createElement('div');
      cornerBarEl.id = 'agy-rhine-corner-bar';
      doc.body.appendChild(cornerBarEl);
    } else {
      cornerBarEl = doc.getElementById('agy-rhine-corner-bar');
    }

    if (!doc.getElementById('agy-rhine-effort-btn')) {
      effortBtnEl = doc.createElement('button');
      effortBtnEl.id = 'agy-rhine-effort-btn';
      effortBtnEl.type = 'button';
      effortBtnEl.title = '莱茵思考强度滑块 (Alt+Shift+E)';
      effortBtnEl.setAttribute('aria-expanded', 'false');
      effortBtnEl.innerHTML =
        '<span class="agyre-pips"><i></i><i></i><i></i><i></i></span>' +
        '<span class="agyre-label">高</span>';
      effortBtnEl.addEventListener('click', toggleEffortPop);
      effortBtnEl.hidden = !(state.config.showBadge && state.config.effortSlider);
      cornerBarEl.appendChild(effortBtnEl);
      syncEffortBtn();
    }

    if (!doc.getElementById('agy-rhine-game-btn')) {
      gameBtnEl = doc.createElement('button');
      gameBtnEl.id = 'agy-rhine-game-btn';
      gameBtnEl.type = 'button';
      gameBtnEl.title = '摸鱼战术小游戏：源石防线 / 一排源石虫 / 2048 (Alt+Shift+G)';
      gameBtnEl.setAttribute('aria-expanded', 'false');
      gameBtnEl.innerHTML = '<i></i><span>GAMES</span>';
      gameBtnEl.addEventListener('click', function () { toggleGames(); });
      gameBtnEl.hidden = !(state.config.showBadge && state.config.miniGameEnabled);
      cornerBarEl.appendChild(gameBtnEl);
    }

    if (!doc.getElementById('agy-rhine-badge')) {
      badgeEl = doc.createElement('button');
      badgeEl.id = 'agy-rhine-badge';
      badgeEl.type = 'button';
      badgeEl.title = '莱茵生命主题控制台 (Alt+Shift+R)';
      badgeEl.setAttribute('aria-expanded', 'false');
      badgeEl.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">' +
          '<path d="M19.27 7.8V16.2L12 20.4L4.73 16.2V7.8L12 3.6" stroke="currentColor" stroke-width="2.2" stroke-linejoin="miter"/>' +
          '<rect x="10" y="10" width="4" height="4" style="fill:var(--agy-rl-accent,#e46f24)"/>' +
        '</svg>';
      badgeEl.addEventListener('click', toggleDock);
      badgeEl.hidden = !state.config.showBadge;
      cornerBarEl.appendChild(badgeEl);
    }

    syncWatermarkText();
  }

  function switchDockTab(tab) {
    state.activeDockTab = tab;
    if (!dockEl) return;
    dockEl.querySelectorAll('.agyrd-tab').forEach(function (t) {
      t.setAttribute('aria-selected', t.getAttribute('data-tab') === tab ? 'true' : 'false');
    });
    dockEl.querySelectorAll('.agyrd-pane').forEach(function (p) {
      p.hidden = p.getAttribute('data-pane') !== tab;
    });
  }

  function ensureDockMounted() {
    if (!doc.body) return;
    if (dockEl && doc.getElementById('agy-rhine-dock')) return;

    if (!doc.getElementById('agy-rhine-dock')) {
      dockEl = doc.createElement('div');
      dockEl.id = 'agy-rhine-dock';
      dockEl.hidden = true;
      var swatchHtml = Object.keys(ACCENTS).map(function (k) {
        return '<button type="button" class="agyrd-sw" data-accent="' + k + '" title="' + ACCENTS[k].name + '" style="background:' + ACCENTS[k].light + '"></button>';
      }).join('');

      dockEl.innerHTML =
        '<div class="agyrd-head">' +
          '<div>' +
            '<div class="agyrd-title"><i></i><span>RHINE LAB · WORKBENCH</span></div>' +
            '<div class="agyrd-sub">THEME · GLASS · FX · EFFORT v1.2.1</div>' +
          '</div>' +
          '<button type="button" class="agyrd-close" title="关闭">×</button>' +
        '</div>' +
        '<div class="agyrd-tabs" role="tablist">' +
          '<button type="button" class="agyrd-tab" data-tab="theme" aria-selected="true">外观</button>' +
          '<button type="button" class="agyrd-tab" data-tab="splash" aria-selected="false">开屏</button>' +
          '<button type="button" class="agyrd-tab" data-tab="live" aria-selected="false">互动游戏</button>' +
          '<button type="button" class="agyrd-tab" data-tab="compat" aria-selected="false">兼容插件</button>' +
        '</div>' +
        '<div class="agyrd-body">' +
          '<div class="agyrd-pane" data-pane="theme">' +
            '<div class="agyrd-sec">' +
              '<div class="agyrd-sec-h">PALETTE &amp; SURFACE</div>' +
              '<div class="agyrd-row"><label for="agyrd-uiTheme">启用界面主题美化</label><input id="agyrd-uiTheme" type="checkbox"></div>' +
              '<div class="agyrd-row"><label>强调色</label><div class="agyrd-swatches">' + swatchHtml + '</div></div>' +
              '<div class="agyrd-row"><label for="agyrd-base">底色质感</label><select id="agyrd-base">' +
                '<option value="warm">莱茵暖白 / 暖炭黑</option>' +
                '<option value="obsidian">黑曜石深邃冷调</option>' +
                '<option value="endfield">终末地工业深炭</option>' +
                '<option value="neutral">中性灰</option>' +
                '<option value="official">保留原版底色</option>' +
              '</select></div>' +
              '<div class="agyrd-row"><label for="agyrd-chatBackground">聊天窗口背景</label><select id="agyrd-chatBackground">' +
                '<option value="lone-trail">孤星轨道天穹 (推荐)</option>' +
                '<option value="diagonal">莱茵建筑光栅</option>' +
                '<option value="grid">莱茵档案图纸</option>' +
                '<option value="prism">黑曜石棱镜极光</option>' +
                '<option value="endfield">终末地工业协议</option>' +
                '<option value="horizon">地平线测绘</option>' +
                '<option value="plain">素净网格</option>' +
                '<option value="custom">自定义壁纸 (custom/)</option>' +
                '<option value="random">每次随机</option>' +
                '<option value="off">关闭</option>' +
              '</select></div>' +
              '<div class="agyrd-pack-status"><span id="agyrd-pack-status-text">检查素材包...</span><button type="button" class="agyrd-mini-btn agyrd-btn" style="padding:2px 7px;font-size:10px;" data-act="refresh-pack">扫描</button></div>' +
              '<div class="agyrd-row"><label for="agyrd-bgOpacity">背景氛围强度</label><div class="agyrd-range-wrap"><input id="agyrd-bgOpacity" class="agyrd-range" type="range" min="0.15" max="1.00" step="0.05"><span id="agyrd-bgOpacity-val" class="agyrd-range-val">85%</span></div></div>' +
              '<div class="agyrd-row"><label for="agyrd-bgBlur">自定义壁纸柔化</label><div class="agyrd-range-wrap"><input id="agyrd-bgBlur" class="agyrd-range" type="range" min="0" max="16" step="1"><span id="agyrd-bgBlur-val" class="agyrd-range-val">2px</span></div></div>' +
              '<div class="agyrd-row"><label for="agyrd-bgParticles">悬浮源石尘埃微光</label><input id="agyrd-bgParticles" type="checkbox"></div>' +
              '<div class="agyrd-row"><label for="agyrd-uiGlass">透明液态玻璃界面</label><input id="agyrd-uiGlass" type="checkbox"></div>' +
              '<div class="agyrd-row"><label for="agyrd-uiDetails">细节装饰（顶线/点阵/选中条）</label><input id="agyrd-uiDetails" type="checkbox"></div>' +
            '</div>' +
            '<div class="agyrd-sec">' +
              '<div class="agyrd-sec-h">WINDOW RESUME</div>' +
              '<div class="agyrd-row"><label for="agyrd-resumeEffect">托盘/切回动效</label><select id="agyrd-resumeEffect">' +
                '<option value="rhine">莱茵终端开屏</option>' +
                '<option value="random">随机轻动效</option>' +
                '<option value="scan">链路扫描</option>' +
                '<option value="iris">六边形光圈</option>' +
                '<option value="glitch">故障闪切</option>' +
                '<option value="off">关闭</option>' +
              '</select></div>' +
              '<div class="agyrd-actions">' +
                '<button type="button" class="agyrd-btn agyrd-btn--primary" data-act="test-resume">预览切回动效</button>' +
                '<button type="button" class="agyrd-btn" data-act="refresh-canvas">随机换一张底图</button>' +
              '</div>' +
            '</div>' +
          '</div>' +

          '<div class="agyrd-pane" data-pane="splash" hidden>' +
            '<div class="agyrd-sec">' +
              '<div class="agyrd-sec-h">STARTUP SPLASH &amp; IDENTITY</div>' +
              '<div class="agyrd-row"><label for="agyrd-splashEnabled">启动时播放开屏动画</label><input id="agyrd-splashEnabled" type="checkbox"></div>' +
              '<div class="agyrd-row"><label for="agyrd-splashStyle">动画风格</label><select id="agyrd-splashStyle"><option value="access">交互访问授权（六幕语音）</option><option value="rhine">莱茵终端开屏（4.5秒）</option></select></div>' +
              '<div class="agyrd-row"><label for="agyrd-splashWhen">播放频率</label><select id="agyrd-splashWhen"><option value="launch">每次冷启动</option><option value="daily">每天首次</option><option value="always">总是播放</option></select></div>' +
              '<div class="agyrd-row"><label for="agyrd-splashTheme">开屏明暗</label><select id="agyrd-splashTheme"><option value="auto">跟随界面</option><option value="light">暖白浅色</option><option value="dark">深色暗幕</option></select></div>' +
              '<div class="agyrd-row"><label for="agyrd-requireInteraction">授权步骤需点击确认</label><input id="agyrd-requireInteraction" type="checkbox"></div>' +
              '<div class="agyrd-row"><label for="agyrd-glass">液态玻璃透底</label><input id="agyrd-glass" type="checkbox"></div>' +
              '<div class="agyrd-row"><label for="agyrd-voice">真声语音播报</label><input id="agyrd-voice" type="checkbox"></div>' +
              '<div class="agyrd-row"><label for="agyrd-finaleVoice">终幕语音</label><select id="agyrd-finaleVoice"><option value="welcome">原声 Welcome to Antigravity</option><option value="silent">静音（仅和声钟）</option><option value="tts">系统语音 Antigravity</option></select></div>' +
              '<div class="agyrd-row"><label for="agyrd-identity">身份名称</label><input id="agyrd-identity" type="text" maxlength="48"></div>' +
              '<div class="agyrd-row"><label for="agyrd-identityId">身份编号</label><input id="agyrd-identityId" type="text" maxlength="16"></div>' +
              '<div class="agyrd-actions">' +
                '<button type="button" class="agyrd-btn agyrd-btn--primary" data-act="replay-access">重播·交互授权</button>' +
                '<button type="button" class="agyrd-btn" data-act="replay-rhine">重播·莱茵终端</button>' +
              '</div>' +
            '</div>' +
          '</div>' +

          '<div class="agyrd-pane" data-pane="live" hidden>' +
            '<div class="agyrd-sec">' +
              '<div class="agyrd-sec-h">TASK TELEMETRY &amp; MINI-GAMES</div>' +
              '<div class="agyrd-note">AI 执行任务时顶部光束亮起，可随时按 <b>Alt+Shift+G</b> 打开迷你游戏摸鱼等结果；关闭游戏窗口时严格 0fps 零耗电。</div>' +
              '<div class="agyrd-row"><label for="agyrd-taskFeedback">任务执行光束与完成提示</label><input id="agyrd-taskFeedback" type="checkbox"></div>' +
              '<div class="agyrd-row"><label for="agyrd-taskSound">任务完成轻提示音</label><input id="agyrd-taskSound" type="checkbox"></div>' +
              '<div class="agyrd-row"><label for="agyrd-clickFx">点击战术准星波纹</label><input id="agyrd-clickFx" type="checkbox"></div>' +
              '<div class="agyrd-row"><label for="agyrd-cursorTrail">鼠标拖尾光轨</label><select id="agyrd-cursorTrail">' +
                '<option value="ribbon">流光丝带</option>' +
                '<option value="stardust">源石星尘</option>' +
                '<option value="off">关闭</option>' +
              '</select></div>' +
              '<div class="agyrd-row"><label for="agyrd-effortSlider">思考强度滑块 (Alt+Shift+E)</label><input id="agyrd-effortSlider" type="checkbox"></div>' +
              '<div class="agyrd-row"><label for="agyrd-miniGameEnabled">显示底部 GAMES 入口</label><input id="agyrd-miniGameEnabled" type="checkbox"></div>' +
              '<div class="agyrd-row"><label for="agyrd-gameSound">小游戏合成音效</label><input id="agyrd-gameSound" type="checkbox"></div>' +
              '<div class="agyrd-row"><label for="agyrd-snakeSkin">贪吃蛇主角外观</label><select id="agyrd-snakeSkin">' +
                '<option value="slug">一排源石虫 (Rhine Slugs)</option>' +
                '<option value="si_dragon">祀最帅气的龙（终末地水墨简笔画）</option>' +
              '</select></div>' +
              '<div class="agyrd-actions">' +
                '<button type="button" class="agyrd-btn agyrd-btn--primary" data-act="open-td">启动·源石防线 (2.5D塔防)</button>' +
                '<button type="button" class="agyrd-btn agyrd-btn--primary" data-act="open-snake">启动·一排源石虫 / 祀最帅气的龙</button>' +
                '<button type="button" class="agyrd-btn" data-act="open-2048">启动·材料 2048</button>' +
                '<button type="button" class="agyrd-btn" data-act="demo-done">测试·任务完成态</button>' +
              '</div>' +
            '</div>' +
          '</div>' +

          '<div class="agyrd-pane" data-pane="compat" hidden>' +
            '<div class="agyrd-sec">' +
              '<div class="agyrd-sec-h">COMPATIBILITY &amp; CONTROLS</div>' +
              '<div class="agyrd-note">开启「纯开屏兼容模式」将完全停用 CSS 换肤与背景图纸，仅保留开机动画、完成提示与小游戏，与任何第三方美化扩展零冲突。</div>' +
              '<div class="agyrd-row"><label for="agyrd-compatMode">纯开屏兼容模式</label><input id="agyrd-compatMode" type="checkbox"></div>' +
              '<div class="agyrd-actions">' +
                '<button type="button" class="agyrd-btn" data-act="toggle-badge">隐藏角落图标</button>' +
                '<button type="button" class="agyrd-btn" data-act="reset-defaults">恢复默认设置</button>' +
              '</div>' +
            '</div>' +
            '<div class="agyrd-sec">' +
              '<div class="agyrd-sec-h">RECOMMENDED COMPANIONS (ZERO CONFLICT)</div>' +
              '<div class="agyrd-plugin-card"><b>Context-Mode 上下文管理</b><span>MCP 上下文压缩与会话检索，与本视觉扩展无宿主冲突。</span><code>github.com/Domush/antigravity-plugin-context-mode</code></div>' +
              '<div class="agyrd-plugin-card"><b>Usage Monitor 配额与 Token 统计</b><span>模型配额 / 用量监控工具，独立工作区或 MCP 挂载，完全兼容。</span><code>github.com/yuhuan-dev/antigravity-usage-monitor</code></div>' +
              '<div class="agyrd-plugin-card"><b>Obsidian Memory 长期记忆</b><span>将对话与项目上下文同步至 Obsidian 笔记库。</span><code>github.com/nailulgh/antigravity-obsidian-memory</code></div>' +
              '<div class="agyrd-plugin-card"><b>AGY Beautify 扩展工具箱</b><span>若同时启用请关闭其中一边主题，或开启上方「纯开屏兼容模式」。</span><code>github.com/hongyanmo/agy-beautify</code></div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="agyrd-foot"><span>Alt+Shift+R/G/E 快捷键</span><span>v1.2.1</span></div>';

      dockEl.querySelector('.agyrd-close').addEventListener('click', function () { setDockOpen(false); });
      dockEl.querySelectorAll('.agyrd-tab').forEach(function (tabBtn) {
        tabBtn.addEventListener('click', function () { switchDockTab(tabBtn.getAttribute('data-tab')); });
      });
      dockEl.querySelectorAll('.agyrd-sw').forEach(function (btn) {
        btn.addEventListener('click', function () { updateConfig({ accent: btn.getAttribute('data-accent') }, true); });
      });

      var bindBool = function (id) {
        var el = dockEl.querySelector('#agyrd-' + id);
        if (el) el.addEventListener('change', function () { var p = {}; p[id] = el.checked; updateConfig(p, true); });
      };
      var bindVal = function (id) {
        var el = dockEl.querySelector('#agyrd-' + id);
        if (el) el.addEventListener('change', function () { var p = {}; p[id] = el.value; updateConfig(p, true); });
      };
      ['uiTheme', 'uiDetails', 'uiGlass', 'bgParticles', 'clickFx', 'effortSlider', 'splashEnabled', 'requireInteraction', 'glass', 'voice', 'taskFeedback', 'taskSound', 'miniGameEnabled', 'gameSound', 'compatMode'].forEach(bindBool);
      ['base', 'chatBackground', 'cursorTrail', 'resumeEffect', 'splashStyle', 'splashWhen', 'splashTheme', 'finaleVoice', 'identity', 'identityId', 'snakeSkin'].forEach(bindVal);

      var bindNumRange = function (id, suffix, scale) {
        var el = dockEl.querySelector('#agyrd-' + id);
        if (!el) return;
        el.addEventListener('input', function () {
          var vEl = dockEl.querySelector('#agyrd-' + id + '-val');
          if (vEl) vEl.textContent = Math.round(Number(el.value) * scale) + suffix;
          var p = {};
          p[id] = Number(el.value);
          updateConfig(p, false);
        });
        el.addEventListener('change', function () {
          var p = {};
          p[id] = Number(el.value);
          updateConfig(p, true);
        });
      };
      bindNumRange('bgOpacity', '%', 100);
      bindNumRange('bgBlur', 'px', 1);

      dockEl.querySelector('[data-act="refresh-pack"]').addEventListener('click', function () {
        if (state.isPreview) {
          fetch('/api/packs').then(function (r) { return r.json(); }).then(receiveAssets).catch(function () {});
        } else {
          try { console.debug('__AGY_RHINE_NEED_ASSETS__pack'); } catch (_) {}
        }
      });
      dockEl.querySelector('[data-act="replay-access"]').addEventListener('click', function () { setDockOpen(false); playSplash('access'); });
      dockEl.querySelector('[data-act="replay-rhine"]').addEventListener('click', function () { setDockOpen(false); playSplash('rhine'); });
      dockEl.querySelector('[data-act="test-resume"]').addEventListener('click', function () { setDockOpen(false); playResumeEffect(state.config.resumeEffect === 'off' ? 'scan' : state.config.resumeEffect); });
      dockEl.querySelector('[data-act="refresh-canvas"]').addEventListener('click', function () {
        state.resolvedBg = '';
        state.resolvedSceneUrl = '';
        if (state.config.chatBackground !== 'random') {
          var cycle = ['lone-trail', 'diagonal', 'grid', 'prism', 'endfield', 'horizon', 'plain'];
          var nextIdx = (cycle.indexOf(state.config.chatBackground) + 1) % cycle.length;
          updateConfig({ chatBackground: cycle[nextIdx] }, true);
        } else {
          renderChatCanvas();
        }
      });
      dockEl.querySelector('[data-act="open-td"]').addEventListener('click', function () { setDockOpen(false); openGames('td'); });
      dockEl.querySelector('[data-act="open-snake"]').addEventListener('click', function () { setDockOpen(false); openGames('snake'); });
      dockEl.querySelector('[data-act="open-2048"]').addEventListener('click', function () { setDockOpen(false); openGames('2048'); });
      dockEl.querySelector('[data-act="demo-done"]').addEventListener('click', function () { onAgentCount(1); setTimeout(function () { onAgentCount(0); }, 180); });
      dockEl.querySelector('[data-act="toggle-badge"]').addEventListener('click', function () {
        updateConfig({ showBadge: !state.config.showBadge }, true);
      });
      dockEl.querySelector('[data-act="reset-defaults"]').addEventListener('click', function () {
        var fresh = D.DEFAULTS ? Object.assign({}, D.DEFAULTS) : {};
        updateConfig(fresh, true);
      });

      doc.body.appendChild(dockEl);
    }

    switchDockTab(state.activeDockTab);
    syncPanelInputs();
  }

  function syncPanelInputs() {
    if (!dockEl) return;
    var c = state.config;
    ['uiTheme', 'uiDetails', 'uiGlass', 'bgParticles', 'clickFx', 'effortSlider', 'splashEnabled', 'requireInteraction', 'glass', 'voice', 'taskFeedback', 'taskSound', 'miniGameEnabled', 'gameSound', 'compatMode'].forEach(function (id) {
      var el = dockEl.querySelector('#agyrd-' + id);
      if (el) el.checked = Boolean(c[id]);
    });
    ['base', 'chatBackground', 'cursorTrail', 'resumeEffect', 'splashStyle', 'splashWhen', 'splashTheme', 'finaleVoice', 'identity', 'identityId', 'snakeSkin'].forEach(function (id) {
      var el = dockEl.querySelector('#agyrd-' + id);
      if (el) el.value = c[id] != null ? String(c[id]) : '';
    });
    var opEl = dockEl.querySelector('#agyrd-bgOpacity');
    if (opEl) opEl.value = String(c.bgOpacity != null ? c.bgOpacity : 0.85);
    var opVal = dockEl.querySelector('#agyrd-bgOpacity-val');
    if (opVal) opVal.textContent = Math.round((c.bgOpacity != null ? c.bgOpacity : 0.85) * 100) + '%';
    var blEl = dockEl.querySelector('#agyrd-bgBlur');
    if (blEl) blEl.value = String(c.bgBlur != null ? c.bgBlur : 2);
    var blVal = dockEl.querySelector('#agyrd-bgBlur-val');
    if (blVal) blVal.textContent = Math.round(c.bgBlur != null ? c.bgBlur : 2) + 'px';

    syncDockPackStatus();
    var toggleBtn = dockEl.querySelector('[data-act="toggle-badge"]');
    if (toggleBtn) toggleBtn.textContent = c.showBadge ? '隐藏角落图标' : '恢复角落图标';
    dockEl.querySelectorAll('.agyrd-sw').forEach(function (btn) {
      btn.setAttribute('data-on', btn.getAttribute('data-accent') === c.accent ? '1' : '0');
    });
  }

  function setDockOpen(open) {
    if (open) ensureDockMounted();
    if (!dockEl) return;
    dockEl.hidden = !open;
    if (badgeEl) badgeEl.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {
      if (effortPopEl && !effortPopEl.hidden) setEffortPopOpen(false);
      syncPanelInputs();
    }
  }

  function toggleDock() {
    if (!badgeEl) mountChrome();
    ensureDockMounted();
    setDockOpen(dockEl ? dockEl.hidden : false);
  }

  window.addEventListener('keydown', function (e) {
    if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && (e.key === 'R' || e.key === 'r')) {
      e.preventDefault();
      toggleDock();
    } else if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && (e.key === 'G' || e.key === 'g')) {
      e.preventDefault();
      toggleGames();
    } else if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && (e.key === 'E' || e.key === 'e')) {
      e.preventDefault();
      toggleEffortPop();
    } else if (e.key === 'Escape') {
      if (effortPopEl && !effortPopEl.hidden) setEffortPopOpen(false);
      else if (dockEl && !dockEl.hidden) setDockOpen(false);
    }
  });

  // Watch Antigravity body class & html style for live Light/Dark switches
  function observeThemeMode() {
    var lastDark = detectDarkMode();
    var check = function () {
      var nowDark = detectDarkMode();
      if (nowDark !== lastDark) {
        lastDark = nowDark;
        applyTheme();
      }
    };
    if (doc.body && typeof MutationObserver === 'function') {
      new MutationObserver(check).observe(doc.body, { attributes: true, attributeFilter: ['class'] });
    }
    try {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', check);
    } catch (_) {}
  }

  window.__AGY_RHINE_API__ = {
    getConfig: function () { return Object.assign({}, state.config); },
    updateConfig: updateConfig,
    playSplash: playSplash,
    playResume: playResumeEffect,
    onTrayRestore: onTrayRestore,
    onOverlaySplashDone: onOverlaySplashDone,
    onOverlaySplashFallback: onOverlaySplashFallback,
    receiveAssets: receiveAssets,
    receiveBundle: receiveBundle,
    onAgentCount: onAgentCount,
    openGames: openGames,
    toggleGames: toggleGames,
    syncGameBtn: syncGameBtn,
    requestInlinePack: requestInlinePack,
    setEffortLevel: setEffortLevel,
    toggleEffortPop: toggleEffortPop,
    togglePanel: toggleDock,
    applyTheme: applyTheme,
  };

  function init() {
    initPointerFx();
    if (state.overlayActive) {
      state.splashActive = true;
      applyTheme();
      syncTitleBarOverlay('hide');
      observeThemeMode();
      clearOverlayWatchdog();
      var dur = Math.min(15000, Math.max(1500, Number(state.config.rhineDuration) || 4500));
      state.overlayWatchdog = setTimeout(onOverlaySplashDone, dur + 11000);
      return;
    }
    var willSplash = Boolean(boot.shouldPlaySplash && state.config.splashEnabled);
    if (willSplash) {
      state.splashActive = true;
      applyTheme();
      observeThemeMode();
      playSplash(state.config.splashStyle);
      if (!state.isPreview) {
        try { console.debug('__AGY_RHINE_PLAYED__'); } catch (_) {}
      }
    } else {
      applyTheme();
      mountChrome();
      observeThemeMode();
      try { console.debug('__AGY_RHINE_READY__'); } catch (_) {}
    }
  }

  if (doc.readyState === 'loading') {
    doc.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
