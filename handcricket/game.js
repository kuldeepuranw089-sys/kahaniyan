/* Hand Cricket - rules engine. Pure state, no DOM, no network.
   State is a plain object so it can be sent over the wire as-is. */
(function (global) {
  'use strict';

  function other(p) { return p === 'A' ? 'B' : 'A'; }

  function newMatch(cfg) {
    cfg = cfg || {};
    return {
      v: 1,
      cfg: { overs: cfg.overs || 2, wickets: cfg.wickets || 3 },
      phase: 'toss',              // toss | tossChoice | innings1 | break | innings2 | done
      toss: { caller: 'A', call: null, picks: null, winner: null },
      batFirst: null,
      batting: null,
      innings: 1,
      runs: 0, wickets: 0, balls: 0,
      target: null,
      first: null,
      log: [],
      lastBall: null,
      result: null
    };
  }

  function maxBalls(m) { return m.cfg.overs * 6; }
  function oversText(balls) { return Math.floor(balls / 6) + '.' + (balls % 6); }

  function setTossCall(m, call) {
    if (m.phase !== 'toss' || m.toss.call) return false;
    if (call !== 'odd' && call !== 'even') return false;
    m.toss.call = call;
    return true;
  }

  /* picks: {A: 1-6, B: 1-6} -> sets toss result, moves to tossChoice */
  function resolveToss(m, picks) {
    if (m.phase !== 'toss' || !m.toss.call) return null;
    if (!isDigit(picks.A) || !isDigit(picks.B)) return null;
    var sum = picks.A + picks.B;
    var parity = sum % 2 === 0 ? 'even' : 'odd';
    var winner = parity === m.toss.call ? m.toss.caller : other(m.toss.caller);
    m.toss.picks = { A: picks.A, B: picks.B, sum: sum, parity: parity };
    m.toss.winner = winner;
    m.phase = 'tossChoice';
    return winner;
  }

  /* winner of the toss picks bat (true) or bowl (false) */
  function chooseBat(m, player, bat) {
    if (m.phase !== 'tossChoice' || player !== m.toss.winner) return false;
    m.batFirst = bat ? player : other(player);
    m.batting = m.batFirst;
    m.innings = 1;
    m.phase = 'innings1';
    m.runs = 0; m.wickets = 0; m.balls = 0;
    m.log = []; m.lastBall = null;
    return true;
  }

  /* one ball. picks: {bat: 1-6, bowl: 1-6} */
  function playBall(m, picks) {
    if (m.phase !== 'innings1' && m.phase !== 'innings2') return null;
    if (!isDigit(picks.bat) || !isDigit(picks.bowl)) return null;

    var out = picks.bat === picks.bowl;
    var runs = out ? 0 : picks.bat;

    m.balls += 1;
    if (out) m.wickets += 1; else m.runs += runs;

    var entry = {
      bat: picks.bat, bowl: picks.bowl, out: out, runs: runs,
      runsTotal: m.runs, wickets: m.wickets, balls: m.balls,
      innings: m.innings
    };
    m.lastBall = entry;
    m.log.push(entry);

    var oversUp = m.balls >= maxBalls(m);
    var allOut = m.wickets >= m.cfg.wickets;
    var chased = m.innings === 2 && m.target != null && m.runs >= m.target;

    if (chased || oversUp || allOut) {
      if (m.innings === 1) {
        m.first = { side: m.batFirst, runs: m.runs, wickets: m.wickets, balls: m.balls };
        m.phase = 'break';
      } else {
        m.phase = 'done';
        m.result = decide(m);
      }
    }
    return entry;
  }

  function decide(m) {
    var bat1 = m.batFirst, bat2 = other(bat1);
    var r1 = m.first ? m.first.runs : 0;
    var r2 = m.runs;
    var winner = r2 > r1 ? bat2 : (r1 > r2 ? bat1 : null);
    return {
      batFirst: bat1,
      first: { side: bat1, runs: r1, wickets: m.first ? m.first.wickets : 0, balls: m.first ? m.first.balls : 0 },
      second: { side: bat2, runs: r2, wickets: m.wickets, balls: m.balls },
      winner: winner,
      tie: r1 === r2
    };
  }

  function startSecondInnings(m) {
    if (m.phase !== 'break') return false;
    m.innings = 2;
    m.batting = other(m.batFirst);
    m.target = m.first.runs + 1;
    m.runs = 0; m.wickets = 0; m.balls = 0;
    m.log = []; m.lastBall = null;
    m.phase = 'innings2';
    return true;
  }

  function isDigit(n) { return typeof n === 'number' && n >= 1 && n <= 6 && Math.floor(n) === n; }

  /* who wins the toss line, for UI */
  function tossSummary(m) {
    if (!m.toss.picks) return '';
    return 'sum ' + m.toss.picks.sum + ' is ' + m.toss.picks.parity;
  }

  global.HandCricket = {
    newMatch: newMatch,
    setTossCall: setTossCall,
    resolveToss: resolveToss,
    chooseBat: chooseBat,
    playBall: playBall,
    startSecondInnings: startSecondInnings,
    decide: decide,
    maxBalls: maxBalls,
    oversText: oversText,
    tossSummary: tossSummary,
    other: other
  };
})(typeof window !== 'undefined' ? window : globalThis);
