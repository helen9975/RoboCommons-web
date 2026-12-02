(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pct = (s, n) => (n ? (100 * s / n) : 0);
  const fmt = v => (v >= 10 || v === 0 ? v.toFixed(0) : v.toFixed(1));
  const LANE_COLOR = { blocks: 'var(--blocks)', kitchen: 'var(--kitchen)', libero: 'var(--libero)' };
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ------------------------------------------------------------------ lazy, in-view video playback
  // Any <video data-src> gets its source when it nears the viewport and pauses when it leaves.
  const videoObserver = new IntersectionObserver(entries => {
    for (const e of entries) {
      const v = e.target;
      if (e.isIntersecting) {
        if (!v.src && v.dataset.src) v.src = v.dataset.src;
        if (!v.dataset.manual) v.play().catch(() => {});
      } else if (!v.paused) {
        v.pause();
      }
    }
  }, { rootMargin: '200px 0px' });
  const watchVideos = root => $$('video[data-src]', root).forEach(v => videoObserver.observe(v));

  // ------------------------------------------------------------------ reveal on scroll
  const revealObserver = new IntersectionObserver(entries => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); revealObserver.unobserve(e.target); }
  }, { threshold: 0.12 });
  $$('.reveal').forEach(el => revealObserver.observe(el));

  // ------------------------------------------------------------------ nav
  // The top bar holds the site's pages. On the home page it sits clear over the hero, and the
  // side rail (this page's sections) appears once the hero has scrolled away.
  const nav = $('#nav');
  const hero = $('#top');
  const rail = $('#rail');
  if (hero) new IntersectionObserver(([e]) => {
    nav.classList.toggle('over-hero', e.isIntersecting);
    if (rail) rail.classList.toggle('show', !e.isIntersecting);
  }, { threshold: 0.08 }).observe(hero);
  const navLinks = $$('.rail a');
  const sectionObserver = new IntersectionObserver(entries => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      navLinks.forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + e.target.id));
    }
  }, { rootMargin: '-45% 0px -50% 0px' });
  navLinks.forEach(a => { const s = $(a.getAttribute('href')); if (s) sectionObserver.observe(s); });

  // ------------------------------------------------------------------ count-up stats
  const countObserver = new IntersectionObserver(entries => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      countObserver.unobserve(e.target);
      const el = e.target;
      const to = parseFloat(el.dataset.count);
      const dec = +(el.dataset.decimals || 0);
      const suffix = el.dataset.suffix || '';
      const show = v => el.textContent = (el.dataset.sep ? Math.round(v).toLocaleString('en-US') : v.toFixed(dec)) + suffix;
      if (reduceMotion) { show(to); continue; }
      const t0 = performance.now();
      const step = now => {
        const k = Math.min(1, (now - t0) / 1400);
        show(to * (1 - Math.pow(1 - k, 3)));
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
  }, { threshold: 0.6 });
  $$('[data-count]').forEach(el => countObserver.observe(el));

  // The home page's episode and policy counts follow the leaderboard data, so they stay current
  // when it is rebuilt. The numbers in the HTML are the fallback.
  if ($('#home-eps')) fetch('static/data/leaderboard.json', { cache: 'no-cache' }).then(r => r.json()).then(lb => {
    const el = $('#home-eps'), total = lb.episodes.total;
    $('#home-n').textContent = lb.rows.filter(r => r.status !== 'pending').length;
    if (+el.dataset.count !== total) { el.dataset.count = total; el.textContent = total.toLocaleString('en-US'); }
  }).catch(() => {});

  // ------------------------------------------------------------------ BibTeX
  if ($('#copy-bib')) $('#copy-bib').addEventListener('click', async e => {
    try { await navigator.clipboard.writeText($('#bibtex').textContent); e.target.textContent = 'Copied'; }
    catch { e.target.textContent = 'Select & copy'; }
    setTimeout(() => (e.target.textContent = 'Copy'), 1600);
  });

  // ------------------------------------------------------------------ user study bars
  const STUDY = [
    { title: 'Usability (SUS)', hint: 'higher is better', rows: [['GenSim', 52.5, 9.3], ['Cursor', 68.8, 7.8], ['RoboCommons', 83.4, 6.9]] },
    { title: 'Workload (NASA-TLX)', hint: 'lower is better', rows: [['GenSim', 41.8, 9.0], ['Cursor', 36.7, 10.4], ['RoboCommons', 18.6, 7.7]] },
    { title: 'Preferred overall', hint: 'share of participants', rows: [['GenSim', 8], ['Cursor', 23], ['RoboCommons', 69]], unit: '%' },
  ];
  const bars = $('#study-bars');
  if (bars) bars.innerHTML = STUDY.map(g => `
    <div class="bar-group"><h4>${g.title}<span>${g.hint}</span></h4>
      ${g.rows.map(([name, v, ci]) => `
        <div class="brow ${name === 'RoboCommons' ? 'us' : ''}"><span>${name}</span>
          <div class="track">
            ${ci ? `<i class="ci" style="left:${v - ci}%;width:${2 * ci}%"></i>` : ''}
            <div class="fill" data-w="${v}">${v}${g.unit || ''}${ci ? ` <small style="opacity:.7;font-weight:400">&nbsp;±${ci}</small>` : ''}</div>
          </div></div>`).join('')}
    </div>`).join('');
  if (bars) new IntersectionObserver(([e], obs) => {
    if (!e.isIntersecting) return;
    $$('.fill', bars).forEach(f => (f.style.width = f.dataset.w + '%'));
    obs.disconnect();
  }, { threshold: 0.3 }).observe(bars);

  // ------------------------------------------------------------------ data-driven sections
  const getJSON = url => fetch(url, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(url); return r.json(); });
  // Each page carries a subset of these sections, so only fetch what the page will render.
  const has = id => !!document.getElementById(id);
  const wantTasks = ['task-grid', 'demo', 'fw-grid', 'ladder'].some(has);
  Promise.all([
    wantTasks ? getJSON('static/data/tasks.json') : null,
    has('mosaic') ? getJSON('static/data/hero.json') : null,
    has('exp-table') || has('lb-table') ? getJSON('static/data/explorer.json') : null,
    has('lb-table') ? getJSON('static/data/leaderboard.json') : null,
    has('tmap-svg') ? getJSON('static/data/taskmap.json').catch(() => null) : null,
  ])
    .then(([data, heroClips, explorer, board, taskMap]) => {
      if (heroClips) buildMosaic(heroClips);
      if (data) {
        // Tasks marked hidden (website_release/hidden_tasks.json) are held back from every view.
        data.total = Object.fromEntries(Object.keys(data.lanes).map(l => [l, data.tasks.filter(t => t.lane === l).length]));
        data.tasks = data.tasks.filter(t => !t.hidden);
        const byId = Object.fromEntries(data.tasks.map(t => [t.id, t]));
        if (has('demo')) buildDemo(data, byId);
        if (has('fw-grid')) buildFrameworks(data, byId);
        if (taskMap) buildTaskMap(data, byId, taskMap); else if (has('map')) $('#map').hidden = true;
        if (has('task-grid')) buildRepository(data, byId);
        if (has('ladder')) buildLadder(byId);
      }
      if (explorer && has('exp-table')) buildExplorer(explorer);
      if (board) buildLeaderboard(board, explorer);
    })
    .catch(err => {
      console.error(err);
      if (has('task-grid')) $('#task-grid').innerHTML = '<p class="empty">Could not load task data. Serve this folder over HTTP (e.g. <code>python3 -m http.server</code>) rather than opening the file directly.</p>';
    });

  // ------------------------------------------------------------------ hero mosaic
  function buildMosaic(clips) {
    const m = $('#mosaic');
    if (!clips.length) return;
    const cols = innerWidth < 680 ? 4 : innerWidth < 980 ? 6 : 8;
    const rows = Math.ceil((innerHeight * 1.15) / ((innerWidth * 1.16) / cols)) + 1;
    const n = cols * rows;
    const order = [...clips].sort(() => Math.random() - 0.5);
    const frag = document.createDocumentFragment();
    for (let i = 0; i < n; i++) {
      const tile = document.createElement('div');
      tile.className = 'tile';
      const v = document.createElement('video');
      Object.assign(v, { muted: true, loop: true, playsInline: true, autoplay: !reduceMotion, preload: 'auto' });
      v.setAttribute('muted', '');
      v.src = order[i % order.length];
      // Stagger start times so the repeats don't play in lockstep.
      v.addEventListener('loadedmetadata', () => { v.currentTime = Math.random() * (v.duration || 1); }, { once: true });
      tile.appendChild(v);
      frag.appendChild(tile);
    }
    m.appendChild(frag);
    requestAnimationFrame(() => m.classList.add('ready'));
    new IntersectionObserver(([e]) => $$('video', m).forEach(v => (e.isIntersecting && !reduceMotion ? v.play().catch(() => {}) : v.pause())))
      .observe(hero);
  }

  // ------------------------------------------------------------------ shared bits
  const famName = (data, f) => data.families[f];
  // A bare id names the DROID-setup policy; LIBERO tasks look up "<id>@libero" first.
  const polName = (data, p, lane) => (lane === 'libero' && data.policies[p + '@libero']) || data.policies[p] || p;

  function clipFigure(data, t, kind, opts = {}) {
    const c = t.clips[kind];
    if (!c) return '';
    const ok = kind === 'success';
    return `<figure class="shot ${opts.cls || ''}">
      <video data-src="${c.src}" muted loop playsinline preload="none" poster="static/img/tasks/${t.id}/initial.jpg"></video>
      <figcaption>Rollout</figcaption>
      <div class="meta"><span><span class="${ok ? 'pill-ok' : 'pill-no'}">${ok ? 'Success' : 'Failure'}</span>&nbsp; ${esc(polName(data, c.policy, t.lane))}</span>
      ${c.speed > 1.05 ? `<span class="speed">${c.speed.toFixed(1)}×</span>` : ''}</div>
    </figure>`;
  }

  // ------------------------------------------------------------------ example generations
  const DEMO = ['K065', 'B032', 'L061', 'K057', 'B040', 'L057'];
  function buildDemo(data, byId) {
    const tabs = $('#demo-tabs');
    const body = $('#demo-body');
    const list = DEMO.map(id => byId[id]).filter(Boolean);
    tabs.innerHTML = list.map((t, i) => `<button class="demo-tab" role="tab" aria-selected="${i === 0}" data-id="${t.id}" style="--c:${LANE_COLOR[t.lane]}"><span class="lane-dot"></span>${esc(t.instruction)}</button>`).join('');
    let typing;
    const show = id => {
      const t = byId[id];
      $$('.demo-tab', tabs).forEach(b => b.setAttribute('aria-selected', b.dataset.id === id));
      const kind = t.clips.success ? 'success' : 'failure';
      body.innerHTML = `
        <div class="demo-text">
          <div><div class="field-l">Request <span class="lane-dot" style="--c:${LANE_COLOR[t.lane]}"></span>${esc(data.lanes[t.lane].label)}</div><p class="prompt" id="demo-prompt"></p></div>
          <div><div class="field-l">Policy instruction</div><span class="instr">${esc(t.instruction)}</span></div>
          <div><div class="field-l">Generated success predicate G</div><p class="crit">${esc(t.criterion)}</p></div>
          <div><div class="field-l">Validation</div><div class="checks">${['compiles', 'runs in sim', 'settles stably', 'collision-free', 'IK-reachable', 'G(initial) = 0', 'G(goal) = 1'].map(c => `<span class="check">${c}</span>`).join('')}</div></div>
        </div>
        <div class="demo-media">
          <div class="pair">
            <figure class="shot"><img src="static/img/tasks/${t.id}/initial.jpg" alt="Initial state of ${esc(t.id)}"><figcaption>Initial state</figcaption></figure>
            <figure class="shot"><img src="static/img/tasks/${t.id}/goal.jpg" alt="Verified goal state of ${esc(t.id)}"><figcaption>Verified goal</figcaption></figure>
          </div>
          ${clipFigure(data, t, kind, { cls: 'shot-wide' })}
        </div>`;
      watchVideos(body);
      const p = $('#demo-prompt');
      const text = t.prompt.charAt(0).toUpperCase() + t.prompt.slice(1);
      clearInterval(typing);
      if (reduceMotion) { p.textContent = `“${text}”`; return; }
      let i = 0;
      p.innerHTML = '“<span class="caret"></span>';
      typing = setInterval(() => {
        i = Math.min(text.length, i + 2);
        p.innerHTML = '“' + esc(text.slice(0, i)) + (i < text.length ? '<span class="caret"></span>' : '”');
        if (i >= text.length) clearInterval(typing);
      }, 18);
    };
    tabs.addEventListener('click', e => { const b = e.target.closest('.demo-tab'); if (b) show(b.dataset.id); });
    show(list[0].id);
  }

  // ------------------------------------------------------------------ frameworks
  const FW = [
    { lane: 'kitchen', name: 'MolmoSpaces', sub: 'Kitchen', hero: 'K004', strip: ['K065', 'K057', 'K091', 'K020'],
      text: 'Procedurally generated kitchens with articulated fixtures. RoboCommons uses the framework\'s own occupancy-map robot placement and inverse-kinematics reachability checks.' },
    { lane: 'libero', name: 'LIBERO', sub: 'Tabletop & kitchen scenes', hero: 'L061', strip: ['L009', 'L039', 'L057', 'L079'],
      text: 'Tasks compile to native BDDL scene definitions and run in the standard LIBERO and robosuite evaluation loop.' },
    { lane: 'blocks', name: 'RoboEval', sub: 'Blocks', hero: 'B061', strip: ['B032', 'B015', 'B097', 'B040'],
      text: 'A structured tabletop with colored and numbered cubes and goal patches, suited to precise spatial and semantic predicates.' },
  ];
  function buildFrameworks(data, byId) {
    const lanePolicies = l => [...new Set(data.tasks.filter(t => t.lane === l).flatMap(t => Object.keys(t.rates)))];
    $('#fw-grid').innerHTML = FW.map(f => {
      const t = byId[f.hero];
      const c = t.clips.success || t.clips.failure;
      const pols = lanePolicies(f.lane);
      const n = data.total[f.lane];
      return `<article class="fw reveal">
        <div class="fw-media"><video data-src="${c.src}" poster="static/img/tasks/${t.id}/initial.jpg" muted loop playsinline preload="none"></video>
          <span class="badge">“${esc(t.instruction)}”</span></div>
        <div class="fw-body">
          <h3><span class="lane-dot" style="--c:${LANE_COLOR[f.lane]}"></span>${f.name} <span class="muted" style="font-size:15px;font-weight:500">${f.sub}</span></h3>
          <p>${f.text}</p>
          <div class="fw-meta"><span>${n} tasks</span><span>${pols.length} policies</span>${pols.length <= 6 ? pols.map(p => `<span>${esc(polName(data, p, f.lane))}</span>`).join('') : ''}</div>
        </div>
        <div class="fw-strip">${f.strip.map(id => `<img src="static/img/tasks/${id}/goal.jpg" alt="Goal render of ${id}" loading="lazy">`).join('')}</div>
      </article>`;
    }).join('');
    $$('#fw-grid .reveal').forEach(el => revealObserver.observe(el));
    watchVideos($('#fw-grid'));
  }

  // ------------------------------------------------------------------ repository
  function buildRepository(data, byId) {
    // Without the toolbar this is the home page's preview: one screenful, linking to the Tasks page.
    const preview = !has('toolbar');
    const state = { lane: 'all', family: 'all', q: '', sort: 'featured', shown: preview ? 8 : 24 };
    const laneChips = $('#lane-chips');
    const famChips = $('#family-chips');
    const grid = $('#task-grid');
    const more = $('#more');

    const countBy = (key, val) => data.tasks.filter(t => t[key] === val).length;
    if (!preview) laneChips.innerHTML = `<button class="chip" data-lane="all" aria-pressed="true">All frameworks <small>${data.tasks.length}</small></button>` +
      Object.entries(data.lanes).map(([k, l]) => `<button class="chip" data-lane="${k}" aria-pressed="false"><span class="lane-dot" style="--c:${LANE_COLOR[k]}"></span>${esc(l.label)} <small>${countBy('lane', k)}</small></button>`).join('');
    if (!preview) famChips.innerHTML = `<button class="chip" data-family="all" aria-pressed="true">All families</button>` +
      Object.entries(data.families).map(([k, n]) => `<button class="chip" data-family="${k}" aria-pressed="false">${esc(n)}</button>`).join('');

    const filtered = () => {
      const q = state.q.trim().toLowerCase();
      let list = data.tasks.filter(t => (state.lane === 'all' || t.lane === state.lane) &&
        (state.family === 'all' || t.family === state.family) &&
        (!q || (t.instruction + ' ' + t.prompt + ' ' + t.id).toLowerCase().includes(q)));
      if (state.sort === 'featured') list = featured(list);
      if (state.sort === 'best') list = [...list].sort((a, b) => b.overall - a.overall);
      if (state.sort === 'worst') list = [...list].sort((a, b) => a.overall - b.overall);
      return list;
    };

    // Featured: tasks some policy solves first, then the rest; frameworks and families interleaved.
    const featured = list => {
      const rank = t => (t.clips.success ? 0 : 1);
      const buckets = {};
      for (const t of [...list].sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id))) {
        const k = rank(t) + t.lane;
        (buckets[k] = buckets[k] || []).push(t);
      }
      const out = [];
      for (const r of [0, 1]) {
        const lanes = ['kitchen', 'libero', 'blocks'].map(l => buckets[r + l] || []);
        // spread families inside each lane so neighbors differ
        lanes.forEach((arr, i) => { lanes[i] = arr.sort((a, b) => (a.id.slice(1) % 7) - (b.id.slice(1) % 7) || a.id.localeCompare(b.id)); });
        while (lanes.some(a => a.length)) lanes.forEach(a => a.length && out.push(a.shift()));
      }
      return out;
    };

    const card = t => {
      const rates = Object.entries(t.rates);
      const clip = t.clips.success || t.clips.failure;
      return `<button class="task" type="button" data-id="${t.id}" aria-label="${esc(t.id)}: ${esc(t.instruction)}">
        <div class="task-media">
          <img src="static/img/tasks/${t.id}/goal.jpg" alt="" loading="lazy">
          ${clip ? `<video data-hover="${clip.src}" muted loop playsinline preload="none"></video>` : ''}
          <span class="task-id"><span class="lane-dot" style="--c:${LANE_COLOR[t.lane]}"></span>${t.id}</span>
          <span class="task-fam">${esc(famName(data, t.family))}</span>
          ${t.caveat ? '<span class="task-caveat" title="See note">!</span>' : ''}
        </div>
        <div class="task-body">
          <p class="task-instr">${esc(t.instruction)}</p>
          <div class="task-rates${rates.length > 16 ? ' many' : ''}" aria-hidden="true">${rates.map(([p, [s, n]]) => `<i class="${s ? 'hit' : ''}" style="height:${Math.max(8, pct(s, n))}%" title="${esc(polName(data, p, t.lane))}: ${s}/${n}"></i>`).join('')}</div>
          <div class="task-foot"><span>${rates.length} policies</span><span>overall <b>${fmt(100 * t.overall)}%</b></span></div>
        </div>
      </button>`;
    };

    const render = () => {
      const list = filtered();
      grid.innerHTML = list.length ? list.slice(0, state.shown).map(card).join('') : '<p class="empty">No tasks match these filters.</p>';
      if (mapFilter) mapFilter(new Set(list.map(t => t.id)), list.length === data.tasks.length);
      if (preview) return;
      $('#task-count').textContent = `${list.length} task${list.length === 1 ? '' : 's'}`;
      more.hidden = list.length <= state.shown;
      more.textContent = `Show more tasks (${list.length - state.shown} remaining)`;
    };

    const press = (box, attr, val) => $$('.chip', box).forEach(c => c.setAttribute('aria-pressed', c.dataset[attr] === val));
    if (!preview) {
    laneChips.addEventListener('click', e => { const c = e.target.closest('.chip'); if (!c) return; state.lane = c.dataset.lane; state.shown = 24; press(laneChips, 'lane', state.lane); render(); });
    famChips.addEventListener('click', e => { const c = e.target.closest('.chip'); if (!c) return; state.family = c.dataset.family; state.shown = 24; press(famChips, 'family', state.family); render(); });
    let qTimer;
    $('#search').addEventListener('input', e => { clearTimeout(qTimer); qTimer = setTimeout(() => { state.q = e.target.value; state.shown = 24; render(); }, 120); });
    $('#sort').addEventListener('change', e => { state.sort = e.target.value; render(); });
    more.addEventListener('click', () => { state.shown += 24; render(); });
    }

    // hover-to-play
    grid.addEventListener('pointerover', e => {
      const c = e.target.closest('.task');
      if (!c || c.classList.contains('playing')) return;
      const v = $('video', c);
      if (!v) return;
      if (!v.src) v.src = v.dataset.hover;
      v.play().then(() => c.classList.add('playing')).catch(() => {});
    });
    grid.addEventListener('pointerout', e => {
      const c = e.target.closest('.task');
      if (!c || c.contains(e.relatedTarget)) return;
      c.classList.remove('playing');
      const v = $('video', c);
      if (v) v.pause();
    });
    grid.addEventListener('click', e => { const c = e.target.closest('.task'); if (c) openTask(data, byId, c.dataset.id); });

    render();
    // On the Tasks page a task is addressable: tasks.html#K065 opens that task.
    if (!preview) {
      linkTasks = true;
      const fromHash = () => { const id = location.hash.slice(1).toUpperCase(); if (byId[id]) openTask(data, byId, id); };
      addEventListener('hashchange', fromHash);
      fromHash();
    }
  }

  // ------------------------------------------------------------------ task map (Tasks page)
  // Every task as a dot, laid out from a text embedding of its instruction and generator request
  // (website_release/build_taskmap.py). The layout is a picture; the neighbour lists are exact.
  let mapFilter = null;
  function buildTaskMap(data, byId, map) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = $('#tmap-svg'), stage = $('#tmap-stage'), side = $('#tmap-side'), legend = $('#tmap-legend');
    const LANE = { blocks: '#338ced', kitchen: '#e76624', libero: '#00a888' };
    const RATE = [[0, '#4a5d6c', '0% (no policy solves it)'], [10, '#2370cd', 'under 10%'], [25, '#6aabf1', '10–25%'], [101, '#cce3fd', '25%+']];
    const rateBin = t => { const v = 100 * t.overall; return v === 0 ? 0 : RATE.findIndex(b => v < b[0]); };
    const ids = Object.keys(map.tasks).filter(id => byId[id]);
    const P = map.tasks;
    const state = { color: 'lane', hover: null, pin: null, focus: null, live: null };
    const el = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };

    const gEdge = el('g', { class: 'tm-edges' }), gHot = el('g', { class: 'tm-hot' }), gDot = el('g', { class: 'tm-dots' }), gLab = el('g', { class: 'tm-labels' }), gTag = el('g', { class: 'tm-tag' });
    svg.append(gEdge, gLab, gHot, gDot, gTag);
    // background web: every task joined to its three nearest neighbours
    const seen = new Set(), edges = [];
    for (const id of ids) for (const [nb] of P[id].nn.slice(0, 3)) {
      const k = id < nb ? id + nb : nb + id;
      if (seen.has(k) || !P[nb] || !byId[nb]) continue;
      seen.add(k);
      const ln = el('line', {}); gEdge.append(ln); edges.push([id, nb, ln]);
    }
    const dots = {};
    for (const id of ids) { const c = el('circle', { r: 4.5 }); gDot.append(c); dots[id] = c; }
    const labels = (map.labels || []).map(l => { const t = el('text', {}); t.textContent = l.text; gLab.append(t); return [l, t]; });
    const tag = el('text', {}); gTag.append(tag);

    let W = 0, H = 0, pos = {};
    // View transform: zoom k about the stage, pan (tx, ty). Dots keep their size; only positions scale.
    const view = { k: 1, tx: 0, ty: 0 };
    const KMAX = 8;
    let pad = 26;
    const place = () => {
      const { k, tx, ty } = view;
      const X = u => (pad + u * (W - 2 * pad)) * k + tx, Y = v => (pad + v * (H - 2 * pad)) * k + ty;
      for (const id of ids) {
        pos[id] = [X(P[id].x), Y(P[id].y)];
        dots[id].setAttribute('cx', pos[id][0]); dots[id].setAttribute('cy', pos[id][1]);
      }
      for (const [a, b, ln] of edges) { ln.setAttribute('x1', pos[a][0]); ln.setAttribute('y1', pos[a][1]); ln.setAttribute('x2', pos[b][0]); ln.setAttribute('y2', pos[b][1]); }
      for (const [l, t] of labels) { t.setAttribute('x', X(l.x)); t.setAttribute('y', Y(l.y)); }
      stage.classList.toggle('zoomed', k > 1.001);
      const zo = $('#tmap-zoom [data-z="out"]'), zr = $('#tmap-zoom [data-z="reset"]'), zi = $('#tmap-zoom [data-z="in"]');
      if (zo) { zo.disabled = zr.disabled = k <= 1.001; zi.disabled = k >= KMAX - .001; }
      paintActive();
    };
    // Zoom to k keeping the stage point (cx, cy) fixed, then keep the map inside the stage.
    const zoomTo = (k, cx = W / 2, cy = H / 2) => {
      k = Math.max(1, Math.min(KMAX, k));
      view.tx = cx - (cx - view.tx) * (k / view.k); view.ty = cy - (cy - view.ty) * (k / view.k); view.k = k;
      clampView(); place();
    };
    const clampView = () => {
      view.tx = Math.min(0, Math.max(W - W * view.k, view.tx));
      view.ty = Math.min(0, Math.max(H - H * view.k, view.ty));
    };
    const layout = () => {
      const w = stage.clientWidth; if (!w) return;
      const h = Math.round(Math.max(380, Math.min(760, w / 1.42, innerHeight - 150)));
      if (W) { view.tx *= w / W; view.ty *= h / H; }
      W = w; H = h;
      pad = W < 520 ? 14 : 30;
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.style.height = H + 'px';
      const r = W < 520 ? 3.2 : 4.5;
      for (const id of ids) dots[id].setAttribute('r', r);
      gLab.style.display = W < 520 ? 'none' : '';
      clampView(); place();
    };

    const paint = () => {
      for (const id of ids) dots[id].style.fill = state.color === 'lane' ? LANE[byId[id].lane] : RATE[rateBin(byId[id])][1];
      legend.innerHTML = state.color === 'lane'
        ? Object.entries(data.lanes).map(([k, l]) => `<span><i style="background:${LANE[k]}"></i>${esc(l.label)}</span>`).join('')
        : `<span class="tm-ramp-l">Mean success over policies</span>` + RATE.map(b => `<span><i style="background:${b[1]}"></i>${b[2]}</span>`).join('');
    };

    const active = () => state.hover || state.pin;
    let marked = [];
    const paintActive = () => {
      const id = active();
      for (const c of marked) c.classList.remove('on', 'nb', 'focus');
      marked = []; gHot.replaceChildren(); tag.textContent = '';
      svg.classList.toggle('has-active', !!id);
      svg.classList.toggle('has-hover', !!state.hover);
      if (!id || !pos[id]) return;
      dots[id].classList.add('on'); marked.push(dots[id]);
      for (const [nb] of P[id].nn) {
        if (!pos[nb]) continue;
        dots[nb].classList.add('nb'); marked.push(dots[nb]);
        if (nb === state.focus) dots[nb].classList.add('focus');
        gHot.append(el('line', { x1: pos[id][0], y1: pos[id][1], x2: pos[nb][0], y2: pos[nb][1], class: nb === state.focus ? 'focus' : '' }));
      }
      const [x, y] = pos[id];
      tag.textContent = id;
      tag.setAttribute('x', x); tag.setAttribute('y', y < 26 ? y + 22 : y - 12);
      tag.setAttribute('text-anchor', x < 30 ? 'start' : x > W - 30 ? 'end' : 'middle');
    };

    let clipTimer;
    const paintSide = () => {
      const id = active();
      if (id === state.live) return;
      state.live = id; clearTimeout(clipTimer);
      if (!id) { side.innerHTML = '<p class="tm-hint">Hover a dot to preview the task and its nearest neighbours.</p>'; return; }
      const t = byId[id], clip = t.clips.success || t.clips.failure;
      side.innerHTML = `
        <div class="tm-media"><img src="static/img/tasks/${id}/goal.jpg" alt="Goal state of ${id}">${clip ? '<video muted loop playsinline preload="none"></video>' : ''}
          <span class="task-id"><span class="lane-dot" style="--c:${LANE[t.lane]}"></span>${id}</span></div>
        <p class="tm-instr">${esc(t.instruction)}</p>
        <div class="tm-meta"><span>${esc(data.lanes[t.lane].short)}</span><span>${esc(famName(data, t.family))}</span><span>success <b>${fmt(100 * t.overall)}%</b></span>${state.pin === id ? '<span class="tm-pinned">pinned</span>' : ''}</div>
        <button class="tm-open" type="button" data-open="${id}">Open task <span aria-hidden="true">→</span></button>
        <div class="field-l">Most similar tasks</div>
        <div class="tm-nbs">${P[id].nn.filter(([nb]) => byId[nb]).map(([nb, s]) => `<button class="tm-nb" type="button" data-id="${nb}" title="${esc(byId[nb].instruction)}">
          <img src="static/img/tasks/${nb}/goal.jpg" alt="" loading="lazy">
          <span class="tm-nb-t"><b><span class="lane-dot" style="--c:${LANE[byId[nb].lane]}"></span>${nb}</b><span>${esc(byId[nb].instruction)}</span></span>
          <span class="tm-sim" title="Cosine similarity">${s.toFixed(2)}</span></button>`).join('')}</div>`;
      if (clip) clipTimer = setTimeout(() => {
        const v = $('video', side); if (!v) return;
        v.src = clip.src; v.play().then(() => v.classList.add('playing')).catch(() => {});
      }, 450);
    };
    const update = () => { paintActive(); paintSide(); };

    const nearest = e => {
      const b = svg.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
      let best = null, bd = 18 * 18;
      for (const id of ids) {
        if (dots[id].classList.contains('out')) continue;
        const dx = pos[id][0] - x, dy = pos[id][1] - y, d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = id; }
      }
      return best;
    };
    // Drag pans once zoomed in; a drag never counts as a click.
    let drag = null, dragged = false;
    svg.addEventListener('pointerdown', e => {
      dragged = false;
      if (view.k <= 1.001 || e.button) return;
      drag = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty };
    });
    svg.addEventListener('pointermove', e => {
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!dragged && dx * dx + dy * dy < 16) return;
        if (!dragged) { dragged = true; svg.setPointerCapture(e.pointerId); stage.classList.add('dragging'); }
        view.tx = drag.tx + dx; view.ty = drag.ty + dy; clampView(); place();
        return;
      }
      if (e.pointerType === 'touch') return;
      const id = nearest(e);
      svg.style.cursor = id ? 'pointer' : '';
      if (id !== state.hover) { state.hover = id; state.focus = null; update(); }
    });
    const endDrag = () => { drag = null; stage.classList.remove('dragging'); };
    svg.addEventListener('pointerup', endDrag);
    svg.addEventListener('pointercancel', endDrag);
    svg.addEventListener('pointerleave', () => { if (state.hover && !drag) { state.hover = null; update(); } });
    svg.addEventListener('click', e => {
      if (dragged) { dragged = false; return; }
      const id = nearest(e);
      if (!id) return;
      state.pin = id; state.hover = null; state.live = null; update();
    });
    // Zoom: the buttons, double-click, pinch on a trackpad, or Ctrl/⌘ + wheel. A plain wheel still scrolls the page.
    const at = e => { const b = svg.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    let hintTimer;
    svg.addEventListener('wheel', e => {
      if (!e.ctrlKey && !e.metaKey) {
        stage.classList.add('hint'); clearTimeout(hintTimer); hintTimer = setTimeout(() => stage.classList.remove('hint'), 1400);
        return;
      }
      e.preventDefault();
      zoomTo(view.k * Math.exp(-e.deltaY * (e.deltaMode ? .05 : .01)), ...at(e));
    }, { passive: false });
    svg.addEventListener('dblclick', e => { e.preventDefault(); zoomTo(view.k * (e.shiftKey ? .5 : 2), ...at(e)); });
    $('#tmap-zoom').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.z === 'reset') { view.k = 1; view.tx = view.ty = 0; place(); }
      else zoomTo(view.k * (b.dataset.z === 'in' ? 1.6 : 1 / 1.6));
    });
    // Two-finger pinch on touch screens.
    const touches = new Map(); let pinch = null;
    svg.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'touch') return;
      touches.set(e.pointerId, [e.clientX, e.clientY]);
      if (touches.size === 2) { const [a, b] = [...touches.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), k: view.k }; drag = null; }
    });
    svg.addEventListener('pointermove', e => {
      if (!touches.has(e.pointerId)) return;
      touches.set(e.pointerId, [e.clientX, e.clientY]);
      if (!pinch || touches.size < 2) return;
      const [a, b] = [...touches.values()], r = svg.getBoundingClientRect();
      dragged = true;
      zoomTo(pinch.k * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top);
    });
    const endTouch = e => { touches.delete(e.pointerId); if (touches.size < 2) pinch = null; };
    svg.addEventListener('pointerup', endTouch);
    svg.addEventListener('pointercancel', endTouch);
    side.addEventListener('click', e => {
      const o = e.target.closest('[data-open]');
      if (o) return openTask(data, byId, o.dataset.open);
      const b = e.target.closest('.tm-nb');
      if (b) { state.pin = b.dataset.id; state.hover = null; state.focus = null; update(); }
    });
    const focusNb = e => { const b = e.target.closest('.tm-nb'); const f = b ? b.dataset.id : null; if (f !== state.focus) { state.focus = f; paintActive(); } };
    side.addEventListener('pointerover', focusNb);
    side.addEventListener('focusin', focusNb);
    side.addEventListener('pointerleave', () => { if (state.focus) { state.focus = null; paintActive(); } });

    $('#tmap-color').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      state.color = b.dataset.c;
      $$('#tmap-color button').forEach(x => x.setAttribute('aria-selected', x === b));
      paint();
    });
    // The grid's filters dim the tasks they exclude.
    mapFilter = (keep, all) => {
      for (const id of ids) dots[id].classList.toggle('out', !all && !keep.has(id));
      for (const [a, b, ln] of edges) ln.classList.toggle('out', !all && !(keep.has(a) && keep.has(b)));
    };

    $('#tmap-cap').innerHTML = `Positions are a 2-D projection of text embeddings (${esc(map.model.split('/').pop())}) of each task's instruction and generator request, so distances on the map are approximate. The “most similar” lists use cosine similarity in the full embedding space.`;
    state.pin = ['K065', 'L054', ids[0]].find(id => P[id]);
    paint(); layout(); paintSide();
    new ResizeObserver(layout).observe(stage);
  }

  // ------------------------------------------------------------------ task modal
  const modal = $('#modal');
  let linkTasks = false;
  if (modal) {
    $('#modal-x').addEventListener('click', () => modal.close());
    modal.addEventListener('click', e => { if (e.target === modal) modal.close(); });
    modal.addEventListener('close', () => {
      $$('video', modal).forEach(v => v.pause());
      if (linkTasks) history.replaceState(null, '', location.pathname + location.search);
    });
  }

  // Every rollout of every leaderboard policy lives in a public dataset, not in this repo. A task's
  // index (index/<ID>.json) lists, per policy, one video holding all its episodes back to back and
  // each episode's [start s, end s, success]. Fetched when a task is opened; the section stays
  // hidden if the dataset cannot be reached or has nothing for the task.
  const ROLLOUTS = 'https://huggingface.co/datasets/helen9975/robocommons-rollouts/resolve/main/';
  let rollPolicies = null;
  const rollCache = {};
  const rollIndex = id => (rollCache[id] = rollCache[id] || Promise.all([
    fetch(ROLLOUTS + 'index/' + id + '.json').then(r => (r.ok ? r.json() : null)),
    (rollPolicies = rollPolicies || fetch(ROLLOUTS + 'index/policies.json').then(r => (r.ok ? r.json() : {})).catch(() => ({}))),
  ]).then(([ix, names]) => (ix ? { ix, names } : null)).catch(() => null));

  function mountRollouts(data, t, box) {
    rollIndex(t.id).then(res => {
      if (!res || !box.isConnected) return;
      const { ix, names } = res;
      const name = p => (names[p] && names[p].name) || polName(data, p, t.lane);
      const pols = Object.entries(ix.policies).filter(([, c]) => c.file && c.episodes.some(e => e[0] !== null))
        .sort((a, b) => b[1].succ / b[1].eps - a[1].succ / a[1].eps || name(a[0]).localeCompare(name(b[0])));
      if (!pols.length) return;
      // Policies that are on the leaderboard but not in the paper get a row in "Success by policy" too.
      const rows = $('.rate-rows', box.closest('.m-body'));
      if (rows) pols.filter(([p]) => !t.rates[p] && !t.rates[p.split('@')[0]]).forEach(([p, c]) => rows.insertAdjacentHTML('beforeend',
        `<div class="rate-row"><span title="${esc(name(p))}">${esc(name(p))}</span><span class="bar"><i style="width:${pct(c.succ, c.eps)}%"></i></span><span class="v">${c.succ}/${c.eps}</span></div>`));
      const st = { p: pols[0][0], e: 0 };
      box.hidden = false;
      box.innerHTML = `<div class="field-l">All rollouts <span class="roll-n">${pols.length} ${pols.length === 1 ? 'policy' : 'policies'}</span></div>
        <label class="roll-pick"><span class="sr-only">Policy</span><select>${pols.map(([p, c]) => `<option value="${p}">${esc(name(p))} · ${c.succ}/${c.eps}</option>`).join('')}</select></label>
        <div class="roll-eps" role="group" aria-label="Episode"></div>
        <figure class="shot shot-wide roll-shot"><video muted playsinline controls preload="metadata"></video></figure>
        <div class="roll-cap"></div>`;
      const video = $('video', box), eps = $('.roll-eps', box), cap = $('.roll-cap', box);
      const cell = () => ix.policies[st.p];
      const seg = () => cell().episodes[st.e];
      const show = () => {
        const c = cell();
        if (seg()[0] === null) st.e = c.episodes.findIndex(e => e[0] !== null);
        eps.innerHTML = c.episodes.map((e, i) => `<button type="button" data-e="${i}" class="${e[2] ? 'ok' : 'no'}" aria-pressed="${i === st.e}" ${e[0] === null ? 'disabled' : ''} title="Episode ${i + 1}: ${e[2] ? 'success' : 'failure'}${e[0] === null ? ' (no video)' : ''}">${i + 1}</button>`).join('');
        const [t0, , ok] = seg();
        const url = ROLLOUTS + c.file;
        const go = () => { video.currentTime = t0 + 0.01; video.play().catch(() => {}); };
        if (video.dataset.url !== url) { video.dataset.url = url; video.src = url; video.addEventListener('loadedmetadata', go, { once: true }); } else go();
        cap.innerHTML = `<span class="${ok ? 'pill-ok' : 'pill-no'}">${ok ? 'Success' : 'Failure'}</span> Episode ${st.e + 1} of ${c.episodes.length} · ${esc(c.view)} camera · ${esc(c.speed || 'real time')}`;
      };
      // Stay inside the chosen episode: at its end, loop back to its start.
      video.addEventListener('timeupdate', () => { const [t0, t1] = seg(); if (t0 !== null && (video.currentTime >= t1 - 0.05 || video.currentTime < t0 - 0.5)) video.currentTime = t0 + 0.01; });
      $('select', box).addEventListener('change', e => { st.p = e.target.value; st.e = 0; show(); });
      eps.addEventListener('click', e => { const b = e.target.closest('button[data-e]'); if (b) { st.e = +b.dataset.e; show(); } });
      show();
    });
  }

  function openTask(data, byId, id) {
    const t = byId[id];
    const rates = Object.entries(t.rates).sort((a, b) => pct(b[1][0], b[1][1]) - pct(a[1][0], a[1][1]));
    const sibs = t.members.filter(m => byId[m]);
    $('#modal-body').innerHTML = `
      <div class="m-media">
        <figure class="shot"><img src="static/img/tasks/${t.id}/initial.jpg" alt="Initial state"><figcaption>Initial state</figcaption></figure>
        <figure class="shot"><img src="static/img/tasks/${t.id}/goal.jpg" alt="Verified goal"><figcaption>Verified goal</figcaption></figure>
      </div>
      <div class="m-body">
        <div>
          <div class="m-tags">
            <span class="m-tag"><span class="lane-dot" style="--c:${LANE_COLOR[t.lane]}"></span>${esc(data.lanes[t.lane].label)}</span>
            <span class="m-tag">${esc(famName(data, t.family))}</span>
            <span class="m-tag" style="font-family:var(--mono)">${t.id}</span>
          </div>
          <h3 id="m-title">${esc(t.instruction)}</h3>
          ${t.prompt ? `<div class="m-sec"><div class="field-l">Generator request</div><p class="m-prompt">“${esc(t.prompt)}”</p></div>` : ''}
          ${t.judge ? `<div class="m-sec"><div class="field-l">Success test</div><p class="crit">${esc(t.judge)}</p></div>`
            : t.criterion ? `<div class="m-sec"><div class="field-l">Success predicate</div><p class="crit">${esc(t.criterion)}</p></div>` : ''}
          ${t.repair && t.repair.length ? `<details class="m-sec m-repair"><summary class="field-l">How this task was repaired · ${t.repair.length} ${t.repair.length === 1 ? 'change' : 'changes'}</summary><ul>${t.repair.map(c => `<li>${esc(c)}</li>`).join('')}</ul></details>` : ''}
          ${t.assets ? `<div class="m-sec"><div class="field-l">Assets</div><p>${esc(t.assets)}</p></div>` : ''}
          ${t.caveat ? `<p class="m-caveat"><b>Note.</b> ${esc(t.caveat)}</p>` : ''}
        </div>
        <div>
          <div class="field-l">Success by policy</div>
          <div class="rate-rows">${rates.map(([p, [s, n]]) => `<div class="rate-row"><span title="${esc(polName(data, p, t.lane))}">${esc(polName(data, p, t.lane))}</span><span class="bar"><i style="width:0" data-w="${pct(s, n)}"></i></span><span class="v">${s}/${n}</span></div>`).join('')}</div>
          <div class="m-sec"><div class="field-l">Rollouts</div><div class="m-videos">${clipFigure(data, t, 'success', { cls: 'shot-wide' })}${clipFigure(data, t, 'failure', { cls: 'shot-wide' })}</div></div>
          <div class="m-sec roll" id="m-roll" hidden></div>
          ${sibs.length > 1 ? `<div class="m-sec"><div class="field-l">Linked variations · ${esc(t.probe)}</div><div class="siblings">${sibs.map(m => {
            const s = byId[m];
            return `<button class="sib ${m === t.id ? 'cur' : ''}" type="button" data-id="${m}"><img src="static/img/tasks/${m}/goal.jpg" alt="" loading="lazy"><span><b>${m}</b>${fmt(100 * s.overall)}%</span></button>`;
          }).join('')}</div></div>` : ''}
        </div>
      </div>`;
    $$('.sib', modal).forEach(b => b.addEventListener('click', () => openTask(data, byId, b.dataset.id)));
    if (linkTasks) history.replaceState(null, '', '#' + t.id);
    if (!modal.open) modal.showModal();
    $('.modal-card', modal).scrollTop = 0;
    $$('video[data-src]', modal).forEach(v => { v.src = v.dataset.src; v.play().catch(() => {}); });
    mountRollouts(data, t, $('#m-roll'));
    requestAnimationFrame(() => requestAnimationFrame(() => $$('.rate-row i', modal).forEach(i => (i.style.width = i.dataset.w + '%'))));
  }

  // ------------------------------------------------------------------ results table on the home page (Table II)
  // Compact: a cell opens the Leaderboard page on that framework, policy and family.
  function buildExplorer(ex) {
    const state = { domain: 'blocks' };
    const tabs = $('#exp-domains');
    const table = $('#exp-table');
    const cap = table.querySelector('caption').outerHTML;
    tabs.innerHTML = ex.domains.map(d => `<button role="tab" data-d="${d.id}" aria-selected="${d.id === state.domain}"><span class="lane-dot" style="--c:${LANE_COLOR[d.id]}"></span>${esc(d.label)}</button>`).join('');
    const renderTable = () => {
      const d = ex.domains.find(x => x.id === state.domain);
      const max = Math.max(...d.policies.flatMap(p => p.values.slice(0, 5).map(v => v.rate)), 1);
      table.innerHTML = cap + `<thead><tr><th></th>${ex.families.map(f => `<th>${esc(f)}</th>`).join('')}</tr></thead><tbody>` +
        d.policies.map(p => `<tr><th class="pol" scope="row">${esc(p.label)}</th>${p.values.map((v, fi) => {
          const w = Math.min(1, Math.sqrt(v.rate / max)) * 0.92;
          return `<td class="${fi === 5 ? 'overall' : ''}"><button type="button" data-p="${p.id}" data-f="${fi}" style="--v:${w.toFixed(3)}" class="${w > 0.55 ? 'dark-ink' : ''}" aria-label="${esc(p.label)}, ${esc(ex.families[fi])}: ${v.rate}% ± ${v.se}">${v.rate.toFixed(1)}<small>± ${v.se.toFixed(1)}</small></button></td>`;
        }).join('')}</tr>`).join('') + '</tbody>';
    };
    tabs.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      state.domain = b.dataset.d;
      $$('button', tabs).forEach(x => x.setAttribute('aria-selected', x === b));
      renderTable();
    });
    table.addEventListener('click', e => {
      const b = e.target.closest('button[data-p]');
      if (b) location.href = `leaderboard.html#${state.domain}/${b.dataset.p}/${b.dataset.f}`;
    });
    renderTable();
  }

  // ------------------------------------------------------------------ leaderboard page
  // Data: static/data/leaderboard.json, written by website_release/build_leaderboard.py (policy
  // names, types, affiliations, logos and every score live there). explorer.json supplies the
  // example rollouts, which exist only for the paper's policies.
  const TYPE_NAME = { VLA: 'Vision-language-action model', WAM: 'World action model', Agent: 'Agent: a language model driving the robot, alone or with planning tools' };
  const FW_COLOR = { kitchen: LANE_COLOR.kitchen, blocks: LANE_COLOR.blocks, libero: LANE_COLOR.libero };

  function buildLeaderboard(lb, ex) {
    const FAM = lb.families;                       // five families, then Overall
    const OVERALL = FAM.length - 1;
    const state = { track: 'droid', fw: 'all', type: 'all', q: '', sort: 'overall', policy: null, family: null, open: new Set(), cmp: [] };
    const CMP_MAX = 3;                              // the three series colours below are validated as a set
    const CMP_COLOR = ['#338ced', '#e76624', '#00a888'];
    const trackTabs = $('#lb-track'), fwTabs = $('#lb-fw'), typeTabs = $('#lb-type'), table = $('#lb-table'), detail = $('#lb-detail'), sub = $('#lb-sub');
    const trackOf = id => lb.tracks.find(t => t.id === id);
    if ($('#lb-n')) $('#lb-n').textContent = lb.rows.filter(r => r.status !== 'pending').length;
    if ($('#lb-eps') && lb.episodes) $('#lb-eps').textContent = lb.episodes.total.toLocaleString('en-US');
    const exId = r => r.id.replace('@libero', '');

    // #libero, #kitchen, or #blocks/molmoact2/3 (a cell, from the home page table or a shared link).
    const [h0, hp, hf] = location.hash.slice(1).split('/');
    const hTrack = lb.tracks.find(t => t.id === h0 || t.frameworks.some(f => f.id === h0));
    if (hTrack) {
      state.track = hTrack.id;
      if (hTrack.frameworks.some(f => f.id === h0) && hTrack.frameworks.length > 1) state.fw = h0;
      const row = lb.rows.find(r => r.track === hTrack.id && exId(r) === hp && r.paper);
      if (row && +hf >= 0 && +hf < FAM.length) { state.policy = row.id; state.family = +hf; if (state.fw === 'all' && hTrack.frameworks.length === 1) state.fw = 'all'; }
    }

    const seg = (box, items, cur, attr) => box.innerHTML = items.map(([v, label, dot]) =>
      `<button type="button" role="tab" data-${attr}="${v}" aria-selected="${v === cur}">${dot ? `<span class="lane-dot" style="--c:${dot}"></span>` : ''}${esc(label)}</button>`).join('');

    // The framework a score cell belongs to: the selected one, or the track's only one.
    const cellFw = () => { const t = trackOf(state.track); return state.fw !== 'all' ? state.fw : t.frameworks.length === 1 ? t.frameworks[0].id : null; };

    // Scores of a row in the current view: [five families..., overall]. Across two frameworks a
    // score is the mean of the two (each framework has 100 tasks), and only if both exist.
    const scores = r => {
      const fw = cellFw();
      if (fw) return r.scores[fw] || null;
      const fws = trackOf(state.track).frameworks.map(f => r.scores[f.id]);
      if (fws.some(v => !v)) return null;
      return FAM.map((_, i) => fws.every(v => v[i]) ? { rate: fws.reduce((a, v) => a + v[i].rate, 0) / fws.length } : null);
    };

    // Elo-style rating of a row in the current view. Across two frameworks it is the mean of the two.
    const rating = r => {
      const fw = cellFw(), R = r.rating || {};
      if (fw) return R[fw] || null;
      const v = trackOf(state.track).frameworks.map(f => R[f.id]);
      if (v.some(x => !x)) return null;
      return { r: Math.round(v.reduce((a, x) => a + x.r, 0) / v.length), se: Math.round(Math.hypot(...v.map(x => x.se)) / v.length) };
    };

    const render = () => {
      const tr = trackOf(state.track);
      const both = tr.frameworks.length > 1 && state.fw === 'all';
      const fw = cellFw();
      const inTrack = lb.rows.filter(r => r.track === state.track && r.status !== 'pending');
      const types = ['VLA', 'WAM', 'Agent'].filter(t => inTrack.some(r => r.type === t));
      seg(trackTabs, lb.tracks.map(t => [t.id, t.label]), state.track, 'track');
      $('#lb-fw-ctl').hidden = tr.frameworks.length < 2;
      seg(fwTabs, [['all', 'Both'], ...tr.frameworks.map(f => [f.id, f.label, FW_COLOR[f.id]])], state.fw, 'fw');
      seg(typeTabs, [['all', 'All'], ...types.map(t => [t, t])], state.type, 'type');

      // Columns: Overall, then (two-framework view) each framework's overall, then the families.
      const cols = [{ k: 'overall', label: 'Overall', get: v => v[OVERALL] },
        ...(both ? tr.frameworks.map(f => ({ k: 'fw:' + f.id, label: f.label.split(' – ').pop(), dot: FW_COLOR[f.id], get: (v, r) => r.scores[f.id] && r.scores[f.id][OVERALL] })) : []),
        ...FAM.slice(0, OVERALL).map((f, i) => ({ k: 'f' + i, label: f, fam: i, get: v => v[i] }))];
      const byRating = state.sort === 'rating';
      if (!byRating && !cols.some(c => c.k === state.sort)) state.sort = 'overall';
      const sortCol = byRating ? { k: 'rating', label: 'Rating' } : cols.find(c => c.k === state.sort);

      const full = r => r.status === 'complete' || (fw && r.tasks[fw] >= 99);
      const scored = inTrack.map(r => ({ r, v: scores(r) || (fw ? null : FAM.map(() => null)) })).filter(x => x.v);
      const val = x => { if (byRating) { const g = rating(x.r); return g ? g.r : -1e9; } const c = sortCol.get(x.v, x.r); return c ? c.rate : -1; };
      const ranked = scored.filter(x => full(x.r)).sort((a, b) => val(b) - val(a));
      ranked.forEach((x, i) => (x.rank = i + 1));
      const partial = scored.filter(x => !full(x.r)).sort((a, b) => val(b) - val(a));
      const q = state.q.trim().toLowerCase();
      const show = [...ranked, ...partial].filter(x => (state.type === 'all' || x.r.type === state.type) && (!q || (x.r.name + ' ' + x.r.org).toLowerCase().includes(q)));
      const maxOverall = Math.max(...ranked.map(x => (x.v[OVERALL] ? x.v[OVERALL].rate : 0)), 1);

      // Leader strip: the best ranked policy in each column (within the type filter). Selecting one ranks by that column.
      const pool = ranked.filter(x => state.type === 'all' || x.r.type === state.type);
      $('#lb-leaders').innerHTML = cols.filter(c => !c.k.startsWith('fw:')).map(c => {
        const best = pool.map(x => ({ x, c: c.get(x.v, x.r) })).filter(o => o.c).sort((a, b) => b.c.rate - a.c.rate)[0];
        if (!best) return '';
        const r = best.x.r;
        return `<button type="button" class="lb-leader" data-sort="${c.k}" aria-pressed="${c.k === state.sort}" title="Rank by ${esc(c.label)}">
          <small>${esc(c.label)}</small><b>${best.c.rate.toFixed(1)}<i>%</i></b>
          <span>${r.logo ? `<img class="lb-logo" src="static/img/orgs/${r.logo}.png" alt="" width="18" height="18">` : ''}${esc(r.name)}</span></button>`;
      }).join('');
      renderCompare(cols.filter(c => !c.k.startsWith('fw:')), scored);
      lastGap = [cols.filter(c => !c.k.startsWith('fw:')), pool];
      renderGap(...lastGap);
      const max = Math.max(...ranked.flatMap(x => x.v.map(c => (c ? c.rate : 0))), 1);

      const th = c => `<th class="num" aria-sort="${c.k === state.sort ? 'descending' : 'none'}"><button type="button" data-sort="${c.k}" aria-pressed="${c.k === state.sort}" title="Rank by ${esc(c.label)}">${c.dot ? `<span class="lane-dot" style="--c:${c.dot}"></span> ` : ''}${esc(c.label)}</button></th>`;
      const row = ({ r, v, rank }) => {
        const cells = cols.map(c => {
          const x = c.get(v, r);
          if (!x) return `<td class="num${c.k === 'overall' ? ' c-overall' : ''}"><span class="v v-none">—</span></td>`;
          const w = Math.min(1, Math.sqrt(x.rate / max)) * 0.8;
          const cls = `v${w > 0.5 ? ' dark-ink' : ''}`;
          const inner = `${x.rate.toFixed(1)}${x.se !== undefined ? `<small>± ${x.se.toFixed(1)}</small>` : ''}${c.k === 'overall' ? `<i class="lb-bar" style="--w:${(100 * x.rate / maxOverall).toFixed(1)}%"></i>` : ''}`;
          const fam = c.k === 'overall' ? OVERALL : c.fam;
          const clickable = fw && r.paper && fam !== undefined;
          const pressed = clickable && r.id === state.policy && fam === state.family;
          return `<td class="num${c.k === 'overall' ? ' c-overall' : ''}">${clickable
            ? `<button type="button" class="${cls}" style="--v:${w.toFixed(3)}" data-p="${r.id}" data-f="${fam}" aria-pressed="${pressed}" aria-label="${esc(r.name)}, ${esc(c.label)}: ${x.rate}%. Show rollouts">${inner}</button>`
            : `<span class="${cls}" style="--v:${w.toFixed(3)}">${inner}</span>`}</td>`;
        }).join('');
        const g = rating(r);
        const rcell = `<td class="num c-rating">${g ? `<span class="v-rating" title="Rating ${g.r} ± ${g.se} (one standard error)">${g.r}<small>± ${g.se}</small></span>` : '<span class="v v-none">—</span>'}</td>`;
        const need = fw ? 100 : 100 * tr.frameworks.length;
        const have = fw ? (r.tasks[fw] || 0) : tr.frameworks.reduce((a, f) => a + (r.tasks[f.id] || 0), 0);
        const logo = r.logo ? `<img class="lb-logo" src="static/img/orgs/${r.logo}.png" alt="" loading="lazy" width="22" height="22">`
          : r.org ? `<span class="lb-logo lb-mono" aria-hidden="true">${esc(r.org.replace(/[^A-Za-z0-9 ]/g, '').split(' ').filter(w => /^[A-Z0-9]/.test(w)).map(w => w[0]).join('').slice(0, 2))}</span>` : '';
        const open = state.open.has(r.id), ci = state.cmp.indexOf(r.id);
        return `<tr class="lb-row${rank ? '' : ' is-partial'}${fw && r.id === state.policy ? ' sel' : ''}${open ? ' is-open' : ''}" data-id="${r.id}" aria-expanded="${open}">
          <td class="c-cmp"><input type="checkbox" class="lb-cmp" data-cmp="${r.id}" ${ci >= 0 ? `checked style="--c:${CMP_COLOR[ci]}"` : state.cmp.length >= CMP_MAX ? 'disabled' : ''} aria-label="Compare ${esc(r.name)}"></td>
          <td>${rank ? `<span class="lb-rank r${rank}">${rank}</span>` : '<span class="lb-rank" title="Unranked: evaluation still in progress">—</span>'}</td>
          <td class="c-model"><span class="lb-name"><button type="button" class="lb-chev" data-open="${r.id}" aria-label="${open ? 'Hide' : 'Show'} details for ${esc(r.name)}"></button>${r.url ? `<a href="${r.url}" target="_blank" rel="noopener">${esc(r.name)}</a>` : esc(r.name)}${r.note ? `<button type="button" class="lb-note" data-note="${esc(r.note)}" aria-label="Note: ${esc(r.note)}">i</button>` : ''}</span>${rank ? '' : `<small>in progress · ${have} of ${need} tasks</small>`}</td>
          <td>${r.type ? `<span class="lb-type t-${r.type.toLowerCase()}" title="${esc(TYPE_NAME[r.type] || r.type)}">${esc(r.type)}</span>` : ''}</td>
          <td class="c-aff">${r.org ? `<span class="lb-org">${logo}<span>${esc(r.org)}</span></span>` : '<span class="v-none">—</span>'}</td>${cells.replace('</td>', '</td>' + rcell)}</tr>${open ? more(r, cols.length + 6) : ''}`;
      };

      // Expanded row: what the policy is, and its scores in every framework of the track.
      const more = (r, span) => {
        const cell = c => (c ? `<td>${c.rate.toFixed(1)}${c.se !== undefined ? `<small> ± ${c.se.toFixed(1)}</small>` : ''}</td>` : '<td>—</td>');
        const order = [OVERALL, ...FAM.keys()].filter((c, i) => i === 0 || c !== OVERALL);
        const lines = tr.frameworks.filter(f => r.scores[f.id]).map(f => {
          const v = r.scores[f.id], eps = v[OVERALL] && v[OVERALL].eps;
          return `<tr><th scope="row"><span class="lane-dot" style="--c:${FW_COLOR[f.id]}"></span>${esc(f.label.split(' – ').pop())}</th>${order.map(i => cell(v[i])).join('')}<td>${r.tasks[f.id] || 0} / 100</td><td>${eps ? eps.toLocaleString('en-US') : '—'}</td><td>${r.rating && r.rating[f.id] ? `${r.rating[f.id].r}<small> ± ${r.rating[f.id].se}</small>` : '—'}</td></tr>`;
        }).join('');
        return `<tr class="lb-more"><td colspan="${span}"><div class="lb-more-in">
          <dl class="lb-facts">
            <div><dt>Type</dt><dd>${esc(TYPE_NAME[r.type] || r.type || '—')}</dd></div>
            <div><dt>Affiliation</dt><dd>${esc(r.org || '—')}</dd></div>
            <div><dt>Status</dt><dd>${r.status === 'complete' ? 'Evaluated on every task' : 'Evaluation in progress'}${r.paper ? ' · in the paper (Table II)' : r.in_paper ? ' · in the paper (rerun on the repaired tasks)' : ''}</dd></div>
            ${r.note ? `<div><dt>Evaluation note</dt><dd>${esc(r.note)}</dd></div>` : ''}
            ${r.url ? `<div><dt>Reference</dt><dd><a href="${r.url}" target="_blank" rel="noopener">${esc(r.url.replace(/^https?:\/\//, ''))}</a></dd></div>` : ''}
          </dl>
          <div class="lb-break"><table><thead><tr><th>Framework</th>${order.map(i => `<th>${esc(FAM[i])}</th>`).join('')}<th>Tasks</th><th>Episodes</th><th>Rating</th></tr></thead><tbody>${lines}</tbody></table></div>
        </div></td></tr>`;
      };
      table.innerHTML = `<thead><tr><th class="c-cmp" title="Tick up to ${CMP_MAX} policies to compare">Cmp</th><th>Rank</th><th class="c-model">Model</th><th>Type</th><th class="c-aff">Affiliation</th>${cols.map(th).join('').replace('</th>', '</th>' + th({ k: 'rating', label: 'Rating' }).replace('</button></th>', '</button> <button type="button" class="lb-note" data-note="Elo-style score. Each task gets a difficulty and each method an ability, fit from per-task results. 1000 is the average method; 400 points more means ten times the odds of solving a given task. Details below the table." aria-label="How the rating is calculated">i</button></th>'))}</tr></thead><tbody>` +
        (show.map(row).join('') || `<tr><td class="lb-empty" colspan="${cols.length + 6}">No matching policy here.</td></tr>`) + '</tbody>';

      const nR = show.filter(x => x.rank).length, nP = show.length - nR;
      sub.textContent = `${nR} ranked${nP ? ` · ${nP} in progress` : ''} · ${both ? tr.label : tr.frameworks.find(f => f.id === fw).label} · ranked by ${sortCol.label} · success rate (%) and rating, higher is better · updated ${lb.generated}`;
      $('#lb-cap').innerHTML = (state.track === 'droid'
        ? 'DROID-setup checkpoints on a Franka arm, evaluated on the 100 MolmoSpaces Kitchen tasks and the 100 RoboEval Blocks tasks. '
        : 'LIBERO checkpoints, evaluated on the 100 LIBERO tasks. These are different checkpoints from the DROID track, so the two tracks are not comparable. ')
        + (both ? 'Overall and family scores are the mean of the two frameworks. Pick a framework for standard errors.'
          : 'Episode-weighted success rate (%) ± binomial standard error' + (lb.results === 'repaired' ? ', on the repaired task versions.' : '. Scores of the policies in the paper are those of its Table II; selecting one of them shows its rollouts.'))
        + ' Rating is an Elo-style score ± one standard error' + (both ? ', here the mean of the two frameworks' : '') + '; see “How the rating is calculated” below.'
        + ' Rows marked “in progress” are still being evaluated and are not ranked. The <span class="lb-note">i</span> marker gives evaluation notes for a policy.';
      history.replaceState(null, '', '#' + (state.policy && fw ? `${fw}/${exId(lb.rows.find(r => r.id === state.policy))}/${state.family}` : fw && tr.frameworks.length > 1 ? fw : state.track));
      renderDetail(fw);
    };

    // "How close to solved": a target. The centre is 100% (every task solved), the rim is 0%, and each
    // ranked policy is a spoke reaching inward by its success rate in the column the table is ranked
    // by. Policies are grouped around the rim by type, best first. Hovering a spoke reads it out in the
    // side panel; clicking ticks it for comparison. The table below is the accessible view.
    let lastGap = null, gapKey = '';
    const TYPE_COLOR = { VLA: '#338ced', WAM: '#e76624', Agent: '#00a888' };
    const renderGap = (cols, pool) => {
      const box = $('#lb-gap');
      const col = cols.find(c => c.k === state.sort) || cols.find(c => c.label === 'Overall') || cols[0];
      const pts = pool.map(o => ({ o, c: col.get(o.v, o.r) })).filter(p => p.c).sort((a, b) => b.c.rate - a.c.rate);
      if (!pts.length) { box.innerHTML = ''; return; }
      const bw = box.clientWidth, stack = bw < 760;
      const S = Math.round(Math.max(300, Math.min(560, stack ? bw : bw - 300))), cx = S / 2, cy = S / 2, R = S / 2 - (S < 400 ? 26 : 34);
      const rad = v => R * (1 - v / 100), dotR = S < 400 ? 4 : 5.5;
      const xy = (deg, r) => [cx + r * Math.cos(deg * Math.PI / 180), cy + r * Math.sin(deg * Math.PI / 180)];
      const types = Object.keys(TYPE_COLOR).filter(t => pts.some(p => p.o.r.type === t));
      const GAP = 16, per = (360 - GAP * types.length) / pts.length;
      let a = -90 + GAP / 2;
      const marks = [], secs = [];
      for (const t of types) {
        const mine = pts.filter(p => p.o.r.type === t), a0 = a;
        mine.forEach((p, i) => marks.push({ p, deg: a + per * (i + .5), lead: i === 0 }));
        a += per * mine.length;
        secs.push({ t, n: mine.length, a0, a1: a });
        a += GAP;
      }
      const best = pts[0], f1 = n => n.toFixed(1);
      const arc = (a0, a1, r) => { const [x0, y0] = xy(a0, r), [x1, y1] = xy(a1, r); return `M${f1(x0)} ${f1(y0)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${f1(x1)} ${f1(y1)}`; };
      const key = [state.track, state.fw, state.type, col.k, S].join('|'), anim = key !== gapKey && !reduceMotion;
      gapKey = key;
      const svg = `<svg class="tg${anim ? ' anim' : ''}" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}" role="img" aria-label="Target chart: ${esc(col.label)} success rate of ${pts.length} ranked policies, where the centre is 100 percent. The best is ${esc(best.o.r.name)} at ${f1(best.c.rate)} percent. The table below holds the same numbers.">
        <defs><radialGradient id="tg-glow"><stop offset="0" stop-color="#72e0d2" stop-opacity=".5"/><stop offset=".35" stop-color="#72e0d2" stop-opacity=".1"/><stop offset="1" stop-color="#72e0d2" stop-opacity="0"/></radialGradient></defs>
        <circle cx="${cx}" cy="${cy}" r="${rad(50)}" fill="url(#tg-glow)"/>
        ${[25, 50, 75].map(v => `<circle class="tg-ring" cx="${cx}" cy="${cy}" r="${f1(rad(v))}"/>`).join('')}
        <circle class="tg-rim" cx="${cx}" cy="${cy}" r="${R}"/>
        <circle class="tg-best" cx="${cx}" cy="${cy}" r="${f1(rad(best.c.rate))}"/>
        ${secs.map(z => { const mid = (z.a0 + z.a1) / 2, [x, y] = xy(mid, R + 15), c = Math.cos(mid * Math.PI / 180);
          return `<path class="tg-sec" d="${arc(z.a0, z.a1, R + 5)}" style="stroke:${TYPE_COLOR[z.t]}"/><text class="tg-sec-l" x="${f1(x)}" y="${f1(y + 4)}" text-anchor="${c > .3 ? 'start' : c < -.3 ? 'end' : 'middle'}">${esc(z.t)}</text>`; }).join('')}
        ${(S < 400 ? [0, 50] : [0, 25, 50, 75]).map(v => `<text class="tg-ax" x="${cx}" y="${f1(cy + rad(v) + (v ? 4 : 17))}" text-anchor="middle">${v}%</text>`).join('')}
        ${marks.map(m => { const r = m.p.o.r, v = m.p.c.rate, [x0, y0] = xy(m.deg, R), [x, y] = xy(m.deg, rad(v)), picked = state.cmp.includes(r.id);
          return `<g class="g-dot${m.p === best ? ' is-lead' : ''}${picked ? ' is-picked' : ''}" data-gid="${r.id}" tabindex="0" role="button" aria-label="${esc(r.name)}, ${esc(col.label)} ${f1(v)} percent" style="--c:${TYPE_COLOR[r.type] || '#9fb1bd'};--dx:${f1(x0 - x)}px;--dy:${f1(y0 - y)}px">
            <line class="tg-hit" x1="${f1(x0)}" y1="${f1(y0)}" x2="${f1(x)}" y2="${f1(y)}"/><line class="tg-spoke" x1="${f1(x0)}" y1="${f1(y0)}" x2="${f1(x)}" y2="${f1(y)}"/>
            <circle cx="${f1(x)}" cy="${f1(y)}" r="${dotR}"/></g>`; }).join('')}
        ${marks.filter(m => (S < 400 ? m.p === best : m.lead)).map(m => { const v = m.p.c.rate, c = Math.cos(m.deg * Math.PI / 180), sn = Math.sin(m.deg * Math.PI / 180), [dx, dy] = xy(m.deg, rad(v));
          // near the top or bottom the name sits just inside the dot and runs away from the vertical axis; at the sides it runs inward
          const polar = Math.abs(sn) > .7, x = polar ? dx + (c >= 0 ? -4 : 4) : dx - Math.sign(c) * (dotR + 8), y = polar ? dy - sn * (dotR + 15) + 4 : dy + 4;
          return `<text class="tg-name" x="${f1(x)}" y="${f1(y)}" text-anchor="${polar ? (c >= 0 ? 'start' : 'end') : c > 0 ? 'end' : 'start'}">${esc(m.p.o.r.name)}${S < 400 ? '' : ` <tspan>${f1(v)}%</tspan>`}</text>`; }).join('')}
        <circle class="tg-core" cx="${cx}" cy="${cy}" r="5"/>
        <text class="tg-goal" x="${cx}" y="${cy + 24}" text-anchor="middle">100%</text>${S < 400 ? '' : `<text class="tg-goal-s" x="${cx}" y="${cy + 39}" text-anchor="middle">every task solved</text>`}
      </svg>`;
      const read = p => { const r = p.o.r; return `<small>${p === best ? 'Closest to the centre' : `Rank ${pts.indexOf(p) + 1} of ${pts.length}`}</small>
        <b>${f1(p.c.rate)}<i>%</i></b>
        <span class="tg-who">${r.logo ? `<img class="lb-logo" src="static/img/orgs/${r.logo}.png" alt="" width="18" height="18">` : ''}${esc(r.name)}<em style="--c:${TYPE_COLOR[r.type] || '#9fb1bd'}">${esc(r.type)}</em></span>
        <div class="tg-bar"><i style="width:${Math.max(.6, p.c.rate)}%"></i></div>
        <p><b>${(100 - p.c.rate).toFixed(0)} points</b> from the centre</p>`; };
      box.classList.toggle('stack', stack);
      box.innerHTML = `${svg}<div class="tg-side">
        <div class="tg-pick"><small>Showing</small><div>${cols.map(c => `<button type="button" data-sort="${c.k}" aria-pressed="${c === col}">${esc(c.label)}</button>`).join('')}</div></div>
        <div class="tg-read" id="tg-read" aria-live="polite">${read(best)}</div>
        <div class="tg-legend">${types.map(t => `<span><i style="background:${TYPE_COLOR[t]}"></i>${esc(t)}</span>`).join('')}<span class="tg-how">hover a spoke to read it · click to compare</span></div>
      </div>`;
      box._read = id => { const p = id && pts.find(q => q.o.r.id === id); $('#tg-read').innerHTML = read(p || best); };
    };

    // Compare: up to three ticked policies, one small panel per column, all on one shared scale.
    // Every bar carries its policy name and value, so colour is never the only cue.
    const renderCompare = (cols, scored) => {
      const box = $('#lb-compare');
      const sel = state.cmp.map((id, i) => ({ x: scored.find(o => o.r.id === id), r: lb.rows.find(r => r.id === id), color: CMP_COLOR[i] })).filter(o => o.r);
      box.hidden = !sel.length;
      if (!sel.length) { box.innerHTML = ''; return; }
      const val = (o, c) => (o.x ? c.get(o.x.v, o.x.r) : null);
      const top = Math.max(...sel.flatMap(o => cols.map(c => { const v = val(o, c); return v ? v.rate : 0; })), 1);
      const chips = sel.map(o => `<span class="lb-chip"><i style="background:${o.color}"></i>${esc(o.r.name)}<button type="button" data-uncmp="${o.r.id}" aria-label="Remove ${esc(o.r.name)} from the comparison">×</button></span>`).join('');
      const panels = sel.length < 2 ? `<p class="lb-cmp-hint">Tick one or two more policies in the table to compare them.</p>`
        : `<div class="lb-cmp-grid">${cols.map(c => `<figure class="lb-cmp-panel"><figcaption>${esc(c.label)}</figcaption>${sel.map(o => {
            const v = val(o, c);
            return `<div class="lb-cmp-row" title="${esc(o.r.name)} · ${esc(c.label)}: ${v ? v.rate.toFixed(1) + '%' : 'not evaluated'}"><span>${esc(o.r.name)}</span><i><b style="width:${v ? Math.max(0.5, 100 * v.rate / top).toFixed(1) : 0}%;background:${o.color}"></b></i><em>${v ? v.rate.toFixed(1) : '—'}</em></div>`;
          }).join('')}</figure>`).join('')}</div>`;
      box.innerHTML = `<div class="lb-cmp-head"><b>Compare</b>${chips}<span class="lb-cmp-cap">success rate (%), all panels on one scale · up to ${CMP_MAX}</span><button type="button" class="lb-cmp-clear" data-uncmp="*">Clear</button></div>${panels}`;
    };

    const renderDetail = fw => {
      const d = fw && ex.domains.find(x => x.id === fw);
      const r = lb.rows.find(x => x.id === state.policy);
      const p = d && r && d.policies.find(x => x.id === exId(r));
      if (!p) { detail.innerHTML = ''; return; }
      const v = p.values[state.family];
      let tasks = ex.tasks.filter(t => !t.hidden && t.domain === d.id && (state.family === OVERALL || t.family === state.family));
      if (state.family === OVERALL) tasks = [0, 1, 2, 3, 4].map(f => tasks.find(t => t.family === f)).filter(Boolean).slice(0, 3);
      detail.innerHTML = `
        <div class="exp-head"><h3>${esc(p.label)} · ${esc(FAM[state.family])}: ${v.rate.toFixed(1)}%</h3>
        <p>Example tasks from this cell. ${esc(p.label)}'s rollouts are outlined; other policies on the same task are shown for comparison.</p></div>
        ${tasks.map(t => {
          const vids = [...t.videos].sort((a, b) => (b.policy === p.id) - (a.policy === p.id) || (b.outcome === 'Success') - (a.outcome === 'Success')).slice(0, 6);
          const sc = t.scores[p.id];
          return `<div class="exp-task">
            <div class="exp-task-h"><q>${esc(t.instruction)}</q><span>${t.id}${sc ? ` · ${esc(p.label)} ${sc.successes}/${sc.episodes}` : ''}</span></div>
            <div class="exp-clips" style="${d.id === 'blocks' ? 'grid-template-columns:repeat(auto-fill,minmax(300px,1fr))' : ''}">${vids.map(c => `
              <figure class="exp-clip ${c.policy === p.id ? 'focus' : ''}">
                <div class="shot" style="aspect-ratio:${ASPECT[d.id]}"><video data-src="${c.video}" poster="${c.poster}" muted loop playsinline preload="none"></video></div>
                <figcaption><span>${esc(c.policyLabel)}</span><span class="${c.outcome === 'Success' ? 'pill-ok' : 'pill-no'}">${esc(c.outcome)}</span></figcaption>
              </figure>`).join('')}</div>
          </div>`;
        }).join('') || '<p class="exp-head">No example rollouts for this cell.</p>'}`;
      watchVideos(detail);
    };

    const pick = (box, attr, fn) => box.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { fn(b.dataset[attr]); render(); } });
    pick(trackTabs, 'track', v => { state.track = v; state.fw = 'all'; state.type = 'all'; state.policy = state.family = null; state.cmp = []; state.open.clear(); });
    pick($('#lb-compare'), 'uncmp', v => { state.cmp = v === '*' ? [] : state.cmp.filter(id => id !== v); });
    pick(fwTabs, 'fw', v => { state.fw = v; state.policy = state.family = null; });
    pick(typeTabs, 'type', v => { state.type = v; });
    pick($('#lb-leaders'), 'sort', v => { state.sort = v; });
    $('#lb-q').addEventListener('input', e => { state.q = e.target.value; render(); });
    table.addEventListener('click', e => {
      const s = e.target.closest('button[data-sort]');
      if (s) { state.sort = s.dataset.sort; render(); return; }
      const b = e.target.closest('button[data-p]');
      if (b) {
        state.policy = b.dataset.p; state.family = +b.dataset.f;
        render();
        detail.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'nearest' });
        return;
      }
      // Anywhere else on a row (not a link, tick box or note) opens or closes its details.
      if (e.target.closest('a, input, .lb-note, .lb-more')) return;
      const row = e.target.closest('tr.lb-row'); if (!row) return;
      state.open.has(row.dataset.id) ? state.open.delete(row.dataset.id) : state.open.add(row.dataset.id);
      render();
    });
    table.addEventListener('change', e => {
      const c = e.target.closest('input[data-cmp]'); if (!c) return;
      const id = c.dataset.cmp;
      if (c.checked) { if (state.cmp.length < CMP_MAX) state.cmp.push(id); } else state.cmp = state.cmp.filter(x => x !== id);
      render();
    });
    // Note bubble for the "i" markers. One element on <body>, positioned by hand, because the
    // table scrolls sideways and would clip a tooltip drawn inside it. Opens on hover, focus or tap.
    const tip = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'lb-tip', hidden: true }));
    tip.setAttribute('role', 'tooltip');
    let tipFor = null;
    const showTip = el => {
      tipFor = el;
      tip.textContent = el.dataset.note;
      tip.hidden = false;
      const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
      const left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2));
      const above = r.top - h - 8;
      tip.style.left = left + 'px';
      tip.style.top = (above > 68 ? above : r.bottom + 8) + 'px';
    };
    const hideTip = () => { tipFor = null; tip.hidden = true; };
    const noteOf = e => e.target.closest && e.target.closest('.lb-note[data-note]');
    table.addEventListener('pointerover', e => { const n = noteOf(e); if (n) showTip(n); });
    table.addEventListener('pointerout', e => { if (noteOf(e)) hideTip(); });
    table.addEventListener('focusin', e => { const n = noteOf(e); if (n) showTip(n); });
    table.addEventListener('focusout', hideTip);
    table.addEventListener('click', e => { const n = noteOf(e); if (n) { e.stopPropagation(); tipFor === n && e.pointerType !== 'mouse' ? hideTip() : showTip(n); } });
    addEventListener('scroll', hideTip, { passive: true, capture: true });
    addEventListener('keydown', e => { if (e.key === 'Escape') hideTip(); });

    // Target chart: hover or focus reads a policy out in the side panel, click ticks it for comparison.
    const gap = $('#lb-gap');
    const lit = id => { $$('.g-dot', gap).forEach(d => d.classList.toggle('is-lit', id !== null && d.dataset.gid === id)); gap.classList.toggle('has-lit', id !== null); if (gap._read) gap._read(id); };
    const dotOf = e => e.target.closest && e.target.closest('.g-dot');
    gap.addEventListener('pointerover', e => { const d = dotOf(e); if (d) lit(d.dataset.gid); });
    gap.addEventListener('pointerout', e => { if (dotOf(e)) lit(null); });
    gap.addEventListener('focusin', e => { const d = dotOf(e); if (d) lit(d.dataset.gid); });
    gap.addEventListener('focusout', () => lit(null));
    const toggleCmp = id => { state.cmp.includes(id) ? (state.cmp = state.cmp.filter(v => v !== id)) : state.cmp.length < CMP_MAX && state.cmp.push(id); render(); };
    gap.addEventListener('click', e => { const d = dotOf(e); if (d) return toggleCmp(d.dataset.gid); const b = e.target.closest('button[data-sort]'); if (b) { state.sort = b.dataset.sort; render(); } });
    gap.addEventListener('keydown', e => { const d = dotOf(e); if (d && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggleCmp(d.dataset.gid); } });
    let gapW = 0;
    new ResizeObserver(() => { const w = gap.clientWidth; if (lastGap && Math.abs(w - gapW) > 8) { gapW = w; renderGap(...lastGap); } }).observe(gap);

    render();
    if (state.policy) $('#lb').scrollIntoView({ block: 'start' });
  }
  const ASPECT = { blocks: '32 / 9', kitchen: '640 / 368', libero: '1 / 1' };

  // ------------------------------------------------------------------ clutter ladder
  function buildLadder(byId) {
    const rungs = [['K065', 0], ['K066', 2], ['K067', 4]];
    const pol = 'molmobot';
    $('#ladder').innerHTML = rungs.map(([id, n]) => {
      const t = byId[id];
      const [s, eps] = t.rates[pol];
      const c = t.clips.success;
      return `<div class="rung">
        <figure class="shot"><video data-src="${c.src}" poster="static/img/tasks/${id}/initial.jpg" muted loop playsinline preload="none"></video><figcaption>${n} distractors</figcaption></figure>
        <div class="rung-b"><h4>“set the teacup on the tray” <span>${id}</span></h4>
          <div class="rung-v"><b>${Math.round(pct(s, eps))}%</b><span>MolmoBot, ${s} / ${eps} episodes</span></div>
          <div class="dots">${Array.from({ length: eps }, (_, i) => `<i class="${i < s ? 'on' : ''}"></i>`).join('')}</div>
        </div></div>`;
    }).join('') + '<p class="ladder-cap">In the MolmoSpaces clutter ladder, the teacup-on-tray goal is held fixed while distractors are added. Rollouts are from MolmoBot, the strongest kitchen policy.</p>';
    watchVideos($('#ladder'));
  }

  watchVideos(document);
})();
