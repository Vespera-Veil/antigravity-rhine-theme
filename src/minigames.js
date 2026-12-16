/* ============================================================================
 * agy-rhine-theme — Tactical Mini-Game Suite (v1.1.0, Lazy-loaded)
 *   1. Originium Defense 2.5D (源石防线 · 2.5D 立绘/精灵/SP爆发技能塔防)
 *   2. Greedy Originium Slug Parade / Si's Handsome Dragon (一排源石虫 / 祀最帅气的龙)
 *   3. Arknights Material Synthesis 2048 (干员养成材料合成矩阵)
 * Strict 0fps budget when closed, paused, blurred, or hidden.
 * ========================================================================== */
(function () {
  'use strict';

  if (window.__AGY_RHINE_GAMES__) return;

  var doc = document;
  var STORAGE_TD_BEST = 'agy-rhine-td:best-wave';
  var STORAGE_SNAKE_BEST = 'agy-rhine-snake:best';
  var STORAGE_2048_BEST = 'agy-rhine-2048:best';

  var container = null;
  var bannerEl = null;
  var muteBtn = null;
  var isOpen = false;
  var activeTab = 'td';
  var muted = false;
  var taskState = { busy: false, elapsedSec: 0, justFinished: false };
  var gameCtx = { assets: { packBaseUrl: '/assets/packs/', pack: {} }, config: {} };

  /* ── Shared Image Preloader & WebAudio Synth SFX ────────────────────────── */
  var imgCache = Object.create(null);
  var inlineRequested = false;
  function notifyEnginesImageReady() {
    if (tdEngine) {
      tdEngine.refreshRoster?.();
      tdEngine.drawOnce?.();
    }
    if (snakeEngine) snakeEngine.drawOnce?.();
    if (g2048Engine) g2048Engine.render?.();
  }

  function resolvePackImg(category, key) {
    var pack = (gameCtx.assets && gameCtx.assets.pack) || {};
    var bucket = pack[category];
    if (!bucket || !bucket[key]) return null;
    var rel = bucket[key];
    var inlineMap = (gameCtx.assets && gameCtx.assets.packDataUrls) || {};
    var url = inlineMap[rel]
      ? inlineMap[rel]
      : (((gameCtx.assets && gameCtx.assets.packBaseUrl) ? gameCtx.assets.packBaseUrl : '/assets/packs/') + rel.split('/').map(encodeURIComponent).join('/'));
    var cacheKey = rel + '|' + (inlineMap[rel] ? 'data' : 'url');
    if (imgCache[cacheKey]) {
      return imgCache[cacheKey].ok ? imgCache[cacheKey].el : null;
    }
    var im = new Image();
    var rec = { el: im, ok: false };
    imgCache[cacheKey] = rec;
    im.onload = function () {
      rec.ok = true;
      notifyEnginesImageReady();
    };
    im.onerror = function () {
      delete imgCache[cacheKey];
      if (!inlineRequested && !inlineMap[rel]) {
        inlineRequested = true;
        try { window.__AGY_RHINE_API__?.requestInlinePack?.(); } catch (_) {}
      }
    };
    im.src = url;
    return null;
  }

  function warmPackImages() {
    ['op_van', 'op_snp', 'op_cst', 'op_sup', 'class_vanguard', 'class_sniper', 'class_caster', 'class_supporter',
      'enemy_slug', 'enemy_fast', 'enemy_armor', 'enemy_boss'].forEach(function (k) { resolvePackImg('td', k); });
    ['slug-hd', 'acid-slug-hd'].forEach(function (k) { resolvePackImg('sprites', k); });
    ['2', '4', '8', '16', '32', '64', '128', '256', '512', '1024', '2048'].forEach(function (k) { resolvePackImg('items', k); });
    resolvePackImg('factions', 'logo_rhine');
  }

  var audioCtx = null;
  var lastSfxAt = 0;
  function playSfx(kind) {
    if (muted || doc.hidden) return;
    if (gameCtx.config && gameCtx.config.gameSound === false) return;
    var nowMs = Date.now();
    if (kind === 'hit' && nowMs - lastSfxAt < 65) return;
    lastSfxAt = nowMs;

    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(function () {});
      var t = audioCtx.currentTime;
      var osc = audioCtx.createOscillator();
      var g = audioCtx.createGain();
      if (kind === 'place') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(240, t);
        osc.frequency.exponentialRampToValueAtTime(520, t + 0.08);
        g.gain.setValueAtTime(0.05, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
      } else if (kind === 'skill') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(440, t);
        osc.frequency.exponentialRampToValueAtTime(980, t + 0.18);
        g.gain.setValueAtTime(0.045, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      } else if (kind === 'eat' || kind === 'merge') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(kind === 'eat' ? 560 : 480, t);
        osc.frequency.exponentialRampToValueAtTime(kind === 'eat' ? 880 : 720, t + 0.09);
        g.gain.setValueAtTime(0.045, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      } else if (kind === 'over') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(280, t);
        osc.frequency.exponentialRampToValueAtTime(110, t + 0.32);
        g.gain.setValueAtTime(0.055, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
      } else {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(680, t);
        osc.frequency.exponentialRampToValueAtTime(340, t + 0.04);
        g.gain.setValueAtTime(0.02, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      }
      osc.connect(g);
      g.connect(audioCtx.destination);
      osc.start(t);
      osc.stop(t + 0.38);
    } catch (_) {}
  }

  function fmtSec(sec) {
    var m = Math.floor(sec / 60);
    var s = Math.floor(sec % 60);
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  function updateBanner() {
    if (!bannerEl) return;
    if (taskState.busy) {
      bannerEl.setAttribute('data-state', 'busy');
      bannerEl.querySelector('.agyrg-b-tx').textContent = 'AGENT EXECUTING // ' + fmtSec(taskState.elapsedSec);
      bannerEl.querySelector('.agyrg-b-act').textContent = '摸鱼等待中';
    } else if (taskState.justFinished) {
      bannerEl.setAttribute('data-state', 'done');
      bannerEl.querySelector('.agyrg-b-tx').textContent = '✓ AI 任务已完成！';
      bannerEl.querySelector('.agyrg-b-act').textContent = '点击收起返回对话';
    } else {
      bannerEl.setAttribute('data-state', 'idle');
      bannerEl.querySelector('.agyrg-b-tx').textContent = 'TERMINAL IDLE // 自由战术演习';
      bannerEl.querySelector('.agyrg-b-act').textContent = 'Alt+Shift+G';
    }
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * GAME 1: ORIGINIUM DEFENSE 2.5D (Rhine Lab Portraits + HD Slugs + SP Skills)
   * ══════════════════════════════════════════════════════════════════════════ */
  var tdEngine = null;
  function createTdEngine(paneEl) {
    var COLS = 7;
    var ROWS = 5;
    // 0 = High ground (2.5D raised), 1 = Path (melee), 2 = Spawn, 3 = Goal
    var MAP = [
      [0, 1, 1, 1, 0, 0, 0],
      [2, 1, 0, 1, 0, 0, 0],
      [0, 0, 0, 1, 1, 0, 0],
      [0, 0, 0, 0, 1, 1, 3],
      [0, 0, 0, 0, 0, 0, 0],
    ];
    var PATH = [
      [0, 1], [1, 1], [1, 0], [2, 0], [3, 0],
      [3, 1], [3, 2], [4, 2], [4, 3], [5, 3], [6, 3],
    ];

    var UNITS = {
      van: { id: 'van', name: '塞雷娅·先锋', role: '先锋', sub: '地面·阻2回费', cost: 8,  place: 'melee',  range: 1.2, cd: 0.78, dmg: 19, block: 2, color: '#e46f24', dpRate: 4.0, imgKey: 'op_van', clsKey: 'class_vanguard', skillName: '急救脉冲 (+DP/震退)' },
      snp: { id: 'snp', name: '星源·狙击',   role: '狙击', sub: '高台·连射超载', cost: 10, place: 'ranged', range: 2.9, cd: 0.56, dmg: 20, block: 0, color: '#ffe100', imgKey: 'op_snp', clsKey: 'class_sniper', skillName: '天穹连射 (4s速射)' },
      cst: { id: 'cst', name: '伊芙利特·术', role: '术师', sub: '高台·灼地爆破', cost: 14, place: 'ranged', range: 2.3, cd: 1.26, dmg: 35, block: 0, color: '#ff6b35', aoe: 1.0, arts: true, imgKey: 'op_cst', clsKey: 'class_caster', skillName: '炎爆灼烧 (高伤AoE)' },
      sup: { id: 'sup', name: '白面鸮·辅助', role: '辅助', sub: '高台·减速光环', cost: 11, place: 'ranged', range: 2.4, cd: 0.85, dmg: 11, block: 0, color: '#82b841', slow: 0.48, imgKey: 'op_sup', clsKey: 'class_supporter', skillName: '脑啡肽共鸣 (全域减速)' },
    };

    var canvas = paneEl.querySelector('.agyrg-td-canvas');
    var ctx = canvas.getContext('2d');
    var hudDp = paneEl.querySelector('.agyrg-td-dp');
    var hudHp = paneEl.querySelector('.agyrg-td-hp');
    var hudWave = paneEl.querySelector('.agyrg-td-wave');
    var hudBest = paneEl.querySelector('.agyrg-td-best');
    var selBar = paneEl.querySelector('.agyrg-td-selbar');
    var pauseBtn = paneEl.querySelector('[data-td-act="pause"]');
    var speedBtn = paneEl.querySelector('[data-td-act="speed"]');

    var bestWave = 1;
    try { bestWave = Math.max(1, Number(localStorage.getItem(STORAGE_TD_BEST)) || 1); } catch (_) {}

    var state = null;
    var selectedUnitType = 'van';
    var selectedDeployed = null;
    var hoverCell = null;
    var rafId = 0;
    var lastTs = 0;
    var paused = false;
    var speedMul = 1;
    var animTime = 0;

    function refreshRoster() {
      paneEl.querySelectorAll('.agyrg-unit').forEach(function (card) {
        var uid = card.getAttribute('data-unit');
        var spec = UNITS[uid];
        var slot = card.querySelector('.agyrg-unit-ava');
        if (!spec || !slot) return;
        var im = resolvePackImg('td', spec.imgKey);
        if (im && slot.tagName !== 'IMG') {
          var img = doc.createElement('img');
          img.className = 'agyrg-unit-ava';
          img.alt = spec.name;
          img.src = im.src;
          slot.replaceWith(img);
        } else if (im && slot.tagName === 'IMG' && slot.src !== im.src) {
          slot.src = im.src;
        }
      });
    }

    function addPopup(gx, gy, text, color) {
      state.popups.push({ x: gx, y: gy - 0.18, text: text, color: color || '#fff', life: 0.65, max: 0.65 });
    }

    function addSparks(gx, gy, color, count) {
      for (var i = 0; i < count; i++) {
        var a = Math.random() * Math.PI * 2;
        var s = 0.6 + Math.random() * 1.4;
        state.sparks.push({ x: gx, y: gy, vx: Math.cos(a) * s, vy: Math.sin(a) * s, color: color, life: 0.42, max: 0.42 });
      }
    }

    function resetGame() {
      state = {
        dp: 20,
        hp: 10,
        wave: 1,
        waveTimer: 1.0,
        spawnQueue: [],
        spawnCd: 0,
        units: [],
        enemies: [],
        fx: [],
        popups: [],
        sparks: [],
        gameOver: false,
      };
      selectedDeployed = null;
      queueWave(1);
      renderSelBar();
      syncHud();
      refreshRoster();
    }

    function queueWave(w) {
      var count = 5 + Math.min(20, w * 2);
      var q = [];
      for (var i = 0; i < count; i++) {
        var kind = 'slug';
        if (w >= 2 && i % 4 === 2) kind = 'fast';
        if (w >= 3 && i % 5 === 4) kind = 'armor';
        if (w % 4 === 0 && i === count - 1) kind = 'boss';
        q.push(kind);
      }
      state.spawnQueue = q;
      state.spawnCd = 0.6;
      if (w > bestWave) {
        bestWave = w;
        try { localStorage.setItem(STORAGE_TD_BEST, String(bestWave)); } catch (_) {}
      }
    }

    function spawnEnemy(kind) {
      var scale = 1 + (state.wave - 1) * 0.24;
      var spec = kind === 'boss'
        ? { hp: Math.round(330 * scale), spd: 0.44, def: 8, r: 12, color: '#ff3b30', dp: 3, key: 'enemy_boss', hd: 'acid-slug-hd' }
        : kind === 'armor'
          ? { hp: Math.round(150 * scale), spd: 0.48, def: 10, r: 9.5, color: '#d97a26', dp: 2, key: 'enemy_armor', hd: 'slug-hd' }
          : kind === 'fast'
            ? { hp: Math.round(62 * scale), spd: 1.02, def: 0, r: 8, color: '#ffe100', dp: 1, key: 'enemy_fast', hd: 'acid-slug-hd' }
            : { hp: Math.round(82 * scale), spd: 0.66, def: 2, r: 8.5, color: '#e46f24', dp: 1, key: 'enemy_slug', hd: 'slug-hd' };

      state.enemies.push({
        kind: kind,
        hp: spec.hp,
        maxHp: spec.hp,
        spd: spec.spd,
        def: spec.def,
        r: spec.r,
        color: spec.color,
        dp: spec.dp,
        imgKey: spec.key,
        hdKey: spec.hd,
        pathIdx: 0,
        t: 0,
        x: PATH[0][0],
        y: PATH[0][1],
        slowTimer: 0,
        hitFlash: 0,
        blockedBy: null,
        phase: Math.random() * 6,
      });
    }

    function canPlaceAt(gx, gy, unitId) {
      if (gx < 0 || gx >= COLS || gy < 0 || gy >= ROWS) return false;
      var cell = MAP[gy][gx];
      var spec = UNITS[unitId];
      if (!spec) return false;
      if (spec.place === 'melee' && cell !== 1) return false;
      if (spec.place === 'ranged' && cell !== 0) return false;
      return !state.units.some(function (u) { return u.gx === gx && u.gy === gy; });
    }

    function unitAt(gx, gy) {
      return state.units.find(function (u) { return u.gx === gx && u.gy === gy; }) || null;
    }

    function castSkill(u) {
      if (!u || u.sp < 100 || state.gameOver) return false;
      var sp = UNITS[u.id];
      u.sp = 0;
      playSfx('skill');
      state.fx.push({ type: 'ring', x: u.gx, y: u.gy, r: sp.range + 0.4, color: sp.color, life: 0.45, max: 0.45 });

      if (u.id === 'van') {
        var gain = 8 + u.lv * 2;
        state.dp = Math.min(99, state.dp + gain);
        addPopup(u.gx, u.gy, '+' + gain + ' DP', '#ffe100');
        state.enemies.forEach(function (e) {
          if (Math.hypot(e.x - u.gx, e.y - u.gy) <= 1.7) {
            var d = Math.max(20, 48 + u.lv * 16 - e.def);
            e.hp -= d;
            e.hitFlash = 0.16;
            e.t = Math.max(0, e.t - 0.35);
            addPopup(e.x, e.y, '-' + d, '#e46f24');
          }
        });
      } else if (u.id === 'snp') {
        u.buffTimer = 4.5;
        addPopup(u.gx, u.gy, 'OVERDRIVE!', '#ffe100');
      } else if (u.id === 'cst') {
        addPopup(u.gx, u.gy, 'FLAME BLAST!', '#ff6b35');
        state.enemies.forEach(function (e) {
          if (Math.hypot(e.x - u.gx, e.y - u.gy) <= sp.range + 0.5) {
            var d = Math.round(95 + u.lv * 36);
            e.hp -= d;
            e.hitFlash = 0.22;
            addPopup(e.x, e.y, '-' + d, '#ff6b35');
            addSparks(e.x, e.y, '#ff6b35', 6);
          }
        });
      } else if (u.id === 'sup') {
        addPopup(u.gx, u.gy, 'RESONANCE!', '#8ce043');
        state.enemies.forEach(function (e) { e.slowTimer = Math.max(e.slowTimer, 4.5); });
        state.units.forEach(function (other) {
          if (other !== u) other.sp = Math.min(100, other.sp + 28);
        });
      }
      renderSelBar();
      syncHud();
      return true;
    }

    function placeUnit(gx, gy) {
      if (state.gameOver) return;
      var existing = unitAt(gx, gy);
      if (existing) {
        if (existing === selectedDeployed && existing.sp >= 100) {
          castSkill(existing);
          return;
        }
        selectedDeployed = existing;
        renderSelBar();
        return;
      }
      var spec = UNITS[selectedUnitType];
      if (!spec || !canPlaceAt(gx, gy, selectedUnitType) || state.dp < spec.cost) return;
      state.dp -= spec.cost;
      var u = {
        id: spec.id,
        name: spec.name,
        gx: gx,
        gy: gy,
        lv: 1,
        cdTimer: 0.1,
        dpTimer: spec.dpRate || 0,
        sp: 35,
        buffTimer: 0,
        totalSpent: spec.cost,
      };
      state.units.push(u);
      selectedDeployed = u;
      playSfx('place');
      state.fx.push({ type: 'ring', x: gx, y: gy, r: 0.72, color: '#ffffff', life: 0.28, max: 0.28 });
      addSparks(gx, gy, spec.color, 6);
      renderSelBar();
      syncHud();
    }

    function renderSelBar() {
      if (!selBar) return;
      if (!selectedDeployed) {
        var spec = UNITS[selectedUnitType];
        selBar.innerHTML = '<span>部署: <b>' + spec.name + '</b> (' + (spec.place === 'melee' ? '仅地面路线' : '仅2.5D高台') + ')</span><span style="opacity:.62">点击地图部署 · 满SP放技</span>';
        return;
      }
      var u = selectedDeployed;
      var upgCost = 10 + u.lv * 6;
      var refund = Math.floor(u.totalSpent * 0.55);
      var skillReady = u.sp >= 100;
      selBar.innerHTML =
        '<span><b>' + u.name + ' Lv.' + u.lv + '</b> <span style="opacity:.7">SP ' + Math.floor(u.sp) + '%</span></span>' +
        '<span style="display:flex;gap:5px;">' +
          (skillReady ? '<button type="button" class="agyrg-mini-btn agyrg-mini-btn--skill" data-td-u="skill">⚡ 释放技能</button>' : '') +
          (u.lv < 3 ? '<button type="button" class="agyrg-mini-btn" data-td-u="upg">强化(' + upgCost + ')</button>' : '<span style="opacity:.55;padding:3px 5px;">MAX</span>') +
          '<button type="button" class="agyrg-mini-btn" data-td-u="ret">撤离(+' + refund + ')</button>' +
        '</span>';
      var skBtn = selBar.querySelector('[data-td-u="skill"]');
      if (skBtn) skBtn.onclick = function () { castSkill(u); };
      var upgBtn = selBar.querySelector('[data-td-u="upg"]');
      if (upgBtn) {
        upgBtn.onclick = function () {
          if (u.lv >= 3 || state.dp < upgCost) return;
          state.dp -= upgCost;
          u.lv += 1;
          u.sp = Math.min(100, u.sp + 25);
          u.totalSpent += upgCost;
          playSfx('place');
          renderSelBar();
          syncHud();
        };
      }
      var retBtn = selBar.querySelector('[data-td-u="ret"]');
      if (retBtn) {
        retBtn.onclick = function () {
          state.dp = Math.min(99, state.dp + refund);
          state.units = state.units.filter(function (x) { return x !== u; });
          selectedDeployed = null;
          renderSelBar();
          syncHud();
        };
      }
    }

    function syncHud() {
      if (!state) return;
      hudDp.textContent = String(Math.floor(state.dp));
      hudHp.textContent = String(state.hp);
      hudWave.textContent = String(state.wave);
      hudBest.textContent = String(bestWave);
    }

    function step(dt) {
      if (!state || state.gameOver || paused) return;
      dt = Math.min(0.05, dt) * speedMul;
      animTime += dt;

      state.dp = Math.min(99, state.dp + dt * 1.2);

      if (state.spawnQueue.length > 0) {
        state.spawnCd -= dt;
        if (state.spawnCd <= 0) {
          spawnEnemy(state.spawnQueue.shift());
          state.spawnCd = Math.max(0.55, 1.32 - state.wave * 0.05);
        }
      } else if (state.enemies.length === 0) {
        state.waveTimer -= dt;
        if (state.waveTimer <= 0) {
          state.wave += 1;
          state.waveTimer = 1.9;
          queueWave(state.wave);
          addPopup(3, 1.2, 'WAVE ' + state.wave, '#ffe100');
        }
      }

      var blockCount = new Map();
      state.units.forEach(function (u) { blockCount.set(u, 0); });

      for (var ei = state.enemies.length - 1; ei >= 0; ei--) {
        var e = state.enemies[ei];
        if (e.slowTimer > 0) e.slowTimer -= dt;
        if (e.hitFlash > 0) e.hitFlash -= dt;

        var blocker = null;
        for (var ui = 0; ui < state.units.length; ui++) {
          var u = state.units[ui];
          var sp = UNITS[u.id];
          if (sp.block > 0 && blockCount.get(u) < sp.block && Math.hypot(e.x - u.gx, e.y - u.gy) < 0.44) {
            blocker = u;
            blockCount.set(u, blockCount.get(u) + 1);
            break;
          }
        }
        e.blockedBy = blocker;

        if (!blocker) {
          var spd = e.spd * (e.slowTimer > 0 ? 0.5 : 1);
          e.t += spd * dt;
          while (e.t >= 1 && e.pathIdx < PATH.length - 1) {
            e.t -= 1;
            e.pathIdx += 1;
          }
          if (e.pathIdx >= PATH.length - 1) {
            state.hp = Math.max(0, state.hp - 1);
            state.enemies.splice(ei, 1);
            playSfx('over');
            if (state.hp <= 0) state.gameOver = true;
            continue;
          }
          var p0 = PATH[e.pathIdx];
          var p1 = PATH[e.pathIdx + 1];
          e.x = p0[0] + (p1[0] - p0[0]) * e.t;
          e.y = p0[1] + (p1[1] - p0[1]) * e.t;
        }
      }

      var selNeedsSpRefresh = false;
      state.units.forEach(function (u) {
        var sp = UNITS[u.id];
        var oldSpReady = u.sp >= 100;
        if (u.buffTimer > 0) u.buffTimer -= dt;
        u.sp = Math.min(100, u.sp + dt * 7.5);
        if (!oldSpReady && u.sp >= 100 && u === selectedDeployed) selNeedsSpRefresh = true;

        if (sp.dpRate) {
          u.dpTimer -= dt;
          if (u.dpTimer <= 0) {
            u.dpTimer = sp.dpRate;
            state.dp = Math.min(99, state.dp + 2);
            addPopup(u.gx, u.gy, '+2', '#ffe100');
          }
        }

        u.cdTimer -= dt;
        if (u.cdTimer > 0) return;

        var range = sp.range + (u.lv - 1) * 0.25;
        var dmgMul = 1 + (u.lv - 1) * 0.4;
        var target = null;
        var bestProg = -1;
        state.enemies.forEach(function (e) {
          if (Math.hypot(e.x - u.gx, e.y - u.gy) <= range) {
            var prog = e.pathIdx + e.t;
            if (prog > bestProg) { bestProg = prog; target = e; }
          }
        });

        if (target) {
          var cdScale = u.buffTimer > 0 ? 0.36 : 1;
          u.cdTimer = Math.max(0.16, sp.cd * cdScale * (u.lv >= 3 ? 0.88 : 1));
          u.sp = Math.min(100, u.sp + 6);
          if (!oldSpReady && u.sp >= 100 && u === selectedDeployed) selNeedsSpRefresh = true;

          var rawDmg = sp.dmg * dmgMul * (u.buffTimer > 0 ? 1.25 : 1);
          playSfx('hit');
          if (sp.aoe) {
            state.fx.push({ type: 'ring', x: target.x, y: target.y, r: sp.aoe, color: sp.color, life: 0.26, max: 0.26 });
            state.fx.push({ type: 'beam', x1: u.gx, y1: u.gy, x2: target.x, y2: target.y, color: sp.color, life: 0.16, max: 0.16 });
            state.enemies.forEach(function (e) {
              if (Math.hypot(e.x - target.x, e.y - target.y) <= sp.aoe) {
                var deal = Math.max(6, Math.round(rawDmg));
                e.hp -= deal;
                e.hitFlash = 0.12;
                addPopup(e.x, e.y, '-' + deal, sp.color);
              }
            });
          } else {
            var deal1 = sp.arts ? Math.max(5, Math.round(rawDmg)) : Math.max(4, Math.round(rawDmg - target.def));
            target.hp -= deal1;
            target.hitFlash = 0.11;
            if (sp.slow) target.slowTimer = Math.max(target.slowTimer, 1.5);
            addPopup(target.x, target.y, '-' + deal1, sp.color);
            state.fx.push({ type: 'beam', x1: u.gx, y1: u.gy, x2: target.x, y2: target.y, color: sp.color, life: 0.14, max: 0.14 });
          }
        }
      });

      for (var k = state.enemies.length - 1; k >= 0; k--) {
        var en = state.enemies[k];
        if (en.hp <= 0) {
          state.dp = Math.min(99, state.dp + en.dp);
          addSparks(en.x, en.y, en.color, 9);
          state.fx.push({ type: 'ring', x: en.x, y: en.y, r: 0.45, color: en.color, life: 0.22, max: 0.22 });
          state.enemies.splice(k, 1);
        }
      }

      for (var fi = state.fx.length - 1; fi >= 0; fi--) {
        state.fx[fi].life -= dt;
        if (state.fx[fi].life <= 0) state.fx.splice(fi, 1);
      }
      for (var pi = state.popups.length - 1; pi >= 0; pi--) {
        var pop = state.popups[pi];
        pop.y -= dt * 0.75;
        pop.life -= dt;
        if (pop.life <= 0) state.popups.splice(pi, 1);
      }
      for (var si = state.sparks.length - 1; si >= 0; si--) {
        var sk = state.sparks[si];
        sk.x += sk.vx * dt;
        sk.y += sk.vy * dt;
        sk.life -= dt;
        if (sk.life <= 0) state.sparks.splice(si, 1);
      }

      if (selNeedsSpRefresh) renderSelBar();
      syncHud();
    }

    function draw() {
      if (!state) return;
      var W = canvas.width;
      var H = canvas.height;
      var ox = 27;
      var oy = 17;
      var cw = 58;
      var ch = 48;

      ctx.clearRect(0, 0, W, H);
      // Tactical board backdrop
      var grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#181816');
      grad.addColorStop(1, '#10100f');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      // Floor grid & coordinate ticks
      ctx.strokeStyle = 'rgba(255,255,255,0.035)';
      ctx.lineWidth = 1;
      for (var xk = 0; xk <= COLS; xk++) {
        ctx.beginPath(); ctx.moveTo(ox + xk * cw, oy); ctx.lineTo(ox + xk * cw, oy + ROWS * ch); ctx.stroke();
      }

      // Draw rows back-to-front for proper 2.5D overlap
      for (var r = 0; r < ROWS; r++) {
        for (var c = 0; c < COLS; c++) {
          var v = MAP[r][c];
          var x = ox + c * cw;
          var y = oy + r * ch;

          if (v === 0) {
            // 2.5D raised high ground with cast shadow + front lip + bevel top
            ctx.fillStyle = 'rgba(0,0,0,0.45)';
            ctx.fillRect(x + 4, y + 6, cw - 6, ch - 6);
            ctx.fillStyle = '#201f1c';
            ctx.fillRect(x + 3, y + ch - 8, cw - 6, 7);
            ctx.fillStyle = '#2f2d28';
            ctx.fillRect(x + 3, y + 1, cw - 6, ch - 9);
            ctx.strokeStyle = 'rgba(255,255,255,0.12)';
            ctx.strokeRect(x + 3.5, y + 1.5, cw - 7, ch - 10);
            ctx.fillStyle = 'rgba(255,225,0,0.12)';
            ctx.fillRect(x + 6, y + 4, 8, 2);
          } else {
            // Enemy lane / Spawn / Goal floor
            ctx.fillStyle = v === 2 ? 'rgba(255,59,48,0.18)' : v === 3 ? 'rgba(47,107,216,0.22)' : '#151513';
            ctx.fillRect(x + 2, y + 2, cw - 4, ch - 4);
            ctx.strokeStyle = v === 2 ? 'rgba(255,59,48,0.55)' : v === 3 ? 'rgba(84,160,255,0.65)' : 'rgba(228,111,36,0.28)';
            ctx.strokeRect(x + 2.5, y + 2.5, cw - 5, ch - 5);

            if (v === 1) {
              ctx.fillStyle = 'rgba(228,111,36,0.14)';
              ctx.fillRect(x + 10, y + ch / 2 - 1, cw - 20, 2);
            }
          }

          if (hoverCell && hoverCell.gx === c && hoverCell.gy === r && !state.gameOver) {
            var ok = unitAt(c, r) || canPlaceAt(c, r, selectedUnitType);
            ctx.fillStyle = ok ? 'rgba(228,111,36,0.22)' : 'rgba(255,59,48,0.24)';
            ctx.fillRect(x + 3, y + 2, cw - 6, ch - 6);
          }
        }
      }

      // Direction chevrons on path
      ctx.fillStyle = 'rgba(228,111,36,0.34)';
      for (var pi = 0; pi < PATH.length - 1; pi++) {
        var a = PATH[pi];
        var b = PATH[pi + 1];
        var mx = ox + ((a[0] + b[0]) * 0.5 + 0.5) * cw;
        var my = oy + ((a[1] + b[1]) * 0.5 + 0.5) * ch;
        ctx.beginPath();
        ctx.arc(mx, my, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Animated Red Portal & Blue Shield Base
      var sx = ox + 0.5 * cw;
      var sy = oy + 1.5 * ch;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(animTime * 1.4);
      ctx.strokeStyle = '#ff4757';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 4]);
      ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
      ctx.fillStyle = '#ff6b81';
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('SPAWN', sx, sy + 3);

      var gxPos = ox + 6.5 * cw;
      var gyPos = oy + 3.5 * ch;
      ctx.save();
      ctx.translate(gxPos, gyPos);
      ctx.rotate(-animTime * 1.1);
      ctx.strokeStyle = '#54a0ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.rect(-12, -12, 24, 24);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = '#70a1ff';
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('BASE', gxPos, gyPos + 3);

      // Selected range ring
      if (selectedDeployed) {
        var rSpec = UNITS[selectedDeployed.id];
        ctx.strokeStyle = 'rgba(255,225,0,0.34)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(ox + (selectedDeployed.gx + 0.5) * cw, oy + (selectedDeployed.gy + 0.5) * ch,
          (rSpec.range + (selectedDeployed.lv - 1) * 0.25) * ((cw + ch) * 0.5), 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Beams
      state.fx.forEach(function (f) {
        if (f.type === 'beam') {
          ctx.save();
          ctx.globalAlpha = f.life / f.max;
          ctx.strokeStyle = f.color;
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(ox + (f.x1 + 0.5) * cw, oy + (f.y1 + 0.45) * ch);
          ctx.lineTo(ox + (f.x2 + 0.5) * cw, oy + (f.y2 + 0.5) * ch);
          ctx.stroke();
          ctx.restore();
        }
      });

      // Units (2.5D elevated on high ground, portrait frame + SP gauge)
      state.units.forEach(function (u) {
        var sp = UNITS[u.id];
        var isHigh = MAP[u.gy][u.gx] === 0;
        var ux = ox + (u.gx + 0.5) * cw;
        var uy = oy + (u.gy + 0.5) * ch + (isHigh ? -4 : 0);
        var box = 34;

        // Selection or SP Ready aura
        if (u.sp >= 100) {
          ctx.save();
          ctx.strokeStyle = '#ffe100';
          ctx.lineWidth = 1.6;
          ctx.globalAlpha = 0.55 + 0.45 * Math.sin(animTime * 6);
          ctx.strokeRect(ux - box / 2 - 3, uy - box / 2 - 3, box + 6, box + 6);
          ctx.restore();
        } else if (u === selectedDeployed) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.4;
          ctx.strokeRect(ux - box / 2 - 2, uy - box / 2 - 2, box + 4, box + 4);
        }

        // Portrait frame
        ctx.fillStyle = '#141413';
        ctx.fillRect(ux - box / 2, uy - box / 2, box, box);
        var opImg = resolvePackImg('td', sp.imgKey);
        if (opImg) {
          ctx.drawImage(opImg, ux - box / 2 + 1, uy - box / 2 + 1, box - 2, box - 2);
        } else {
          ctx.fillStyle = sp.color;
          ctx.fillRect(ux - box / 2 + 2, uy - box / 2 + 2, box - 4, box - 4);
          ctx.fillStyle = '#141414';
          ctx.font = 'bold 11px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(u.id.toUpperCase(), ux, uy + 4);
        }
        ctx.strokeStyle = u.buffTimer > 0 ? '#ffe100' : sp.color;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(ux - box / 2, uy - box / 2, box, box);

        // SP charge bar below portrait
        ctx.fillStyle = 'rgba(0,0,0,0.75)';
        ctx.fillRect(ux - box / 2, uy + box / 2 - 4, box, 4);
        ctx.fillStyle = u.sp >= 100 ? '#ffe100' : sp.color;
        ctx.fillRect(ux - box / 2, uy + box / 2 - 4, box * Math.min(1, u.sp / 100), 4);

        // Level pips
        ctx.fillStyle = '#fff';
        for (var l = 0; l < u.lv; l++) {
          ctx.fillRect(ux - box / 2 + 2 + l * 6, uy - box / 2 - 5, 4, 3);
        }
      });

      // Enemies (HD slug sprites + bobbing crawl + hit flash + HP bar)
      state.enemies.forEach(function (e) {
        var ex = ox + (e.x + 0.5) * cw;
        var ey = oy + (e.y + 0.5) * ch + Math.sin(animTime * 9 + e.phase) * 1.4;
        var size = e.r * 2.5;

        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath();
        ctx.ellipse(ex, ey + e.r * 0.72, e.r * 1.05, e.r * 0.4, 0, 0, Math.PI * 2);
        ctx.fill();

        var sprite = resolvePackImg('sprites', e.hdKey) || resolvePackImg('td', e.imgKey);
        ctx.save();
        if (e.hitFlash > 0) ctx.filter = 'brightness(1.85)';
        else if (e.slowTimer > 0) ctx.filter = 'hue-rotate(150deg) saturate(1.4)';
        if (sprite) {
          ctx.drawImage(sprite, ex - size * 0.55, ey - size * 0.58, size * 1.1, size * 1.1);
        } else {
          ctx.fillStyle = e.hitFlash > 0 ? '#ffffff' : e.slowTimer > 0 ? '#6fc3ff' : e.color;
          ctx.beginPath(); ctx.arc(ex, ey, e.r, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();

        var ratio = Math.max(0, e.hp / e.maxHp);
        ctx.fillStyle = 'rgba(0,0,0,0.8)';
        ctx.fillRect(ex - 11, ey - e.r - 7, 22, 3.5);
        ctx.fillStyle = e.kind === 'boss' ? '#ff3b30' : '#f0893e';
        ctx.fillRect(ex - 11, ey - e.r - 7, 22 * ratio, 3.5);
      });

      // Rings, Sparks & Floating Popups
      state.fx.forEach(function (f) {
        if (f.type === 'ring') {
          ctx.save();
          var p = 1 - f.life / f.max;
          ctx.globalAlpha = (f.life / f.max) * 0.8;
          ctx.strokeStyle = f.color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(ox + (f.x + 0.5) * cw, oy + (f.y + 0.5) * ch, f.r * cw * (0.28 + 0.72 * p), 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      });
      state.sparks.forEach(function (sk) {
        ctx.save();
        ctx.globalAlpha = sk.life / sk.max;
        ctx.fillStyle = sk.color;
        ctx.fillRect(ox + (sk.x + 0.5) * cw - 1.5, oy + (sk.y + 0.5) * ch - 1.5, 3, 3);
        ctx.restore();
      });
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      state.popups.forEach(function (pop) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, pop.life / pop.max);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, ox + (pop.x + 0.5) * cw, oy + (pop.y + 0.3) * ch);
        ctx.restore();
      });

      if (state.gameOver) {
        ctx.fillStyle = 'rgba(10,10,10,0.78)';
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#ffe100';
        ctx.font = 'bold 18px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('DEFENSE BREACHED // WAVE ' + state.wave, W / 2, H / 2 - 8);
        ctx.fillStyle = '#ccc';
        ctx.font = '12px sans-serif';
        ctx.fillText('点击上方「重开」再来一局', W / 2, H / 2 + 18);
      }
    }

    function loop(ts) {
      if (!isOpen || activeTab !== 'td' || doc.hidden) { rafId = 0; return; }
      var dt = lastTs ? (ts - lastTs) / 1000 : 0.016;
      lastTs = ts;
      step(dt);
      draw();
      rafId = requestAnimationFrame(loop);
    }

    function start() {
      if (rafId) return;
      lastTs = 0;
      rafId = requestAnimationFrame(loop);
    }
    function stop() {
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    }

    canvas.addEventListener('mousemove', function (e) {
      var rect = canvas.getBoundingClientRect();
      var sx = (e.clientX - rect.left) * (canvas.width / rect.width);
      var sy = (e.clientY - rect.top) * (canvas.height / rect.height);
      var gx = Math.floor((sx - 27) / 58);
      var gy = Math.floor((sy - 17) / 48);
      hoverCell = (gx >= 0 && gx < COLS && gy >= 0 && gy < ROWS) ? { gx: gx, gy: gy } : null;
    });
    canvas.addEventListener('mouseleave', function () { hoverCell = null; });
    canvas.addEventListener('click', function (e) {
      var rect = canvas.getBoundingClientRect();
      var sx = (e.clientX - rect.left) * (canvas.width / rect.width);
      var sy = (e.clientY - rect.top) * (canvas.height / rect.height);
      var gx = Math.floor((sx - 27) / 58);
      var gy = Math.floor((sy - 17) / 48);
      placeUnit(gx, gy);
    });

    paneEl.querySelectorAll('.agyrg-unit').forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectedUnitType = btn.getAttribute('data-unit');
        selectedDeployed = null;
        paneEl.querySelectorAll('.agyrg-unit').forEach(function (b) { b.setAttribute('data-sel', b === btn ? '1' : '0'); });
        renderSelBar();
      });
    });

    pauseBtn.addEventListener('click', function () {
      paused = !paused;
      pauseBtn.setAttribute('data-on', paused ? '1' : '0');
      pauseBtn.textContent = paused ? '继续' : '暂停';
    });
    speedBtn.addEventListener('click', function () {
      speedMul = speedMul === 1 ? 2 : 1;
      speedBtn.setAttribute('data-on', speedMul === 2 ? '1' : '0');
      speedBtn.textContent = speedMul + 'x';
    });
    paneEl.querySelector('[data-td-act="reset"]').addEventListener('click', function () {
      paused = false;
      pauseBtn.setAttribute('data-on', '0');
      pauseBtn.textContent = '暂停';
      resetGame();
    });

    resetGame();
    return { start: start, stop: stop, refreshRoster: refreshRoster, drawOnce: draw };
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * GAME 2: ORIGINIUM SLUG PARADE / SI'S HANDSOME DRAGON (一排源石虫 / 祀最帅气的龙)
   * ══════════════════════════════════════════════════════════════════════════ */
  var snakeEngine = null;
  function createSnakeEngine(paneEl) {
    var COLS = 18;
    var ROWS = 12;
    var CELL = 24;
    var OX = 14;
    var OY = 10;

    var canvas = paneEl.querySelector('.agyrg-snake-canvas');
    var ctx = canvas.getContext('2d');
    var scoreEl = paneEl.querySelector('.agyrg-snake-score');
    var bestEl = paneEl.querySelector('.agyrg-snake-best');
    var lenEl = paneEl.querySelector('.agyrg-snake-len');
    var skinBtn = paneEl.querySelector('[data-snk="skin"]');
    var speedBtn = paneEl.querySelector('[data-snk="speed"]');
    var wallBtn = paneEl.querySelector('[data-snk="wall"]');
    var pauseBtn = paneEl.querySelector('[data-snk="pause"]');

    var bestScore = 0;
    try { bestScore = Math.max(0, Number(localStorage.getItem(STORAGE_SNAKE_BEST)) || 0); } catch (_) {}

    var SPEEDS = [
      { label: '慢速', ms: 175 },
      { label: '标准', ms: 128 },
      { label: '高速', ms: 84 },
    ];
    var speedIdx = 1;
    var wrapWalls = true;
    var skin = (gameCtx.config && gameCtx.config.snakeSkin === 'si_dragon') ? 'si_dragon' : 'slug';
    var paused = false;

    var state = null;
    var rafId = 0;
    var lastTs = 0;
    var animTime = 0;

    function syncButtons() {
      if (skinBtn) {
        skinBtn.textContent = skin === 'si_dragon' ? '皮肤: 祀最帅气的龙' : '皮肤: 一排源石虫';
        skinBtn.setAttribute('data-on', skin === 'si_dragon' ? '1' : '0');
      }
      if (speedBtn) speedBtn.textContent = SPEEDS[speedIdx].label;
      if (wallBtn) {
        wallBtn.textContent = wrapWalls ? '穿墙' : '撞墙';
        wallBtn.setAttribute('data-on', wrapWalls ? '1' : '0');
      }
      if (pauseBtn) {
        pauseBtn.setAttribute('data-on', paused ? '1' : '0');
        pauseBtn.textContent = paused ? '继续' : '暂停';
      }
    }

    function syncHud() {
      if (!state) return;
      scoreEl.textContent = String(state.score);
      bestEl.textContent = String(bestScore);
      lenEl.textContent = String(state.body.length);
    }

    function randomFreeCell() {
      var used = new Set();
      state.body.forEach(function (seg) { used.add(seg.x + ',' + seg.y); });
      if (state.food) used.add(state.food.x + ',' + state.food.y);
      if (state.bonus) used.add(state.bonus.x + ',' + state.bonus.y);
      var pool = [];
      for (var y = 0; y < ROWS; y++) {
        for (var x = 0; x < COLS; x++) {
          if (!used.has(x + ',' + y)) pool.push({ x: x, y: y });
        }
      }
      return pool.length ? pool[Math.floor(Math.random() * pool.length)] : { x: 0, y: 0 };
    }

    function resetGame() {
      var startBody = [{ x: 7, y: 6 }, { x: 6, y: 6 }, { x: 5, y: 6 }, { x: 4, y: 6 }];
      state = {
        body: startBody,
        prevBody: startBody.map(function (p) { return { x: p.x, y: p.y }; }),
        dir: { x: 1, y: 0 },
        queue: [],
        food: null,
        bonus: null,
        bonusTimer: 0,
        eatenCount: 0,
        score: 0,
        stepAcc: 0,
        particles: [],
        gameOver: false,
      };
      state.food = randomFreeCell();
      paused = false;
      syncButtons();
      syncHud();
      draw();
    }

    function pushParticles(cx, cy, color, count) {
      for (var i = 0; i < count; i++) {
        var a = Math.random() * Math.PI * 2;
        var s = 26 + Math.random() * 58;
        state.particles.push({ x: cx, y: cy, vx: Math.cos(a) * s, vy: Math.sin(a) * s, color: color, life: 0.45, max: 0.45 });
      }
    }

    function queueDir(dx, dy) {
      if (!state || state.gameOver) return;
      var last = state.queue.length ? state.queue[state.queue.length - 1] : state.dir;
      if (last.x === dx && last.y === dy) return;
      if (last.x === -dx && last.y === -dy) return; // no 180 instant reverse
      if (state.queue.length < 2) state.queue.push({ x: dx, y: dy });
    }

    function tickStep() {
      if (state.gameOver) return;
      if (state.queue.length) state.dir = state.queue.shift();

      state.prevBody = state.body.map(function (p) { return { x: p.x, y: p.y }; });
      var head = state.body[0];
      var nx = head.x + state.dir.x;
      var ny = head.y + state.dir.y;

      if (wrapWalls) {
        nx = (nx + COLS) % COLS;
        ny = (ny + ROWS) % ROWS;
      } else if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) {
        state.gameOver = true;
        playSfx('over');
        return;
      }

      var ateFood = state.food && nx === state.food.x && ny === state.food.y;
      var ateBonus = state.bonus && nx === state.bonus.x && ny === state.bonus.y;

      // Ignore last segment if not growing
      var checkLen = (ateFood || ateBonus) ? state.body.length : state.body.length - 1;
      for (var i = 0; i < checkLen; i++) {
        if (state.body[i].x === nx && state.body[i].y === ny) {
          state.gameOver = true;
          playSfx('over');
          return;
        }
      }

      state.body.unshift({ x: nx, y: ny });
      if (!ateFood && !ateBonus) {
        state.body.pop();
      } else {
        state.prevBody.unshift({ x: state.prevBody[0].x, y: state.prevBody[0].y });
        var pts = ateBonus ? 3 : 1;
        state.score += pts;
        if (state.score > bestScore) {
          bestScore = state.score;
          try { localStorage.setItem(STORAGE_SNAKE_BEST, String(bestScore)); } catch (_) {}
        }
        playSfx('eat');
        var px = OX + (nx + 0.5) * CELL;
        var py = OY + (ny + 0.5) * CELL;
        pushParticles(px, py, skin === 'si_dragon' ? '#f5c400' : '#ffe100', ateBonus ? 14 : 8);

        if (ateFood) {
          state.eatenCount++;
          state.food = randomFreeCell();
          if (state.eatenCount % 5 === 0 && !state.bonus) {
            state.bonus = randomFreeCell();
            state.bonusTimer = 8.0;
          }
        }
        if (ateBonus) {
          state.bonus = null;
          state.bonusTimer = 0;
        }
        syncHud();
      }
    }

    function lerpCell(prev, curr, t, maxDim) {
      var d = curr - prev;
      if (Math.abs(d) > 1.5) return curr; // wrap edge jump
      return prev + d * t;
    }

    /* ── Helper: Draw Si's Ink-Wash Dragon Head & Paddling Legs (祀画的龙) ── */
    function drawSiBackdrop() {
      var W = canvas.width;
      var H = canvas.height;
      // Aged warm rice-paper scroll base
      var paper = ctx.createLinearGradient(0, 0, W, H);
      paper.addColorStop(0, '#ebe1cc');
      paper.addColorStop(0.5, '#e4d8be');
      paper.addColorStop(1, '#d8c9a8');
      ctx.fillStyle = paper;
      ctx.fillRect(0, 0, W, H);

      // Ink-wash clouds at top (from 祀画的龙.png)
      ctx.save();
      ctx.fillStyle = 'rgba(42, 38, 32, 0.14)';
      [72, 132, 200, 310, 385].forEach(function (cx, idx) {
        ctx.beginPath();
        ctx.ellipse(cx, 22 + (idx % 2) * 8, 48 + idx * 6, 18, 0, 0, Math.PI * 2);
        ctx.fill();
      });
      // Faint calligraphic paper grid
      ctx.strokeStyle = 'rgba(70, 56, 36, 0.055)';
      ctx.lineWidth = 1;
      for (var gx = 0; gx <= COLS; gx++) {
        ctx.beginPath(); ctx.moveTo(OX + gx * CELL, OY); ctx.lineTo(OX + gx * CELL, OY + ROWS * CELL); ctx.stroke();
      }
      for (var gy = 0; gy <= ROWS; gy++) {
        ctx.beginPath(); ctx.moveTo(OX, OY + gy * CELL); ctx.lineTo(OX + COLS * CELL, OY + gy * CELL); ctx.stroke();
      }
      ctx.restore();

      // Top & bottom scroll wooden rollers
      ctx.fillStyle = '#4e3928';
      ctx.fillRect(4, 2, W - 8, 5);
      ctx.fillRect(4, H - 7, W - 8, 5);

      // Vermilion seal stamp "祀" in top-left corner
      ctx.save();
      ctx.fillStyle = '#b9342a';
      ctx.globalAlpha = 0.86;
      ctx.fillRect(OX + 6, OY + 6, 20, 20);
      ctx.strokeStyle = '#efe5cf';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(OX + 7.5, OY + 7.5, 17, 17);
      ctx.fillStyle = '#efe5cf';
      ctx.font = 'bold 12px serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('祀', OX + 16, OY + 16.5);
      ctx.restore();
    }

    function drawPaperLantern(cx, cy, t) {
      var bob = Math.sin(t * 4) * 1.6;
      ctx.save();
      ctx.translate(cx, cy + bob);
      // Warm glow halo
      var glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 15);
      glow.addColorStop(0, 'rgba(246, 211, 101, 0.72)');
      glow.addColorStop(1, 'rgba(246, 211, 101, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.fill();

      // Lantern body
      ctx.strokeStyle = '#241e18';
      ctx.lineWidth = 1.4;
      ctx.fillStyle = '#f2da7d';
      ctx.beginPath();
      ctx.ellipse(0, 0, 6.5, 8.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Top & bottom caps + stick string
      ctx.fillStyle = '#2b241c';
      ctx.fillRect(-3.5, -9, 7, 2);
      ctx.fillRect(-3, 7.2, 6, 2);
      ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(0, -9); ctx.stroke();
      ctx.restore();
    }

    function drawInkUmbrella(cx, cy, t) {
      var sway = Math.sin(t * 5) * 0.14;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(sway);
      // Pale ink-green umbrella canopy (matching right scroll in 祀画的龙.png)
      ctx.fillStyle = '#99a88c';
      ctx.strokeStyle = '#1f1d1a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-11, 1);
      ctx.quadraticCurveTo(0, -12, 11, 1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Handle
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(0, 10);
      ctx.stroke();
      ctx.restore();
    }

    function drawSiDragonHead(hx, hy, ang, targetX, targetY) {
      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(ang);

      // Forked ink antlers & messy tuft behind head
      ctx.strokeStyle = '#1b1916';
      ctx.lineCap = 'round';
      ctx.lineWidth = 2.2;
      [-1, 1].forEach(function (side) {
        ctx.beginPath();
        ctx.moveTo(-4, side * 5);
        ctx.quadraticCurveTo(-9, side * 12, -13, side * 14);
        ctx.moveTo(-9, side * 10);
        ctx.lineTo(-5, side * 15);
        ctx.stroke();
      });

      // Whiskers sticking forward/sideways
      ctx.lineWidth = 1.4;
      [-1, 1].forEach(function (side) {
        ctx.beginPath();
        ctx.moveTo(6, side * 5);
        ctx.quadraticCurveTo(13, side * 10, 11, side * 16);
        ctx.stroke();
      });

      // Snout / goofy ink head outline
      ctx.fillStyle = '#e7ddc6';
      ctx.strokeStyle = '#1b1916';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.ellipse(2, 0, 10, 8.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Goofy grinning mouth arc
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(4, 1, 5.2, -0.75, 0.75);
      ctx.stroke();

      // Big mismatched round white googly eyes looking toward food!
      var toFoodAngle = Math.atan2(targetY - hy, targetX - hx) - ang;
      var pdx = Math.cos(toFoodAngle) * 1.6;
      var pdy = Math.sin(toFoodAngle) * 1.6;
      [
        { x: -1, y: -4.2, r: 4.5 },
        { x: -1, y: 4.2, r: 3.9 },
      ].forEach(function (eye) {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#1b1916';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(eye.x, eye.y, eye.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#141311';
        ctx.beginPath(); ctx.arc(eye.x + pdx, eye.y + pdy, 1.6, 0, Math.PI * 2); ctx.fill();
      });
      ctx.restore();
    }

    function drawSlugBackdrop() {
      var W = canvas.width;
      var H = canvas.height;
      ctx.fillStyle = '#161614';
      ctx.fillRect(0, 0, W, H);
      // Hazard border bars
      ctx.fillStyle = '#24221d';
      ctx.fillRect(OX, OY, COLS * CELL, ROWS * CELL);
      ctx.strokeStyle = 'rgba(255,255,255,0.045)';
      ctx.lineWidth = 1;
      for (var gx = 0; gx <= COLS; gx++) {
        ctx.beginPath(); ctx.moveTo(OX + gx * CELL, OY); ctx.lineTo(OX + gx * CELL, OY + ROWS * CELL); ctx.stroke();
      }
      for (var gy = 0; gy <= ROWS; gy++) {
        ctx.beginPath(); ctx.moveTo(OX, OY + gy * CELL); ctx.lineTo(OX + COLS * CELL, OY + gy * CELL); ctx.stroke();
      }
      // Corner Rhine caution brackets
      ctx.strokeStyle = wrapWalls ? 'rgba(228,111,36,0.45)' : 'rgba(255,59,48,0.8)';
      ctx.lineWidth = wrapWalls ? 1.5 : 2.5;
      ctx.strokeRect(OX - 0.5, OY - 0.5, COLS * CELL + 1, ROWS * CELL + 1);
    }

    function draw() {
      if (!state) return;
      var stepMs = SPEEDS[speedIdx].ms;
      var alpha = (paused || state.gameOver) ? 1 : Math.min(1, state.stepAcc / stepMs);

      var pts = state.body.map(function (seg, idx) {
        var prev = state.prevBody[idx] || seg;
        var px = lerpCell(prev.x, seg.x, alpha, COLS);
        var py = lerpCell(prev.y, seg.y, alpha, ROWS);
        return { x: OX + (px + 0.5) * CELL, y: OY + (py + 0.5) * CELL };
      });

      var foodPx = OX + (state.food.x + 0.5) * CELL;
      var foodPy = OY + (state.food.y + 0.5) * CELL;

      if (skin === 'si_dragon') {
        drawSiBackdrop();

        // Lantern & optional Umbrella bonus
        drawPaperLantern(foodPx, foodPy, animTime);
        if (state.bonus) {
          drawInkUmbrella(OX + (state.bonus.x + 0.5) * CELL, OY + (state.bonus.y + 0.5) * CELL, animTime);
        }

        // Ink dragon continuous brush spine (skip segments wrapping across edge)
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (var i = 0; i < pts.length - 1; i++) {
          var p0 = pts[i];
          var p1 = pts[i + 1];
          if (Math.hypot(p1.x - p0.x, p1.y - p0.y) > CELL * 2) continue;
          var ratio = 1 - i / Math.max(4, pts.length + 1);
          ctx.strokeStyle = '#1c1a16';
          ctx.lineWidth = Math.max(3.5, 11 * ratio);
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();

          // Tiny paddling stick feet on every 3rd segment!
          if (i % 3 === 1 && i < pts.length - 1) {
            var aSeg = Math.atan2(p0.y - p1.y, p0.x - p1.x);
            var kick = Math.sin(animTime * 11 + i * 1.4) * 0.45;
            ctx.lineWidth = 2;
            [-1, 1].forEach(function (side) {
              var la = aSeg + side * (Math.PI * 0.55 + kick);
              ctx.beginPath();
              ctx.moveTo(p1.x, p1.y);
              ctx.lineTo(p1.x + Math.cos(la) * 8, p1.y + Math.sin(la) * 8);
              ctx.stroke();
            });
          }
        }
        ctx.restore();

        var headAng = Math.atan2(state.dir.y, state.dir.x);
        drawSiDragonHead(pts[0].x, pts[0].y, headAng, foodPx, foodPy);
      } else {
        drawSlugBackdrop();

        // Glowing Originium Crystal food
        ctx.save();
        ctx.translate(foodPx, foodPy + Math.sin(animTime * 4) * 1.2);
        ctx.rotate(animTime * 0.9);
        ctx.fillStyle = '#ffe100';
        ctx.shadowColor = '#e46f24';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.moveTo(0, -8); ctx.lineTo(6, -1); ctx.lineTo(4, 7); ctx.lineTo(-5, 6); ctx.lineTo(-7, -2);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Acid Slug HD timed bonus
        if (state.bonus) {
          var bx = OX + (state.bonus.x + 0.5) * CELL;
          var by = OY + (state.bonus.y + 0.5) * CELL;
          var acidImg = resolvePackImg('sprites', 'acid-slug-hd');
          ctx.save();
          if (acidImg) {
            ctx.drawImage(acidImg, bx - 13, by - 13, 26, 26);
          } else {
            ctx.fillStyle = '#8ce043';
            ctx.beginPath(); ctx.arc(bx, by, 7.5, 0, Math.PI * 2); ctx.fill();
          }
          ctx.restore();
        }

        // Originium Slug Parade tail-to-leader (一排源石虫队伍)
        for (var j = pts.length - 1; j >= 0; j--) {
          var s = pts[j];
          var prevSeg = j > 0 ? pts[j - 1] : null;
          var dx = state.dir.x;
          var dy = state.dir.y;
          if (prevSeg) {
            dx = prevSeg.x - s.x;
            dy = prevSeg.y - s.y;
            if (Math.abs(dx) > CELL * 2) dx = state.body[j - 1].x > state.body[j].x ? -1 : 1;
            if (Math.abs(dy) > CELL * 2) dy = state.body[j - 1].y > state.body[j].y ? -1 : 1;
          }

          var bob = Math.sin(animTime * 11 - j * 0.85) * 1.4;
          var squish = 1 + 0.06 * Math.sin(animTime * 11 - j * 0.85);
          var sz = j === 0 ? 29 : Math.max(19, 25 - Math.floor(j * 0.4));

          // Ground shadow
          ctx.fillStyle = 'rgba(0,0,0,0.42)';
          ctx.beginPath();
          ctx.ellipse(s.x, s.y + sz * 0.28, sz * 0.4, sz * 0.16, 0, 0, Math.PI * 2);
          ctx.fill();

          var useAcid = j > 0 && j % 4 === 0;
          var slugSpr = useAcid
            ? (resolvePackImg('sprites', 'acid-slug-hd') || resolvePackImg('td', 'enemy_fast') || resolvePackImg('sprites', 'slug-hd'))
            : (resolvePackImg('sprites', 'slug-hd') || resolvePackImg('td', 'enemy_slug'));

          ctx.save();
          ctx.translate(s.x, s.y + bob);
          if (j === 0) {
            ctx.strokeStyle = 'rgba(255, 225, 0, 0.36)';
            ctx.lineWidth = 1.4;
            ctx.beginPath(); ctx.arc(0, 0, sz * 0.48, 0, Math.PI * 2); ctx.stroke();
          }
          if (Math.abs(dx) >= Math.abs(dy)) {
            if (dx < 0) ctx.scale(-1, 1);
          } else if (dy !== 0) {
            ctx.rotate(dy > 0 ? Math.PI * 0.42 : -Math.PI * 0.42);
          }
          ctx.scale(squish, 2 - squish);

          if (slugSpr) {
            ctx.drawImage(slugSpr, -sz * 0.5, -sz * 0.52, sz, sz);
          } else {
            ctx.fillStyle = useAcid ? '#424926' : '#322f2b';
            ctx.strokeStyle = useAcid ? '#a6e22e' : '#ffe100';
            ctx.lineWidth = 1.4;
            ctx.beginPath(); ctx.ellipse(0, 1, sz * 0.38, sz * 0.26, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.fillStyle = useAcid ? '#c8ff4a' : '#ffe100';
            ctx.fillRect(-sz * 0.16, sz * 0.1, sz * 0.36, 3);
          }
          ctx.restore();
        }
      }

      // Eat particles
      for (var pi = state.particles.length - 1; pi >= 0; pi--) {
        var pt = state.particles[pi];
        ctx.save();
        ctx.globalAlpha = pt.life / pt.max;
        ctx.fillStyle = pt.color;
        ctx.fillRect(pt.x - 1.8, pt.y - 1.8, 3.6, 3.6);
        ctx.restore();
      }

      if (state.gameOver) {
        ctx.fillStyle = 'rgba(12,12,11,0.74)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#ffe100';
        ctx.font = 'bold 18px monospace';
        ctx.textAlign = 'center';
        ctx.fillText((skin === 'si_dragon' ? '祀最帅气的龙 · 墨尽画卷停' : 'SLUG PARADE HALTED') + ' // SCORE ' + state.score, canvas.width / 2, canvas.height / 2 - 8);
        ctx.fillStyle = '#e5e0d4';
        ctx.font = '12px sans-serif';
        ctx.fillText('按 Space 或点击画面重新开始', canvas.width / 2, canvas.height / 2 + 18);
      }
    }

    function loop(ts) {
      if (!isOpen || activeTab !== 'snake' || doc.hidden) { rafId = 0; return; }
      var dtMs = lastTs ? Math.min(60, ts - lastTs) : 16;
      lastTs = ts;
      if (!paused && !state.gameOver) {
        animTime += dtMs / 1000;
        if (state.bonus) {
          state.bonusTimer -= dtMs / 1000;
          if (state.bonusTimer <= 0) state.bonus = null;
        }
        for (var pi = state.particles.length - 1; pi >= 0; pi--) {
          var p = state.particles[pi];
          p.x += p.vx * (dtMs / 1000);
          p.y += p.vy * (dtMs / 1000);
          p.life -= dtMs / 1000;
          if (p.life <= 0) state.particles.splice(pi, 1);
        }
        state.stepAcc += dtMs;
        var stepMs = SPEEDS[speedIdx].ms;
        while (state.stepAcc >= stepMs) {
          state.stepAcc -= stepMs;
          tickStep();
          if (state.gameOver) break;
        }
      }
      draw();
      if (paused || state.gameOver) { rafId = 0; return; }
      rafId = requestAnimationFrame(loop);
    }

    function start() {
      if (rafId || paused || (state && state.gameOver)) { draw(); return; }
      lastTs = 0;
      rafId = requestAnimationFrame(loop);
    }
    function stop() {
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    }

    skinBtn.addEventListener('click', function () {
      skin = skin === 'slug' ? 'si_dragon' : 'slug';
      syncButtons();
      draw();
      try { window.__AGY_RHINE_API__?.updateConfig?.({ snakeSkin: skin }, true); } catch (_) {}
    });
    speedBtn.addEventListener('click', function () {
      speedIdx = (speedIdx + 1) % SPEEDS.length;
      syncButtons();
    });
    wallBtn.addEventListener('click', function () {
      wrapWalls = !wrapWalls;
      syncButtons();
      draw();
    });
    pauseBtn.addEventListener('click', function () {
      if (state.gameOver) { resetGame(); start(); return; }
      paused = !paused;
      syncButtons();
      if (paused) { stop(); draw(); } else start();
    });
    paneEl.querySelector('[data-snk="reset"]').addEventListener('click', function () {
      resetGame();
      start();
    });
    canvas.addEventListener('click', function () {
      if (state.gameOver) { resetGame(); start(); }
    });

    resetGame();
    return {
      start: start,
      stop: stop,
      drawOnce: draw,
      setSkin: function (s) {
        if (s === 'slug' || s === 'si_dragon') {
          skin = s;
          syncButtons();
          if (isOpen && activeTab === 'snake') draw();
        }
      },
      onKey: function (key) {
        if (key === ' ') {
          if (state.gameOver) { resetGame(); start(); return; }
          paused = !paused;
          syncButtons();
          if (paused) { stop(); draw(); } else start();
          return;
        }
        var dmap = {
          ArrowLeft: [-1, 0], a: [-1, 0], A: [-1, 0],
          ArrowRight: [1, 0], d: [1, 0], D: [1, 0],
          ArrowUp: [0, -1], w: [0, -1], W: [0, -1],
          ArrowDown: [0, 1], s: [0, 1], S: [0, 1],
        };
        if (dmap[key]) {
          if (paused) { paused = false; syncButtons(); start(); }
          queueDir(dmap[key][0], dmap[key][1]);
        }
      },
    };
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * GAME 3: ARKNIGHTS MATERIAL SYNTHESIS 2048 (材料合成矩阵)
   * ══════════════════════════════════════════════════════════════════════════ */
  var g2048Engine = null;
  function create2048Engine(paneEl) {
    var MAT_NAMES = {
      2: '源岩',
      4: '固源岩',
      8: '固源岩组',
      16: '提纯源岩',
      32: '异铁组',
      64: '异铁块',
      128: '酮阵列',
      256: 'D32钢',
      512: '双极纳米片',
      1024: '聚合剂',
      2048: '至纯源石',
    };

    var gridEl = paneEl.querySelector('.agyrg-2048-grid');
    var scoreEl = paneEl.querySelector('.agyrg-2048-score');
    var bestEl = paneEl.querySelector('.agyrg-2048-best');
    var board = new Array(16).fill(0);
    var score = 0;
    var best = 0;
    var prevState = null;
    var popMask = new Array(16).fill(false);

    try { best = Math.max(0, Number(localStorage.getItem(STORAGE_2048_BEST)) || 0); } catch (_) {}

    function render() {
      gridEl.innerHTML = board.map(function (v, idx) {
        var popCls = popMask[idx] ? ' is-pop' : '';
        if (!v) return '<div class="agyrg-2048-cell" data-v="0"></div>';
        var iconImg = resolvePackImg('items', String(v));
        var centerHtml = iconImg
          ? '<img class="agyrg-2048-icon" src="' + iconImg.src + '" alt="' + v + '">'
          : '<div class="agyrg-2048-fallback">' + v + '</div>';
        return '<div class="agyrg-2048-cell' + popCls + '" data-v="' + Math.min(2048, v) + '">' +
          '<span class="agyrg-2048-num">' + v + '</span>' +
          centerHtml +
          '<span class="agyrg-2048-tag">' + (MAT_NAMES[v] || ('T' + v)) + '</span>' +
        '</div>';
      }).join('');
      scoreEl.textContent = String(score);
      bestEl.textContent = String(best);
    }

    function spawnTile() {
      var empties = [];
      for (var i = 0; i < 16; i++) if (board[i] === 0) empties.push(i);
      if (!empties.length) return;
      var pick = empties[Math.floor(Math.random() * empties.length)];
      board[pick] = Math.random() < 0.85 ? 2 : 4;
      popMask[pick] = true;
    }

    function slideLine(line) {
      var arr = line.filter(function (v) { return v !== 0; });
      var gained = 0;
      for (var i = 0; i < arr.length - 1; i++) {
        if (arr[i] === arr[i + 1]) {
          arr[i] *= 2;
          gained += arr[i];
          arr.splice(i + 1, 1);
        }
      }
      while (arr.length < 4) arr.push(0);
      return { line: arr, gained: gained };
    }

    function move(dir) {
      var next = board.slice();
      var totalGained = 0;
      popMask.fill(false);
      for (var i = 0; i < 4; i++) {
        var line = [];
        for (var j = 0; j < 4; j++) {
          var idx = dir === 'left' ? i * 4 + j
            : dir === 'right' ? i * 4 + (3 - j)
            : dir === 'up' ? j * 4 + i
            : (3 - j) * 4 + i;
          line.push(board[idx]);
        }
        var res = slideLine(line);
        totalGained += res.gained;
        for (var j2 = 0; j2 < 4; j2++) {
          var idx2 = dir === 'left' ? i * 4 + j2
            : dir === 'right' ? i * 4 + (3 - j2)
            : dir === 'up' ? j2 * 4 + i
            : (3 - j2) * 4 + i;
          next[idx2] = res.line[j2];
          if (res.line[j2] > 0 && res.line[j2] !== board[idx2]) popMask[idx2] = true;
        }
      }
      var changed = next.some(function (v, k) { return v !== board[k]; });
      if (!changed) return;
      prevState = { board: board.slice(), score: score };
      board = next;
      score += totalGained;
      if (totalGained > 0) playSfx('merge');
      if (score > best) {
        best = score;
        try { localStorage.setItem(STORAGE_2048_BEST, String(best)); } catch (_) {}
      }
      spawnTile();
      render();
    }

    function reset() {
      board.fill(0);
      popMask.fill(false);
      score = 0;
      prevState = null;
      spawnTile();
      spawnTile();
      render();
    }

    paneEl.querySelector('[data-2048="undo"]').addEventListener('click', function () {
      if (!prevState) return;
      board = prevState.board.slice();
      score = prevState.score;
      prevState = null;
      popMask.fill(false);
      render();
    });
    paneEl.querySelector('[data-2048="reset"]').addEventListener('click', reset);

    reset();
    return { move: move, render: render };
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * CONTAINER MOUNTING & LIFECYCLE
   * ══════════════════════════════════════════════════════════════════════════ */
  function ensureMounted() {
    if (container && doc.getElementById('agy-rhine-game')) return;
    container = doc.createElement('div');
    container.id = 'agy-rhine-game';
    container.hidden = true;
    container.innerHTML =
      '<div class="agyrg-head">' +
        '<div class="agyrg-title"><i></i><span>RHINE TACTICAL</span></div>' +
        '<div class="agyrg-head-r">' +
          '<div class="agyrg-tabs">' +
            '<button type="button" class="agyrg-tab" data-gtab="td" data-on="1">源石防线</button>' +
            '<button type="button" class="agyrg-tab" data-gtab="snake" data-on="0">贪吃源石虫</button>' +
            '<button type="button" class="agyrg-tab" data-gtab="2048" data-on="0">材料2048</button>' +
          '</div>' +
          '<button type="button" class="agyrg-icon-btn" data-g-mute="1" title="静音 / 开启音效">SFX</button>' +
          '<button type="button" class="agyrg-close" title="关闭">×</button>' +
        '</div>' +
      '</div>' +
      '<div class="agyrg-banner" data-state="idle">' +
        '<span class="agyrg-b-tx">TERMINAL IDLE</span>' +
        '<span class="agyrg-b-act">Alt+Shift+G</span>' +
      '</div>' +
      '<div class="agyrg-body">' +
        '<div class="agyrg-pane" data-gpane="td">' +
          '<div class="agyrg-td-hud">' +
            '<div class="agyrg-td-stats">' +
              '<span>DP: <b class="agyrg-td-dp">20</b></span>' +
              '<span>HP: <b class="agyrg-td-hp">10</b></span>' +
              '<span>WAVE: <b class="agyrg-td-wave">1</b></span>' +
              '<span>BEST: <b class="agyrg-td-best">1</b></span>' +
            '</div>' +
            '<div class="agyrg-td-ctrl">' +
              '<button type="button" class="agyrg-mini-btn" data-td-act="speed" data-on="0">1x</button>' +
              '<button type="button" class="agyrg-mini-btn" data-td-act="pause" data-on="0">暂停</button>' +
              '<button type="button" class="agyrg-mini-btn" data-td-act="reset">重开</button>' +
            '</div>' +
          '</div>' +
          '<canvas class="agyrg-td-canvas" width="460" height="270"></canvas>' +
          '<div class="agyrg-td-roster">' +
            '<button type="button" class="agyrg-unit" data-unit="van" data-sel="1"><div class="agyrg-unit-ava">VAN</div><div class="agyrg-unit-info"><div class="agyrg-unit-top"><span>先锋</span><span class="agyrg-unit-dp">8</span></div><div class="agyrg-unit-name">塞雷娅</div><div class="agyrg-unit-sub">阻2·回费脉</div></div></button>' +
            '<button type="button" class="agyrg-unit" data-unit="snp" data-sel="0"><div class="agyrg-unit-ava">SNP</div><div class="agyrg-unit-info"><div class="agyrg-unit-top"><span>狙击</span><span class="agyrg-unit-dp">10</span></div><div class="agyrg-unit-name">星源</div><div class="agyrg-unit-sub">高台·连射技</div></div></button>' +
            '<button type="button" class="agyrg-unit" data-unit="cst" data-sel="0"><div class="agyrg-unit-ava">CST</div><div class="agyrg-unit-info"><div class="agyrg-unit-top"><span>术师</span><span class="agyrg-unit-dp">14</span></div><div class="agyrg-unit-name">伊芙利特</div><div class="agyrg-unit-sub">溅射·炎爆</div></div></button>' +
            '<button type="button" class="agyrg-unit" data-unit="sup" data-sel="0"><div class="agyrg-unit-ava">SUP</div><div class="agyrg-unit-info"><div class="agyrg-unit-top"><span>辅助</span><span class="agyrg-unit-dp">11</span></div><div class="agyrg-unit-name">白面鸮</div><div class="agyrg-unit-sub">减速·充SP</div></div></button>' +
          '</div>' +
          '<div class="agyrg-td-selbar"></div>' +
        '</div>' +

        '<div class="agyrg-pane" data-gpane="snake" hidden>' +
          '<div class="agyrg-snake-hud">' +
            '<div class="agyrg-snake-stats">' +
              '<span>SCORE: <b class="agyrg-snake-score">0</b></span>' +
              '<span>LEN: <b class="agyrg-snake-len">4</b></span>' +
              '<span>BEST: <b class="agyrg-snake-best">0</b></span>' +
            '</div>' +
            '<div class="agyrg-snake-ctrl">' +
              '<button type="button" class="agyrg-mini-btn" data-snk="skin">皮肤: 一排源石虫</button>' +
              '<button type="button" class="agyrg-mini-btn" data-snk="speed">标准</button>' +
              '<button type="button" class="agyrg-mini-btn" data-snk="wall" data-on="1">穿墙</button>' +
              '<button type="button" class="agyrg-mini-btn" data-snk="pause" data-on="0">暂停</button>' +
              '<button type="button" class="agyrg-mini-btn" data-snk="reset">重开</button>' +
            '</div>' +
          '</div>' +
          '<canvas class="agyrg-snake-canvas" width="460" height="308"></canvas>' +
          '<div class="agyrg-snake-tip"><span>方向键 / WASD 控制方向 · Space 暂停</span><span>可切换终末地·祀最帅气的龙皮肤</span></div>' +
        '</div>' +

        '<div class="agyrg-pane" data-gpane="2048" hidden>' +
          '<div class="agyrg-2048-hud">' +
            '<div>SCORE: <b class="agyrg-2048-score" style="color:var(--agy-rl-accent,#e46f24)">0</b> &nbsp;|&nbsp; BEST: <b class="agyrg-2048-best">0</b></div>' +
            '<div style="display:flex;gap:6px;"><button type="button" class="agyrg-mini-btn" data-2048="undo">撤销</button><button type="button" class="agyrg-mini-btn" data-2048="reset">重开</button></div>' +
          '</div>' +
          '<div class="agyrg-2048-grid"></div>' +
          '<div class="agyrg-2048-tip"><span>方向键 / WASD 合成高级精英材料</span><span>FINAL: 至纯源石 (2048)</span></div>' +
        '</div>' +
      '</div>';

    doc.body.appendChild(container);
    bannerEl = container.querySelector('.agyrg-banner');
    muteBtn = container.querySelector('[data-g-mute]');

    warmPackImages();
    tdEngine = createTdEngine(container.querySelector('[data-gpane="td"]'));
    snakeEngine = createSnakeEngine(container.querySelector('[data-gpane="snake"]'));
    g2048Engine = create2048Engine(container.querySelector('[data-gpane="2048"]'));

    container.querySelector('.agyrg-close').addEventListener('click', close);
    muteBtn.addEventListener('click', function () {
      muted = !muted;
      muteBtn.setAttribute('data-muted', muted ? '1' : '0');
      muteBtn.textContent = muted ? 'MUTE' : 'SFX';
    });
    bannerEl.addEventListener('click', function () {
      if (taskState.justFinished) close();
    });

    container.querySelectorAll('.agyrg-tab').forEach(function (t) {
      t.addEventListener('click', function () { switchTab(t.getAttribute('data-gtab')); });
    });

    // Dragging support via header
    var head = container.querySelector('.agyrg-head');
    head.addEventListener('pointerdown', function (ev) {
      if (ev.target && ev.target.closest('button')) return;
      var rect = container.getBoundingClientRect();
      var dx = ev.clientX - rect.left;
      var dy = ev.clientY - rect.top;
      container.style.right = 'auto';
      container.style.bottom = 'auto';
      container.style.left = rect.left + 'px';
      container.style.top = rect.top + 'px';
      function onMove(e2) {
        var nx = Math.max(8, Math.min(window.innerWidth - rect.width - 8, e2.clientX - dx));
        var ny = Math.max(36, Math.min(window.innerHeight - rect.height - 8, e2.clientY - dy));
        container.style.left = nx + 'px';
        container.style.top = ny + 'px';
      }
      function onUp() {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      }
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });

    updateBanner();
  }

  function switchTab(tab) {
    activeTab = (tab === '2048' || tab === 'snake') ? tab : 'td';
    if (!container) return;
    container.querySelectorAll('.agyrg-tab').forEach(function (b) {
      b.setAttribute('data-on', b.getAttribute('data-gtab') === activeTab ? '1' : '0');
    });
    container.querySelectorAll('.agyrg-pane').forEach(function (p) {
      p.hidden = p.getAttribute('data-gpane') !== activeTab;
    });
    tdEngine?.stop();
    snakeEngine?.stop();
    if (isOpen && !doc.hidden) {
      if (activeTab === 'td') tdEngine?.start();
      else if (activeTab === 'snake') snakeEngine?.start();
      else if (activeTab === '2048') g2048Engine?.render();
    }
  }

  function open(tab) {
    ensureMounted();
    warmPackImages();
    isOpen = true;
    container.hidden = false;
    switchTab(tab || activeTab);
    notifyEnginesImageReady();
    updateBanner();
    try { window.__AGY_RHINE_API__?.syncGameBtn?.(true); } catch (_) {}
  }

  function close() {
    isOpen = false;
    if (container) container.hidden = true;
    tdEngine?.stop();
    snakeEngine?.stop();
    try { window.__AGY_RHINE_API__?.syncGameBtn?.(false); } catch (_) {}
  }

  function toggle(tab) {
    if (isOpen && (!tab || tab === activeTab)) close();
    else open(tab);
  }

  window.addEventListener('keydown', function (e) {
    if (!isOpen) return;
    if (activeTab !== '2048' && activeTab !== 'snake') return;
    var active = doc.activeElement;
    if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) return;

    if (activeTab === 'snake' && snakeEngine) {
      var snkKeys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'a', 'A', 'd', 'D', 'w', 'W', 's', 'S', ' '];
      if (snkKeys.indexOf(e.key) >= 0) {
        e.preventDefault();
        e.stopPropagation();
        snakeEngine.onKey(e.key);
      }
      return;
    }

    if (activeTab === '2048' && g2048Engine) {
      var map = {
        ArrowLeft: 'left', a: 'left', A: 'left',
        ArrowRight: 'right', d: 'right', D: 'right',
        ArrowUp: 'up', w: 'up', W: 'up',
        ArrowDown: 'down', s: 'down', S: 'down',
      };
      if (map[e.key]) {
        e.preventDefault();
        e.stopPropagation();
        g2048Engine.move(map[e.key]);
      }
    }
  });

  doc.addEventListener('visibilitychange', function () {
    if (doc.visibilityState === 'hidden') {
      tdEngine?.stop();
      snakeEngine?.stop();
    } else if (isOpen) {
      if (activeTab === 'td') tdEngine?.start();
      else if (activeTab === 'snake') snakeEngine?.start();
    }
  });
  window.addEventListener('blur', function () {
    tdEngine?.stop();
    snakeEngine?.stop();
  });
  window.addEventListener('focus', function () {
    if (isOpen && !doc.hidden) {
      if (activeTab === 'td') tdEngine?.start();
      else if (activeTab === 'snake') snakeEngine?.start();
    }
  });

  window.__AGY_RHINE_GAMES__ = {
    open: open,
    close: close,
    toggle: toggle,
    setContext: function (ctx) {
      if (!ctx || typeof ctx !== 'object') return;
      if (ctx.assets) gameCtx.assets = ctx.assets;
      if (ctx.config) {
        gameCtx.config = ctx.config;
        if (snakeEngine && ctx.config.snakeSkin) {
          snakeEngine.setSkin(ctx.config.snakeSkin);
        }
      }
      warmPackImages();
      notifyEnginesImageReady();
    },
    setTaskState: function (busy, elapsedSec, justFinished) {
      taskState.busy = Boolean(busy);
      taskState.elapsedSec = Number(elapsedSec) || 0;
      taskState.justFinished = Boolean(justFinished);
      updateBanner();
    },
  };
})();
