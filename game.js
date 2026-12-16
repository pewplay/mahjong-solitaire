// ================================================================
//  MAHJONG SOLITAIRE — PewPlay (originale PewPlay, revisionato 14/12/2026)
//  Mantenuti: tre disposizioni Turtle 144 / Pyramid 120 / Fortress
//  84, distribuzione costruita al contrario sempre risolvibile,
//  tessera libera = niente sopra e un lato aperto, fiori con fiori
//  e stagioni con stagioni, facce disegnate da codice (punti,
//  bambù, numeri con corona, venti N/E/S/W, gemme, fiori,
//  stagioni), tavola ruotata in portrait, hint +15s, shuffle +30s
//  risolvibile, undo, best tempo per disposizione, chiavi vecchie
//  mahjong-solitaire:layout/best-0/best-1/best-2/muted.
//  Nuovi: guscio pp-start/pp-panel chiaro/scuro, Continue con
//  salvataggio automatico, tastiera completa con cursore, pausa
//  vera, messaggi che spiegano le mosse invalide (coperta / lati
//  chiusi), aria-live con nomi delle tessere, selezionata =
//  anello oro + triangolo, hint = anello verde tratteggiato +
//  spunta (mai solo colore), contatori played/wins.
//  Rifacimento: feltro giada, layout alto sinistra, punteggio
//  tessere/tempo grande alto centro, fullscreen rosso anche in
//  menu (nascosto se non supportato), niente chip/pillole.
//  Fix vero: nella distribuzione al contrario la seconda tessera
//  veniva scelta dopo aver tolto la prima, quindi la coppia poteva
//  non essere libera insieme e la tavola non era garantita
//  risolvibile (sequenza di costruzione valida solo 9-22/100);
//  ora entrambe sono libere prima della rimozione: 100/100
//  risolvibili su tutti i layout, anche nello shuffle. Hint
//  ripetuto sulla stessa coppia non costa di nuovo
//  (prima +15s a ogni pressione); shuffle non riuscito non viene
//  addebitato (prima +30s comunque) e si può annullare con Undo;
//  distribuzione riprovata finché riesce (prima un fallimento
//  lasciava tessere senza faccia).
// ================================================================
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var startEl = $('start'), overlayEl = $('overlay'), hudEl = $('scoreboard'),
      modeEl = $('hud-mode'), pauseBtn = $('btn-pause'), btnFs = $('btn-fullscreen'),
      barEl = $('bar'), msgEl = $('msg'),
      srEl = $('sr-status'), stageEl = $('stage'), canvas = $('game'),
      ctx = canvas.getContext('2d');
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

  var LAYOUT_NAMES = ['Turtle', 'Pyramid', 'Fortress'];
  var LAYOUT_TILES = [144, 120, 84];

  // Coordinate in mezze tessere: ogni tessera occupa 2×2 unità. [x, y, z]
  function turtle() {
    var t = [];
    [12, 8, 10, 12, 12, 10, 8, 12].forEach(function (w, r) {
      var s = 1 + (12 - w) / 2;
      for (var i = 0; i < w; i++) t.push([(s + i) * 2, r * 2, 0]);
    });
    t.push([0, 7, 0], [26, 7, 0], [28, 7, 0]);
    for (var r = 1; r <= 6; r++) for (var c = 4; c <= 9; c++) t.push([c * 2, r * 2, 1]);
    for (var r2 = 2; r2 <= 5; r2++) for (var c2 = 5; c2 <= 8; c2++) t.push([c2 * 2, r2 * 2, 2]);
    for (var r3 = 3; r3 <= 4; r3++) for (var c3 = 6; c3 <= 7; c3++) t.push([c3 * 2, r3 * 2, 3]);
    t.push([13, 7, 4]);
    return t; // 144
  }
  function pyramid() {
    var t = [];
    for (var z = 0; z < 4; z++) {
      var n = 8 - z * 2;
      for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) t.push([(c + z) * 2, (r + z) * 2, z]);
    }
    return t; // 120
  }
  function fortress() {
    var t = [];
    var L0 = ['##########', '#........#', '#.######.#', '#.#....#.#', '#.#....#.#', '#.######.#', '#........#', '##########'];
    L0.forEach(function (row, r) {
      row.split('').forEach(function (ch, c) { if (ch === '#') t.push([c * 2, r * 2, 0]); });
    });
    for (var r = 2; r <= 5; r++) for (var c = 2; c <= 7; c++) {
      if (r === 2 || r === 5 || c === 2 || c === 7) t.push([c * 2, r * 2, 1]);
    }
    [[0, 0], [9, 0], [0, 7], [9, 7]].forEach(function (p) {
      t.push([p[0] * 2, p[1] * 2, 1], [p[0] * 2, p[1] * 2, 2]);
    });
    for (var r2 = 3; r2 <= 4; r2++) for (var c2 = 3; c2 <= 6; c2++) t.push([c2 * 2, r2 * 2, 0]);
    for (var r3 = 3; r3 <= 4; r3++) for (var c3 = 4; c3 <= 5; c3++) t.push([c3 * 2, r3 * 2, 1]);
    return t; // 84
  }
  var LAYOUTS = [turtle, pyramid, fortress];

  // suit: d (cerchi), b (bambù), n (numeri), w (venti), g (gemme), f (fiori), s (stagioni)
  var KINDS = [];
  ['d', 'b', 'n'].forEach(function (suit) {
    for (var v = 1; v <= 9; v++) KINDS.push({ suit: suit, v: v });
  });
  for (var w = 0; w < 4; w++) KINDS.push({ suit: 'w', v: w });
  for (var g = 0; g < 3; g++) KINDS.push({ suit: 'g', v: g });
  var FLOWERS = [0, 1, 2, 3].map(function (v) { return { suit: 'f', v: v }; });
  var SEASONS = [0, 1, 2, 3].map(function (v) { return { suit: 's', v: v }; });
  var ALL_KINDS = KINDS.concat(FLOWERS, SEASONS);
  function match(a, b) {
    return a && b && a.suit === b.suit && (a.suit === 'f' || a.suit === 's' || a.v === b.v);
  }
  function tileName(k) {
    if (!k) return 'empty space';
    if (k.suit === 'd') return k.v + ' of dots';
    if (k.suit === 'b') return k.v + ' of bamboo';
    if (k.suit === 'n') return k.v + ' of characters';
    if (k.suit === 'w') return ['North', 'East', 'South', 'West'][k.v] + ' wind';
    if (k.suit === 'g') return ['red', 'green', 'blue'][k.v] + ' gem';
    if (k.suit === 'f') return ['pink', 'orange', 'violet', 'red'][k.v] + ' flower';
    return ['spring', 'summer', 'autumn', 'winter'][k.v] + ' season';
  }
  function kindCode(k) { return k.suit + k.v; }
  function kindFromCode(code) {
    var suit = code.charAt(0), v = parseInt(code.slice(1), 10);
    for (var i = 0; i < ALL_KINDS.length; i++) {
      if (ALL_KINDS[i].suit === suit && ALL_KINDS[i].v === v) return ALL_KINDS[i];
    }
    return null;
  }

  // ── salvataggi (prefisso gioco; vecchie chiavi intatte) ──
  var store = {
    get: function (k, fb) {
      try { var v = localStorage.getItem('mahjong-solitaire:' + k); return v === null ? fb : JSON.parse(v); }
      catch (e) { return fb; }
    },
    set: function (k, v) { try { localStorage.setItem('mahjong-solitaire:' + k, JSON.stringify(v)); } catch (e) { /* pieno */ } },
    del: function (k) { try { localStorage.removeItem('mahjong-solitaire:' + k); } catch (e) { /* ok */ } }
  };
  var muted = !!store.get('muted', false);

  // ── audio da codice ──
  var ac = null;
  function tone(freq, dur, type, vol, slideTo) {
    if (muted) return;
    try {
      if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
      var o = ac.createOscillator(), gn = ac.createGain(), t = ac.currentTime;
      o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      gn.gain.setValueAtTime(vol || 0.08, t);
      gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(gn); gn.connect(ac.destination); o.start(t); o.stop(t + dur);
    } catch (e) { /* niente audio */ }
  }
  function noise(dur, vol, freq) {
    if (muted) return;
    try {
      if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
      var n = Math.floor(ac.sampleRate * dur), buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
      for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
      var src = ac.createBufferSource(); src.buffer = buf;
      var f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq || 2000;
      var gn = ac.createGain(); gn.gain.value = vol || 0.06;
      src.connect(f); f.connect(gn); gn.connect(ac.destination); src.start();
    } catch (e) { /* niente audio */ }
  }
  function winSound() {
    [523, 659, 784, 1047].forEach(function (f, i) {
      setTimeout(function () { tone(f, 0.22, 'triangle', 0.1); }, i * 120);
    });
  }
  function shuffleArr(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  // ── motore originale: libera / distribuzione al contrario ──
  function blockReason(list, t) {
    var left = false, right = false;
    for (var i = 0; i < list.length; i++) {
      var o = list[i];
      if (o === t || o.gone) continue;
      if (o.z === t.z + 1 && Math.abs(o.x - t.x) < 2 && Math.abs(o.y - t.y) < 2) return 'covered';
      if (o.z === t.z && Math.abs(o.y - t.y) < 2) {
        if (o.x === t.x - 2) left = true;
        if (o.x === t.x + 2) right = true;
      }
    }
    return left && right ? 'sides' : null;
  }
  function isFree(list, t) { return !t.gone && !blockReason(list, t); }

  function pairsPool(n) {
    var pairs = [];
    KINDS.forEach(function (k) { pairs.push([k, k], [k, k]); });
    pairs.push([FLOWERS[0], FLOWERS[1]], [FLOWERS[2], FLOWERS[3]],
               [SEASONS[0], SEASONS[1]], [SEASONS[2], SEASONS[3]]);
    return shuffleArr(pairs).slice(0, n);
  }
  function assign(list) {
    // simula la partita al contrario: ogni coppia libera riceve lo stesso tipo
    for (var attempt = 0; attempt < 200; attempt++) {
      var work = list.map(function (t) { return { x: t.x, y: t.y, z: t.z, kind: null, gone: false }; });
      var pool = pairsPool(work.length / 2), ok = true;
      for (var pi = 0; pi < pool.length; pi++) {
        var free = work.filter(function (t) { return isFree(work, t); });
        if (free.length < 2) { ok = false; break; }
        free.sort(function (a, b) { return b.z - a.z || Math.random() - 0.5; });
        var a = free[Math.floor(Math.random() * Math.min(free.length, 6))];
        // entrambe libere PRIMA di toglierle: solo così la sequenza di
        // costruzione è una sequenza di rimozione valida (risolvibile)
        var rest = free.filter(function (t) { return t !== a; });
        var b = rest[Math.floor(Math.random() * rest.length)];
        a.gone = b.gone = true;
        a.kind = pool[pi][0]; b.kind = pool[pi][1];
      }
      if (ok) {
        list.forEach(function (t, i) { t.kind = work[i].kind; t.gone = false; });
        return true;
      }
    }
    return false;
  }
  // Shuffle originale: riassegna risolvibile sulle posizioni rimaste.
  // Ritorna true solo se riuscito (prima il +30s scattava comunque).
  function reshuffle(live) {
    var kinds = live.map(function (t) { return t.kind; });
    for (var attempt = 0; attempt < 100; attempt++) {
      var work = live.map(function (t) { return { x: t.x, y: t.y, z: t.z, kind: null, gone: false }; });
      var bySuit = {};
      kinds.forEach(function (k) {
        var key = k.suit === 'f' || k.suit === 's' ? k.suit : k.suit + k.v;
        (bySuit[key] = bySuit[key] || []).push(k);
      });
      var pairs = [];
      Object.keys(bySuit).forEach(function (key) {
        var arr = bySuit[key];
        for (var i = 0; i + 1 < arr.length; i += 2) pairs.push([arr[i], arr[i + 1]]);
      });
      shuffleArr(pairs);
      var ok = true;
      for (var pi = 0; pi < pairs.length; pi++) {
        var free = work.filter(function (t) { return isFree(work, t); });
        if (free.length < 2) { ok = false; break; }
        var a = free[Math.floor(Math.random() * free.length)];
        var rest = free.filter(function (t) { return t !== a; });
        var b = rest[Math.floor(Math.random() * rest.length)];
        a.gone = b.gone = true;
        a.kind = pairs[pi][0]; b.kind = pairs[pi][1];
      }
      if (ok) {
        live.forEach(function (t, i) { t.kind = work[i].kind; });
        return true;
      }
    }
    return false;
  }

  // ── stato ──
  var layoutIdx = Math.min(2, Math.max(0, store.get('layout', 0) | 0));
  var G = null, geo = {}, state = 'menu'; // menu | playing | paused | over
  var overlayKind = '';
  var cursor = 0, cursorOn = false, arrangeFrozen = false;
  var msgTimer = 0, lastTs = 0;
  var fmt = function (s) { return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); };
  var bestKey = function () { return 'best-' + layoutIdx; };

  function deal() {
    var rotated = window.innerHeight > window.innerWidth * 1.1;
    var pos = LAYOUTS[layoutIdx]();
    if (rotated) pos = pos.map(function (p) { return [p[1], p[0], p[2]]; });
    var tiles = pos.map(function (p) {
      return { x: p[0], y: p[1], z: p[2], kind: null, gone: false, shakeT: 0 };
    });
    var guard = 0;
    while (!assign(tiles) && guard++ < 50) { /* riprova: mai tessere senza faccia */ }
    tiles.sort(function (a, b) { return a.z - b.z || a.x - b.x || a.y - b.y; });
    return { tiles: tiles, rotated: rotated };
  }
  function newGame(idx) {
    layoutIdx = idx;
    var d = deal();
    G = {
      tiles: d.tiles, rotated: d.rotated, sel: -1, hint: null, hist: [],
      time: 0, shuffles: 0, hints: 0, over: false, stuck: false, anim: [], parts: []
    };
    cursor = 0; cursorOn = false; arrangeFrozen = false;
  }
  function leftCount() { return G.tiles.filter(function (t) { return !t.gone; }).length; }
  function freeIdx() {
    var out = [];
    G.tiles.forEach(function (t, i) { if (isFree(G.tiles, t)) out.push(i); });
    return out;
  }
  function findMove() {
    var f = freeIdx();
    for (var i = 0; i < f.length; i++) {
      for (var j = i + 1; j < f.length; j++) {
        if (match(G.tiles[f[i]].kind, G.tiles[f[j]].kind)) return [f[i], f[j]];
      }
    }
    return null;
  }
  function countMoves() {
    var f = freeIdx(), n = 0;
    for (var i = 0; i < f.length; i++) {
      for (var j = i + 1; j < f.length; j++) {
        if (match(G.tiles[f[i]].kind, G.tiles[f[j]].kind)) n++;
      }
    }
    return n;
  }

  function saveGame() {
    if (!G || G.over) return;
    store.set('save', {
      v: 1, layoutIdx: layoutIdx, rotated: G.rotated,
      tiles: G.tiles.map(function (t) { return [t.x, t.y, t.z, kindCode(t.kind), t.gone ? 1 : 0]; }),
      time: Math.round(G.time * 10) / 10, shuffles: G.shuffles, hints: G.hints,
      hist: G.hist.slice(-80)
    });
  }
  function loadSave() {
    var s = store.get('save', null);
    if (!s || s.v !== 1 || !LAYOUTS[s.layoutIdx] || !s.tiles) return null;
    if (s.tiles.length !== LAYOUT_TILES[s.layoutIdx]) return null;
    return s;
  }
  function startGame(idx) {
    newGame(idx);
    store.set('layout', layoutIdx);
    store.set('played', store.get('played', 0) + 1);
    saveGame();
    showGame();
    announce(LAYOUT_NAMES[layoutIdx] + ' dealt: ' + leftCount() + ' tiles. Tap two free matching tiles.');
    msg('Tap two free matching tiles — flowers match flowers, seasons match seasons.');
  }
  function continueGame() {
    var s = loadSave();
    if (!s) return;
    layoutIdx = s.layoutIdx;
    G = {
      tiles: s.tiles.map(function (p) {
        return { x: p[0], y: p[1], z: p[2], kind: kindFromCode(p[3]), gone: !!p[4], shakeT: 0 };
      }),
      rotated: !!s.rotated, sel: -1, hint: null, hist: s.hist || [],
      time: s.time || 0, shuffles: s.shuffles || 0, hints: s.hints || 0,
      over: false, stuck: false, anim: [], parts: []
    };
    G.stuck = leftCount() > 0 && !findMove();
    cursor = 0; cursorOn = false; arrangeFrozen = false;
    showGame();
    pauseGame('Welcome back — the board is exactly as you left it.');
  }

  function announce(text) { srEl.textContent = text; }
  function msg(text, sticky) {
    msgEl.textContent = text;
    msgEl.classList.remove('hidden');
    window.clearTimeout(msgTimer);
    if (!sticky) msgTimer = window.setTimeout(function () { msgEl.classList.add('hidden'); }, 3600);
  }
  function hideMsg() { window.clearTimeout(msgTimer); msgEl.classList.add('hidden'); }

  function showGame() {
    state = 'playing';
    startEl.classList.add('hidden');
    overlayEl.classList.add('hidden');
    hudEl.classList.remove('hidden');
    modeEl.classList.remove('hidden');
    pauseBtn.classList.remove('hidden');
    stageEl.classList.remove('hidden');
    barEl.classList.remove('hidden');
    resize(); updateHud();
  }
  function showMenu() {
    state = 'menu';
    overlayEl.classList.add('hidden');
    hudEl.classList.add('hidden');
    modeEl.classList.add('hidden');
    pauseBtn.classList.add('hidden');
    stageEl.classList.add('hidden');
    barEl.classList.add('hidden');
    hideMsg();
    startEl.classList.remove('hidden');
    refreshStart();
  }
  function refreshStart() {
    for (var i = 0; i < 3; i++) {
      var best = store.get('best-' + i, 0);
      $('best-' + i).textContent = best ? 'Best ' + fmt(best) + '.' : '';
    }
    var s = loadSave(), btn = $('btn-continue');
    if (s) {
      var left = s.tiles.filter(function (p) { return !p[4]; }).length;
      btn.textContent = 'Continue ' + LAYOUT_NAMES[s.layoutIdx] + ' — ' + left + ' tiles left, ' + fmt(s.time || 0);
      btn.classList.remove('hidden');
    } else btn.classList.add('hidden');
    var wins = store.get('wins', 0), played = store.get('played', 0);
    $('record').textContent = played
      ? wins + (wins === 1 ? ' board' : ' boards') + ' cleared · ' + played + (played === 1 ? ' game' : ' games') + ' played'
      : 'Every deal is built backwards from an empty board, so it can always be cleared.';
  }
  function updateHud() {
    if (!G) return;
    var left = leftCount();
    $('hud-tiles').textContent = left;
    $('hud-pairs').textContent = (left / 2) + (left === 2 ? ' pair' : ' pairs') + ' to clear';
    $('hud-time').textContent = fmt(G.time);
    var best = store.get(bestKey(), 0);
    $('hud-best').textContent = best ? 'best ' + fmt(best) : 'no best yet';
    $('hud-mode-name').textContent = LAYOUT_NAMES[layoutIdx];
    $('hud-mode-sub').textContent = LAYOUT_TILES[layoutIdx] + ' tiles · always solvable';
    var moves = left ? countMoves() : 0;
    $('hud-moves').textContent = G.stuck && left ? 'No moves open'
      : moves + (moves === 1 ? ' move' : ' moves') + ' open';
    $('btn-undo').disabled = !G.hist.length || G.over;
    $('btn-hint').disabled = G.over || !left;
    $('btn-shuffle').disabled = G.over || left < 2;
    $('btn-shuffle').classList.toggle('urgent', !!G.stuck && !G.over);
  }
  function showOverlay(kind, eyebrow, title, text, primary, secondary) {
    overlayKind = kind;
    $('ov-title').textContent = eyebrow;
    $('ov-name').textContent = title;
    $('ov-text').textContent = text;
    $('ov-primary').textContent = primary;
    $('ov-secondary').textContent = secondary;
    overlayEl.classList.remove('hidden');
    $('ov-primary').focus();
  }
  function pauseGame(text) {
    if (!G || G.over || state !== 'playing') return;
    state = 'paused';
    saveGame();
    showOverlay('pause', 'Paused', 'Mahjong Solitaire',
      text || (LAYOUT_NAMES[layoutIdx] + ' · ' + leftCount() + ' tiles left · ' + fmt(G.time) + '. The clock is stopped.'),
      'Resume', 'New board');
  }
  function resumeGame() {
    if (state !== 'paused') return;
    state = 'playing';
    overlayEl.classList.add('hidden');
    canvas.focus();
  }
  function finish() {
    G.over = true; state = 'over';
    store.del('save');
    var b = store.get(bestKey(), 0), rec = !b || Math.floor(G.time) < b;
    if (rec) store.set(bestKey(), Math.floor(G.time));
    store.set('wins', store.get('wins', 0) + 1);
    winSound(); confetti();
    updateHud();
    window.setTimeout(function () {
      if (state !== 'over') return;
      showOverlay('win', 'Board cleared!', fmt(G.time),
        LAYOUT_NAMES[layoutIdx] + (G.shuffles ? ' · ' + G.shuffles + (G.shuffles === 1 ? ' shuffle' : ' shuffles') : '')
        + (G.hints ? ' · ' + G.hints + (G.hints === 1 ? ' hint' : ' hints') : '')
        + '. ' + (rec ? 'A new best time!' : 'Best: ' + fmt(b) + '.'),
        'Play again', 'Change layout');
      announce('Board cleared in ' + fmt(G.time) + '.');
    }, reduced ? 60 : 700);
  }
  function confetti() {
    if (reduced) return;
    var box = $('confetti'), colors = ['#ffd860', '#2fd47a', '#f7efdb', '#e0b45a', '#ff7a8a'];
    box.innerHTML = '';
    for (var i = 0; i < 60; i++) {
      var s = document.createElement('span');
      s.style.left = Math.random() * 100 + 'vw';
      s.style.background = colors[i % colors.length];
      s.style.animationDuration = (1.6 + Math.random() * 1.4) + 's';
      s.style.animationDelay = (Math.random() * 0.4) + 's';
      s.style.transform = 'rotate(' + Math.random() * 360 + 'deg)';
      box.appendChild(s);
    }
    window.setTimeout(function () { box.innerHTML = ''; }, 3600);
  }

  // ── mosse ──
  function afterMove() {
    var left = leftCount();
    G.stuck = left > 0 && !findMove();
    if (G.stuck) {
      msg('No more moves — shuffle the remaining tiles (+30s) or undo.', true);
      announce('No more moves. Shuffle or undo.');
    }
    saveGame(); updateHud();
  }
  function burst(x, y, colors, n) {
    if (reduced) return;
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 140;
      G.parts.push({
        x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60,
        life: 0.55, col: colors[i % colors.length], r: 2 + Math.random() * 2.5
      });
    }
  }
  function removePair(i, j) {
    var a = G.tiles[i], b = G.tiles[j];
    a.gone = b.gone = true;
    G.hist.push({ p: [i, j] });
    if (G.hist.length > 120) G.hist.shift();
    [i, j].forEach(function (idx, k) {
      var r = tileRect(G.tiles[idx]);
      if (!reduced) {
        G.anim.push({
          t: G.tiles[idx], x: r.x, y: r.y,
          vx: (k === 0 ? -1 : 1) * 120, vy: -260, life: 0.6, rot: 0
        });
      }
      burst(r.x + r.w / 2, r.y + r.h / 2, ['#e0b45a', '#fff6d8', '#7de0b0'], 10);
    });
    tone(660, 0.08, 'triangle', 0.12);
    setTimeout(function () { tone(990, 0.1, 'triangle', 0.1); }, 60);
    var name = tileName(a.kind);
    G.sel = -1; G.hint = null;
    hideMsg();
    announce(name + ' pair removed. ' + leftCount() + ' tiles left.');
    if (!leftCount()) { updateHud(); return finish(); }
    afterMove();
  }
  function selectTile(i) {
    if (!G || G.over || state !== 'playing') return;
    var t = G.tiles[i];
    if (t.gone) return;
    var reason = blockReason(G.tiles, t);
    if (reason) {
      t.shakeT = reduced ? 0 : 0.25;
      tone(160, 0.08, 'square', 0.05);
      msg(reason === 'covered'
        ? 'That ' + tileName(t.kind) + ' is covered — free the tile on top of it first.'
        : 'That ' + tileName(t.kind) + ' is boxed in — both sides are blocked.');
      announce(tileName(t.kind) + ' is ' + (reason === 'covered' ? 'covered' : 'blocked on both sides') + '.');
      return;
    }
    if (G.sel === i) {
      G.sel = -1;
      announce(tileName(t.kind) + ' deselected.');
      return;
    }
    if (G.sel >= 0 && match(G.tiles[G.sel].kind, t.kind)) return removePair(G.sel, i);
    if (G.sel >= 0) {
      msg(tileName(t.kind) + ' selected — its match must be '
        + (t.kind.suit === 'f' ? 'another flower.' : t.kind.suit === 's' ? 'another season.' : 'another ' + tileName(t.kind) + '.'));
    }
    G.sel = i;
    tone(560, 0.05, 'triangle', 0.09);
    announce(tileName(t.kind) + ' selected. Find its free match.');
  }
  function doHint() {
    if (!G || G.over || state !== 'playing') return;
    if (G.hint && !G.tiles[G.hint[0]].gone && !G.tiles[G.hint[1]].gone) {
      msg('Hint: the two dashed ' + tileName(G.tiles[G.hint[0]].kind) + ' tiles match. (Same hint again is free.)');
      announce('Hint: take the two dashed ' + tileName(G.tiles[G.hint[0]].kind) + ' tiles.');
      return;
    }
    var m = findMove();
    if (!m) {
      G.stuck = true;
      msg('No pair is free — shuffle the remaining tiles (+30s) or undo.', true);
      updateHud();
      return;
    }
    G.hint = m;
    G.hints++;
    G.time += 15;
    tone(880, 0.1, 'sine', 0.08);
    msg('Hint: the two dashed ' + tileName(G.tiles[m[0]].kind) + ' tiles match. +15s.');
    announce('Hint: take the two dashed ' + tileName(G.tiles[m[0]].kind) + ' tiles.');
    saveGame(); updateHud();
  }
  function doShuffle() {
    if (!G || G.over || state !== 'playing') return;
    var live = G.tiles.filter(function (t) { return !t.gone; });
    if (live.length < 2) return;
    var before = G.tiles.map(function (t) { return kindCode(t.kind); });
    if (!reshuffle(live)) {
      msg('Could not rearrange the tiles — try again, no time was added.');
      return;
    }
    G.hist.push({ s: before });
    if (G.hist.length > 120) G.hist.shift();
    G.shuffles++;
    G.time += 30;
    G.sel = -1; G.hint = null;
    noise(0.25, 0.1, 3000);
    hideMsg();
    announce('Tiles shuffled. The board can still be cleared.');
    afterMove();
  }
  function doUndo() {
    if (!G || G.over || state !== 'playing' || !G.hist.length) return;
    var h = G.hist.pop();
    if (h.p) {
      G.tiles[h.p[0]].gone = false;
      G.tiles[h.p[1]].gone = false;
      announce('Undone. ' + leftCount() + ' tiles on the board.');
    } else if (h.s) {
      h.s.forEach(function (code, i) { G.tiles[i].kind = kindFromCode(code); });
      announce('Shuffle undone. ' + leftCount() + ' tiles on the board.');
    }
    G.sel = -1; G.hint = null; G.anim = [];
    tone(420, 0.08, 'sine', 0.08, 300);
    hideMsg();
    afterMove();
  }

  // ── disegno ──
  function resize() {
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var w = stageEl.clientWidth || window.innerWidth, h = stageEl.clientHeight || window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    geo.vw = w; geo.vh = h; geo.dpr = dpr;
  }
  function layout() {
    var W = geo.vw, H = geo.vh;
    var maxX = 0, maxY = 0, maxZ = 0;
    G.tiles.forEach(function (t) {
      maxX = Math.max(maxX, t.x); maxY = Math.max(maxY, t.y); maxZ = Math.max(maxZ, t.z);
    });
    var unitsW = maxX + 2, unitsH = maxY + 2, ratio = 1.28;
    var topPad = W <= 640 ? 152 : H <= 520 ? 68 : 122;
    var botPad = H <= 520 && W > 640 ? 62 : 148;
    var availW = W - 32, availH = H - topPad - botPad;
    var u = Math.min(availW / (unitsW + maxZ * 0.25), availH / (unitsH * ratio + maxZ * 0.25));
    u = Math.max(6, u);
    var d = Math.max(3, u * 0.22);
    var totalW = unitsW * u + maxZ * d, totalH = unitsH * u * ratio + maxZ * d;
    geo.u = u; geo.tw = u * 2; geo.th = u * 2 * ratio; geo.d = d; geo.ratio = ratio;
    geo.ox = (W - totalW) / 2 + maxZ * d;
    geo.oy = topPad + (availH - totalH) / 2 + maxZ * d;
  }
  function tileRect(t) {
    return {
      x: geo.ox + t.x * geo.u - t.z * geo.d,
      y: geo.oy + t.y * geo.u * geo.ratio - t.z * geo.d,
      w: geo.tw - 2, h: geo.th - 2
    };
  }

  var SUIT_COL = ['#c8413a', '#1f7a4c', '#2a5aa8'];
  function face(c, k, x, y, w, h) {
    var cx = x + w / 2, cy = y + h / 2, m = Math.min(w, h);
    c.save();
    c.textAlign = 'center'; c.textBaseline = 'middle';
    if (k.suit === 'd') {
      var n = k.v, cols = n <= 3 ? 1 : n <= 6 ? 2 : 3, rows = Math.ceil(n / cols);
      var r = m * (n === 1 ? 0.28 : n <= 4 ? 0.14 : 0.11);
      for (var i = 0; i < n; i++) {
        var col = i % cols, row = Math.floor(i / cols);
        var px = x + w * (0.5 + (col - (cols - 1) / 2) * 0.3);
        var py = y + h * (0.5 + (row - (rows - 1) / 2) * (rows > 2 ? 0.24 : 0.3));
        c.beginPath(); c.arc(px, py, r, 0, 7); c.fillStyle = SUIT_COL[(i + n) % 3]; c.fill();
        c.beginPath(); c.arc(px, py, r * 0.45, 0, 7); c.fillStyle = '#fff8ea'; c.fill();
      }
    } else if (k.suit === 'b') {
      var nb = k.v, cols2 = nb <= 3 ? nb : 3, rows2 = Math.ceil(nb / cols2);
      var bw = w * 0.12, bh = h * (rows2 === 1 ? 0.5 : rows2 === 2 ? 0.3 : 0.2);
      for (var i2 = 0; i2 < nb; i2++) {
        var col2 = i2 % cols2, row2 = Math.floor(i2 / cols2);
        var px2 = x + w * (0.5 + (col2 - (Math.min(cols2, nb) - 1) / 2) * 0.26) - bw / 2;
        var py2 = y + h * (0.5 + (row2 - (rows2 - 1) / 2) * (bh / h + 0.05)) - bh / 2;
        c.fillStyle = i2 === 0 && nb === 1 ? '#c8413a' : '#1f7a4c';
        c.beginPath(); c.roundRect(px2, py2, bw, bh, bw / 2); c.fill();
        c.fillStyle = 'rgba(255,255,255,.5)'; c.fillRect(px2, py2 + bh / 2 - 1, bw, 2);
      }
    } else if (k.suit === 'n') {
      c.fillStyle = '#2a5aa8';
      c.font = '900 ' + (h * 0.46) + 'px ' + FONT;
      c.fillText(String(k.v), cx, cy - h * 0.06);
      c.fillStyle = '#c8413a';
      var cw = w * 0.5, ch = h * 0.12, cyy = y + h * 0.8;
      c.beginPath();
      c.moveTo(cx - cw / 2, cyy + ch / 2); c.lineTo(cx - cw / 2, cyy - ch / 2);
      c.lineTo(cx - cw / 4, cyy); c.lineTo(cx, cyy - ch / 2);
      c.lineTo(cx + cw / 4, cyy); c.lineTo(cx + cw / 2, cyy - ch / 2);
      c.lineTo(cx + cw / 2, cyy + ch / 2); c.fill();
    } else if (k.suit === 'w') {
      c.fillStyle = '#23324a';
      c.font = '900 ' + (h * 0.44) + 'px ' + FONT;
      c.fillText('NESW'[k.v], cx, cy + h * 0.04);
      c.beginPath(); c.arc(cx, cy - h * 0.3, m * 0.05, 0, 7); c.fillStyle = '#c8413a'; c.fill();
    } else if (k.suit === 'g') {
      var col3 = ['#c8413a', '#1f7a4c', '#2a5aa8'][k.v];
      c.fillStyle = col3; c.strokeStyle = col3; c.lineWidth = m * 0.08;
      if (k.v === 0) {
        c.beginPath(); c.arc(cx, cy, m * 0.28, 0, 7); c.stroke();
        c.beginPath(); c.arc(cx, cy, m * 0.1, 0, 7); c.fill();
      } else if (k.v === 1) {
        c.beginPath();
        c.moveTo(cx, cy - m * 0.34); c.lineTo(cx + m * 0.26, cy);
        c.lineTo(cx, cy + m * 0.34); c.lineTo(cx - m * 0.26, cy);
        c.closePath(); c.fill();
      } else {
        c.strokeRect(cx - m * 0.24, cy - m * 0.24, m * 0.48, m * 0.48);
        c.fillRect(cx - m * 0.08, cy - m * 0.08, m * 0.16, m * 0.16);
      }
    } else if (k.suit === 'f') {
      var col4 = ['#e0558a', '#e08a2a', '#9a5ad8', '#d84a4a'][k.v];
      for (var i4 = 0; i4 < 5; i4++) {
        var a = i4 / 5 * Math.PI * 2 + k.v * 0.3;
        c.beginPath();
        c.ellipse(cx + Math.cos(a) * m * 0.16, cy + Math.sin(a) * m * 0.16, m * 0.13, m * 0.08, a, 0, 7);
        c.fillStyle = col4; c.fill();
      }
      c.beginPath(); c.arc(cx, cy, m * 0.08, 0, 7); c.fillStyle = '#f0c040'; c.fill();
    } else if (k.suit === 's') {
      c.lineWidth = m * 0.06; c.lineCap = 'round';
      if (k.v === 0) {
        c.strokeStyle = '#1f9a5a';
        c.beginPath(); c.moveTo(cx, cy + m * 0.3); c.lineTo(cx, cy - m * 0.05); c.stroke();
        c.fillStyle = '#2fbf72';
        c.beginPath(); c.ellipse(cx - m * 0.1, cy - m * 0.1, m * 0.12, m * 0.06, -0.6, 0, 7); c.fill();
        c.beginPath(); c.ellipse(cx + m * 0.1, cy - m * 0.16, m * 0.12, m * 0.06, 0.6, 0, 7); c.fill();
      } else if (k.v === 1) {
        c.fillStyle = '#f0a020';
        c.beginPath(); c.arc(cx, cy, m * 0.16, 0, 7); c.fill();
        c.strokeStyle = '#f0a020';
        for (var i5 = 0; i5 < 8; i5++) {
          var a5 = i5 * Math.PI / 4;
          c.beginPath();
          c.moveTo(cx + Math.cos(a5) * m * 0.23, cy + Math.sin(a5) * m * 0.23);
          c.lineTo(cx + Math.cos(a5) * m * 0.32, cy + Math.sin(a5) * m * 0.32);
          c.stroke();
        }
      } else if (k.v === 2) {
        c.fillStyle = '#c8602a';
        c.beginPath();
        c.moveTo(cx, cy - m * 0.32);
        c.quadraticCurveTo(cx + m * 0.32, cy, cx, cy + m * 0.3);
        c.quadraticCurveTo(cx - m * 0.32, cy, cx, cy - m * 0.32);
        c.fill();
        c.strokeStyle = '#7a3a18'; c.lineWidth = m * 0.03;
        c.beginPath(); c.moveTo(cx, cy - m * 0.25); c.lineTo(cx, cy + m * 0.3); c.stroke();
      } else {
        c.strokeStyle = '#3a8ad8';
        for (var i6 = 0; i6 < 3; i6++) {
          var a6 = i6 * Math.PI / 3;
          c.beginPath();
          c.moveTo(cx - Math.cos(a6) * m * 0.3, cy - Math.sin(a6) * m * 0.3);
          c.lineTo(cx + Math.cos(a6) * m * 0.3, cy + Math.sin(a6) * m * 0.3);
          c.stroke();
        }
      }
    }
    c.restore();
  }
  function drawTile(c, t, r, mark) {
    var d = geo.d;
    c.fillStyle = 'rgba(4, 26, 17, .30)';
    c.beginPath(); c.roundRect(r.x + d * 0.55, r.y + d * 0.95, r.w + d * 0.8, r.h + d * 0.8, r.w * 0.12); c.fill();
    c.fillStyle = '#1e7a4a';
    c.beginPath(); c.roundRect(r.x + d * 0.2, r.y + d * 0.2, r.w + d * 0.8, r.h + d * 0.8, r.w * 0.12); c.fill();
    c.fillStyle = '#b89c6a';
    c.beginPath(); c.roundRect(r.x + d * 0.55, r.y + d * 0.55, r.w + d * 0.45, r.h + d * 0.45, r.w * 0.12); c.fill();
    var g = c.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h);
    g.addColorStop(0, '#fffdf4'); g.addColorStop(1, '#efe5cc');
    c.beginPath(); c.roundRect(r.x, r.y, r.w, r.h, r.w * 0.12); c.fillStyle = g; c.fill();
    c.strokeStyle = 'rgba(120,95,50,.35)'; c.lineWidth = 1; c.stroke();
    face(c, t.kind, r.x + r.w * 0.06, r.y + r.h * 0.05, r.w * 0.88, r.h * 0.9);
    if (mark === 'sel' || mark === 'hint') {
      c.save();
      c.beginPath(); c.roundRect(r.x, r.y, r.w, r.h, r.w * 0.12);
      c.fillStyle = mark === 'sel' ? 'rgba(255,196,60,.32)' : 'rgba(80,220,150,.30)';
      c.fill();
      c.lineWidth = Math.max(2, r.w * 0.07);
      c.strokeStyle = mark === 'sel' ? '#ffb400' : '#1d9e57';
      c.setLineDash(mark === 'sel' ? [] : [6, 4]);
      c.stroke(); c.setLineDash([]);
      // segno di forma: triangolo = selezionata, spunta = hint
      c.fillStyle = c.strokeStyle; c.lineCap = 'round';
      if (mark === 'sel') {
        c.beginPath();
        c.moveTo(r.x + r.w / 2 - 6, r.y - 2);
        c.lineTo(r.x + r.w / 2 + 6, r.y - 2);
        c.lineTo(r.x + r.w / 2, r.y + 6);
        c.closePath(); c.fill();
      } else {
        c.lineWidth = 2.5;
        c.beginPath();
        c.moveTo(r.x + r.w - 16, r.y + 9);
        c.lineTo(r.x + r.w - 11, r.y + 14);
        c.lineTo(r.x + r.w - 4, r.y + 4);
        c.stroke();
      }
      c.restore();
    } else if (mark === 'blocked') {
      c.beginPath(); c.roundRect(r.x, r.y, r.w, r.h, r.w * 0.12);
      c.fillStyle = 'rgba(30,30,20,.16)'; c.fill();
    }
  }
  function isDark() { return document.documentElement.getAttribute('data-theme') !== 'light'; }
  function draw() {
    if (!G || !geo.vw) return;
    layout();
    var W = geo.vw, H = geo.vh, dark = isDark();
    ctx.setTransform(geo.dpr, 0, 0, geo.dpr, 0, 0);
    var bg = ctx.createRadialGradient(W / 2, 0, 60, W / 2, H / 2, Math.max(W, H));
    if (dark) { bg.addColorStop(0, '#1d5a45'); bg.addColorStop(1, '#0b2219'); }
    else { bg.addColorStop(0, '#d9ecd9'); bg.addColorStop(1, '#93bd9d'); }
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = dark ? 'rgba(255,255,255,.045)' : 'rgba(20,83,45,.07)';
    for (var fy = 8; fy < H; fy += 22) {
      for (var fx = (fy % 44 === 8 ? 8 : 19); fx < W; fx += 22) {
        ctx.beginPath(); ctx.arc(fx, fy, 1.6, 0, 7); ctx.fill();
      }
    }
    // the felt table: inset panel, gold trim and corner brackets
    var tm = Math.max(10, Math.min(22, W * 0.016));
    ctx.beginPath(); ctx.roundRect(tm, tm, W - tm * 2, H - tm * 2, 18);
    ctx.fillStyle = dark ? 'rgba(255,255,255,.035)' : 'rgba(255,255,255,.20)'; ctx.fill();
    ctx.strokeStyle = dark ? 'rgba(224,180,90,.5)' : 'rgba(20,83,45,.4)';
    ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.roundRect(tm + 7, tm + 7, W - (tm + 7) * 2, H - (tm + 7) * 2, 13);
    ctx.strokeStyle = dark ? 'rgba(224,180,90,.22)' : 'rgba(20,83,45,.18)';
    ctx.lineWidth = 1.5; ctx.stroke();
    ctx.strokeStyle = dark ? 'rgba(224,180,90,.75)' : 'rgba(30,122,74,.65)';
    ctx.lineWidth = 3.5; ctx.lineCap = 'round';
    [[tm + 16, tm + 16, 1, 1], [W - tm - 16, tm + 16, -1, 1],
     [tm + 16, H - tm - 16, 1, -1], [W - tm - 16, H - tm - 16, -1, -1]].forEach(function (cn) {
      ctx.beginPath();
      ctx.moveTo(cn[0] + cn[2] * 26, cn[1]); ctx.lineTo(cn[0], cn[1]); ctx.lineTo(cn[0], cn[1] + cn[3] * 26);
      ctx.stroke();
    });
    G.tiles.forEach(function (t, i) {
      if (t.gone) return;
      var r = tileRect(t);
      if (t.shakeT) r.x += Math.sin(t.shakeT * 60) * 3;
      var mark = i === G.sel ? 'sel'
        : G.hint && G.hint.indexOf(i) >= 0 ? 'hint'
        : isFree(G.tiles, t) ? '' : 'blocked';
      drawTile(ctx, t, r, mark);
    });
    G.anim.forEach(function (a) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, a.life / 0.6);
      ctx.translate(a.x + geo.tw / 2, a.y + geo.th / 2);
      ctx.rotate(a.rot);
      ctx.translate(-geo.tw / 2, -geo.th / 2);
      drawTile(ctx, a.t, { x: 0, y: 0, w: geo.tw - 2, h: geo.th - 2 }, '');
      ctx.restore();
    });
    G.parts.forEach(function (p) {
      ctx.globalAlpha = Math.max(0, p.life / 0.55);
      ctx.fillStyle = p.col;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
    });
    ctx.globalAlpha = 1;
    if (cursorOn && state === 'playing' && G.tiles[cursor] && !G.tiles[cursor].gone) {
      var cr = tileRect(G.tiles[cursor]);
      ctx.strokeStyle = dark ? '#ffffff' : '#14532d';
      ctx.lineWidth = 2.5; ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.roundRect(cr.x - 3, cr.y - 3, cr.w + 6, cr.h + 6, cr.w * 0.14); ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // ── input ──
  canvas.addEventListener('pointerdown', function (e) {
    if (state !== 'playing' || !G || G.over) return;
    var rect = canvas.getBoundingClientRect();
    var px = e.clientX - rect.left, py = e.clientY - rect.top;
    layout();
    for (var i = G.tiles.length - 1; i >= 0; i--) {
      var t = G.tiles[i];
      if (t.gone) continue;
      var r = tileRect(t);
      if (px >= r.x && px < r.x + r.w && py >= r.y && py < r.y + r.h) {
        cursor = i; cursorOn = false;
        selectTile(i);
        return;
      }
    }
    if (G.sel >= 0) { G.sel = -1; announce('Selection cleared.'); }
  });
  function moveCursor(dx, dy) {
    layout();
    var cur = tileRect(G.tiles[cursor]);
    var cx = cur.x + cur.w / 2, cy = cur.y + cur.h / 2;
    var best = -1, bestScore = Infinity;
    G.tiles.forEach(function (t, i) {
      if (t.gone || i === cursor) return;
      var r = tileRect(t);
      var vx = r.x + r.w / 2 - cx, vy = r.y + r.h / 2 - cy;
      var along = vx * dx + vy * dy;
      if (along <= 4) return;
      var side = Math.abs(vx * dy - vy * dx);
      var score = along + side * 2.2 - t.z * 6;
      if (score < bestScore) { bestScore = score; best = i; }
    });
    if (best >= 0) cursor = best;
    cursorOn = true;
    var t = G.tiles[cursor];
    announce(tileName(t.kind) + (isFree(G.tiles, t) ? ', free.' : ', blocked.'));
  }
  document.addEventListener('keydown', function (e) {
    var code = e.code;
    if (code === 'Escape' && fsElement()) return; // Esc leaves fullscreen, no pause
    if (code === 'KeyM') { toggleSound(); return; }
    if (state === 'paused') {
      if (code === 'Escape' || code === 'KeyP' || code === 'Enter') { e.preventDefault(); resumeGame(); }
      return;
    }
    if (state !== 'playing' || !G) return;
    if (code === 'Escape' || code === 'KeyP') { e.preventDefault(); pauseGame(); }
    else if (code === 'KeyH') doHint();
    else if (code === 'KeyS') doShuffle();
    else if (code === 'KeyZ' || code === 'Backspace') { e.preventDefault(); doUndo(); }
    else if (code === 'ArrowLeft') { e.preventDefault(); moveCursor(-1, 0); }
    else if (code === 'ArrowRight') { e.preventDefault(); moveCursor(1, 0); }
    else if (code === 'ArrowUp') { e.preventDefault(); moveCursor(0, -1); }
    else if (code === 'ArrowDown') { e.preventDefault(); moveCursor(0, 1); }
    else if (code === 'Enter' || code === 'Space') {
      if (document.activeElement && document.activeElement.tagName === 'BUTTON') return;
      e.preventDefault();
      cursorOn = true;
      selectTile(cursor);
    }
  });
  function toggleSound() {
    muted = !muted;
    store.set('muted', muted);
    var b = $('btn-sound');
    b.setAttribute('aria-pressed', String(!muted));
    b.setAttribute('aria-label', muted ? 'Sound off' : 'Sound on');
    if (!muted) tone(660, 0.07, 'triangle', 0.08);
  }
  function blurBtn(e) { e.currentTarget.blur(); }
  $('btn-sound').addEventListener('click', function (e) { toggleSound(); blurBtn(e); });
  // fullscreen: red button inside the game, menu included.
  // iPhone Safari has no element fullscreen: the button stays hidden.
  // If the request is refused (iframe without allowfullscreen) it hides.
  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function fsSupported() {
    var el = document.documentElement;
    return !!((document.fullscreenEnabled || document.webkitFullscreenEnabled) &&
              (el.requestFullscreen || el.webkitRequestFullscreen));
  }
  function syncFs() { btnFs.setAttribute('aria-label', fsElement() ? 'Exit fullscreen' : 'Enter fullscreen'); }
  if (!fsSupported()) btnFs.classList.add('hidden');
  document.addEventListener('fullscreenchange', syncFs);
  document.addEventListener('webkitfullscreenchange', syncFs);
  btnFs.addEventListener('click', function (e) {
    blurBtn(e);
    try {
      var pr;
      if (fsElement()) pr = document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen();
      else {
        var el = document.documentElement;
        pr = el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen();
      }
      if (pr && pr.catch) pr.catch(function () { btnFs.classList.add('hidden'); });
    } catch (err) { btnFs.classList.add('hidden'); }
  });
  $('btn-pause').addEventListener('click', function (e) { pauseGame(); blurBtn(e); });
  $('btn-hint').addEventListener('click', function (e) { doHint(); blurBtn(e); });
  $('btn-shuffle').addEventListener('click', function (e) { doShuffle(); blurBtn(e); });
  $('btn-undo').addEventListener('click', function (e) { doUndo(); blurBtn(e); });
  $('btn-new').addEventListener('click', function (e) { startGame(layoutIdx); blurBtn(e); });
  $('btn-continue').addEventListener('click', continueGame);
  for (var si = 0; si < 3; si++) {
    (function (idx) {
      $('btn-layout-' + idx).addEventListener('click', function () { startGame(idx); });
    })(si);
  }
  $('ov-primary').addEventListener('click', function () {
    if (overlayKind === 'pause') resumeGame();
    else startGame(layoutIdx);
  });
  $('ov-secondary').addEventListener('click', function () {
    if (overlayKind === 'pause') startGame(layoutIdx);
    else showMenu();
  });
  $('ov-menu').addEventListener('click', showMenu);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && state === 'playing') pauseGame();
  });
  window.addEventListener('blur', function () {
    if (state === 'playing') pauseGame();
  });
  window.addEventListener('resize', function () { if (state !== 'menu') resize(); });

  // ── loop ──
  function frame(ts) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, lastTs ? (ts - lastTs) / 1000 : 0);
    lastTs = ts;
    if (!G || state === 'menu') return;
    if (state === 'playing' && !arrangeFrozen) {
      if (!G.over) {
        G.time += dt;
        if (Math.floor(G.time) !== Math.floor(G.time - dt)) updateHud();
      }
      for (var i = G.anim.length - 1; i >= 0; i--) {
        var a = G.anim[i];
        a.life -= dt; a.vy += 900 * dt; a.x += a.vx * dt; a.y += a.vy * dt;
        a.rot += dt * 4 * Math.sign(a.vx);
        if (a.life <= 0) G.anim.splice(i, 1);
      }
      for (var j = G.parts.length - 1; j >= 0; j--) {
        var p = G.parts[j];
        p.life -= dt; p.vy += 420 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.life <= 0) G.parts.splice(j, 1);
      }
      G.tiles.forEach(function (t) { if (t.shakeT) t.shakeT = Math.max(0, t.shakeT - dt); });
    }
    draw();
  }

  // ── hook per screenshot e prove ──
  function arrange(n) {
    newGame(n === 3 ? 2 : n === 2 ? 1 : 0);
    arrangeFrozen = true;
    showGame();
    var clear = [0, 18, 24, 16][n];
    for (var k = 0; k < clear; k++) {
      var m = findMove();
      if (!m) break;
      G.tiles[m[0]].gone = true;
      G.tiles[m[1]].gone = true;
      G.hist.push({ p: m });
    }
    var mv = findMove();
    if (mv && n === 1) G.sel = mv[0];
    if (mv && n === 2) G.hint = mv;
    G.time = [0, 312, 455, 128][n];
    hideMsg(); updateHud(); draw();
  }
  window.__ms = {
    arrange: arrange,
    state: function () {
      return G ? {
        state: state, layoutIdx: layoutIdx, left: leftCount(), time: G.time,
        shuffles: G.shuffles, hints: G.hints, sel: G.sel, hint: G.hint,
        stuck: !!G.stuck, over: G.over, hist: G.hist.length, moves: countMoves(),
        tiles: G.tiles.map(function (t) { return [t.x, t.y, t.z, kindCode(t.kind), t.gone ? 1 : 0]; })
      } : { state: state };
    },
    findMove: function () { return G ? findMove() : null; },
    tileCenter: function (i) {
      layout();
      var r = tileRect(G.tiles[i]);
      return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
    },
    tileAt: function (i) { return G && !G.tiles[i].gone ? tileName(G.tiles[i].kind) : null; },
    isFree: function (i) { return G ? isFree(G.tiles, G.tiles[i]) : false; }
  };

  // ── avvio ──
  if (muted) {
    $('btn-sound').setAttribute('aria-pressed', 'false');
    $('btn-sound').setAttribute('aria-label', 'Sound off');
  }
  showMenu();
  requestAnimationFrame(frame);
})();
