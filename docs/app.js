/* Visa world map: renders public/data/visa-data.json on a 3D globe (globe.gl). */
{
  const DATA_URL = 'data/visa-data.json';
  const GEO_URL = 'data/countries.geojson';

  // Requirement code letter -> key used in programs.json
  const PROGRAM_KEY = { F: 'visa free', T: 'eta', A: 'visa on arrival', E: 'e-visa', R: 'visa required', N: 'no admission' };
  const NEUTRAL = '#2b3670';
  const NO_DATA = '#1c2450';
  // Comparison mode: which passport gets the easier rule.
  const CMP = { cA: '#22d3ee', cB: '#f472b6', 'c=': '#64748b' };
  const RANK = { H: 0, F: 1, T: 2, A: 3, E: 4, R: 5, N: 6 };

  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = u => /^https:\/\//.test(u || '') ? u : null;

  let data, features = [], globe;
  const state = { passport: null, compare: null, selected: null, hover: null, filter: null };
  let catByCode = {}, groupOf = {}, centroid = {};

  // ---------- helpers ----------
  const rgba = (hex, a) => {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
  };
  const rulesId = f => f.properties.rulesOf || f.properties.id;
  const reqFor = (destId, p = state.passport) => {
    if (!p) return null;
    if (destId === p) return 'H';
    return data.requirements[p]?.[destId] || null;
  };
  // 'cA' = first passport easier, 'cB' = second easier, 'c=' = same rule, null = no data / not comparing
  const compareAt = destId => {
    if (!state.passport || !state.compare) return null;
    const a = reqFor(destId), b = reqFor(destId, state.compare);
    if (!a || !b) return null;
    if (RANK[a[0]] !== RANK[b[0]]) return RANK[a[0]] < RANK[b[0]] ? 'cA' : 'cB';
    if (a[0] === 'F') {
      const da = a.length > 1 ? +a.slice(1) : Infinity, db = b.length > 1 ? +b.slice(1) : Infinity;
      if (da !== db) return da > db ? 'cA' : 'cB';
    }
    return 'c=';
  };
  const cmpLabel = c => c === 'cA' ? `Easier with ${countryName(state.passport)}` : c === 'cB' ? `Easier with ${countryName(state.compare)}` : 'Same rule for both';
  const parse = code => code ? { cat: catByCode[code[0]], days: code.length > 1 ? +code.slice(1) : null } : null;
  const countryName = id => data.countries[id]?.name || id;
  const flagOf = id => data.countries[id]?.flag || '🏳️';

  // Group whose members should light up together when `id` is selected.
  const activeGroup = id => groupOf[id] || null;
  const highlighted = () => {
    if (!state.selected) return new Set();
    const g = activeGroup(state.selected);
    return new Set(g ? [...g.members, ...(g.associated || [])] : [state.selected]);
  };

  // ---------- globe styling ----------
  let lit = new Set();
  const capColor = f => {
    const id = rulesId(f);
    const r = parse(reqFor(id));
    let base, key;
    if (state.compare && state.passport) { key = compareAt(id); base = key ? CMP[key] : NO_DATA; }
    else { key = r?.cat.code; base = !state.passport ? NEUTRAL : r ? r.cat.color : NO_DATA; }
    let alpha = 0.92;
    if (state.filter && key !== state.filter) alpha = 0.18;
    if (lit.size && !lit.has(f.properties.id)) alpha = Math.min(alpha, 0.55);
    if (lit.has(f.properties.id)) alpha = 1;
    return rgba(base, alpha);
  };
  const altitude = f => {
    if (lit.has(f.properties.id)) return 0.045;
    if (state.hover === f) return 0.02;
    return 0.007;
  };
  const strokeColor = f => lit.has(f.properties.id) ? '#ffffff' : 'rgba(5,8,22,0.85)';
  const refresh = () => {
    lit = highlighted();
    globe.polygonCapColor(capColor).polygonAltitude(altitude).polygonStrokeColor(strokeColor);
  };

  // Rough visual centre: average of the largest outer ring's points.
  const computeCentroid = f => {
    const g = f.geometry;
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    let best = null, bestArea = -1;
    for (const p of polys) {
      const ring = p[0];
      let a = 0;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);
      if (Math.abs(a) > bestArea) { bestArea = Math.abs(a); best = ring; }
    }
    const lng = best.reduce((s, c) => s + c[0], 0) / best.length;
    const lat = best.reduce((s, c) => s + c[1], 0) / best.length;
    return { lat, lng };
  };

  // ---------- panel ----------
  const fact = (label, value) => value ? `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>` : '';

  const renderPanel = () => {
    const id = state.selected;
    if (!id) { $('panel').hidden = true; return; }
    const feat = features.find(f => f.properties.id === id);
    const rid = feat ? rulesId(feat) : id;
    const known = !!data.countries[id];
    const name = known ? countryName(id) : feat?.properties.name || id;
    const group = activeGroup(id);
    const r = parse(reqFor(rid));
    const prog = r && (data.programs[rid]?.[PROGRAM_KEY[r.cat.code]] || data.programs[rid]?.['*']);

    let html = `<div class="p-head"><span class="flag">${esc(known ? flagOf(id) : '🏳️')}</span>
      <div><h2>${esc(name)}</h2>${feat?.properties.rulesOf ? `<p>Entry rules of ${esc(countryName(feat.properties.rulesOf))}</p>` : ''}</div></div>`;

    if (!state.passport) {
      html += `<p class="desc">Choose your passport at the top to see the entry rules for ${esc(name)}.</p>`;
    } else if (!r) {
      html += `<p class="desc">No visa data for this territory in the current snapshot. Check the official immigration website before travelling.</p>`;
    } else if (state.compare) {
      const side = (p, code, win) => {
        const x = parse(code);
        if (!x) return `<div class="badge" style="background:${NO_DATA};color:var(--ink)"><span class="flag">${esc(flagOf(p))}</span>${esc(countryName(p))}: no data</div>`;
        const label = x.cat.code === 'H' ? 'Own country' : x.cat.label;
        return `<div class="badge${win ? ' win' : ''}" style="background:${x.cat.color};--win:${win}"><span class="flag">${esc(flagOf(p))}</span>${esc(label)}${x.days ? `<span>${x.days} days</span>` : ''}</div>`;
      };
      const c = compareAt(rid);
      const b = reqFor(rid, state.compare);
      html += `<div class="duo">${side(state.passport, reqFor(rid), c === 'cA' ? CMP.cA : '')}${side(state.compare, b, c === 'cB' ? CMP.cB : '')}</div>
        ${c ? `<p class="verdict" style="color:${CMP[c] === CMP['c='] ? 'var(--muted)' : CMP[c]}">${esc(cmpLabel(c))}</p>` : ''}`;
      const pa = data.programs[rid]?.[PROGRAM_KEY[r.cat.code]], pb = parse(b) && data.programs[rid]?.[PROGRAM_KEY[parse(b).cat.code]];
      for (const [p, pr] of [[state.passport, pa], [state.compare, pb]]) {
        if (pr) html += `<dl class="facts"><div><dt>${esc(flagOf(p))} ${esc(countryName(p))}</dt><dd>${esc(pr.name)}${pr.stay ? `. ${esc(pr.stay)}` : ''}${pr.validity ? `. Valid ${esc(pr.validity.charAt(0).toLowerCase() + pr.validity.slice(1))}` : ''}</dd></div></dl>`;
      }
      const src = safeUrl((pa || pb || data.programs[rid]?.['*'])?.source);
      if (src) html += `<p class="links"><a href="${esc(src)}" target="_blank" rel="noopener">Official information ↗</a></p>`;
    } else if (r.cat.code === 'H') {
      html += `<div class="badge" style="background:${r.cat.color}">This is your passport's country</div>`;
    } else {
      const stay = r.days ? `${r.days} days` : '';
      html += `<div class="badge" style="background:${r.cat.color}">${esc(r.cat.label)}${stay ? `<span>${esc(stay)}</span>` : ''}</div>
        <p class="desc">${esc(r.cat.description)}</p>
        <dl class="facts">
          ${fact('Passport', `${countryName(state.passport)}`)}
          ${fact('Programme', prog?.name)}
          ${fact('Max stay', r.days ? `Up to ${r.days} days${group ? ' (see area rule below)' : ''}` : prog?.stay)}
          ${fact('Validity', prog?.validity)}
          ${fact('Good to know', prog?.notes)}
        </dl>`;
      const src = safeUrl(prog?.source);
      if (src) html += `<p class="links"><a href="${esc(src)}" target="_blank" rel="noopener">Official information ↗</a></p>`;
    }

    if (group) {
      const members = [...group.members, ...(group.associated || [])]
        .sort((a, b) => countryName(a).localeCompare(countryName(b)));
      html += `<section class="group"><h3>${esc(group.name)}</h3><p>${esc(group.rule)}</p>
        ${group.notes?.length ? `<ul>${group.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
        <div class="chips">${members.map(m => `<button type="button" data-id="${esc(m)}"><span class="flag">${esc(flagOf(m))}</span>${esc(countryName(m))}</button>`).join('')}</div>
      </section>`;
    }
    html += `<p class="note">Based on Passport Index data from ${esc(fmtDate(data.meta.source.updated))}. Rules change, so always confirm with the destination's official sources before you travel.</p>`;

    $('panelBody').innerHTML = html;
    $('panel').hidden = false;
  };

  const fmtDate = iso => new Date(iso + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });

  // ---------- selection ----------
  const select = (id, fly = false) => {
    state.selected = id;
    globe.controls().autoRotate = false;
    refresh();
    renderPanel();
    if (fly && centroid[id]) {
      // Aim a little off-centre so the country isn't hidden behind the panel.
      const { lat, lng } = centroid[id];
      const narrow = innerWidth <= 720;
      globe.pointOfView({ lat: narrow ? lat - 18 : lat, lng: narrow ? lng : lng + 14, altitude: narrow ? 2.2 : 1.7 }, 1000);
    }
  };

  const setPassport = id => {
    state.passport = id;
    state.filter = null;
    const c = data.countries[id];
    $('passportInput').value = c ? c.name : '';
    $('passportFlag').textContent = c ? c.flag : '🌐';
    try { localStorage.setItem('visa-map:passport', id || ''); } catch { /* storage may be blocked */ }
    if (state.compare === id) { setCompare(null); return; }
    syncHash();
    renderLegend();
    renderSummary();
    refresh();
    renderPanel();
    if (id && centroid[id] && !state.selected) globe.pointOfView({ ...centroid[id], altitude: 2.2 }, 1200);
  };

  const setCompare = id => {
    state.compare = id;
    state.filter = null;
    const c = data.countries[id];
    $('compareInput').value = c ? c.name : '';
    $('compareFlag').textContent = c ? c.flag : '＋';
    $('compareClear').hidden = !id;
    syncHash();
    renderLegend();
    renderSummary();
    refresh();
    renderPanel();
  };
  const syncHash = () => {
    const h = [state.passport, state.compare].filter(Boolean).join('-').toLowerCase();
    if (h && location.hash.slice(1) !== h) history.replaceState(null, '', '#' + h);
  };
  const applyHash = () => {
    const [a, b] = location.hash.slice(1).toUpperCase().split('-');
    if (!data.countries[a]) return false;
    if (a !== state.passport) setPassport(a);
    const cb = data.countries[b] && b !== a ? b : null;
    if (cb !== state.compare) setCompare(cb);
    return true;
  };

  // ---------- legend + summary ----------
  const counts = () => {
    const out = {};
    if (!state.passport) return out;
    for (const [dest, code] of Object.entries(data.requirements[state.passport] || {})) {
      if (dest !== state.passport) out[code[0]] = (out[code[0]] || 0) + 1;
    }
    return out;
  };

  const easyCount = p => Object.entries(data.requirements[p] || {}).filter(([d, c]) => d !== p && 'FTA'.includes(c[0])).length;

  const renderLegend = () => {
    if (state.passport && state.compare) {
      const n = {};
      for (const id of Object.keys(data.countries)) { const c = compareAt(id); if (c && id !== state.passport && id !== state.compare) n[c] = (n[c] || 0) + 1; }
      const items = [['cA', state.passport], ['cB', state.compare], ['c=', null]];
      $('legend').innerHTML = items.map(([k, p]) => `<li><button type="button" data-code="${k}" aria-pressed="${state.filter === k}">
        <span class="dot" style="background:${CMP[k]}"></span>${p ? `<span class="flag" style="font-size:16px;width:auto">${esc(flagOf(p))}</span>` : ''}${esc(cmpLabel(k))} <b>${n[k] || 0}</b></button></li>`).join('');
      $('legend').parentElement.classList.toggle('filtering', !!state.filter);
      return;
    }
    const n = counts();
    const cats = data.categories.filter(c => c.code !== 'H' && (c.code !== 'N' || n.N));
    $('legend').innerHTML = cats.map(c => `<li><button type="button" data-code="${c.code}" aria-pressed="${state.filter === c.code}" title="${esc(c.description)}">
      <span class="dot" style="background:${c.color}"></span>${esc(c.label)}${state.passport ? ` <b>${n[c.code] || 0}</b>` : ''}</button></li>`).join('');
    $('legend').parentElement.classList.toggle('filtering', !!state.filter);
  };

  const renderSummary = () => {
    if (!state.passport) { $('summary').textContent = 'Choose the country that issued your passport.'; return; }
    if (state.compare) {
      $('summary').textContent = `Destinations without a visa in advance: ${countryName(state.passport)} ${easyCount(state.passport)}, ${countryName(state.compare)} ${easyCount(state.compare)}.`;
      return;
    }
    $('summary').textContent = `With a ${countryName(state.passport)} passport you can enter ${easyCount(state.passport)} destinations without applying for a visa in advance.`;
  };

  // ---------- combobox ----------
  const combo = (inputId, listId, onPick, extra = () => '') => {
    const input = $(inputId), list = $(listId);
    let items = [], active = -1;
    const all = () => Object.entries(data.countries).map(([id, c]) => ({ id, ...c })).sort((a, b) => a.name.localeCompare(b.name));
    const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const open = (q = '') => {
      const nq = norm(q.trim());
      const src = all();
      items = !nq ? src : [
        ...src.filter(c => norm(c.name).startsWith(nq) || c.id.toLowerCase() === nq),
        ...src.filter(c => !norm(c.name).startsWith(nq) && c.id.toLowerCase() !== nq && norm(c.name).includes(nq)),
      ];
      active = items.length ? 0 : -1;
      list.innerHTML = items.length
        ? items.map((c, i) => `<li role="option" id="${listId}-${c.id}" data-id="${c.id}" aria-selected="${i === active}"><span class="flag">${esc(c.flag)}</span>${esc(c.name)}${extra(c.id)}</li>`).join('')
        : '<li class="empty">No match</li>';
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      highlight();
    };
    const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); };
    const highlight = () => {
      [...list.children].forEach((li, i) => li.setAttribute('aria-selected', i === active));
      const el = list.children[active];
      if (el && items[active]) { input.setAttribute('aria-activedescendant', el.id); el.scrollIntoView({ block: 'nearest' }); }
    };
    const pick = i => { if (items[i]) { close(); onPick(items[i].id); input.blur(); } };

    input.addEventListener('focus', () => { input.select(); open(''); });
    input.addEventListener('input', () => open(input.value));
    input.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') { e.preventDefault(); if (list.hidden) open(input.value); else { active = Math.min(active + 1, items.length - 1); highlight(); } }
      else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(active - 1, 0); highlight(); }
      else if (e.key === 'Enter') { e.preventDefault(); pick(active); }
      else if (e.key === 'Escape') { close(); input.blur(); }
    });
    input.addEventListener('blur', () => setTimeout(() => {
      close();
      if (inputId === 'passportInput') input.value = state.passport ? countryName(state.passport) : '';
      else if (inputId === 'compareInput') input.value = state.compare ? countryName(state.compare) : '';
      else input.value = '';
    }, 150));
    list.addEventListener('mousedown', e => {
      const li = e.target.closest('li[data-id]');
      if (li) { e.preventDefault(); pick(items.findIndex(c => c.id === li.dataset.id)); }
    });
    input.parentElement.querySelector('.chev')?.addEventListener('mousedown', e => { e.preventDefault(); input.focus(); });
  };

  // ---------- tooltip ----------
  const tip = $('tooltip');
  let mouse = { x: 0, y: 0 };
  addEventListener('pointermove', e => {
    mouse = { x: e.clientX, y: e.clientY };
    tip.style.left = mouse.x + 'px';
    tip.style.top = mouse.y + 'px';
  });
  const showTip = f => {
    if (!f || matchMedia('(hover: none)').matches) { tip.hidden = true; return; }
    const id = f.properties.id;
    const r = parse(reqFor(rulesId(f)));
    const known = !!data.countries[id];
    tip.innerHTML = `<b>${known ? `<span class="flag" style="font-size:15px;width:auto">${esc(flagOf(id))}</span> ` : ''}${esc(known ? countryName(id) : f.properties.name)}</b>` +
      (state.compare ? [state.passport, state.compare].map(p => {
        const x = parse(reqFor(rulesId(f), p));
        return x ? `<br><span class="dot" style="background:${x.cat.color}"></span>${esc(flagOf(p))} ${esc(x.cat.code === 'H' ? 'Own country' : x.cat.label)}${x.days ? ` · ${x.days} days` : ''}` : '';
      }).join('')
      : r ? `<br><span class="dot" style="background:${r.cat.color}"></span>${esc(r.cat.code === 'H' ? 'Your country' : r.cat.label)}${r.days ? ` · ${r.days} days` : ''}` : '');
    tip.hidden = false;
  };

  // ---------- boot ----------
  const start = async () => {
    const [d, g] = await Promise.all([fetch(DATA_URL).then(r => r.json()), fetch(GEO_URL).then(r => r.json())]);
    data = d;
    features = g.features;
    data.categories.forEach(c => { catByCode[c.code] = c; });
    data.groups.filter(gr => gr.status === 'active').forEach(gr => [...gr.members, ...(gr.associated || [])].forEach(m => { groupOf[m] = gr; }));
    features.forEach(f => { centroid[f.properties.id] = computeCentroid(f); });

    const el = $('globe');
    globe = Globe({ animateIn: true })(el)
      .width(innerWidth).height(innerHeight)
      .backgroundColor('rgba(0,0,0,0)')
      .showAtmosphere(true).atmosphereColor('#6d8cff').atmosphereAltitude(0.2)
      .polygonsData(features)
      .polygonSideColor(() => 'rgba(10,16,40,0.6)')
      .polygonCapCurvatureResolution(3)
      .polygonsTransitionDuration(250)
      .onPolygonHover(f => { state.hover = f; el.style.cursor = f ? 'pointer' : ''; showTip(f); globe.polygonAltitude(altitude); })
      .onPolygonClick(f => select(f.properties.id))
      .onGlobeClick(() => { state.selected = null; refresh(); renderPanel(); });
    globe.globeMaterial().color.set('#0d1b4a');
    globe.globeMaterial().emissive?.set('#060c26');
    globe.controls().autoRotate = true;
    globe.controls().autoRotateSpeed = 0.35;
    globe.controls().minDistance = 130;
    globe.controls().maxDistance = 900;
    el.addEventListener('pointerdown', () => { globe.controls().autoRotate = false; });
    globe.pointOfView({ lat: 20, lng: 10, altitude: innerWidth < 720 ? 3.4 : 2.4 });
    addEventListener('resize', () => globe.width(innerWidth).height(innerHeight));

    combo('passportInput', 'passportList', setPassport);
    combo('compareInput', 'compareList', id => {
      if (!state.passport) { setPassport(id); $('compareInput').value = ''; return; }
      setCompare(id === state.passport ? null : id);
    });
    $('compareClear').addEventListener('click', () => setCompare(null));
    combo('findInput', 'findList', id => select(id, true), id => {
      const r = parse(reqFor(id));
      return r ? `<small><span class="dot" style="background:${r.cat.color}"></span></small>` : '';
    });

    $('legend').addEventListener('click', e => {
      const b = e.target.closest('button[data-code]');
      if (!b || !state.passport) return;
      state.filter = state.filter === b.dataset.code ? null : b.dataset.code;
      renderLegend();
      refresh();
    });
    $('panelBody').addEventListener('click', e => {
      const b = e.target.closest('button[data-id]');
      if (b) select(b.dataset.id, true);
    });
    $('panelClose').addEventListener('click', () => { state.selected = null; refresh(); renderPanel(); });
    addEventListener('keydown', e => { if (e.key === 'Escape' && state.selected) { state.selected = null; refresh(); renderPanel(); } });

    const s = data.meta.source;
    $('source').innerHTML = `Visa data: <a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a>, ${esc(fmtDate(s.updated))}. Not legal advice.`;
    $('loading').remove();

    if (!applyHash()) {
      let initial = '';
      try { initial = localStorage.getItem('visa-map:passport') || ''; } catch { /* storage may be blocked */ }
      if (data.countries[initial]) setPassport(initial); else { renderLegend(); refresh(); }
    }
    addEventListener('hashchange', applyHash);
  };

  start().catch(err => {
    console.error(err);
    $('loading').textContent = 'Could not load the map data. Please reload the page.';
  });
}
