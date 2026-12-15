/* ============================================================================
 * agy-rhine-theme — Tactical Mini-Game Suite (Lazy-loaded, Zero dependencies)
 *   1. Originium Defense (源石防线 · 明日方舟轻量塔防)
 *   2. Originium 2048 (源石矩阵 2048)
 * Strict 0fps budget when closed or when host window is hidden/blurred.
 * ========================================================================== */
(function () {
  'use strict';

  if (window.__AGY_RHINE_GAMES__) return;

  var doc = document;
  var STORAGE_TD_BEST = 'agy-rhine-td:best-wave';
  var STORAGE_2048_BEST = 'agy-rhine-2048:best';

  var container = null;
  var bannerEl = null;
  var isOpen = false;
  var activeTab = 'td';
  var taskState = { busy: false, elapsedSec: 0, justFinished: false };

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
   * GAME 1: ORIGINIUM DEFENSE (7x5 Arknights-inspired Mini Tower Defense)
   * ══════════════════════════════════════════════════════════════════════════ */
  var tdEngine = null;
  function createTdEngine(paneEl) {
    var COLS = 7;
    var ROWS = 5;
    // Grid layout:
    //   0 = High ground (ranged), 1 = Path (melee), 2 = Spawn, 3 = Blue Goal
    var MAP = [
      [0, 0, 1, 1, 1, 0, 0],
      [2, 1, 1, 0, 1, 1, 3],
      [0, 0, 0, 0, 0, 0, 0],
      [0, 1, 1, 1, 0, 0, 0],
      [0, 1, 0, 1, 1, 0, 0],
    ];
    // Clean single winding path across the 7x5 tactical sector:
    MAP = [
      [0, 0, 1, 1, 1, 0, 0],
      [2, 1, 1, 0, 1, 0, 0],
      [0, 0, 0, 0, 1, 1, 3],
      [0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0],
    ];
    // Actually use all 5 rows for a richer serpentine lane:
    MAP = [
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
      van: { id: 'van', name: '先锋阻挡', sub: '地面·阻2产费', cost: 8,  place: 'melee',  range: 1.15, cd: 0.78, dmg: 18, block: 2, color: '#e46f24', dpRate: 4.2 },
      snp: { id: 'snp', name: '狙击干员', sub: '高台·远程速射', cost: 10, place: 'ranged', range: 2.85, cd: 0.56, dmg: 19, block: 0, color: '#ffe100' },
      cst: { id: 'cst', name: '术师干员', sub: '高台·法伤溅射', cost: 14, place: 'ranged', range: 2.25, cd: 1.28, dmg: 34, block: 0, color: '#5a8ef0', aoe: 0.95, arts: true },
      sup: { id: 'sup', name: '凝滞辅助', sub: '高台·减速光束', cost: 11, place: 'ranged', range: 2.35, cd: 0.85, dmg: 10, block: 0, color: '#82b841', slow: 0.48 },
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

    function resetGame() {
      state = {
        dp: 18,
        hp: 10,
        wave: 1,
        waveTimer: 1.2,
        spawnQueue: [],
        spawnCd: 0,
        units: [],
        enemies: [],
        fx: [],
        gameOver: false,
      };
      selectedDeployed = null;
      queueWave(1);
      renderSelBar();
      syncHud();
    }

    function queueWave(w) {
      var count = 5 + Math.min(18, w * 2);
      var q = [];
      for (var i = 0; i < count; i++) {
        var kind = 'slug';
        if (w >= 2 && i % 4 === 2) kind = 'fast';
        if (w >= 3 && i % 5 === 4) kind = 'armor';
        if (w % 5 === 0 && i === count - 1) kind = 'boss';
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
        ? { name: '精英源石虫', hp: Math.round(320 * scale), spd: 0.42, def: 8, r: 10, color: '#ff3b30', dp: 3 }
        : kind === 'armor'
          ? { name: '重甲源石虫', hp: Math.round(145 * scale), spd: 0.46, def: 10, r: 8, color: '#d97a26', dp: 2 }
          : kind === 'fast'
            ? { name: '疾行源石虫', hp: Math.round(58 * scale), spd: 0.98, def: 0, r: 6, color: '#ffe100', dp: 1 }
            : { name: '源石虫', hp: Math.round(78 * scale), spd: 0.64, def: 2, r: 6.5, color: '#e46f24', dp: 1 };

      state.enemies.push({
        hp: spec.hp,
        maxHp: spec.hp,
        spd: spec.spd,
        def: spec.def,
        r: spec.r,
        color: spec.color,
        dp: spec.dp,
        pathIdx: 0,
        t: 0,
        x: PATH[0][0],
        y: PATH[0][1],
        slowTimer: 0,
        hitFlash: 0,
        blockedBy: null,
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

    function placeUnit(gx, gy) {
      if (state.gameOver) return;
      var existing = unitAt(gx, gy);
      if (existing) {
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
        cdTimer: 0,
        dpTimer: spec.dpRate || 0,
        totalSpent: spec.cost,
      };
      state.units.push(u);
      selectedDeployed = u;
      renderSelBar();
      syncHud();
    }

    function renderSelBar() {
      if (!selBar) return;
      if (!selectedDeployed) {
        var spec = UNITS[selectedUnitType];
        selBar.innerHTML = '<span>部署模式: <b>' + spec.name + '</b> (' + (spec.place === 'melee' ? '仅橙色路径格' : '仅高台格') + ')</span><span style="opacity:.6">点击地图部署</span>';
        return;
      }
      var u = selectedDeployed;
      var upgCost = 10 + u.lv * 6;
      var refund = Math.floor(u.totalSpent * 0.5);
      selBar.innerHTML =
        '<span>已选: <b>' + u.name + ' Lv.' + u.lv + '</b></span>' +
        '<span style="display:flex;gap:6px;">' +
          (u.lv < 3 ? '<button type="button" class="agyrg-mini-btn" data-td-u="upg">强化 (' + upgCost + ' DP)</button>' : '<span style="opacity:.6;padding:3px 6px;">MAX</span>') +
          '<button type="button" class="agyrg-mini-btn" data-td-u="ret">撤离 (+' + refund + ' DP)</button>' +
        '</span>';
      var upgBtn = selBar.querySelector('[data-td-u="upg"]');
      if (upgBtn) {
        upgBtn.onclick = function () {
          if (u.lv >= 3 || state.dp < upgCost) return;
          state.dp -= upgCost;
          u.lv += 1;
          u.totalSpent += upgCost;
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

      // Passive DP regen
      state.dp = Math.min(99, state.dp + dt * 1.15);

      // Wave spawning
      if (state.spawnQueue.length > 0) {
        state.spawnCd -= dt;
        if (state.spawnCd <= 0) {
          spawnEnemy(state.spawnQueue.shift());
          state.spawnCd = Math.max(0.55, 1.35 - state.wave * 0.05);
        }
      } else if (state.enemies.length === 0) {
        state.waveTimer -= dt;
        if (state.waveTimer <= 0) {
          state.wave += 1;
          state.waveTimer = 2.0;
          queueWave(state.wave);
        }
      }

      // Blocking & Enemy movement
      var blockCount = new Map();
      state.units.forEach(function (u) { blockCount.set(u, 0); });

      for (var ei = state.enemies.length - 1; ei >= 0; ei--) {
        var e = state.enemies[ei];
        if (e.slowTimer > 0) e.slowTimer -= dt;
        if (e.hitFlash > 0) e.hitFlash -= dt;

        // Check melee blockers at current tile
        var blocker = null;
        for (var ui = 0; ui < state.units.length; ui++) {
          var u = state.units[ui];
          var sp = UNITS[u.id];
          if (sp.block > 0 && blockCount.get(u) < sp.block && Math.hypot(e.x - u.gx, e.y - u.gy) < 0.42) {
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
            if (state.hp <= 0) {
              state.gameOver = true;
            }
            continue;
          }
          var p0 = PATH[e.pathIdx];
          var p1 = PATH[e.pathIdx + 1];
          e.x = p0[0] + (p1[0] - p0[0]) * e.t;
          e.y = p0[1] + (p1[1] - p0[1]) * e.t;
        }
      }

      // Unit attacks & Vanguard DP generation
      state.units.forEach(function (u) {
        var sp = UNITS[u.id];
        var lvMul = 1 + (u.lv - 1) * 0.42;
        if (sp.dpRate) {
          u.dpTimer -= dt;
          if (u.dpTimer <= 0) {
            state.dp = Math.min(99, state.dp + 1);
            u.dpTimer = sp.dpRate;
          }
        }
        u.cdTimer -= dt;
        if (u.cdTimer > 0) return;

        // Find farthest-along enemy in range
        var target = null;
        var bestProg = -1;
        state.enemies.forEach(function (e) {
          if (Math.hypot(e.x - u.gx, e.y - u.gy) <= sp.range) {
            var prog = e.pathIdx + e.t;
            if (prog > bestProg) { bestProg = prog; target = e; }
          }
        });
        if (!target) return;

        u.cdTimer = sp.cd;
        var rawDmg = sp.dmg * lvMul;
        var dealDamage = function (enemy, mult) {
          var dmg = sp.arts ? rawDmg * mult : Math.max(4, rawDmg * mult - enemy.def);
          enemy.hp -= dmg;
          enemy.hitFlash = 0.12;
          if (sp.slow) enemy.slowTimer = Math.max(enemy.slowTimer, 1.3);
        };

        if (sp.aoe) {
          state.enemies.forEach(function (e) {
            if (Math.hypot(e.x - target.x, e.y - target.y) <= sp.aoe) {
              dealDamage(e, e === target ? 1 : 0.72);
            }
          });
          state.fx.push({ kind: 'ring', x: target.x, y: target.y, r: sp.aoe, color: sp.color, ttl: 0.25, maxTtl: 0.25 });
        } else {
          dealDamage(target, 1);
          state.fx.push({ kind: 'beam', x0: u.gx, y0: u.gy, x1: target.x, y1: target.y, color: sp.color, ttl: 0.14, maxTtl: 0.14 });
        }
      });

      // Remove dead enemies
      for (var di = state.enemies.length - 1; di >= 0; di--) {
        if (state.enemies[di].hp <= 0) {
          var dead = state.enemies[di];
          state.dp = Math.min(99, state.dp + dead.dp);
          state.fx.push({ kind: 'ring', x: dead.x, y: dead.y, r: 0.45, color: '#ffffff', ttl: 0.22, maxTtl: 0.22 });
          state.enemies.splice(di, 1);
        }
      }

      // Decay FX
      for (var fi = state.fx.length - 1; fi >= 0; fi--) {
        state.fx[fi].ttl -= dt;
        if (state.fx[fi].ttl <= 0) state.fx.splice(fi, 1);
      }

      syncHud();
    }

    function draw() {
      if (!state) return;
      var w = 424;
      var h = 256;
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(w * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      var padX = 18;
      var padY = 12;
      var cw = (w - padX * 2) / COLS;
      var ch = (h - padY * 2) / ROWS;

      ctx.fillStyle = '#141413';
      ctx.fillRect(0, 0, w, h);

      // Draw Grid Tiles
      for (var y = 0; y < ROWS; y++) {
        for (var x = 0; x < COLS; x++) {
          var cell = MAP[y][x];
          var rx = padX + x * cw + 1.5;
          var ry = padY + y * ch + 1.5;
          var rw = cw - 3;
          var rh = ch - 3;

          if (cell === 2) ctx.fillStyle = 'rgba(214, 58, 79, 0.26)';
          else if (cell === 3) ctx.fillStyle = 'rgba(47, 107, 216, 0.28)';
          else if (cell === 1) ctx.fillStyle = 'rgba(228, 111, 36, 0.14)';
          else ctx.fillStyle = '#1e1f22';
          ctx.fillRect(rx, ry, rw, rh);

          ctx.strokeStyle = cell === 1 ? 'rgba(228,111,36,0.34)' : 'rgba(255,255,255,0.07)';
          ctx.lineWidth = 1;
          ctx.strokeRect(rx, ry, rw, rh);

          if (cell === 0) {
            // High ground subtle platform mark
            ctx.fillStyle = 'rgba(255,255,255,0.08)';
            ctx.fillRect(rx + 4, ry + 4, 4, 4);
          } else if (cell === 2 || cell === 3) {
            ctx.fillStyle = cell === 2 ? '#ff5c6c' : '#6aa6ff';
            ctx.font = 'bold 9px Consolas, monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(cell === 2 ? 'SPAWN' : 'CORE', rx + rw / 2, ry + rh / 2);
          }
        }
      }

      // Draw Path centerline
      ctx.beginPath();
      PATH.forEach(function (pt, idx) {
        var px = padX + (pt[0] + 0.5) * cw;
        var py = padY + (pt[1] + 0.5) * ch;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.strokeStyle = 'rgba(228,111,36,0.22)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Hover preview & range indicator
      if (hoverCell && !state.gameOver) {
        var ok = canPlaceAt(hoverCell.gx, hoverCell.gy, selectedUnitType);
        var hx = padX + (hoverCell.gx + 0.5) * cw;
        var hy = padY + (hoverCell.gy + 0.5) * ch;
        ctx.strokeStyle = ok ? 'rgba(130, 184, 65, 0.85)' : 'rgba(255, 255, 255, 0.18)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(padX + hoverCell.gx * cw + 2, padY + hoverCell.gy * ch + 2, cw - 4, ch - 4);
        if (ok) {
          ctx.beginPath();
          ctx.arc(hx, hy, UNITS[selectedUnitType].range * cw, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(228,111,36,0.35)';
          ctx.stroke();
        }
      }

      // Deployed units
      state.units.forEach(function (u) {
        var sp = UNITS[u.id];
        var ux = padX + (u.gx + 0.5) * cw;
        var uy = padY + (u.gy + 0.5) * ch;
        if (u === selectedDeployed) {
          ctx.beginPath();
          ctx.arc(ux, uy, sp.range * cw, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(228,111,36,0.08)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(228,111,36,0.5)';
          ctx.stroke();
        }
        ctx.fillStyle = '#181817';
        ctx.fillRect(ux - 14, uy - 14, 28, 28);
        ctx.strokeStyle = sp.color;
        ctx.lineWidth = 2;
        ctx.strokeRect(ux - 14, uy - 14, 28, 28);
        ctx.fillStyle = sp.color;
        ctx.font = 'bold 10px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(u.id.toUpperCase(), ux, uy - 2);
        ctx.fillStyle = '#eceae4';
        ctx.font = '8px Consolas, monospace';
        ctx.fillText('L' + u.lv, ux, uy + 8);
      });

      // Enemies (Originium Slugs)
      state.enemies.forEach(function (e) {
        var ex = padX + (e.x + 0.5) * cw;
        var ey = padY + (e.y + 0.5) * ch;
        ctx.beginPath();
        ctx.arc(ex, ey, e.r, 0, Math.PI * 2);
        ctx.fillStyle = e.hitFlash > 0 ? '#ffffff' : e.color;
        ctx.fill();
        if (e.slowTimer > 0) {
          ctx.strokeStyle = '#82b841';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
        // HP bar
        var bw = 20;
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.fillRect(ex - bw / 2, ey - e.r - 6, bw, 3);
        ctx.fillStyle = '#ff5c6c';
        ctx.fillRect(ex - bw / 2, ey - e.r - 6, bw * Math.max(0, e.hp / e.maxHp), 3);
      });

      // FX
      state.fx.forEach(function (f) {
        var alpha = Math.max(0, f.ttl / f.maxTtl);
        ctx.globalAlpha = alpha;
        if (f.kind === 'beam') {
          ctx.beginPath();
          ctx.moveTo(padX + (f.x0 + 0.5) * cw, padY + (f.y0 + 0.5) * ch);
          ctx.lineTo(padX + (f.x1 + 0.5) * cw, padY + (f.y1 + 0.5) * ch);
          ctx.strokeStyle = f.color;
          ctx.lineWidth = 2;
          ctx.stroke();
        } else if (f.kind === 'ring') {
          ctx.beginPath();
          ctx.arc(padX + (f.x + 0.5) * cw, padY + (f.y + 0.5) * ch, f.r * cw * (1.15 - alpha * 0.35), 0, Math.PI * 2);
          ctx.strokeStyle = f.color;
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      });

      if (state.gameOver) {
        ctx.fillStyle = 'rgba(12, 12, 11, 0.78)';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#e46f24';
        ctx.font = 'bold 18px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('DEFENSE BREACHED // WAVE ' + state.wave, w / 2, h / 2 - 10);
        ctx.fillStyle = '#eceae4';
        ctx.font = '11px Consolas, monospace';
        ctx.fillText('点击上方「重开」开始新一轮防守', w / 2, h / 2 + 16);
      }
    }

    function loop(ts) {
      if (!isOpen || activeTab !== 'td' || doc.visibilityState === 'hidden') {
        rafId = 0;
        lastTs = 0;
        return;
      }
      if (!lastTs) lastTs = ts;
      var dt = (ts - lastTs) / 1000;
      lastTs = ts;
      step(dt);
      draw();
      rafId = requestAnimationFrame(loop);
    }

    function startLoop() {
      if (!rafId && isOpen && activeTab === 'td') {
        lastTs = 0;
        rafId = requestAnimationFrame(loop);
      }
    }
    function stopLoop() {
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      lastTs = 0;
    }

    function coordToCell(ev) {
      var rect = canvas.getBoundingClientRect();
      var x = (ev.clientX - rect.left) * (424 / rect.width);
      var y = (ev.clientY - rect.top) * (256 / rect.height);
      var padX = 18, padY = 12;
      var cw = (424 - padX * 2) / COLS;
      var ch = (256 - padY * 2) / ROWS;
      var gx = Math.floor((x - padX) / cw);
      var gy = Math.floor((y - padY) / ch);
      if (gx < 0 || gx >= COLS || gy < 0 || gy >= ROWS) return null;
      return { gx: gx, gy: gy };
    }

    canvas.addEventListener('pointermove', function (ev) { hoverCell = coordToCell(ev); });
    canvas.addEventListener('pointerleave', function () { hoverCell = null; });
    canvas.addEventListener('click', function (ev) {
      var cell = coordToCell(ev);
      if (cell) placeUnit(cell.gx, cell.gy);
    });

    paneEl.querySelectorAll('.agyrg-unit').forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectedUnitType = btn.getAttribute('data-unit');
        selectedDeployed = null;
        paneEl.querySelectorAll('.agyrg-unit').forEach(function (b) {
          b.setAttribute('data-sel', b === btn ? '1' : '0');
        });
        renderSelBar();
      });
    });

    pauseBtn.addEventListener('click', function () {
      paused = !paused;
      pauseBtn.textContent = paused ? '继续' : '暂停';
      pauseBtn.setAttribute('data-on', paused ? '1' : '0');
    });
    speedBtn.addEventListener('click', function () {
      speedMul = speedMul === 1 ? 2 : 1;
      speedBtn.textContent = speedMul + 'x';
      speedBtn.setAttribute('data-on', speedMul === 2 ? '1' : '0');
    });
    paneEl.querySelector('[data-td-act="reset"]').addEventListener('click', function () {
      paused = false;
      pauseBtn.textContent = '暂停';
      pauseBtn.setAttribute('data-on', '0');
      resetGame();
    });

    resetGame();
    return { start: startLoop, stop: stopLoop };
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * GAME 2: ORIGINIUM 2048
   * ══════════════════════════════════════════════════════════════════════════ */
  var g2048Engine = null;
  function create2048Engine(paneEl) {
    var gridEl = paneEl.querySelector('.agyrg-2048-grid');
    var scoreEl = paneEl.querySelector('.agyrg-2048-score');
    var bestEl = paneEl.querySelector('.agyrg-2048-best');
    var best = 0;
    try { best = Number(localStorage.getItem(STORAGE_2048_BEST)) || 0; } catch (_) {}

    var board = new Array(16).fill(0);
    var score = 0;
    var prevState = null;

    function spawnTile() {
      var empty = [];
      for (var i = 0; i < 16; i++) if (board[i] === 0) empty.push(i);
      if (!empty.length) return;
      board[empty[Math.floor(Math.random() * empty.length)]] = Math.random() < 0.9 ? 2 : 4;
    }

    function render() {
      gridEl.innerHTML = '';
      for (var i = 0; i < 16; i++) {
        var c = doc.createElement('div');
        c.className = 'agyrg-2048-cell';
        c.setAttribute('data-v', String(board[i]));
        c.textContent = board[i] > 0 ? String(board[i]) : '';
        gridEl.appendChild(c);
      }
      scoreEl.textContent = String(score);
      bestEl.textContent = String(best);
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
        }
      }
      var changed = next.some(function (v, k) { return v !== board[k]; });
      if (!changed) return;
      prevState = { board: board.slice(), score: score };
      board = next;
      score += totalGained;
      if (score > best) {
        best = score;
        try { localStorage.setItem(STORAGE_2048_BEST, String(best)); } catch (_) {}
      }
      spawnTile();
      render();
    }

    function reset() {
      board.fill(0);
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
      render();
    });
    paneEl.querySelector('[data-2048="reset"]').addEventListener('click', reset);

    reset();
    return { move: move };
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
        '<div class="agyrg-title"><i></i><span>RHINE TACTICAL MINI-GAMES</span></div>' +
        '<div style="display:flex;align-items:center;">' +
          '<div class="agyrg-tabs">' +
            '<button type="button" class="agyrg-tab" data-gtab="td" data-on="1">源石防线</button>' +
            '<button type="button" class="agyrg-tab" data-gtab="2048" data-on="0">矩阵 2048</button>' +
          '</div>' +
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
              '<span>DP: <b class="agyrg-td-dp">18</b></span>' +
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
          '<canvas class="agyrg-td-canvas" width="424" height="256"></canvas>' +
          '<div class="agyrg-td-roster">' +
            '<button type="button" class="agyrg-unit" data-unit="van" data-sel="1"><div class="agyrg-unit-top"><span>VAN</span><span class="agyrg-unit-dp">8 DP</span></div><div class="agyrg-unit-name">先锋阻挡</div><div class="agyrg-unit-sub">地面 · 阻2产费</div></button>' +
            '<button type="button" class="agyrg-unit" data-unit="snp" data-sel="0"><div class="agyrg-unit-top"><span>SNP</span><span class="agyrg-unit-dp">10 DP</span></div><div class="agyrg-unit-name">狙击干员</div><div class="agyrg-unit-sub">高台 · 远程速射</div></button>' +
            '<button type="button" class="agyrg-unit" data-unit="cst" data-sel="0"><div class="agyrg-unit-top"><span>CST</span><span class="agyrg-unit-dp">14 DP</span></div><div class="agyrg-unit-name">术师干员</div><div class="agyrg-unit-sub">高台 · 溅射法伤</div></button>' +
            '<button type="button" class="agyrg-unit" data-unit="sup" data-sel="0"><div class="agyrg-unit-top"><span>SUP</span><span class="agyrg-unit-dp">11 DP</span></div><div class="agyrg-unit-name">凝滞辅助</div><div class="agyrg-unit-sub">高台 · 减速光束</div></button>' +
          '</div>' +
          '<div class="agyrg-td-selbar"></div>' +
        '</div>' +
        '<div class="agyrg-pane" data-gpane="2048" hidden>' +
          '<div class="agyrg-2048-hud">' +
            '<div>SCORE: <b class="agyrg-2048-score" style="color:var(--agy-rl-accent,#e46f24)">0</b> &nbsp;|&nbsp; BEST: <b class="agyrg-2048-best">0</b></div>' +
            '<div style="display:flex;gap:6px;"><button type="button" class="agyrg-mini-btn" data-2048="undo">撤销</button><button type="button" class="agyrg-mini-btn" data-2048="reset">重开</button></div>' +
          '</div>' +
          '<div class="agyrg-2048-grid"></div>' +
          '<div class="agyrg-2048-tip"><span>方向键 / WASD 滑动合并方块</span><span>TARGET: 2048</span></div>' +
        '</div>' +
      '</div>';

    doc.body.appendChild(container);
    bannerEl = container.querySelector('.agyrg-banner');

    tdEngine = createTdEngine(container.querySelector('[data-gpane="td"]'));
    g2048Engine = create2048Engine(container.querySelector('[data-gpane="2048"]'));

    container.querySelector('.agyrg-close').addEventListener('click', close);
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
    activeTab = tab === '2048' ? '2048' : 'td';
    if (!container) return;
    container.querySelectorAll('.agyrg-tab').forEach(function (b) {
      b.setAttribute('data-on', b.getAttribute('data-gtab') === activeTab ? '1' : '0');
    });
    container.querySelectorAll('.agyrg-pane').forEach(function (p) {
      p.hidden = p.getAttribute('data-gpane') !== activeTab;
    });
    if (isOpen && activeTab === 'td') tdEngine?.start();
    else tdEngine?.stop();
  }

  function open(tab) {
    ensureMounted();
    isOpen = true;
    container.hidden = false;
    switchTab(tab || activeTab);
    updateBanner();
    try { window.__AGY_RHINE_API__?.syncGameBtn?.(true); } catch (_) {}
  }

  function close() {
    isOpen = false;
    if (container) container.hidden = true;
    tdEngine?.stop();
    try { window.__AGY_RHINE_API__?.syncGameBtn?.(false); } catch (_) {}
  }

  function toggle(tab) {
    if (isOpen) close();
    else open(tab);
  }

  // Keyboard routing for 2048 (only when open & NOT typing inside any input/textarea)
  window.addEventListener('keydown', function (e) {
    if (!isOpen || activeTab !== '2048' || !g2048Engine) return;
    var active = doc.activeElement;
    if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) return;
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
  });

  doc.addEventListener('visibilitychange', function () {
    if (doc.visibilityState === 'hidden') tdEngine?.stop();
    else if (isOpen && activeTab === 'td') tdEngine?.start();
  });

  window.__AGY_RHINE_GAMES__ = {
    open: open,
    close: close,
    toggle: toggle,
    setTaskState: function (busy, elapsedSec, justFinished) {
      taskState.busy = Boolean(busy);
      taskState.elapsedSec = Number(elapsedSec) || 0;
      taskState.justFinished = Boolean(justFinished);
      updateBanner();
    },
  };
})();
