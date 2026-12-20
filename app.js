/* ===== खून का हिसाब — ऐप लॉजिक =====
   शुद्ध JavaScript। कोई लाइब्रेरी नहीं, कोई CDN नहीं।
   सारा डेटा stories.json से आता है — लेआउट में कुछ बदलने की ज़रूरत नहीं। */

(function () {
  'use strict';

  var STORIES_URL = 'stories.json';
  var POS_PREFIX = 'kkh.pos.';
  var LAST_KEY = 'kkh.last';
  var DB_NAME = 'kkh-stories';
  var DB_STORE = 'stories';
  var SAVE_EVERY_MS = 4000;

  var $ = function (id) { return document.getElementById(id); };

  var els = {
    home: $('homeView'),
    add: $('addView'),
    sections: $('sections'),
    listMsg: $('listMsg'),
    addBtn: $('addBtn'),
    backBtn: $('backBtn'),
    chips: $('genreChips'),
    search: $('search'),
    clearSearch: $('clearSearch'),
    continueCard: $('continueCard'),
    cCover: $('cCover'),
    cCoverLabel: $('cCoverLabel'),
    cTitle: $('cTitle'),
    cMeta: $('cMeta'),
    cFill: $('cFill'),
    scrim: $('scrim'),
    player: $('player'),
    closePlayer: $('closePlayer'),
    pCover: $('pCover'),
    pCoverLabel: $('pCoverLabel'),
    pSeries: $('pSeries'),
    pTitle: $('pTitle'),
    pDesc: $('pDesc'),
    seek: $('seek'),
    tCur: $('tCur'),
    tDur: $('tDur'),
    playBtn: $('playBtn'),
    playIcon: $('playIcon'),
    back15: $('back15'),
    fwd15: $('fwd15'),
    nextPart: $('nextPart'),
    pStatus: $('pStatus'),
    audio: $('audio'),
    form: $('addForm'),
    fTitle: $('fTitle'),
    fDesc: $('fDesc'),
    fGenre: $('fGenre'),
    fSeries: $('fSeries'),
    fPart: $('fPart'),
    fAudio: $('fAudio'),
    fileName: $('fileName'),
    filePick: $('filePick'),
    saveBtn: $('saveBtn'),
    formMsg: $('formMsg'),
    publishBox: $('publishBox'),
    pubFile: $('pubFile'),
    pubJson: $('pubJson'),
    copyJson: $('copyJson')
  };

  var state = {
    genres: [],
    stories: [],
    filter: 'all',
    loadFailed: false,
    query: '',
    current: null,
    objectUrl: null,
    seeking: false,
    lastSave: 0,
    pendingFile: null,
    mem: {}            // localStorage बंद हो तो याद रखने के लिए
  };

  /* ---------- छोटे हेल्पर ---------- */

  function fmtTime(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    sec = Math.floor(sec);
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    var s = sec % 60;
    var mm = (h > 0 && m < 10 ? '0' : '') + m;
    return (h > 0 ? h + ':' : '') + mm + ':' + (s < 10 ? '0' : '') + s;
  }

  function safeGet(key) {
    try {
      var v = window.localStorage.getItem(key);
      if (v !== null) return v;
    } catch (e) { /* निजी मोड */ }
    return Object.prototype.hasOwnProperty.call(state.mem, key) ? state.mem[key] : null;
  }

  function safeSet(key, val) {
    state.mem[key] = String(val);
    try { window.localStorage.setItem(key, String(val)); } catch (e) { /* चलेगा */ }
  }

  function getPos(id) {
    var v = parseFloat(safeGet(POS_PREFIX + id));
    return isFinite(v) && v > 0 ? v : 0;
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function norm(s) { return (s || '').toLowerCase().trim(); }

  /* ---------- इस फ़ोन में सेव कहानियाँ (IndexedDB) ---------- */

  function openDB() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('no-idb')); return; }
      var req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(DB_STORE)) {
          db.createObjectStore(DB_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('idb-open')); };
    });
  }

  function idbAll() {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var req = db.transaction(DB_STORE, 'readonly').objectStore(DB_STORE).getAll();
        req.onsuccess = function () { resolve(req.result || []); };
        req.onerror = function () { reject(req.error); };
      });
    }).catch(function () { return []; });
  }

  function idbPut(rec) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(DB_STORE, 'readwrite');
        tx.objectStore(DB_STORE).put(rec);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { reject(tx.error); };
      });
    });
  }

  function idbDelete(id) {
    return openDB().then(function (db) {
      return new Promise(function (resolve) {
        var tx = db.transaction(DB_STORE, 'readwrite');
        tx.objectStore(DB_STORE).delete(id);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { resolve(false); };
      });
    }).catch(function () { return false; });
  }

  /* ---------- डेटा लोड ---------- */

  function fetchManifest() {
    return fetch(STORIES_URL, { cache: 'no-cache' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (data) {
        var genres = (data && data.genres) || [];
        var list = (data && data.stories) || (Array.isArray(data) ? data : []);
        return {
          genres: genres.filter(function (g) { return g && g.id && g.name; }),
          stories: list.filter(function (s) { return s && s.id && s.title; })
        };
      })
      .catch(function () { return { genres: [], stories: [], failed: true }; });
  }

  function loadStories() {
    return Promise.all([fetchManifest(), idbAll()]).then(function (res) {
      var man = res[0];
      state.loadFailed = !!man.failed;
      state.genres = man.genres.length ? man.genres : [
        { id: 'crime', name: 'Crime' },
        { id: 'thriller', name: 'Thriller' },
        { id: 'action', name: 'Action' },
        { id: 'horror', name: 'Horror' }
      ];

      var local = res[1].map(function (s) { return Object.assign({}, s, { local: true }); });
      var remote = man.stories.map(function (s) { return Object.assign({ local: false }, s); });
      state.stories = local.concat(remote).map(function (s) {
        s.part = s.part ? Number(s.part) : 1;
        return s;
      }).sort(function (a, b) {
        var ad = a.added || '', bd = b.added || '';
        if (ad === bd) return 0;
        return ad < bd ? 1 : -1;
      });

      renderChips();
      render();
    });
  }

  function genreName(id) {
    for (var i = 0; i < state.genres.length; i++) {
      if (state.genres[i].id === id) return state.genres[i].name;
    }
    return id || '';
  }

  /* ---------- सेवन चिप्स ---------- */

  function renderChips() {
    els.chips.innerHTML = '';
    var all = el('button', 'chip', 'All');
    all.type = 'button';
    all.setAttribute('aria-pressed', String(state.filter === 'all'));
    all.addEventListener('click', function () { setFilter('all'); });
    els.chips.appendChild(all);

    state.genres.forEach(function (g) {
      var b = el('button', 'chip', g.name);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(state.filter === g.id));
      b.addEventListener('click', function () { setFilter(g.id); });
      els.chips.appendChild(b);
    });
  }

  function setFilter(id) {
    state.filter = id;
    renderChips();
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------- कवर टाइल ---------- */

  function coverNode(story, extraClass) {
    var cover = el('div', 'cover' + (extraClass ? ' ' + extraClass : ''));
    var c = story.cover || {};
    if (c.image) {
      cover.style.background = '#0a0507';
      var img = el('img');
      img.src = c.image;
      img.alt = '';
      img.loading = 'lazy';
      cover.appendChild(img);
    } else {
      if (c.from) cover.style.setProperty('--c1', c.from);
      if (c.to) cover.style.setProperty('--c2', c.to);
      cover.appendChild(el('span', 'cover-ring'));
      cover.appendChild(el('span', 'cover-label', c.label || ''));
    }
    return cover;
  }

  /* ---------- अब तक सुना ---------- */

  function renderContinue() {
    var lastId = safeGet(LAST_KEY);
    var story = null;
    if (lastId) {
      for (var i = 0; i < state.stories.length; i++) {
        if (state.stories[i].id === lastId) { story = state.stories[i]; break; }
      }
    }
    var pos = story ? getPos(story.id) : 0;
    if (!story || pos < 3) { els.continueCard.hidden = true; return; }

    var c = story.cover || {};
    els.cCover.innerHTML = '';
    els.cCover.style.setProperty('--c1', c.from || '#6d0b14');
    els.cCover.style.setProperty('--c2', c.to || '#0a0507');
    if (c.image) {
      var img = el('img');
      img.src = c.image;
      img.alt = '';
      els.cCover.appendChild(img);
    } else {
      els.cCover.appendChild(el('span', 'cover-ring'));
      els.cCover.appendChild(el('span', 'cover-label', c.label || ''));
    }

    els.cTitle.textContent = story.title;
    var dur = story.duration || 0;
    els.cMeta.textContent = fmtTime(pos) + ' / ' + (dur ? fmtTime(dur) : '—');
    els.cFill.style.width = (dur ? Math.min(100, (pos / dur) * 100) : 0).toFixed(1) + '%';
    els.continueCard.hidden = false;
  }

  els.continueCard.addEventListener('click', function () {
    var lastId = safeGet(LAST_KEY);
    for (var i = 0; i < state.stories.length; i++) {
      if (state.stories[i].id === lastId) { openPlayer(state.stories[i], true); return; }
    }
  });

  /* ---------- सूची बनाना ---------- */

  function unitsFor(list) {
    var map = {}, units = [];
    list.forEach(function (s) {
      if (s.series) {
        var key = s.series;
        if (!map[key]) {
          map[key] = { type: 'series', name: key, parts: [] };
          units.push(map[key]);
        }
        map[key].parts.push(s);
      } else {
        units.push({ type: 'story', story: s });
      }
    });
    units.forEach(function (u) {
      if (u.type === 'series') {
        u.parts.sort(function (a, b) { return (a.part || 1) - (b.part || 1); });
      }
    });
    return units;
  }

  function storyCard(story) {
    var card = el('div', 'story-card');
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');
    card.setAttribute('aria-label', story.title + ' — चलाएँ');
    if (state.current && state.current.id === story.id) card.classList.add('is-playing');

    var cover = coverNode(story);
    cover.appendChild(el('span', 'cover-play', '▶'));
    card.appendChild(cover);

    var body = el('div', 'story-body');
    body.appendChild(el('h2', 'story-title', story.title));
    if (story.description) body.appendChild(el('p', 'story-desc', story.description));

    var meta = el('div', 'story-meta');
    meta.appendChild(el('span', null, story.duration ? fmtTime(story.duration) : '—'));
    meta.appendChild(el('span', 'meta-dot'));
    meta.appendChild(el('span', null, genreName(story.genre) || 'Story'));
    if (story.series) meta.appendChild(el('span', 'meta-tag', 'Part ' + (story.part || 1)));
    if (story.local) meta.appendChild(el('span', 'meta-tag', 'On this phone'));
    body.appendChild(meta);
    card.appendChild(body);

    var pos = getPos(story.id);
    if (pos > 3 && story.duration) {
      var bar = el('div', 'story-progress');
      var fill = el('span');
      fill.style.width = Math.min(100, (pos / story.duration) * 100).toFixed(1) + '%';
      bar.appendChild(fill);
      card.appendChild(bar);
    }

    card.addEventListener('click', function () { openPlayer(story, true); });
    card.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPlayer(story, true); }
    });

    if (story.local) card.appendChild(deleteBtn(story));
    return card;
  }

  function deleteBtn(story) {
    var del = el('button', 'story-del', '×');
    del.type = 'button';
    del.setAttribute('aria-label', story.title + ' हटाएँ');
    del.style.cssText = 'position:absolute;top:6px;right:6px;width:32px;height:32px;border-radius:50%;' +
      'border:1px solid rgba(255,255,255,.14);background:rgba(0,0,0,.5);color:#c8b6bb;font-size:17px;' +
      'line-height:1;cursor:pointer;z-index:2';
    del.addEventListener('click', function (e) {
      e.stopPropagation();
      idbDelete(story.id).then(function () {
        if (state.current && state.current.id === story.id) closePlayer();
        loadStories();
      });
    });
    return del;
  }

  function seriesCard(unit) {
    var first = unit.parts[0];
    var card = el('div', 'series-card');
    var head = el('div', 'series-head');
    head.appendChild(coverNode(first));
    var info = el('div', 'series-info');
    info.appendChild(el('h2', 'series-name', unit.name));
    if (first.description) info.appendChild(el('p', 'series-desc', first.description));
    info.appendChild(el('span', 'series-tag', unit.parts.length + (unit.parts.length === 1 ? ' part' : ' parts')));
    head.appendChild(info);
    card.appendChild(head);

    var list = el('ul', 'parts');
    unit.parts.forEach(function (p) {
      var li = el('li');
      var row = el('button', 'part-row');
      row.type = 'button';
      row.setAttribute('aria-label', p.title + ' — चलाएँ');
      row.appendChild(el('span', 'part-no', 'Part ' + (p.part || 1)));

      var body = el('span', 'part-body');
      body.appendChild(el('span', 'part-title', p.description || p.title));
      var sub = fmtTime(p.duration || 0);
      var pos = getPos(p.id);
      if (pos > 3 && p.duration) sub = fmtTime(pos) + ' heard · ' + sub;
      body.appendChild(el('span', 'part-sub', sub));
      row.appendChild(body);
      row.appendChild(el('span', 'part-dot', '▶'));

      row.addEventListener('click', function () { openPlayer(p, true); });
      if (p.local) {
        var wrap = el('div');
        wrap.style.position = 'relative';
        li.appendChild(wrap);
        wrap.appendChild(row);
        wrap.appendChild(deleteBtn(p));
      } else {
        li.appendChild(row);
      }
      list.appendChild(li);
    });
    card.appendChild(list);
    return card;
  }

  function sectionBlock(title, list, emptyText) {
    var sec = el('section', 'section');
    var head = el('div', 'section-head');
    head.appendChild(el('h2', 'section-title', title));
    head.appendChild(el('span', 'section-count', list.length ? list.length + (list.length === 1 ? ' story' : ' stories') : ''));
    sec.appendChild(head);

    if (!list.length) {
      sec.appendChild(el('p', 'section-empty', emptyText || 'Nothing here yet.'));
      return sec;
    }

    unitsFor(list).forEach(function (u) {
      if (u.type === 'series' && u.parts.length > 1) {
        sec.appendChild(seriesCard(u));
      } else if (u.type === 'series') {
        var c = storyCard(u.parts[0]);
        c.style.marginBottom = '12px';
        sec.appendChild(c);
      } else {
        var s = storyCard(u.story);
        s.style.marginBottom = '12px';
        sec.appendChild(s);
      }
    });
    return sec;
  }

  function matches(story, q) {
    if (!q) return true;
    return norm(story.title).indexOf(q) !== -1 ||
      norm(story.series).indexOf(q) !== -1 ||
      norm(story.description).indexOf(q) !== -1;
  }

  function render() {
    renderContinue();
    els.sections.innerHTML = '';
    var q = norm(state.query);
    var visible = state.stories.filter(function (s) { return matches(s, q); });

    if (q) {
      if (!visible.length) {
        els.sections.appendChild(sectionBlock('Search', [], state.loadFailed
          ? 'Could not load stories.json. Open the app from a server.'
          : 'No results for "' + state.query + '".'));
      } else {
        els.sections.appendChild(sectionBlock('Results', visible));
      }
      els.listMsg.hidden = true;
      return;
    }

    if (state.filter !== 'all') {
      var one = visible.filter(function (s) { return s.genre === state.filter; });
      els.sections.appendChild(sectionBlock(
        genreName(state.filter), one,
        state.loadFailed ? 'Could not load stories.json. Open the app from a server.'
          : 'No stories in this section yet.'
      ));
      els.listMsg.hidden = true;
      return;
    }

    var any = false;
    state.genres.forEach(function (g) {
      var list = visible.filter(function (s) { return s.genre === g.id; });
      if (!list.length) return;
      any = true;
      els.sections.appendChild(sectionBlock(g.name, list));
    });

    var other = visible.filter(function (s) {
      return !state.genres.some(function (g) { return g.id === s.genre; });
    });
    if (other.length) {
      any = true;
      els.sections.appendChild(sectionBlock('More', other));
    }

    if (!any) {
      els.sections.appendChild(sectionBlock('Stories', [], state.loadFailed
        ? 'Could not load stories.json. Open the app from a server — see README.md for the one-line fix.'
        : 'No stories yet. Tap ＋ to add your first one.'));
    }
    els.listMsg.hidden = true;
  }

  /* ---------- खोज ---------- */

  var searchTimer = null;
  els.search.addEventListener('input', function () {
    state.query = els.search.value;
    els.clearSearch.hidden = !state.query;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(render, 120);
  });

  els.clearSearch.addEventListener('click', function () {
    els.search.value = '';
    state.query = '';
    els.clearSearch.hidden = true;
    render();
    els.search.focus();
  });

  /* ---------- प्लेयर ---------- */

  function setPlayIcon(playing) {
    els.playIcon.textContent = playing ? '❚❚' : '▶';
    els.playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    els.playBtn.classList.toggle('is-paused', playing);
  }

  function setStatus(msg, isError) {
    els.pStatus.textContent = msg || '';
    els.pStatus.classList.toggle('is-error', !!isError);
  }

  function nextPartOf(story) {
    if (!story || !story.series) return null;
    var best = null;
    state.stories.forEach(function (s) {
      if (s.series !== story.series) return;
      if ((s.part || 1) <= (story.part || 1)) return;
      if (!best || (s.part || 1) < (best.part || 1)) best = s;
    });
    return best;
  }

  function openPlayer(story, autoplay) {
    state.current = story;
    var c = story.cover || {};

    els.pCover.innerHTML = '';
    els.pCover.style.setProperty('--c1', c.from || '#6d0b14');
    els.pCover.style.setProperty('--c2', c.to || '#0a0507');
    if (c.image) {
      var img = el('img');
      img.src = c.image;
      img.alt = '';
      els.pCover.style.background = '#0a0507';
      els.pCover.appendChild(img);
      els.pCoverLabel.textContent = '';
    } else {
      els.pCover.appendChild(el('span', 'cover-ring'));
      els.pCover.appendChild(el('span', 'cover-label', c.label || ''));
    }

    if (story.series) {
      els.pSeries.textContent = story.series + ' · Part ' + (story.part || 1);
      els.pSeries.hidden = false;
    } else {
      els.pSeries.hidden = true;
    }

    els.pTitle.textContent = story.title;
    els.pDesc.textContent = story.description || '';

    var next = nextPartOf(story);
    els.nextPart.hidden = !next;

    if (state.objectUrl) { URL.revokeObjectURL(state.objectUrl); state.objectUrl = null; }
    var src = story.audio;
    if (story.local && story.blob) {
      state.objectUrl = URL.createObjectURL(story.blob);
      src = state.objectUrl;
    }

    setStatus('');
    els.seek.value = 0;
    els.seek.style.setProperty('--pct', '0%');
    els.tCur.textContent = '0:00';
    els.tDur.textContent = story.duration ? fmtTime(story.duration) : '0:00';

    els.audio.src = src;
    els.audio.load();

    els.player.hidden = false;
    els.scrim.hidden = false;
    requestAnimationFrame(function () {
      els.player.classList.add('is-open');
      els.scrim.classList.add('is-open');
    });
    document.body.classList.add('is-locked');

    safeSet(LAST_KEY, story.id);

    if (autoplay) {
      var p = els.audio.play();
      if (p && p.catch) p.catch(function () { setPlayIcon(false); });
    }
    setMediaSession(story);
    els.player.focus({ preventScroll: true });
  }

  function closePlayer() {
    els.player.classList.remove('is-open');
    els.scrim.classList.remove('is-open');
    document.body.classList.remove('is-locked');
    savePos(true);
    setTimeout(function () {
      els.player.hidden = true;
      els.scrim.hidden = true;
    }, 240);
    if (state.current) {
      state.current = null;
      els.audio.pause();
      setTimeout(render, 260);
    }
  }

  function savePos(force) {
    if (!state.current) return;
    var t = els.audio.currentTime;
    if (!isFinite(t) || t < 1) return;
    var now = Date.now();
    if (!force && now - state.lastSave < SAVE_EVERY_MS) return;
    state.lastSave = now;
    var d = els.audio.duration;
    if (isFinite(d) && d > 0 && t > d - 3) {
      safeSet(POS_PREFIX + state.current.id, 0);
    } else {
      safeSet(POS_PREFIX + state.current.id, Math.floor(t));
    }
    safeSet(LAST_KEY, state.current.id);
  }

  function seekTo(sec) {
    var d = els.audio.duration;
    if (!isFinite(d) || d <= 0) return;
    var target = Math.max(0, Math.min(d, sec));
    els.audio.currentTime = target;
    paintProgress(target, d);
  }

  function paintProgress(cur, dur) {
    var pct = dur > 0 ? (cur / dur) * 100 : 0;
    els.seek.style.setProperty('--pct', pct.toFixed(2) + '%');
    if (!state.seeking) {
      els.seek.value = String(Math.round(pct * 10));
      els.tCur.textContent = fmtTime(cur);
    }
    els.tDur.textContent = fmtTime(dur);
  }

  function setMediaSession(story) {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new window.MediaMetadata({
        title: story.title,
        artist: 'Kuldeep Uranw',
        album: story.series || 'Dark Tales'
      });
      navigator.mediaSession.setActionHandler('seekbackward', function () { skip(-15); });
      navigator.mediaSession.setActionHandler('seekforward', function () { skip(15); });
      navigator.mediaSession.setActionHandler('play', function () { els.audio.play(); });
      navigator.mediaSession.setActionHandler('pause', function () { els.audio.pause(); });
    } catch (e) { /* पुराने ब्राउज़र में छोड़ दें */ }
  }

  function skip(delta) { seekTo(els.audio.currentTime + delta); }

  /* ---------- ऑडियो इवेंट ---------- */

  els.audio.addEventListener('loadedmetadata', function () {
    var d = els.audio.duration;
    if (isFinite(d) && d > 0 && state.current) state.current.duration = Math.round(d);
    var saved = state.current ? getPos(state.current.id) : 0;
    if (saved > 3 && isFinite(d) && d > 0 && saved < d - 5) {
      els.audio.currentTime = saved;
      setStatus('Continuing from ' + fmtTime(saved));
    }
    paintProgress(els.audio.currentTime, d);
  });

  els.audio.addEventListener('timeupdate', function () {
    paintProgress(els.audio.currentTime, els.audio.duration);
    savePos(false);
  });

  els.audio.addEventListener('play', function () {
    setPlayIcon(true);
    if (navigator.mediaSession) navigator.mediaSession.playbackState = 'playing';
  });

  els.audio.addEventListener('pause', function () {
    setPlayIcon(false);
    savePos(true);
    if (navigator.mediaSession) navigator.mediaSession.playbackState = 'paused';
  });

  els.audio.addEventListener('ended', function () {
    setPlayIcon(false);
    if (state.current) safeSet(POS_PREFIX + state.current.id, 0);
    var next = state.current ? nextPartOf(state.current) : null;
    if (next) {
      openPlayer(next, true);
      return;
    }
    setStatus('Story finished.');
    render();
  });

  els.audio.addEventListener('error', function () {
    setPlayIcon(false);
    var f = state.current ? (state.current.audio || '') : '';
    setStatus('Audio could not play. Check that ' + f + ' exists.', true);
  });

  els.playBtn.addEventListener('click', function () {
    if (els.audio.paused) {
      var p = els.audio.play();
      if (p && p.catch) p.catch(function () { setStatus('Audio could not start.', true); });
    } else {
      els.audio.pause();
    }
  });

  els.back15.addEventListener('click', function () { skip(-15); });
  els.fwd15.addEventListener('click', function () { skip(15); });

  els.nextPart.addEventListener('click', function () {
    var next = nextPartOf(state.current);
    if (next) openPlayer(next, true);
  });

  els.seek.addEventListener('input', function () {
    state.seeking = true;
    var d = els.audio.duration;
    var frac = Number(els.seek.value) / 1000;
    els.seek.style.setProperty('--pct', (frac * 100).toFixed(2) + '%');
    if (isFinite(d) && d > 0) els.tCur.textContent = fmtTime(frac * d);
  });

  els.seek.addEventListener('change', function () {
    var d = els.audio.duration;
    var frac = Number(els.seek.value) / 1000;
    if (isFinite(d) && d > 0) {
      els.audio.currentTime = frac * d;
      paintProgress(frac * d, d);
    }
    state.seeking = false;
  });

  els.closePlayer.addEventListener('click', closePlayer);
  els.scrim.addEventListener('click', closePlayer);

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !els.player.hidden) { closePlayer(); return; }
    if (els.player.hidden) return;
    if (e.key === ' ') { e.preventDefault(); els.playBtn.click(); }
    if (e.key === 'ArrowLeft') skip(-15);
    if (e.key === 'ArrowRight') skip(15);
  });

  window.addEventListener('pagehide', function () { savePos(true); });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) savePos(true);
  });

  /* ---------- नई कहानी जोड़ना ---------- */

  function showAdd(show) {
    els.home.hidden = show;
    els.add.hidden = !show;
    $('filters').hidden = show;
    els.addBtn.style.visibility = show ? 'hidden' : 'visible';
    window.scrollTo(0, 0);
  }

  els.addBtn.addEventListener('click', function () { showAdd(true); });
  els.backBtn.addEventListener('click', function () { showAdd(false); });

  els.fAudio.addEventListener('change', function () {
    var f = els.fAudio.files && els.fAudio.files[0];
    state.pendingFile = f || null;
    if (f) {
      els.fileName.textContent = f.name + ' · ' + (f.size / 1048576).toFixed(1) + ' MB';
      els.filePick.classList.add('has-file');
    } else {
      els.fileName.textContent = 'Choose audio (mp3)';
      els.filePick.classList.remove('has-file');
    }
  });

  function probeDuration(file) {
    return new Promise(function (resolve) {
      var url = URL.createObjectURL(file);
      var a = new Audio();
      var done = false;
      function finish(v) {
        if (done) return;
        done = true;
        URL.revokeObjectURL(url);
        resolve(v);
      }
      a.preload = 'metadata';
      a.onloadedmetadata = function () { finish(isFinite(a.duration) ? Math.round(a.duration) : 0); };
      a.onerror = function () { finish(0); };
      setTimeout(function () { finish(isFinite(a.duration) ? Math.round(a.duration) : 0); }, 6000);
      a.src = url;
    });
  }

  els.form.addEventListener('submit', function (e) {
    e.preventDefault();
    var title = els.fTitle.value.trim();
    var desc = els.fDesc.value.trim();
    var genre = els.fGenre.value || (state.genres[0] && state.genres[0].id) || 'crime';
    var series = els.fSeries.value.trim();
    var part = parseInt(els.fPart.value, 10);
    if (!isFinite(part) || part < 1) part = 1;
    var file = state.pendingFile;

    els.formMsg.classList.remove('ok');
    if (!title) { els.formMsg.textContent = 'Title is required.'; return; }
    if (!file) { els.formMsg.textContent = 'Choose an audio file.'; return; }

    els.saveBtn.disabled = true;
    els.formMsg.textContent = 'Saving…';

    var id = 'local-' + Date.now();
    var fname = 'story-' + Date.now() + '.mp3';

    probeDuration(file).then(function (dur) {
      var rec = {
        id: id,
        title: title,
        description: desc,
        duration: dur,
        audio: 'audio/' + fname,
        genre: genre,
        part: part,
        cover: { from: '#5d0a11', to: '#070405', label: series ? 'Part ' + part : 'New' },
        added: new Date().toISOString().slice(0, 10),
        blob: file
      };
      if (series) rec.series = series;
      return idbPut(rec).then(function () { return rec; });
    }).then(function (rec) {
      els.formMsg.textContent = 'Saved — it is at the top of the list.';
      els.formMsg.classList.add('ok');
      els.fTitle.value = '';
      els.fDesc.value = '';
      els.fSeries.value = '';
      els.fPart.value = '1';
      els.fAudio.value = '';
      state.pendingFile = null;
      els.fileName.textContent = 'Choose audio (mp3)';
      els.filePick.classList.remove('has-file');
      els.saveBtn.disabled = false;
      showPublish(rec);
      return loadStories();
    }).catch(function () {
      els.saveBtn.disabled = false;
      els.formMsg.textContent = 'Could not save. Check the browser storage space.';
      els.formMsg.classList.remove('ok');
    });
  });

  function showPublish(rec) {
    var entry = {
      id: rec.id.replace('local-', 's-'),
      title: rec.title,
      description: rec.description,
      duration: rec.duration,
      audio: rec.audio,
      genre: rec.genre,
      part: rec.part,
      cover: rec.cover,
      added: rec.added
    };
    if (rec.series) entry.series = rec.series;
    els.pubFile.textContent = rec.audio.split('/').pop();
    els.pubJson.textContent = JSON.stringify(entry, null, 2) + ',';
    els.publishBox.hidden = false;
  }

  els.copyJson.addEventListener('click', function () {
    var text = els.pubJson.textContent;
    var done = function () {
      els.copyJson.textContent = 'Copied';
      setTimeout(function () { els.copyJson.textContent = 'Copy JSON'; }, 1800);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { fallbackCopy(text, done); });
    } else {
      fallbackCopy(text, done);
    }
  });

  function fallbackCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { /* छोड़ दें */ }
    document.body.removeChild(ta);
  }

  /* ---------- शुरुआत ---------- */

  function fillGenres() {
    els.fGenre.innerHTML = '';
    state.genres.forEach(function (g) {
      var o = document.createElement('option');
      o.value = g.id;
      o.textContent = g.name;
      els.fGenre.appendChild(o);
    });
  }

  setPlayIcon(false);
  loadStories().then(fillGenres);
})();
