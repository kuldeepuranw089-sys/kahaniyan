/* Hand Cricket - UI, game flow, online play and voice chat. */
(function () {
  'use strict';

  var HC = window.HandCricket;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var REVEAL_MS = 1100;
  var BOT_THINK_MS = 380;

  var S = {
    mode: null,          // 'cpu' | 'online' | 'local'
    role: 'A',           // my side: 'A' host/you, 'B' guest
    isHost: true,
    m: null,
    cfg: { overs: 2, wickets: 3 },
    pending: { A: null, B: null },
    localPicker: 'A',
    awaiting: false,     // waiting on the opponent
    locked: false,
    humanPicks: [],
    net: { peer: null, conn: null, code: null, connected: false, tries: 0 },
    voice: {
      local: null, silent: null, call: null, enabled: false, muted: false,
      remoteReady: false, remoteMuted: false, connected: false, note: ''
    },
    rematchAsked: false
  };

  /* ---------- small helpers ---------- */

  function nameOf(side) {
    if (S.mode === 'local') return side === 'A' ? 'Player 1' : 'Player 2';
    if (side === S.role) return 'You';
    return S.mode === 'cpu' ? 'Computer' : 'Opponent';
  }
  function other(p) { return p === 'A' ? 'B' : 'A'; }
  function show(id) {
    $$('.screen').forEach(function (s) { s.hidden = true; });
    var el = document.getElementById(id);
    if (el) el.hidden = false;
  }
  function rnd6() { return 1 + Math.floor(Math.random() * 6); }

  /* ---------- pads ---------- */

  function buildPad(sel) {
    var pad = $(sel);
    pad.innerHTML = '';
    for (var i = 1; i <= 6; i++) {
      var b = document.createElement('button');
      b.className = 'num';
      b.type = 'button';
      b.dataset.n = String(i);
      b.textContent = String(i);
      b.addEventListener('click', function (ev) {
        onNumber(Number(ev.currentTarget.dataset.n), ev.currentTarget);
      });
      pad.appendChild(b);
    }
  }
  function padSet(sel, disabled, picked) {
    $$(sel + ' .num').forEach(function (b) {
      b.disabled = !!disabled;
      b.classList.toggle('picked', picked != null && Number(b.dataset.n) === picked);
    });
  }

  /* ---------- flow: start ---------- */

  function startMatch(mode) {
    S.mode = mode;
    S.role = 'A';
    S.isHost = true;
    S.pending = { A: null, B: null };
    S.awaiting = false;
    S.locked = false;
    S.humanPicks = [];
    S.localPicker = 'A';
    S.rematchAsked = false;
    S.m = HC.newMatch(S.cfg);
    if (mode === 'local') {
      // Player 1 calls the toss
      S.m.toss.caller = 'A';
    }
    render();
  }

  /* ---------- toss ---------- */

  function renderToss() {
    var m = S.m;
    var iAmCaller = S.mode === 'local' ? S.localPicker === 'A' : S.role === 'A';
    var callerName = nameOf(m.toss.caller);
    var call = m.toss.call;

    $$('#toss-call-row .seg-btn').forEach(function (b) {
      b.classList.toggle('on', call === b.dataset.call);
      b.disabled = !!call || !iAmCaller || S.awaiting;
    });

    if (!call) {
      $('#toss-title').textContent = iAmCaller ? 'Your call' : 'Toss';
      $('#toss-sub').textContent = iAmCaller
        ? 'Call odd or even. Then both of you show a hand.'
        : nameOf(m.toss.caller) + ' is calling odd or even.';
    } else {
      $('#toss-title').textContent = 'Toss';
      $('#toss-sub').textContent = callerName + ' called ' + call + '. Show your hand.';
    }

    $('#toss-pick-label').textContent = S.mode === 'local'
      ? nameOf(S.localPicker) + ', show your hand'
      : 'Show your hand';

    var canPick = !!call && !S.locked && !S.awaiting && S.pending[S.mode === 'local' ? S.localPicker : S.role] == null;
    padSet('#toss-pad', !canPick, S.pending[S.mode === 'local' ? S.localPicker : S.role]);
    $('#toss-wait').hidden = !S.awaiting;
  }

  function tossPick(n) {
    var m = S.m;
    if (!m.toss.call || S.locked || S.awaiting) return;

    if (S.mode === 'cpu') {
      if (S.pending.A != null) return;
      S.pending.A = n;
      beep(520);
      renderToss();
      S.awaiting = true; renderToss();
      setTimeout(function () {
        S.pending.B = rnd6();
        finishToss();
      }, BOT_THINK_MS);
      return;
    }

    if (S.mode === 'local') {
      var who = S.localPicker;
      if (S.pending[who] != null) return;
      S.pending[who] = n;
      beep(520);
      if (who === 'A' && S.pending.B == null) {
        S.localPicker = 'B';
        askPass('Pass to ' + nameOf('B'), 'Hands hidden. Hand the phone over, then tap ready.', function () {
          renderToss();
        });
        return;
      }
      finishToss();
      return;
    }

    if (S.mode === 'online') {
      if (S.role === 'A') {
        if (S.pending.A != null) return;
        S.pending.A = n;
        beep(520);
        if (S.pending.B != null) finishToss();
        else { S.awaiting = true; broadcast(); render(); }
      } else {
        send({ t: 'pick', n: n, phase: 'toss' });
        S.awaiting = true;
        beep(520);
        render();
      }
    }
  }

  function finishToss() {
    var m = S.m;
    var picks = { A: S.pending.A, B: S.pending.B };
    if (picks.A == null || picks.B == null) return;
    HC.resolveToss(m, picks);
    S.pending = { A: null, B: null };
    S.awaiting = false;
    S.localPicker = 'A';
    beep(700, 0.12);
    if (S.mode === 'online' && S.isHost) broadcast();
    render();
    if (S.mode === 'cpu' && m.toss.winner === 'B') {
      setTimeout(function () {
        if (!S.m || S.m.phase !== 'tossChoice') return;
        HC.chooseBat(S.m, 'B', Math.random() < 0.5);
        render();
      }, 800);
    }
  }

  function renderTossChoice() {
    var m = S.m;
    var w = m.toss.winner;
    var picks = m.toss.picks;
    var mine = S.mode === 'local' ? true : w === S.role;

    $('#tc-title').textContent = nameOf(w) + ' won the toss';
    $('#tc-detail').textContent =
      nameOf(m.toss.caller) + ' called ' + m.toss.call + '. ' +
      nameOf('A') + ' ' + picks.A + ' + ' + nameOf('B') + ' ' + picks.B + ' = ' + picks.sum +
      ' (' + picks.parity + ').';

    $('#btn-bat').hidden = !mine;
    $('#btn-bowl').hidden = !mine;
    $('#tc-actions').hidden = !mine;
    $('#tc-wait').hidden = mine;
    $('#tc-wait').textContent = S.mode === 'local'
      ? nameOf(w) + ', choose: bat or bowl.'
      : nameOf(w) + ' is choosing bat or bowl…';
    if (S.mode === 'local') {
      $('#btn-bat').textContent = 'Bat first';
      $('#btn-bowl').textContent = 'Bowl first';
    }
  }

  function chooseBat(bat) {
    var m = S.m;
    if (!m || m.phase !== 'tossChoice') return;
    if (S.mode === 'online' && S.role !== m.toss.winner) return;
    if (S.mode === 'online' && !S.isHost) {
      send({ t: 'choice', bat: !!bat });
      S.awaiting = true;
      $('#tc-actions').hidden = true;
      $('#tc-wait').hidden = false;
      return;
    }
    var who = S.mode === 'online' ? S.role : m.toss.winner;
    HC.chooseBat(m, who, bat);
    S.pending = { A: null, B: null };
    S.awaiting = false;
    S.localPicker = 'A';
    if (S.mode === 'online' && S.isHost) broadcast();
    render();
  }

  /* ---------- play ---------- */

  function renderPlay() {
    var m = S.m;
    var me = S.role, them = other(S.role);
    var a = me, b = them; // left = me, right = them

    function scoreOf(side) {
      if (m.batting === side) return { r: m.runs, w: m.wickets, b: m.balls, live: true };
      if (m.first && m.first.side === side) return { r: m.first.runs, w: m.first.wickets, b: m.first.balls, live: false };
      return null;
    }

    function fill(sel, side) {
      var sc = scoreOf(side);
      $(sel + '-name').textContent = nameOf(side);
      $(sel + '-score').textContent = sc ? sc.r + '/' + sc.w : '\u2013';
      $(sel + '-ov').textContent = sc
        ? HC.oversText(sc.b) + ' / ' + m.cfg.overs + ' ov'
        : 'yet to bat';
      $(sel).classList.toggle('batting', m.batting === side);
    }
    fill('#sb-a', a);
    fill('#sb-b', b);

    var targetLine = $('#target-line');
    if (m.innings === 2 && m.target != null) {
      var need = Math.max(0, m.target - m.runs);
      var ballsLeft = HC.maxBalls(m) - m.balls;
      targetLine.hidden = false;
      var who = nameOf(m.batting);
      var verb = (m.batting === me && S.mode !== 'local') ? 'need' : 'needs';
      targetLine.textContent = who + ' ' + verb + ' ' + need + ' off ' + ballsLeft +
        ' ball' + (ballsLeft === 1 ? '' : 's') + ' to win';
    } else {
      targetLine.hidden = true;
    }

    var batName = nameOf(m.batting);
    var bowlName = nameOf(other(m.batting));
    $('#rev-bat-name').textContent = batName;
    $('#rev-bowl-name').textContent = bowlName;

    var lb = m.lastBall;
    $('#rev-bat').textContent = lb ? String(lb.bat) : '–';
    $('#rev-bowl').textContent = lb ? String(lb.bowl) : '–';

    var v = $('#verdict');
    v.classList.remove('runs', 'out');
    if (!lb) {
      v.textContent = S.locked ? '…' : 'Pick 1–6';
    } else if (lb.out) {
      v.textContent = 'OUT!';
      v.classList.add('out');
    } else {
      v.textContent = '+' + lb.runs + ' run' + (lb.runs === 1 ? '' : 's');
      v.classList.add('runs');
    }

    var picker = S.mode === 'local' ? S.localPicker : S.role;
    var myPick = S.pending[picker];
    var canPick = !S.locked && !S.awaiting && myPick == null &&
      (S.mode !== 'online' || S.net.connected);
    padSet('#play-pad', !canPick, myPick);

    $('#play-wait').hidden = !(S.awaiting || S.locked);
    if (S.awaiting) $('#play-wait').textContent = 'Waiting for them to pick…';
    else if (S.locked) $('#play-wait').textContent = 'Next ball…';

    var log = $('#ball-log');
    log.innerHTML = '';
    m.log.forEach(function (e) {
      var li = document.createElement('li');
      li.textContent = e.out ? 'W' : String(e.runs);
      if (e.out) li.className = 'w';
      li.title = e.bat + ' vs ' + e.bowl;
      log.appendChild(li);
    });
  }

  function playPick(n) {
    var m = S.m;
    if (S.locked || S.awaiting) return;

    if (S.mode === 'cpu') {
      if (S.pending[S.role] != null) return;
      S.pending[S.role] = n;
      S.humanPicks.push(n);
      beep(520);
      S.awaiting = true;
      render();
      setTimeout(function () {
        S.pending.B = botPick();
        resolveBall();
      }, BOT_THINK_MS);
      return;
    }

    if (S.mode === 'local') {
      var who = S.localPicker;
      if (S.pending[who] != null) return;
      S.pending[who] = n;
      beep(520);
      if (who === 'A' && S.pending.B == null) {
        S.localPicker = 'B';
        askPass('Pass to ' + nameOf('B'), 'Hands hidden. Hand the phone over, then tap ready.', function () {
          render();
        });
        return;
      }
      resolveBall();
      return;
    }

    if (S.mode === 'online') {
      if (S.role === 'A') {
        if (S.pending.A != null) return;
        S.pending.A = n;
        beep(520);
        if (S.pending.B != null) resolveBall();
        else { S.awaiting = true; broadcast(); render(); }
      } else {
        send({ t: 'pick', n: n, phase: 'play' });
        S.awaiting = true;
        beep(520);
        render();
      }
    }
  }

  function botPick() {
    // Mostly random, with a light read on what you have been showing.
    var hist = S.humanPicks;
    if (hist.length >= 4 && Math.random() < 0.32) {
      var counts = {}, best = null, bc = 0;
      hist.forEach(function (n) { counts[n] = (counts[n] || 0) + 1; });
      Object.keys(counts).forEach(function (k) { if (counts[k] > bc) { bc = counts[k]; best = Number(k); } });
      if (best && Math.random() < 0.65) return best;
    }
    return rnd6();
  }

  function resolveBall() {
    var m = S.m;
    var batSide = m.batting, bowlSide = other(m.batting);
    var picks = { bat: S.pending[batSide], bowl: S.pending[bowlSide] };
    if (picks.bat == null || picks.bowl == null) return;
    var entry = HC.playBall(m, picks);
    S.pending = { A: null, B: null };
    S.awaiting = false;
    S.localPicker = 'A';
    if (entry && entry.out) beep(180, 0.22); else beep(660, 0.07);
    lock(REVEAL_MS);
    if (S.mode === 'online' && S.isHost) broadcast();
    render();
    if (S.mode === 'local') {
      setTimeout(function () {
        if (!S.m || S.m.phase === 'done' || S.m.phase === 'break') return;
        askPass('Pass to ' + nameOf(S.localPicker), 'Hands hidden. Hand the phone back.', function () { render(); });
      }, REVEAL_MS + 60);
    }
  }

  function lock(ms) {
    S.locked = true;
    clearTimeout(lock._t);
    lock._t = setTimeout(function () {
      S.locked = false;
      if (S.m) render();
    }, ms);
  }

  /* ---------- innings break / result ---------- */

  function renderBreak() {
    var m = S.m;
    $('#break-line').textContent = nameOf(m.batFirst) + ' scored ' + m.first.runs + '/' +
      m.first.wickets + ' in ' + HC.oversText(m.first.balls) + ' overs.';
    var chaser = nameOf(other(m.batFirst));
    $('#break-target').textContent = chaser + (chaser === 'You' ? ' need ' : ' needs ') + (m.first.runs + 1) + ' to win.';
    var driver = S.mode === 'online' ? S.isHost : true;
    $('#btn-continue').hidden = !driver;
    $('#break-wait').hidden = driver;
  }

  function renderResult() {
    var m = S.m, r = m.result;
    var title, sub;
    if (r.tie) {
      title = 'Match tied';
      sub = 'Scores level: ' + r.first.runs + ' each.';
    } else if (r.winner === S.role) {
      title = 'You win!';
      sub = 'You beat ' + nameOf(other(S.role)) + ' by ' + Math.abs(r.first.runs - r.second.runs) + ' runs.';
      if (S.mode === 'local') sub = nameOf(r.winner) + ' wins by ' + Math.abs(r.first.runs - r.second.runs) + ' runs.';
      if (r.second.side === r.winner && r.second.wickets < m.cfg.wickets && r.second.balls < HC.maxBalls(m)) {
        var wl = m.cfg.wickets - r.second.wickets;
        sub = nameOf(r.winner) + ' win by ' + wl + ' wicket' + (wl === 1 ? '' : 's') + '.';
      }
    } else {
      title = nameOf(r.winner) + ' wins';
      sub = nameOf(r.winner) + ' win by ' + Math.abs(r.first.runs - r.second.runs) + ' runs.';
      if (r.second.side === r.winner && r.second.wickets < m.cfg.wickets && r.second.balls < HC.maxBalls(m)) {
        var wl2 = m.cfg.wickets - r.second.wickets;
        sub = nameOf(r.winner) + ' win by ' + wl2 + ' wicket' + (wl2 === 1 ? '' : 's') + '.';
      }
    }
    if (S.mode === 'local' && r.winner) title = nameOf(r.winner) + ' wins';
    if (S.mode === 'online' && r.winner && r.winner !== S.role) title = 'You lose';
    if (S.mode === 'online' && r.winner && r.winner === S.role) title = 'You win!';

    $('#result-title').textContent = title;
    $('#result-sub').textContent = sub;

    var rows = [
      { name: nameOf(r.first.side), v: r.first.runs + '/' + r.first.wickets + ' (' + HC.oversText(r.first.balls) + ' ov)', win: r.winner === r.first.side },
      { name: nameOf(r.second.side), v: r.second.runs + '/' + r.second.wickets + ' (' + HC.oversText(r.second.balls) + ' ov)', win: r.winner === r.second.side }
    ];
    var card = $('#result-card');
    card.innerHTML = '';
    rows.forEach(function (row) {
      var d = document.createElement('div');
      d.className = 'result-row' + (row.win ? ' win' : '');
      var n = document.createElement('span'); n.textContent = row.name;
      var vv = document.createElement('span'); vv.textContent = row.v;
      d.appendChild(n); d.appendChild(vv);
      card.appendChild(d);
    });

    $('#btn-rematch').hidden = false;
    $('#rematch-note').hidden = !S.rematchAsked;
    if (S.rematchAsked) $('#rematch-note').textContent = 'They want a rematch.';
  }

  /* ---------- overlay ---------- */

  function askPass(title, text, cb) {
    var ov = $('#overlay');
    $('#ov-title').textContent = title;
    $('#ov-text').textContent = text;
    ov.hidden = false;
    var btn = $('#ov-btn');
    var handler = function () {
      ov.hidden = true;
      btn.removeEventListener('click', handler);
      if (cb) cb();
    };
    btn.addEventListener('click', handler);
  }

  /* ---------- numbers ---------- */

  function onNumber(n, btn) {
    var m = S.m;
    if (!m) return;
    if (m.phase === 'toss') return tossPick(n);
    if (m.phase === 'innings1' || m.phase === 'innings2') return playPick(n);
  }

  /* ---------- sound ---------- */

  var actx = null;
  function beep(freq, dur) {
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      var o = actx.createOscillator();
      var g = actx.createGain();
      o.type = 'sine';
      o.frequency.value = freq;
      g.gain.value = 0.05;
      o.connect(g); g.connect(actx.destination);
      var t = actx.currentTime;
      g.gain.setValueAtTime(0.05, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (dur || 0.09));
      o.start(t); o.stop(t + (dur || 0.09) + 0.02);
    } catch (e) { /* sound is optional */ }
  }

  /* ---------- networking ---------- */

  var ICE = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:global.stun.twilio.com:3478' }
    ]
  };

  function makeCode() {
    var abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    var out = '';
    for (var i = 0; i < 6; i++) out += abc[Math.floor(Math.random() * abc.length)];
    return out;
  }

  function peerFor(code) {
    return new Peer('hc1-' + code, { debug: 0, config: ICE });
  }

  function setBadge(state) {
    var b = $('#conn-badge');
    if (!state) { b.hidden = true; return; }
    b.hidden = false;
    b.textContent = state === 'on' ? 'Online' : (state === 'wait' ? 'Waiting' : 'Offline');
    b.classList.toggle('off', state === 'off');
  }

  function createRoom() {
    $('#lobby-error').hidden = true;
    $('#btn-create').disabled = true;
    $('#btn-create').textContent = 'Creating…';
    var code = makeCode();
    var peer;
    try {
      peer = peerFor(code);
    } catch (e) {
      lobbyError('Could not start the connection. Check your internet and try again.');
      return;
    }
    S.net.peer = peer;
    S.net.code = code;

    peer.on('open', function () {
      $('#btn-create').disabled = false;
      $('#btn-create').textContent = 'Create room';
      $('#lobby-start').hidden = true;
      $('#lobby-wait').hidden = false;
      $('#room-code').textContent = code;
      $('#lobby-status').textContent = 'Waiting for your opponent to join…';
      setBadge('wait');
    });

    peer.on('connection', function (conn) {
      if (S.net.conn) { try { conn.close(); } catch (e) {} return; }
      S.isHost = true;
      S.role = 'A';
      attach(conn, 'A');
    });

    peer.on('error', function (err) {
      $('#btn-create').disabled = false;
      $('#btn-create').textContent = 'Create room';
      if (err && err.type === 'unavailable-id' && S.net.tries < 4) {
        S.net.tries++;
        try { peer.destroy(); } catch (e) {}
        createRoom();
        return;
      }
      if (err && err.type === 'peer-unavailable') {
        lobbyError('That room is not there. Check the code, or ask them to make a new room.');
      } else if (err && err.type === 'network') {
        lobbyError('Lost the connection to the matchmaking server. Check your internet and try again.');
      } else {
        lobbyError('Connection problem: ' + ((err && err.type) || 'unknown') + '. Try again.');
      }
      setBadge('off');
    });

    peer.on('disconnected', function () { setBadge('off'); });
  }

  function joinRoom(code) {
    code = (code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 6) { lobbyError('Room codes are 6 characters.'); return; }
    $('#lobby-error').hidden = true;
    $('#btn-join').disabled = true;
    $('#btn-join').textContent = 'Joining…';
    var peer;
    try {
      peer = peerFor('g' + Math.random().toString(36).slice(2, 8).toUpperCase());
    } catch (e) {
      lobbyError('Could not start the connection. Check your internet and try again.');
      return;
    }
    S.net.peer = peer;
    S.net.code = code;
    S.isHost = false;
    S.role = 'B';

    peer.on('open', function () {
      var conn = peer.connect('hc1-' + code, { reliable: true });
      attach(conn, 'B');
      setTimeout(function () {
        if (!S.net.connected) {
          $('#btn-join').disabled = false;
          $('#btn-join').textContent = 'Join room';
          lobbyError('Could not reach that room. Check the code, or ask them to send a fresh one.');
        }
      }, 9000);
    });

    peer.on('error', function (err) {
      $('#btn-join').disabled = false;
      $('#btn-join').textContent = 'Join room';
      if (err && err.type === 'peer-unavailable') {
        lobbyError('No room with that code. Ask them to check it and share it again.');
      } else if (err && err.type === 'network') {
        lobbyError('Lost the connection to the matchmaking server. Check your internet and try again.');
      } else {
        lobbyError('Connection problem: ' + ((err && err.type) || 'unknown') + '. Try again.');
      }
      setBadge('off');
    });
  }

  function attach(conn, role) {
    S.net.conn = conn;
    S.role = role;

    conn.on('open', function () {
      S.net.connected = true;
      setBadge('on');
      startHeartbeat();
      $('#lobby-start').hidden = true;
      $('#lobby-wait').hidden = false;
      if (S.isHost) {
        $('#lobby-wait').hidden = true;
        if (!S.m) startMatch('online');
        broadcast();
        render();
      } else {
        $('#lobby-wait').hidden = true;
        $('#lobby-status').textContent = 'Connected.';
      }
      renderVoice();
    });

    conn.on('data', onMessage);

    conn.on('close', function () {
      S.net.connected = false;
      stopHeartbeat();
      setBadge('off');
      S.awaiting = false;
      if (S.m && S.m.phase !== 'done') {
        toastNote('Opponent disconnected.');
        render();
      }
      renderVoice();
    });

    conn.on('error', function () { /* handled by close */ });
  }

  var HB = { timer: null, last: 0 };

  function startHeartbeat() {
    stopHeartbeat();
    HB.last = Date.now();
    HB.timer = setInterval(function () {
      if (!S.net.connected) return;
      send({ t: 'ping' });
      if (Date.now() - HB.last > 12000) markDropped();
    }, 3000);
  }
  function stopHeartbeat() {
    if (HB.timer) { clearInterval(HB.timer); HB.timer = null; }
  }
  function markDropped() {
    if (!S.net.connected) return;
    S.net.connected = false;
    stopHeartbeat();
    setBadge('off');
    S.awaiting = false;
    endCall();
    render();
  }

  function send(msg) {
    if (S.net.conn && S.net.connected) {
      try { S.net.conn.send(msg); } catch (e) {}
    }
  }

  function broadcast() {
    if (!S.isHost || !S.m) return;
    send({ t: 'state', m: S.m });
  }

  function onMessage(msg) {
    if (!msg || !msg.t) return;
    HB.last = Date.now();
    if (msg.t === 'ping') return;
    var m = S.m;

    if (msg.t === 'state') {
      var prevLen = S.m ? S.m.log.length : 0;
      var prevInn = S.m ? S.m.innings : 0;
      S.m = msg.m;
      if (S.m.phase !== 'done') S.rematchAsked = false;
      S.awaiting = false;
      if (S.m.log.length > prevLen || S.m.innings !== prevInn) lock(REVEAL_MS);
      render();
      return;
    }

    if (S.isHost) {
      if (msg.t === 'pick') {
        if (!m) return;
        if (msg.phase === 'toss') {
          if (m.phase !== 'toss') return;
          S.pending.B = msg.n;
          if (S.pending.A != null) finishToss();
          else { broadcast(); render(); }
          return;
        }
        if (msg.phase === 'play') {
          if (m.phase !== 'innings1' && m.phase !== 'innings2') return;
          S.pending.B = msg.n;
          if (S.pending.A != null) resolveBall();
          else { broadcast(); render(); }
          return;
        }
      }
      if (msg.t === 'choice') {
        if (m && m.phase === 'tossChoice' && m.toss.winner === 'B') {
          HC.chooseBat(m, 'B', !!msg.bat);
          broadcast();
          render();
        }
        return;
      }
      if (msg.t === 'rematch') {
        S.rematchAsked = true;
        render();
        return;
      }
      if (msg.t === 'voice-ready') {
        S.voice.remoteReady = true;
        startCall();
        renderVoice();
        return;
      }
      if (msg.t === 'voice-off') {
        S.voice.remoteReady = false;
        endCall();
        renderVoice();
        return;
      }
      if (msg.t === 'mute') {
        S.voice.remoteMuted = !!msg.muted;
        renderVoice();
        return;
      }
      return;
    }

    /* guest side */
    if (msg.t === 'voice-ready') {
      S.voice.remoteReady = true;
      renderVoice();
      return;
    }
    if (msg.t === 'voice-off') {
      S.voice.remoteReady = false;
      renderVoice();
      return;
    }
    if (msg.t === 'mute') {
      S.voice.remoteMuted = !!msg.muted;
      renderVoice();
      return;
    }
  }

  function lobbyError(text) {
    var el = $('#lobby-error');
    el.textContent = text;
    el.hidden = false;
    setBadge(null);
  }

  var noteTimer = null;
  function toastNote(text) {
    clearTimeout(noteTimer);
    var el = $('#play-wait');
    if (el) { el.hidden = false; el.textContent = text; }
  }

  /* ---------- voice ---------- */

  function silentStream() {
    if (S.voice.silent) return S.voice.silent;
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      var ctx = new Ctx();
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      gain.gain.value = 0;
      var dest = ctx.createMediaStreamDestination();
      osc.connect(gain);
      gain.connect(dest);
      osc.start();
      S.voice.silent = dest.stream;
      return dest.stream;
    } catch (e) { return null; }
  }

  function enableVoice() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      S.voice.note = 'This browser does not support voice chat. The game still works.';
      renderVoice();
      return;
    }
    S.voice.note = 'Asking for your microphone…';
    renderVoice();
    navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    }).then(function (stream) {
      S.voice.local = stream;
      S.voice.enabled = true;
      S.voice.muted = false;
      stream.getAudioTracks().forEach(function (t) { t.enabled = true; });
      S.voice.note = '';
      send({ t: 'voice-ready' });
      if (S.isHost) startCall();
      renderVoice();
    }).catch(function () {
      S.voice.note = 'Microphone blocked. Allow the mic for this site in your browser settings, then tap again. You can still play without voice.';
      renderVoice();
    });
  }

  function toggleMute() {
    if (!S.voice.enabled) return;
    S.voice.muted = !S.voice.muted;
    if (S.voice.local) {
      S.voice.local.getAudioTracks().forEach(function (t) { t.enabled = !S.voice.muted; });
    }
    send({ t: 'mute', muted: S.voice.muted });
    renderVoice();
  }

  function startCall() {
    if (!S.isHost || !S.net.connected || !S.net.peer) return;
    if (!S.voice.remoteReady) return;
    var stream = S.voice.local || silentStream();
    if (!stream) return;
    endCall();
    var remoteId = S.net.conn && S.net.conn.peer;
    if (!remoteId) return;
    var call = S.net.peer.call(remoteId, stream);
    if (!call) return;
    S.voice.call = call;
    call.on('stream', attachRemote);
    call.on('error', function () { S.voice.note = 'Voice had trouble connecting. Tap the mic again to retry.'; renderVoice(); });
  }

  function attachRemote(stream) {
    S.voice.connected = true;
    var el = $('#remote-audio');
    el.srcObject = stream;
    el.muted = false;
    var p = el.play();
    if (p && p.catch) {
      p.catch(function () {
        S.voice.note = 'Voice connected. Tap the screen if you cannot hear them.';
        renderVoice();
        var once = function () {
          el.play().catch(function () {});
          document.removeEventListener('click', once);
        };
        document.addEventListener('click', once);
      });
    }
    renderVoice();
  }

  function endCall() {
    if (S.voice.call) {
      try { S.voice.call.close(); } catch (e) {}
      S.voice.call = null;
    }
    S.voice.connected = false;
    var el = $('#remote-audio');
    if (el) el.srcObject = null;
  }

  function renderVoice() {
    var bar = $('#voice-bar');
    if (!bar) return;
    if (S.mode !== 'online' || !S.net.connected) { bar.hidden = true; return; }
    bar.hidden = false;
    var btn = $('#voice-btn');
    btn.classList.remove('on', 'muted');
    if (!S.voice.enabled) {
      btn.textContent = 'Turn on mic';
      btn.classList.remove('on');
    } else if (S.voice.muted) {
      btn.textContent = 'Unmute';
      btn.classList.add('muted');
    } else {
      btn.textContent = 'Mute';
      btn.classList.add('on');
    }
    var st = $('#voice-status');
    var text;
    if (S.voice.note) text = S.voice.note;
    else if (!S.voice.enabled && S.voice.connected) text = 'You can hear them. Tap to turn your mic on.';
    else if (!S.voice.enabled) text = 'Voice chat: tap to allow your mic. Only your opponent hears you.';
    else if (!S.voice.remoteReady) text = 'Your mic is on. Waiting for their mic…';
    else if (S.voice.connected) text = 'Voice connected' + (S.voice.remoteMuted ? ' · they are muted' : '');
    else text = 'Connecting voice…';
    st.textContent = text;
  }

  /* ---------- render ---------- */

  function render() {
    var m = S.m;
    if (!m) { show('screen-home'); updateBack(); return; }
    switch (m.phase) {
      case 'toss': show('screen-toss'); renderToss(); break;
      case 'tossChoice': show('screen-tosschoice'); renderTossChoice(); break;
      case 'innings1':
      case 'innings2': show('screen-play'); renderPlay(); break;
      case 'break': show('screen-break'); renderBreak(); break;
      case 'done': show('screen-result'); renderResult(); break;
      default: show('screen-home');
    }
    updateBack();
    renderVoice();
  }

  function updateBack() {
    var back = $('#btn-back');
    var inMatch = !!(S.m && S.m.phase !== 'done') || S.mode === 'online';
    back.hidden = !inMatch;
  }

  function goHome() {
    stopHeartbeat();
    if (S.net.conn) { try { S.net.conn.close(); } catch (e) {} }
    if (S.net.peer) { try { S.net.peer.destroy(); } catch (e) {} }
    if (S.voice.local) { S.voice.local.getTracks().forEach(function (t) { t.stop(); }); }
    endCall();
    S.net = { peer: null, conn: null, code: null, connected: false, tries: 0 };
    S.voice = { local: null, silent: null, call: null, enabled: false, muted: false, remoteReady: false, remoteMuted: false, connected: false, note: '' };
    S.m = null;
    S.mode = null;
    S.pending = { A: null, B: null };
    S.awaiting = false;
    S.locked = false;
    S.rematchAsked = false;
    setBadge(null);
    $('#lobby-start').hidden = false;
    $('#lobby-wait').hidden = true;
    $('#lobby-error').hidden = true;
    $('#btn-create').disabled = false;
    $('#btn-create').textContent = 'Create room';
    $('#btn-join').disabled = false;
    $('#btn-join').textContent = 'Join room';
    $('#inp-code').value = '';
    render();
  }

  /* ---------- wiring ---------- */

  function init() {
    buildPad('#toss-pad');
    buildPad('#play-pad');

    $$('.mode').forEach(function (b) {
      b.addEventListener('click', function () {
        var mode = b.dataset.mode;
        S.cfg = { overs: Number($('#sel-overs').value), wickets: Number($('#sel-wickets').value) };
        if (mode === 'online') {
          S.mode = 'online';
          S.m = null;
          show('screen-online');
          updateBack();
          return;
        }
        startMatch(mode);
      });
    });

    $$('#toss-call-row .seg-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        var m = S.m;
        if (!m || m.phase !== 'toss' || m.toss.call) return;
        var callerSide = S.mode === 'local' ? S.localPicker : S.role;
        if (callerSide !== m.toss.caller) return;
        HC.setTossCall(m, b.dataset.call);
        if (S.mode === 'online' && S.isHost) broadcast();
        render();
      });
    });

    $('#btn-bat').addEventListener('click', function () { chooseBat(true); });
    $('#btn-bowl').addEventListener('click', function () { chooseBat(false); });

    $('#btn-continue').addEventListener('click', function () {
      if (!S.m || S.m.phase !== 'break') return;
      if (S.mode === 'online' && !S.isHost) return;
      HC.startSecondInnings(S.m);
      S.pending = { A: null, B: null };
      S.awaiting = false;
      S.localPicker = 'A';
      if (S.mode === 'online') broadcast();
      render();
    });

    $('#btn-rematch').addEventListener('click', function () {
      if (S.mode === 'online') {
        if (S.isHost) {
          startMatch('online');
          broadcast();
        } else {
          send({ t: 'rematch' });
          S.rematchAsked = true;
          $('#rematch-note').hidden = false;
          $('#rematch-note').textContent = 'Asked them for a rematch…';
        }
        return;
      }
      var mode = S.mode;
      startMatch(mode);
    });

    $('#btn-home').addEventListener('click', function () { goHome(); });

    $('#btn-back').addEventListener('click', function () {
      if (S.m && S.m.phase !== 'done' && (S.m.phase !== 'toss' || S.m.balls > 0)) {
        if (!window.confirm('Leave the match?')) return;
      }
      goHome();
    });

    $('#btn-create').addEventListener('click', createRoom);
    $('#btn-join').addEventListener('click', function () { joinRoom($('#inp-code').value); });
    $('#inp-code').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') joinRoom($('#inp-code').value);
    });
    $('#btn-copy').addEventListener('click', function () { copyText($('#room-code').textContent, 'Code copied'); });
    $('#btn-copy-link').addEventListener('click', function () {
      var url = location.origin + location.pathname + '?room=' + $('#room-code').textContent;
      copyText(url, 'Invite link copied');
    });

    $('#voice-btn').addEventListener('click', function () {
      if (!S.voice.enabled) enableVoice(); else toggleMute();
    });

    // handle ?room=CODE invite links
    var params = new URLSearchParams(location.search);
    var room = params.get('room');
    if (room) {
      S.mode = 'online';
      show('screen-online');
      $('#inp-code').value = room.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
      setTimeout(function () { joinRoom($('#inp-code').value); }, 300);
    }
  }

  function copyText(text, okMsg) {
    var done = function () { flash(okMsg); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
    } else {
      fallbackCopy(text, done);
    }
  }
  function fallbackCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); done(); } catch (e) {}
    document.body.removeChild(ta);
  }
  var flashTimer = null;
  function flash(msg) {
    var el = $('#lobby-status');
    if (!el) return;
    clearTimeout(flashTimer);
    el.textContent = msg;
    flashTimer = setTimeout(function () { el.textContent = 'Waiting for your opponent to join…'; }, 1800);
  }

  // Incoming voice calls land on the peer; wire it whenever a peer is created.
  var _Peer = window.Peer;
  window.Peer = function (id, opts) {
    var p = new _Peer(id, opts);
    p.on('call', function (call) {
      S.voice.call = call;
      call.answer(S.voice.local || undefined);
      call.on('stream', attachRemote);
      call.on('close', function () { S.voice.connected = false; renderVoice(); });
    });
    return p;
  };
  window.Peer.prototype = _Peer.prototype;

  // debug hook for tests
  window.__hc = {
    state: S,
    HC: HC,
    render: render,
    startMatch: startMatch
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
