(function () {
  'use strict';

  const H = window.HUNT;
  const KEY = 'hazine-avi-state-v' + H.v;
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  const $ = id => document.getElementById(id);

  // ---------- Yardımcılar ----------
  const dec = s => new TextDecoder().decode(Uint8Array.from(atob(s), c => c.charCodeAt(0)));

  // Cevap normalleştirme: tools/build.mjs ile birebir aynı olmalı.
  function norm(s) {
    return String(s).toLocaleLowerCase('tr')
      .replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ç/g, 'c')
      .replace(/ğ/g, 'g').replace(/ö/g, 'o').replace(/ü/g, 'u')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]/g, '');
  }

  // Küçük SHA-256 (crypto.subtle her bağlamda olmayabiliyor).
  function sha256(str) {
    const bytes = new TextEncoder().encode(str);
    const K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
    const h = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    const l = bytes.length, n = ((l + 9 + 63) >> 6) << 6;
    const m = new Uint8Array(n); m.set(bytes); m[l] = 0x80;
    const dv = new DataView(m.buffer);
    dv.setUint32(n - 4, l * 8); dv.setUint32(n - 8, Math.floor(l / 0x20000000));
    const w = new Uint32Array(64);
    const r = (x, k) => (x >>> k) | (x << (32 - k));
    for (let o = 0; o < n; o += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
      for (let i = 16; i < 64; i++) {
        const s0 = r(w[i-15], 7) ^ r(w[i-15], 18) ^ (w[i-15] >>> 3);
        const s1 = r(w[i-2], 17) ^ r(w[i-2], 19) ^ (w[i-2] >>> 10);
        w[i] = (w[i-16] + s0 + w[i-7] + s1) | 0;
      }
      let [a, b, c, d, e, f, g, hh] = h;
      for (let i = 0; i < 64; i++) {
        const t1 = (hh + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
        const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
      h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + hh) | 0;
    }
    return h.map(x => (x >>> 0).toString(16).padStart(8, '0')).join('');
  }

  // ---------- İçerik ----------
  const stages = H.stages.map(s => ({
    type: s.type || 'riddle',
    end: !!s.end,
    riddle: s.riddle ? dec(s.riddle) : '',
    salt: s.salt,
    answers: s.answers || [],
    hints: (s.hints || []).map(dec),
    image: s.image ? dec(s.image) : '',
    checks: (s.checks || []).map(dec),
    placeName: dec(s.placeName),
    placeClue: dec(s.placeClue),
    itemHint: dec(s.itemHint)
  }));
  const N = stages.length;
  const taunts = H.taunts.map(dec);
  // Bir durak bilmeceyle mi başlıyor, yoksa doğrudan yer/foto ekranıyla mı?
  const phaseFor = i => i >= N ? (H.final.youtube ? 'video' : 'final') : (stages[i].type === 'riddle' ? 'riddle' : 'route');

  // ---------- Durum ----------
  let state = load();
  function load() {
    try { return Object.assign({ stage: 0, phase: 'intro', hints: 0 }, JSON.parse(localStorage.getItem(KEY))); }
    catch (e) { return { stage: 0, phase: 'intro', hints: 0 }; }
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }

  // Gizli kontroller: ?reset  ve  ?stage=3
  (function admin() {
    const q = new URLSearchParams(location.search);
    let touched = false;
    if (q.has('reset')) {
      state = { stage: 0, phase: 'intro', hints: 0 };
      window.Photos.clear();
      touched = true;
    }
    if (q.has('stage')) {
      const k = Math.max(1, Math.min(N + 1, parseInt(q.get('stage'), 10) || 1));
      state = k > N ? { stage: N, phase: phaseFor(N), hints: 0 } : { stage: k - 1, phase: phaseFor(k - 1), hints: 0 };
      touched = true;
    }
    if (touched) {
      save();
      history.replaceState(null, '', location.pathname);
    }
  })();

  // ---------- Ekranlar ----------
  function show(id) {
    for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id;
    window.scrollTo(0, 0);
  }

  function toast(msg, ms = 2200) {
    const t = $('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { t.hidden = true; }, ms);
  }

  function renderIntro() {
    $('introTitle').textContent = dec(H.title);
    $('introText').textContent = dec(H.intro);
    show('intro');
  }

  function renderRiddle() {
    const s = stages[state.stage];
    $('stageLabel').textContent = ROMAN[state.stage] + '. İşaret';
    const dots = $('stageDots'); dots.textContent = '';
    for (let i = 0; i < N; i++) {
      const d = document.createElement('i');
      if (i < state.stage) d.className = 'done';
      else if (i === state.stage) d.className = 'now';
      dots.appendChild(d);
    }
    $('riddleText').textContent = s.riddle;
    $('answerInput').value = '';
    $('feedback').textContent = '';
    $('feedback').className = 'feedback';
    renderHints();
    show('riddle');
  }

  function renderHints() {
    const s = stages[state.stage];
    const box = $('hints'); box.textContent = '';
    for (let i = 0; i < state.hints && i < s.hints.length; i++) {
      const p = document.createElement('p');
      p.textContent = (i + 1) + '. ipucu: ' + s.hints[i];
      box.appendChild(p);
    }
    const btn = $('hintBtn');
    btn.hidden = state.hints >= s.hints.length;
    btn.textContent = state.hints === 0 ? 'İpucu ister misin?' : 'Bir ipucu daha?';
  }

  function renderRoute(animate) {
    const s = stages[state.stage];
    const riddle = s.type === 'riddle', quest = s.type === 'quest';
    $('routeLabel').textContent = ROMAN[state.stage] + '. İşaret' + (riddle ? ' çözüldü' : '');
    $('routeKicker').textContent = riddle ? 'Rota açıldı' : quest ? 'Bilmece' : s.type === 'photo' ? 'Fotoğraftaki yeri bul' : 'Sürpriz durak';
    const img = $('hintImg');
    img.hidden = !s.image;
    if (s.image) { img.src = s.image; img.alt = 'İpucu fotoğrafı'; } else img.removeAttribute('src');
    // quest: yer adı foto çekilene kadar gizli, bilmece metni gösterilir
    $('placeName').hidden = quest;
    $('placeName').textContent = s.placeName;
    $('placeClue').textContent = quest ? s.riddle : s.placeClue;
    $('placeClue').classList.toggle('riddle-text', quest);
    $('itemHint').textContent = s.itemHint;
    drawMap($('map'), quest ? state.stage - 1 : state.stage, animate && !quest, false);
    show('route');
  }

  function renderVideo() {
    const video = $('video');
    if (!video.firstChild) {
      const f = document.createElement('iframe');
      f.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(H.final.youtube) + '?playsinline=1&rel=0' + (H.final.youtubeStart ? '&start=' + H.final.youtubeStart : '');
      f.title = 'Video';
      f.allow = 'accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen';
      f.allowFullscreen = true;
      video.appendChild(f);
    }
    show('videoScreen');
  }

  async function renderFinal() {
    $('finalTitle').textContent = dec(H.final.title);
    $('finalMessage').textContent = dec(H.final.message);
    drawMap($('finalMap'), N - 1, false, true);
    $('rewatchBtn').hidden = !H.final.youtube;
    show('final');
    const album = $('album'); album.textContent = '';
    for (let i = 0; i < N; i++) {
      if (stages[i].end) continue; // son bilmecede foto yok
      const fig = document.createElement('figure');
      fig.className = 'polaroid';
      fig.style.animationDelay = (0.4 + i * 0.25) + 's';
      const blob = await window.Photos.get(i);
      if (blob) {
        const img = document.createElement('img');
        img.src = URL.createObjectURL(blob);
        img.alt = stages[i].placeName;
        fig.appendChild(img);
      } else {
        fig.classList.add('empty');
        fig.appendChild(document.createTextNode('fotoğraf yok'));
      }
      const cap = document.createElement('figcaption');
      cap.textContent = ROMAN[i] + ' · ' + stages[i].placeName;
      fig.appendChild(cap);
      album.appendChild(fig);
    }
  }

  function render(animate) {
    if (state.phase === 'riddle') renderRiddle();
    else if (state.phase === 'route') renderRoute(animate);
    else if (state.phase === 'video' && H.final.youtube) renderVideo();
    else if (state.phase === 'final' || state.phase === 'video') renderFinal();
    else renderIntro();
  }

  // ---------- Harita ----------
  const START = [48, 378];
  const PTS = [[200, 340], [80, 288], [226, 232], [84, 176], [222, 118], [110, 58]];
  const SVGNS = 'http://www.w3.org/2000/svg';
  function el(tag, attrs, parent) {
    const e = document.createElementNS(SVGNS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  // solved: son çözülen durağın indeksi
  function drawMap(svg, solved, animate, complete) {
    svg.textContent = '';
    const pts = PTS.slice(0, N);
    // dekor: kıyı çizgisi, ağaçlar, pusula
    el('path', { d: 'M0 300 Q40 280 30 230 T20 120 T50 0', fill: 'none', stroke: '#6b4a2b', 'stroke-width': 1.2, opacity: .35 }, svg);
    el('path', { d: 'M300 260 Q270 240 282 200 T270 110 T295 0', fill: 'none', stroke: '#6b4a2b', 'stroke-width': 1.2, opacity: .35 }, svg);
    for (const [x, y] of [[150, 360], [262, 360], [140, 220], [150, 95], [40, 60], [270, 120]]) {
      el('path', { d: `M${x} ${y} l-6 10 h12 z M${x} ${y + 6} l-7 11 h14 z`, fill: '#6b4a2b', opacity: .28 }, svg);
    }
    const cg = el('g', { transform: 'translate(262 352)', opacity: .5 }, svg);
    el('circle', { r: 16, fill: 'none', stroke: '#3b2614', 'stroke-width': 1 }, cg);
    el('path', { d: 'M0 -20 L4 0 L0 -4 L-4 0 Z', fill: '#8b1e1e' }, cg);
    el('path', { d: 'M0 20 L-4 0 L0 4 L4 0 Z', fill: '#3b2614' }, cg);
    el('text', { y: -23, 'text-anchor': 'middle', class: 'map-num' }, cg).textContent = 'K';

    // başlangıç
    el('circle', { cx: START[0], cy: START[1], r: 5, fill: '#3b2614' }, svg);
    el('text', { x: START[0] + 10, y: START[1] + 4, class: 'map-label' }, svg).textContent = 'Başlangıç';

    // yollar
    let prev = START;
    pts.forEach((p, i) => {
      const mx = (prev[0] + p[0]) / 2 + (i % 2 ? 30 : -30), my = (prev[1] + p[1]) / 2 + 12;
      const cls = 'map-path' + (i <= solved ? ' done' : '') + (animate && i === solved ? ' drawing' : '');
      el('path', { d: `M${prev[0]} ${prev[1]} Q${mx} ${my} ${p[0]} ${p[1]}`, class: cls }, svg);
      prev = p;
    });

    // duraklar
    pts.forEach((p, i) => {
      const [x, y] = p;
      const left = x > 150;
      if (i <= solved) {
        if (i === solved && !complete) el('circle', { cx: x, cy: y, r: 16, class: 'pulse' }, svg);
        const g = el('g', { class: animate && i === solved ? 'pop' : '' }, svg);
        if (animate && i === solved) g.style.animationDelay = '1.5s';
        el('path', { d: `M${x - 9} ${y - 9} L${x + 9} ${y + 9} M${x + 9} ${y - 9} L${x - 9} ${y + 9}`, class: 'x-mark' }, g);
        const t = el('text', { x: left ? x - 16 : x + 16, y: y + 4, class: 'map-label', 'text-anchor': left ? 'end' : 'start' }, g);
        t.textContent = stages[i].placeName;
      } else {
        el('circle', { cx: x, cy: y, r: 9, fill: 'none', stroke: '#6b4a2b', 'stroke-width': 1.5, 'stroke-dasharray': '2 3' }, svg);
        el('text', { x, y: y + 4, 'text-anchor': 'middle', class: 'map-num' }, svg).textContent = '?';
      }
    });

    // sandık
    if (complete) {
      const [x, y] = pts[pts.length - 1];
      const outer = el('g', { transform: `translate(${x - 72} ${y - 44})` }, svg);
      const g = el('g', { class: 'pop' }, outer);
      el('rect', { x: 0, y: 10, width: 30, height: 18, rx: 2, fill: '#6b3d18', stroke: '#c9962b', 'stroke-width': 2 }, g);
      el('path', { d: 'M0 12 Q15 -4 30 12', fill: '#8d5a2b', stroke: '#c9962b', 'stroke-width': 2 }, g);
      el('rect', { x: 12, y: 10, width: 6, height: 8, fill: '#c9962b' }, g);
    }
  }

  // ---------- Etkileşim ----------
  let busy = false;
  $('startBtn').addEventListener('click', () => {
    if (state.stage === 0) window.Photos.clear(); // yeni oyun: eski test fotoğrafları albüme karışmasın
    state.phase = phaseFor(state.stage); state.hints = 0; save(); render();
  });

  $('answerForm').addEventListener('submit', e => {
    e.preventDefault();
    if (state.phase !== 'riddle' || busy) return;
    const s = stages[state.stage];
    const raw = $('answerInput').value;
    const v = norm(raw);
    if (!v) return;
    const ok = s.answers.includes(sha256(s.salt + ':' + v));
    const fb = $('feedback');
    if (ok) {
      busy = true;
      $('answerInput').blur();
      fb.className = 'feedback ok';
      fb.textContent = 'Doğru!';
      const seal = $('seal');
      seal.hidden = false;
      seal.firstElementChild.style.animation = 'none';
      void seal.offsetWidth;
      seal.firstElementChild.style.animation = '';
      setTimeout(() => {
        seal.hidden = true;
        busy = false;
        if (s.end) { state.stage = N; state.phase = 'final'; }
        else state.phase = 'route';
        state.hints = 0; save();
        render(true);
      }, 1300);
    } else {
      const card = $('riddleCard');
      card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake');
      fb.className = 'feedback';
      let t;
      do { t = taunts[Math.floor(Math.random() * taunts.length)]; } while (taunts.length > 1 && t === fb.textContent);
      fb.textContent = t;
    }
  });

  $('toFinalBtn').addEventListener('click', () => {
    // videoyu durdurmak için iframe'i kaldır
    $('video').textContent = '';
    state.phase = 'final'; save(); render();
  });

  $('rewatchBtn').addEventListener('click', () => {
    state.phase = 'video'; save(); render();
  });

  $('hintBtn').addEventListener('click', () => {
    state.hints++; save(); renderHints();
  });

  $('photoInput').addEventListener('change', async e => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file || state.phase !== 'route' || busy) return;
    busy = true;
    await Promise.all([window.Photos.save(state.stage, file), fakeVerify(file, stages[state.stage].checks)]);
    state.stage++; state.hints = 0;
    state.phase = phaseFor(state.stage);
    save();
    setTimeout(() => { busy = false; render(); }, 700);
  });

  // ---------- "Hazine Bekçisi" ----------
  // Site fotoğrafı gerçekten kontrol edemez; doğrulama yapıyormuş gibi görünür, her foto kabul edilir.
  function fakeVerify(file, checks) {
    return new Promise(resolve => {
      const box = $('verify'), list = $('verifyList'), okEl = $('verifyOk'), img = $('verifyImg');
      const url = URL.createObjectURL(file);
      img.src = url;
      list.textContent = '';
      okEl.hidden = true;
      box.classList.remove('done');
      box.hidden = false;
      const steps = ['Fotoğraf alınıyor…', 'Konum bilgisi karşılaştırılıyor…'].concat(checks.length ? checks : ['Hazine aranıyor…']);
      let i = 0;
      const next = () => {
        if (i > 0) list.lastChild.classList.add('ok');
        if (i === steps.length) {
          setTimeout(() => {
            box.classList.add('done');
            okEl.hidden = false;
            setTimeout(() => {
              box.hidden = true;
              URL.revokeObjectURL(url);
              resolve();
            }, 1500);
          }, 1400); // son adımdan sonra 1 sn ekstra "inceleme" 
          return;
        }
        const li = document.createElement('li');
        li.textContent = steps[i++];
        list.appendChild(li);
        setTimeout(next, 750 + Math.random() * 700);
      };
      setTimeout(next, 400);
    });
  }

  render();

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
