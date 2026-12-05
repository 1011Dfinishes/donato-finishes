// Donato Plumbing - Plumbing Finishes app
'use strict';

const ADDRESS = '1011 1 AVE';
const APP_URL = 'https://1011dfinishes.github.io/donato-finishes/';
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FLOORS = [11, 12, 13];                                              // floors everyone can open
const UPPER = [14, 15, 16, 17, 18, 19, 20, 21];                           // editors can open these; everyone sees one once it has a photo
const unitsOf = f => f >= 14 ? UNITS_B : UNITS;                            // floors 14-21 have their own 15 units
const unitNums = f => Object.keys(unitsOf(f)).map(Number).sort((a, b) => a - b);
const hasPhotos = f => Object.values(S.photos).some(p => p.floor === f);
const isAvailable = f => FLOORS.includes(f) || (UPPER.includes(f) && hasPhotos(f));
const canOpen = f => isAvailable(f) || (UPPER.includes(f) && S.editor);
const ALL_FLOORS = Array.from({ length: 21 }, (_, i) => i + 1);          // every floor in the building

const sb = new Supa(SB_URL, SB_KEY);

// A photo that fails to load (weak signal, or the phone just woke the app up) tries again by itself,
// instead of leaving an empty box.
// A tile shows the small preview (data-t) and falls back to the full photo (data-full) at once, since a few
// older photos have no preview; after that it keeps trying, mostly the preview, with growing gaps.
const isPhoto = im => im instanceof HTMLImageElement && im.src.includes('/storage/v1/object/');
const RETRY_GAPS = [0, 1000, 2000, 4000, 8000, 15000, 25000, 40000];
function retryImg(im, now) {
  const n = +(im.dataset.retry || 0);
  if (n >= RETRY_GAPS.length) return;
  im.dataset.retry = n + 1;
  const { t, full } = im.dataset, tile = !!(t && full);
  const next = tile ? (n % 3 ? t : full) : im.src.split('?')[0];   // mostly the small preview: it is 7× lighter
  const gap = now ? 0 : tile ? RETRY_GAPS[n] : (RETRY_GAPS[n + 1] || 40000);
  setTimeout(() => {
    if (!im.isConnected || (im.complete && im.naturalWidth)) return;
    im.src = n ? next + '?r=' + n : next;
  }, gap);
}
document.addEventListener('error', e => { if (isPhoto(e.target)) retryImg(e.target); }, true);
// after the app wakes up or the signal comes back: try every empty photo again straight away
function reloadBroken() {
  document.querySelectorAll('img').forEach(im => { if (isPhoto(im) && im.complete && !im.naturalWidth) { im.dataset.retry = 1; retryImg(im, true); } });
}

// the back button row sticks just under the header, so it can be reached without scrolling up
(() => {
  const hdr = document.querySelector('header');
  const setH = () => document.documentElement.style.setProperty('--hh', hdr.offsetHeight + 'px');
  if (window.ResizeObserver) new ResizeObserver(setH).observe(hdr);
  window.addEventListener('resize', setH); setH();
  window.addEventListener('scroll', () => document.body.classList.toggle('scrolled', window.scrollY > 6), { passive: true });
})();
const S = { photos: {}, sigs: {}, photoIds: {}, sigIds: {}, fp: '', project: { project_location: '' }, editor: false, loaded: false, live: false, pending: {}, unitTab: 'all' };
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pkey = (f, u, k) => f + '|' + u + '|' + k;
const thumbOf = path => path.replace(/\.jpg$/, '_t.jpg');
const BACK = '<svg width="8" height="13" viewBox="0 0 8 13" aria-hidden="true"><path d="M6.4 1.4 1.4 6.5l5 5.1" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const medOf = path => path.replace(/\.jpg$/, '_m.jpg');
const sizesOf = path => [path, thumbOf(path), medOf(path)];
const slug = s => s.toLowerCase().replace(/#/g, '-').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const two = n => String(n).padStart(2, '0');

function fmtStamp(d) {
  const h = d.getHours();
  return MON[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear() + '  ' + (h % 12 || 12) + ':' + two(d.getMinutes()) + ':' + two(d.getSeconds()) + ' ' + (h >= 12 ? 'PM' : 'AM');
}
function fmtDay(d) { return MON[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear(); }
function fmtISODay(s) { if (!s) return ''; const [y, m, d] = s.split('-').map(Number); return MON[m - 1] + ' ' + d + ', ' + y; }
function todayISO() { const d = new Date(); return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()); }
function localInput(d) { return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + 'T' + two(d.getHours()) + ':' + two(d.getMinutes()); }

function itemsFor(f, u) {
  const seen = {};
  return unitsOf(f)[u].map(caption => {
    seen[caption] = (seen[caption] || 0) + 1;
    return { caption, key: seen[caption] > 1 ? caption + '#' + seen[caption] : caption };
  });
}

function unitStats(f, u) {
  const items = itemsFor(f, u);
  const done = items.filter(it => S.photos[pkey(f, u, it.key)]).length;
  const signed = !!(S.sigs[pkey(f, u, 'donato')] && S.sigs[pkey(f, u, 'ccm')]);
  return { total: items.length, done, signed };
}

function floorStats(f) {
  let total = 0, done = 0, signed = 0;
  unitNums(f).forEach(u => { const s = unitStats(f, u); total += s.total; done += s.done; signed += s.signed ? 1 : 0; });
  return { total, done, signed };
}

function statusPill(done, signed, all) {
  if (signed && all) return '<span class="pill ok">Signed</span>';
  return done ? '<span class="pill prog">In progress</span>' : '<span class="pill todo">Not started</span>';
}

// ---------------------------------------------------------------- toasts & sheets
let toastTimer;
function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), ms);
}

// iOS 26 can put fixed things in the wrong place after the keyboard has been open (for example after signing in),
// so a sheet or the busy card was opening above the screen. Place them where the user is looking instead.
function placeOverlay(el) {
  const vv = window.visualViewport;
  if (!vv) return;
  Object.assign(el.style, { position: 'absolute', right: 'auto', bottom: 'auto', left: vv.pageLeft + 'px', top: vv.pageTop + 'px', width: vv.width + 'px', height: vv.height + 'px' });
  const sh = el.querySelector('.sheet');
  if (sh) sh.style.maxHeight = Math.round(vv.height * 0.92) + 'px';
}
if (window.visualViewport) {
  const replace = () => ['#sheetWrap.on', '#busy.on'].forEach(s => { const el = $(s); if (el) placeOverlay(el); });
  visualViewport.addEventListener('resize', replace);
  visualViewport.addEventListener('scroll', replace);
  // when the keyboard closes, nudge the page so iOS puts the header and back button back where they belong
  let vvh = visualViewport.height;
  visualViewport.addEventListener('resize', () => {
    const h = visualViewport.height, closed = h > vvh + 100; vvh = h;
    if (closed && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '')) {
      setTimeout(() => { const y = window.scrollY; window.scrollTo(0, y + 1); window.scrollTo(0, y); }, 60);
    }
  });
}

function openSheet(html, onMount) {
  const wrap = $('#sheetWrap');
  wrap.innerHTML = '<div class="dim"></div><div class="sheet">' + html + '</div>';
  wrap.classList.add('on');
  placeOverlay(wrap);
  document.documentElement.classList.add('lock');                       // the page behind stays still while the sheet is open
  $('.dim', wrap).addEventListener('touchmove', e => e.preventDefault(), { passive: false });
  const close = () => { wrap.classList.remove('on'); wrap.innerHTML = ''; document.documentElement.classList.remove('lock'); };
  $('.dim', wrap).onclick = close;
  if (onMount) onMount($('.sheet', wrap), close);
  return close;
}

document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || $('#zoom') || $('#busy.on')) return;
  const dim = $('#sheetWrap.on .dim');
  if (dim) dim.click();
});

function choose(title, options) {          // options: [{label, value, style}]
  return new Promise(res => {
    const close = openSheet('<div class="sh-title">' + esc(title) + '</div>' +
      options.map((o, i) => '<button class="sh-btn ' + (o.style || '') + '" data-i="' + i + '">' + esc(o.label) + (o.sub ? '<span class="sh-sub">' + esc(o.sub) + '</span>' : '') + '</button>').join('') +
      '<button class="sh-btn cancel" data-i="-1">Cancel</button>', (el, done) => {
      el.querySelectorAll('button').forEach(b => b.onclick = () => { done(); const i = +b.dataset.i; res(i < 0 ? null : options[i].value); });
    });
    $('#sheetWrap .dim').onclick = () => { close(); res(null); };
  });
}

function busy(msg) {
  const b = $('#busy');
  if (msg === false) { b.classList.remove('on'); return; }
  b.querySelector('.bmsg').textContent = msg;
  b.classList.add('on');
  placeOverlay(b);
}

// ---------------------------------------------------------------- data
// the server sends at most 1,000 rows at a time, so keep asking until everything is here
async function selectAll(table, query, order) {
  const out = [];
  for (let off = 0; ;) {
    const rows = await sb.select(table, query + '&order=' + order + '&limit=1000&offset=' + off);
    if (!rows || !rows.length) return out;
    out.push(...rows); off += rows.length;
  }
}

async function loadAll() {
  try {
    const [photos, sigs, proj, ver] = await Promise.all([
      selectAll('photos', 'select=id,floor,unit,item_key,caption,path,taken_at,created_at', 'floor,unit,item_key'),
      selectAll('signatures', 'select=id,floor,unit,role,print_name,signed_on,path,created_at', 'floor,unit,role'),
      sb.select('project', 'select=project_location&id=eq.1'),
      sb.rpc('data_version').catch(() => null)                 // fingerprint of what we just got, for the weak-signal check
    ]);
    S.ver = ver;
    S.photos = {}; S.photoIds = {}; photos.forEach(putPhoto);
    S.sigs = {}; S.sigIds = {}; sigs.forEach(putSig);
    if (proj && proj[0]) S.project = proj[0];
    // nothing new since last time: leave the screen alone (redrawing it costs battery)
    const fp = photos.map(p => p.id + p.path).join() + '|' + sigs.map(x => x.id + x.path + x.print_name).join() + '|' + S.project.project_location;
    const same = S.loaded && fp === S.fp;
    S.fp = fp; S.loaded = true;
    if (!same) render();
  } catch (e) {
    if (!S.loaded) $('#view').innerHTML = '<div class="empty">Can’t reach the server right now.<br>Check your signal and pull down to refresh.</div>';
  }
}

let reloadTimer;
function scheduleReload() { clearTimeout(reloadTimer); reloadTimer = setTimeout(loadAll, 400); }

function putPhoto(p) { const k = pkey(p.floor, p.unit, p.item_key); S.photos[k] = p; if (p.id) S.photoIds[p.id] = k; }
function putSig(x) { const k = pkey(x.floor, x.unit, x.role); S.sigs[k] = x; if (x.id) S.sigIds[x.id] = k; }

// Someone else added, replaced or deleted a photo or signature. The message carries the row itself, so update just
// that box and redraw only if it's on screen. (It used to download all 1,300+ photo rows and redraw every time.)
let redrawTimer;
function redrawIf(f, u) {
  const r = route();
  if (r.view !== 'home' && f != null && !(r.floor === f && (r.view === 'floor' || r.unit === u))) return;
  clearTimeout(redrawTimer); redrawTimer = setTimeout(render, 250);
}
function applyChange(table, d) {
  if (!S.loaded) return;
  const type = d.type || d.eventType, rec = d.record || {}, old = d.old_record || {};
  if (table === 'project') { if (rec.project_location != null) S.project = { project_location: rec.project_location }; return redrawIf(null, null); }
  const photos = table === 'photos', map = photos ? S.photos : S.sigs, ids = photos ? S.photoIds : S.sigIds;
  if (type === 'DELETE') {
    const k = ids[old.id];
    if (!k) return scheduleReload();                       // can't tell which box it was: fetch the list once
    if (map[k] && map[k].id === old.id) delete map[k];
    delete ids[old.id];
    const [f, u] = k.split('|');
    return redrawIf(+f, +u);
  }
  if (rec.id == null || rec.floor == null) return scheduleReload();
  const prev = ids[rec.id];
  if (prev && map[prev] && map[prev].id === rec.id && prev !== pkey(rec.floor, rec.unit, photos ? rec.item_key : rec.role)) delete map[prev];
  (photos ? putPhoto : putSig)(rec);
  redrawIf(rec.floor, rec.unit);
}

async function checkEditor() {
  if (!sb.session) { S.editor = false; return; }
  try { S.editor = (await sb.rpc('is_editor')) === true; } catch (e) { if (e.status === 401) { await sb.refresh(); } }
}

// ---------------------------------------------------------------- routing
function route() {
  const m = location.hash.match(/^#\/f\/(\d+)(?:\/u\/(\d+)(\/sign)?)?/);
  if (m && canOpen(+m[1])) {
    if (m[2] && unitsOf(+m[1])[m[2]]) return { view: m[3] ? 'sign' : 'unit', floor: +m[1], unit: +m[2] };
    return { view: 'floor', floor: +m[1] };
  }
  return { view: 'home' };
}
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });

function render() {
  const r = route();
  if (r.view === 'home') {
    const av = ALL_FLOORS.filter(isAvailable);
    const signed = av.filter(f => floorStats(f).signed === unitNums(f).length).length;     // a floor is signed when all its units are
    $('#tbRight').innerHTML = '<span class="tb-sub">' + signed + ' of ' + av.length + ' floors signed</span>';
  } else $('#tbRight').textContent = r.view === 'floor' ? 'FLOOR ' + r.floor : 'UNIT ' + r.unit;
  if (!S.loaded) return;
  if (r.view === 'home') renderHome();
  else if (r.view === 'floor') renderFloor(r.floor);
  else if (r.view === 'unit') renderUnit(r.floor, r.unit);
  else renderSign(r.floor, r.unit);
}

function modeBar() {
  const live = '<span class="live ' + (S.live ? 'up' : '') + '"><i></i>' + (S.live ? 'Live' : 'Connecting') + '</span>';
  if (S.editor) return '<div class="mbar"><span class="pill pe">✓ Editor</span>' + live + '<button class="link" id="signOut">Sign out</button></div>';
  return '<div class="mbar"><span class="pill pv">View only</span>' + live + '</div>';     // guests: no sign-in link here
}

function bindModeBar() {
  const b = $('#signOut');
  if (b) b.onclick = async () => { await sb.signOut(); S.editor = false; live.restart(); await exitToStart(); };
}

// ---------------------------------------------------------------- home
function renderHome() {
  const pr = S.project;
  let h = modeBar();
  h += '<div class="flds"><div class="fld"><b>Project / Location:</b>' +
    (S.editor ? '<input class="fin" data-k="project_location" value="' + esc(pr.project_location) + '" autocomplete="off">' : '<span class="fv">' + esc(pr.project_location) + '</span>') + '</div></div>';
  h += '<div class="sh"><i class="dot on"></i>AVAILABLE</div>';
  h += '<div class="ul">' + ALL_FLOORS.filter(isAvailable).map(f => {
    const st = floorStats(f), n = unitNums(f).length;
    return '<a class="uc fc" href="#/f/' + f + '"><div class="urw"><span>Floor ' + f + '</span>' + statusPill(st.done, st.signed === n, true) + '</div>' +
      '<div class="bar"><i style="width:' + (100 * st.done / st.total).toFixed(1) + '%"></i></div>' +
      '<div class="mt">' + st.done + ' of ' + st.total + ' photos · ' + st.signed + ' of ' + n + ' units signed</div></a>';
  }).join('') + '</div>';
  h += '<div class="sh"><i class="dot off"></i>NOT AVAILABLE</div>';
  h += '<div class="ul">' + ALL_FLOORS.filter(f => !isAvailable(f)).map(f => canOpen(f)
    ? '<a class="uc na ed" href="#/f/' + f + '"><span>Floor ' + f + '</span><span class="nat">Editors only · add photos ›</span></a>'     // editors: open it and add the first photo
    : '<div class="uc na" aria-disabled="true"><span>Floor ' + f + '</span><span class="nat">Not available</span></div>').join('') + '</div>';
  $('#view').innerHTML = h;
  bindModeBar();
  document.querySelectorAll('div.uc.na').forEach(el => el.onclick = () => {      // grey floors don't open, they just give a small shake
    el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
  });
  document.querySelectorAll('.fin').forEach(inp => {
    inp.onchange = async () => {
      const patch = {}; patch[inp.dataset.k] = inp.value.trim(); patch.updated_at = new Date().toISOString();
      try { await sb.update('project', 'id=eq.1', patch); S.project[inp.dataset.k] = inp.value.trim(); toast('Saved'); }
      catch (e) { toast('Couldn’t save: ' + e.message); }
    };
  });
}

function renderFloor(f) {
  const fs = floorStats(f);
  let h = '<div class="srow"><a class="bk" href="#/">' + BACK + 'All floors</a><span>' + fs.signed + ' of ' + unitNums(f).length + ' units signed</span></div>';
  if (!isAvailable(f)) h += '<div class="edn">Only editors can see this floor. It shows for everyone once it has a photo.</div>';
  h += '<div class="ul">' + unitNums(f).map(u => {
    const st = unitStats(f, u);
    return '<a class="uc" href="#/f/' + f + '/u/' + u + '"><div class="urw"><span>Unit ' + u + '</span>' + statusPill(st.done, st.signed, true) + '</div>' +
      '<div class="bar"><i style="width:' + (100 * st.done / st.total).toFixed(1) + '%"></i></div>' +
      '<div class="mt">' + st.done + ' of ' + st.total + ' photos</div></a>';
  }).join('') + '</div>';
  h += '<div class="actions"><button class="btn alt" id="expF">Export Floor ' + f + ' PDF</button></div>';
  $('#view').innerHTML = h;
  $('#expF').onclick = () => exportFloor(f);
}

// ---------------------------------------------------------------- unit grid
const CAM_SVG = '<svg width="34" height="27" viewBox="0 0 38 30"><path d="M4 7h7l3-4h10l3 4h7a3 3 0 0 1 3 3v15a3 3 0 0 1-3 3H4a3 3 0 0 1-3-3V10a3 3 0 0 1 3-3z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="19" cy="17" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
const CHK = '<svg width="12" height="12" viewBox="0 0 12 12"><path d="M2.2 6.3l2.4 2.4 5.2-5.4" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function renderUnit(f, u) {
  const items = itemsFor(f, u), st = unitStats(f, u);
  // tabs: All / Missing / Done (a box waiting to upload counts as done)
  const has = it => { const k = pkey(f, u, it.key); return !!(S.photos[k] || S.pending[k]); };
  const nDone = items.filter(has).length, nMiss = items.length - nDone, tab = S.unitTab;
  const show = it => tab === 'all' || (tab === 'miss' ? !has(it) : has(it));
  const tabBtn = (t, label, n) => '<button class="utab' + (tab === t ? ' on' : '') + '" data-t="' + t + '">' + label + ' ' + n + '</button>';
  let h = '<div class="stick"><div class="srow"><a class="bk" href="#/f/' + f + '">' + BACK + 'Floor ' + f + '</a><span class="' + (st.done === st.total ? 'okc' : '') + '">' + st.done + ' of ' + st.total + ' photos' + (st.done === st.total ? ' ✓' : '') + '</span></div>' +
    '<div class="utabs">' + tabBtn('all', 'All', items.length) + tabBtn('miss', 'Missing', nMiss) + tabBtn('done', 'Done', nDone) + '</div></div>';
  if (!items.some(show)) h += '<div class="tabempty">' + (tab === 'miss' ? 'Nothing missing. Every box has a photo ✓' : 'No photos yet.') + '</div>';
  h += '<div class="grid">' + items.map((it, i) => {
    if (!show(it)) return '';
    const k = pkey(f, u, it.key), row = S.photos[k], pend = S.pending[k];
    let inner;
    if (pend) inner = '<img src="' + pend.url + '" alt=""><span class="badge wait">' + (pend.state === 'queued' ? 'Waiting for signal' : 'Uploading…') + '</span>';
    else if (row) { const t = sb.publicUrl(thumbOf(row.path)); inner = '<img src="' + t + '" data-t="' + t + '" data-full="' + sb.publicUrl(row.path) + '" alt="" loading="lazy"><span class="chk">' + CHK + '</span>'; }
    else inner = S.editor ? '<span class="em">' + CAM_SVG + '<span>Tap to add photo</span></span>' : '<span class="em vw">No photo yet</span>';
    return '<div class="tl" data-i="' + i + '"><div class="ph">' + inner + '</div><div class="tc">' + esc(it.caption) + '</div></div>';
  }).join('') + '</div>';
  h += '<div class="actions">' + (S.editor ? '<button class="btn" id="goSign">Sign off Unit ' + u + '</button>' : '<button class="btn alt" id="goSign">Signatures</button>') +
    '<button class="btn alt" id="exp">Export Unit ' + u + ' PDF</button></div>';
  $('#view').innerHTML = h;
  document.querySelectorAll('.tl').forEach(el => el.onclick = () => tileTap(f, u, items[+el.dataset.i]));
  document.querySelectorAll('.utab').forEach(b => b.onclick = () => {
    if (S.unitTab === b.dataset.t) return;
    S.unitTab = b.dataset.t;
    renderUnit(f, u);
    window.scrollTo(0, 0);                             // start the new list from the top
  });
  $('#goSign').onclick = async () => {
    const left = st.total - st.done;
    if (S.editor && left > 0) {
      const ok = await choose(left + (left === 1 ? ' box is' : ' boxes are') + ' still empty. Sign anyway?', [{ label: 'Go to signatures', value: true }]);
      if (!ok) return;
    }
    location.hash = '#/f/' + f + '/u/' + u + '/sign';
  };
  $('#exp').onclick = () => exportUnit(f, u);
}

async function tileTap(f, u, it) {
  const k = pkey(f, u, it.key), row = S.photos[k];
  if (S.pending[k]) { toast(S.pending[k].state === 'queued' ? 'Saved on this phone. It uploads when you have signal.' : 'Uploading…'); return; }
  if (row) { viewPhoto(f, u, it, row); return; }
  if (!S.editor) return;
  addPhoto(f, u, it);
}

async function addPhoto(f, u, it) {
  const how = await choose(it.caption, [{ label: 'Take Photo', value: 'cam' }, { label: 'Choose from Photos', value: 'lib' }]);
  if (!how) return;
  const inp = $(how === 'cam' ? '#camIn' : '#libIn');
  inp.value = '';
  inp.onchange = () => { const file = inp.files && inp.files[0]; if (file) handleFile(f, u, it, file, how); };
  inp.click();
}

// ---------------------------------------------------------------- photo zoom
// Full screen: pinch to zoom, drag to look around, double-tap to zoom in or back out, swipe down or × to close.
// (Zooming the whole page is switched off, because iOS moves the header out of place when the page is zoomed.)
const ZOOM_SVG = '<svg width="13" height="13" viewBox="0 0 13 13" aria-hidden="true"><circle cx="5.5" cy="5.5" r="4.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8.6 8.6 12 12M5.5 3.6v3.8M3.6 5.5h3.8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
const X_SVG = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3 3 13" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
if (navigator.maxTouchPoints > 0) ['gesturestart', 'gesturechange', 'gestureend'].forEach(t => document.addEventListener(t, e => e.preventDefault(), { passive: false }));
const MOUSE = () => matchMedia('(hover: hover) and (pointer: fine)').matches;     // a computer with a mouse or trackpad

function zoomPhoto(src) {
  if ($('#zoom')) return;
  const z = document.createElement('div');
  z.id = 'zoom';
  z.innerHTML = '<img alt="" draggable="false"><button class="zx" aria-label="Close">' + X_SVG + '</button><div class="zhint">' + (MOUSE() ? 'Scroll to zoom · drag to move · Esc to close' : 'Pinch or double-tap to zoom') + '</div>';
  document.body.appendChild(z);
  placeOverlay(z);
  const im = z.querySelector('img'), hint = z.querySelector('.zhint');
  let W = 1, H = 1, fw = 1, fh = 1, L = 0, T = 0, s = 1, tx = 0, ty = 0;
  const show = anim => { im.classList.toggle('anim', !!anim); im.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + s + ')'; im.style.cursor = s > 1.01 ? 'grab' : 'zoom-in'; };
  // centred while smaller than the screen; once bigger, its edges can't be pulled inside the screen
  const lim = (t, size, view, off) => size <= view ? (view - size) / 2 - off : Math.min(-off, Math.max(view - size - off, t));
  const clamp = () => { s = Math.min(6, Math.max(1, s)); tx = lim(tx, fw * s, W, L); ty = lim(ty, fh * s, H, T); };
  const zoomAt = (ns, x, y) => { const px = (x - L - tx) / s, py = (y - T - ty) / s; s = ns; tx = x - L - px * s; ty = y - T - py * s; };
  const layout = () => {
    if (!im.naturalWidth) return;
    W = z.clientWidth; H = z.clientHeight;
    const k = Math.min(W / im.naturalWidth, H / im.naturalHeight);
    fw = im.naturalWidth * k; fh = im.naturalHeight * k; L = (W - fw) / 2; T = (H - fh) / 2;
    Object.assign(im.style, { width: fw + 'px', height: fh + 'px', left: L + 'px', top: T + 'px' });
    clamp(); show();
  };
  const onResize = () => { placeOverlay(z); layout(); };
  const onKey = e => { if (e.key === 'Escape') { e.stopImmediatePropagation(); close(); } };
  const close = () => {
    z.classList.remove('on'); setTimeout(() => z.remove(), 200);
    window.removeEventListener('resize', onResize); if (window.visualViewport) visualViewport.removeEventListener('resize', onResize);
    document.removeEventListener('keydown', onKey, true);
  };
  window.addEventListener('resize', onResize); if (window.visualViewport) visualViewport.addEventListener('resize', onResize);
  document.addEventListener('keydown', onKey, true);
  z.querySelector('.zx').onclick = close;
  im.onload = () => { layout(); requestAnimationFrame(() => z.classList.add('on')); };
  im.src = src;
  setTimeout(() => hint.classList.add('off'), 2400);

  // fingers (or a mouse): two make a pinch, one drags; at normal size, dragging down closes
  const pts = new Map(), at = e => { const r = z.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const two = () => { const [a, b] = [...pts.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  let pinch = null, pan = null, moved = false, drag = 0, lastTap = 0, lastXY = null, onImg = false, g0 = 1;
  z.addEventListener('pointerdown', e => {
    if (e.target.closest('.zx')) return;
    try { z.setPointerCapture(e.pointerId); } catch (x) { /* fine */ }
    pts.set(e.pointerId, at(e)); hint.classList.add('off'); if (pts.size === 1) onImg = e.target === im;
    if (pts.size === 2) { const g = two(); pinch = { d: g.d, s, px: (g.x - L - tx) / s, py: (g.y - T - ty) / s }; pan = null; moved = true; }
    else if (pts.size === 1) { const p = at(e); pan = { x: p.x, y: p.y, tx, ty }; moved = false; drag = 0; }
  });
  z.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, at(e));
    if (pinch && pts.size >= 2) {
      const g = two();
      s = Math.min(8, Math.max(0.7, pinch.s * g.d / pinch.d));
      tx = g.x - L - pinch.px * s; ty = g.y - T - pinch.py * s; show();
    } else if (pan) {
      const p = pts.get(e.pointerId), dx = p.x - pan.x, dy = p.y - pan.y;
      if (Math.abs(dx) + Math.abs(dy) > 8) moved = true;
      if (!moved) return;
      if (s > 1.01) {                                      // past an edge it only gives a little, then springs back on release
        const rx = pan.tx + dx, ry = pan.ty + dy, cx = lim(rx, fw * s, W, L), cy = lim(ry, fh * s, H, T);
        tx = cx + (rx - cx) * 0.25; ty = cy + (ry - cy) * 0.25; show();
      }
      else if (e.pointerType !== 'mouse') { drag = Math.max(0, dy); im.classList.remove('anim'); im.style.transform = 'translate(' + tx + 'px,' + (ty + drag) + 'px) scale(1)'; z.style.background = 'rgba(0,0,0,' + (1 - Math.min(0.7, drag / 300)) + ')'; }
    }
  });
  const up = e => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (pinch) {
      if (pts.size < 2) { pinch = null; clamp(); show(true); if (pts.size === 1) { const p = [...pts.values()][0]; pan = { x: p.x, y: p.y, tx, ty }; } }
      return;
    }
    if (!pan || pts.size) return;
    pan = null;
    if (drag > 110) { z.style.transition = 'opacity .2s, background .2s'; return close(); }
    if (drag) { drag = 0; z.style.background = ''; show(true); return; }
    if (moved) { clamp(); show(true); return; }
    if (e.pointerType === 'mouse' && !onImg) return close();   // computer: clicking the black around the photo closes it
    const p = at(e), now = Date.now();                     // a tap: two quick taps zoom in there, or back out
    if (now - lastTap < 330 && Math.hypot(p.x - lastXY.x, p.y - lastXY.y) < 40) {
      if (s > 1.05) s = 1; else zoomAt(2.5, p.x, p.y);
      clamp(); show(true); lastTap = 0;
    } else { lastTap = now; lastXY = p; }
  };
  z.addEventListener('pointerup', up); z.addEventListener('pointercancel', up);
  // Safari on a Mac sends a trackpad pinch as gesture events (on a phone the fingers above already handle it)
  z.addEventListener('gesturestart', e => { e.preventDefault(); g0 = s; });
  z.addEventListener('gesturechange', e => { e.preventDefault(); if (pts.size) return; const p = at(e); zoomAt(g0 * e.scale, p.x, p.y); clamp(); show(); });
  z.addEventListener('gestureend', e => e.preventDefault());
  z.addEventListener('wheel', e => {                       // computer: scroll wheel or trackpad pinch
    e.preventDefault(); hint.classList.add('off');
    const p = at(e); zoomAt(s * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0025)), p.x, p.y); clamp(); show();
  }, { passive: false });
}

function viewPhoto(f, u, it, row) {
  const when = row.taken_at ? 'taken ' + fmtStamp(new Date(row.taken_at)) : 'from your PDF';
  openSheet('<div class="pv-wrap' + (S.editor ? ' ed' : '') + '"><img src="' + sb.publicUrl(row.path) + '" alt=""><span class="zchip">' + ZOOM_SVG + (MOUSE() ? 'Click to zoom' : 'Tap to zoom') + '</span></div>' +
    '<div class="pv-cap">' + esc(it.caption) + '</div><div class="pv-meta">Floor ' + f + ', Unit ' + u + ' · ' + esc(when) + '</div>' +
    (S.editor ? '<button class="sh-btn" id="rep">Replace photo</button><button class="sh-btn danger" id="del">Delete photo</button>' : '') +
    '<button class="sh-btn cancel" id="cls">Close</button>', (el, close) => {
    $('#cls', el).onclick = close;
    $('.pv-wrap', el).onclick = () => zoomPhoto(sb.publicUrl(row.path));
    if (!S.editor) return;
    $('#rep', el).onclick = () => { close(); addPhoto(f, u, it); };
    $('#del', el).onclick = async () => {
      close();
      const ok = await choose('Delete the photo for ' + it.caption + '?', [{ label: 'Delete photo', value: true, style: 'danger' }]);
      if (!ok) return;
      try {
        await sb.remove('photos', 'floor=eq.' + f + '&unit=eq.' + u + '&item_key=eq.' + encodeURIComponent(it.key));
        delete S.photos[pkey(f, u, it.key)];
        sb.removeFiles(sizesOf(row.path)).catch(() => {});
        render(); toast('Photo deleted');
      } catch (e) { toast('Couldn’t delete: ' + e.message); }
    };
  });
}

// ---------------------------------------------------------------- photo processing
function parseExifDate(buf) {
  try {
    const v = new DataView(buf);
    if (v.byteLength < 12 || v.getUint16(0) !== 0xFFD8) return null;
    let off = 2;
    while (off + 10 < v.byteLength) {
      const marker = v.getUint16(off), len = v.getUint16(off + 2);
      if (marker === 0xFFE1 && v.getUint32(off + 4) === 0x45786966) {
        const t = off + 10, le = v.getUint16(t) === 0x4949;
        const u16 = o => v.getUint16(t + o, le), u32 = o => v.getUint32(t + o, le);
        const entries = o => { const n = u16(o), m = {}; for (let i = 0; i < n; i++) { const e = o + 2 + i * 12; m[u16(e)] = e; } return m; };
        const ascii = e => { const cnt = u32(e + 4), at = cnt > 4 ? u32(e + 8) : e + 8; let s = ''; for (let i = 0; i < cnt; i++) { const c = v.getUint8(t + at + i); if (!c) break; s += String.fromCharCode(c); } return s; };
        const ifd0 = entries(u32(4));
        let s = null;
        if (ifd0[0x8769]) {
          const ex = entries(u32(ifd0[0x8769] + 8));
          if (ex[0x9003]) s = ascii(ex[0x9003]); else if (ex[0x9004]) s = ascii(ex[0x9004]);
        }
        if (!s && ifd0[0x0132]) s = ascii(ifd0[0x0132]);
        const m = s && s.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/);
        if (!m || m[1] === '0000') return null;
        return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
      }
      if (marker === 0xFFDA || (marker & 0xFF00) !== 0xFF00) break;
      off += 2 + len;
    }
  } catch (e) { /* no usable date */ }
  return null;
}

async function loadImage(blob) {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.src = url;
  try { await img.decode(); } catch (e) { URL.revokeObjectURL(url); throw new Error('That photo couldn’t be opened.'); }
  return { img, done: () => URL.revokeObjectURL(url) };
}

const toBlob = (c, type, q) => new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('Couldn’t save the photo.'))), type, q));

// Crop to the 3:4 box so the photo fills it, then burn in the date/time and address.
async function stampPhoto(img, date) {
  const W = 1200, H = 1600;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  const sw = img.naturalWidth, sh = img.naturalHeight, s = Math.max(W / sw, H / sh);
  x.drawImage(img, (W - sw * s) / 2, (H - sh * s) / 2, sw * s, sh * s);
  const g = x.createLinearGradient(0, H - 300, 0, H);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.62)');
  x.fillStyle = g; x.fillRect(0, H - 300, W, 300);
  x.font = '600 52px -apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif';
  x.fillStyle = '#fff'; x.shadowColor = 'rgba(0,0,0,0.55)'; x.shadowBlur = 6; x.shadowOffsetY = 2;
  x.fillText(fmtStamp(date), 46, H - 120);
  x.fillText(ADDRESS, 46, H - 50);
  const main = await toBlob(c, 'image/jpeg', 0.86);
  const m = document.createElement('canvas'); m.width = 720; m.height = 960;
  m.getContext('2d').drawImage(c, 0, 0, 720, 960);
  const med = await toBlob(m, 'image/jpeg', 0.8);
  const t = document.createElement('canvas'); t.width = 360; t.height = 480;
  t.getContext('2d').drawImage(c, 0, 0, 360, 480);
  const thumb = await toBlob(t, 'image/jpeg', 0.75);
  return { main, med, thumb };
}

function askDate(fallback) {
  return new Promise(res => {
    openSheet('<div class="sh-title">This photo doesn’t have its date saved. When was it taken?</div>' +
      '<input type="datetime-local" class="dt" id="dt" value="' + localInput(fallback) + '">' +
      '<button class="sh-btn strong" id="ok">Use this date</button><button class="sh-btn cancel" id="no">Cancel</button>', (el, close) => {
      $('#ok', el).onclick = () => { const v = $('#dt', el).value; close(); res(v ? new Date(v) : fallback); };
      $('#no', el).onclick = () => { close(); res(null); };
    });
  });
}

async function handleFile(f, u, it, file, how) {
  let date = null;
  try { date = parseExifDate(await file.slice(0, 256 * 1024).arrayBuffer()); } catch (e) { date = null; }
  if (how === 'cam') date = date || new Date();
  else if (!date) { date = await askDate(new Date(file.lastModified || Date.now())); if (!date) return; }
  busy('Stamping photo…');
  let out;
  try {
    const { img, done } = await loadImage(file);
    out = await stampPhoto(img, date);
    done();
  } catch (e) { busy(false); toast(e.message || 'That photo couldn’t be opened.'); return; }
  busy(false);
  const rec = { id: pkey(f, u, it.key), floor: f, unit: u, key: it.key, caption: it.caption, taken: date.toISOString(), main: out.main, med: out.med, thumb: out.thumb };
  setPending(rec, 'uploading');
  render();
  try {
    await uploadRec(rec);
    clearPending(rec.id);
    render();
    toast('✓ Saved and uploaded');
  } catch (e) {
    if (isNetworkError(e)) {
      await Queue.put(rec).catch(() => {});
      setPending(rec, 'queued'); render();
      toast('No signal. The photo is saved on this phone and uploads when you have signal.', 4200);
    } else {
      clearPending(rec.id); render();
      toast(e.status === 403 || /security|policy/i.test(e.message) ? 'Your email isn’t on the editor list.' : 'Upload failed: ' + e.message, 4200);
    }
  }
}

function isNetworkError(e) { return !e.status || e.status >= 500 || e.name === 'TypeError'; }

function setPending(rec, state) {
  const old = S.pending[rec.id];
  S.pending[rec.id] = { url: old ? old.url : URL.createObjectURL(rec.thumb), state };
}
function clearPending(id) {
  if (S.pending[id]) URL.revokeObjectURL(S.pending[id].url);
  delete S.pending[id];
}

async function uploadRec(rec) {
  const base = 'f' + rec.floor + '/u' + rec.unit + '/' + slug(rec.key) + '-' + Date.now();
  await sb.upload(base + '.jpg', rec.main, 'image/jpeg');
  if (rec.med) await sb.upload(base + '_m.jpg', rec.med, 'image/jpeg');
  await sb.upload(base + '_t.jpg', rec.thumb, 'image/jpeg');
  const old = S.photos[rec.id];
  const rows = await sb.upsert('photos', [{ floor: rec.floor, unit: rec.unit, item_key: rec.key, caption: rec.caption, path: base + '.jpg', taken_at: rec.taken }], 'floor,unit,item_key');
  if (rows && rows[0]) putPhoto(rows[0]);
  await Queue.del(rec.id).catch(() => {});
  if (old && old.path !== base + '.jpg') sb.removeFiles(sizesOf(old.path)).catch(() => {});
}

// photos waiting for signal, kept on the phone (IndexedDB)
const Queue = {
  db: null,
  open() {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((res, rej) => {
      const r = indexedDB.open('donato-finishes', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('queue', { keyPath: 'id' });
      r.onsuccess = () => { this.db = r.result; res(this.db); };
      r.onerror = () => rej(r.error);
    });
  },
  async tx(mode, fn) {
    const db = await this.open();
    return new Promise((res, rej) => {
      const t = db.transaction('queue', mode), st = t.objectStore('queue'), req = fn(st);
      t.oncomplete = () => res(req && req.result); t.onerror = () => rej(t.error);
    });
  },
  put(rec) { return this.tx('readwrite', st => st.put(rec)); },
  del(id) { return this.tx('readwrite', st => st.delete(id)); },
  all() { return this.tx('readonly', st => st.getAll()); }
};

let flushing = false;
async function flushQueue() {
  if (flushing || !S.editor) return;
  flushing = true;
  try {
    const recs = await Queue.all();
    for (const rec of recs) {
      setPending(rec, 'uploading');
      try { await uploadRec(rec); clearPending(rec.id); toast('✓ Uploaded ' + rec.caption); }
      catch (e) { setPending(rec, 'queued'); if (isNetworkError(e)) break; await Queue.del(rec.id).catch(() => {}); clearPending(rec.id); }
    }
  } catch (e) { /* storage unavailable */ }
  flushing = false;
  render();
}

// ---------------------------------------------------------------- signatures
function renderSign(f, u) {
  const st = unitStats(f, u);
  let h = '<div class="srow"><a class="bk" href="#/f/' + f + '/u/' + u + '">' + BACK + 'Back to photos</a><span class="' + (st.done === st.total ? 'okc' : '') + '">' + st.done + ' of ' + st.total + ' photos' + (st.done === st.total ? ' ✓' : '') + '</span></div>';
  h += '<div class="sec">SIGNATURES</div>';
  const rk = f + '-' + u;
  const editing = S.editor && (S.redo === rk || !(S.sigs[pkey(f, u, 'donato')] && S.sigs[pkey(f, u, 'ccm')]));
  for (const [role, who] of [['donato', 'Donato Representative'], ['ccm', 'CCM Representative']]) {
    const s = S.sigs[pkey(f, u, role)];
    h += '<div class="sig"><div class="sgl">' + who + '</div>';
    if (editing && (!s || S.redo === rk)) {
      h += '<div class="pad"><canvas data-role="' + role + '"></canvas><span class="hn">Sign here with your finger</span><button class="clr" data-role="' + role + '">Clear</button></div>' +
        '<div class="fr"><label class="f"><input class="nm" data-role="' + role + '" placeholder=" " autocomplete="name" value="' + esc(s ? s.print_name : '') + '"><span>Print Name</span></label>' +
        '<label class="f dte"><input type="date" class="dd" data-role="' + role + '" value="' + todayISO() + '"><span>Date</span></label></div>';
    } else if (s) {
      h += '<div class="pad done"><img src="' + sb.publicUrl(s.path) + '" alt="Signature"></div>' +
        '<div class="fr"><div class="f"><div class="v">' + esc(s.print_name) + '</div><span>Print Name</span></div><div class="f dte"><div class="v">' + esc(fmtISODay(s.signed_on)) + '</div><span>Date</span></div></div>';
    } else {
      h += '<div class="pad done"><span class="ns">Not signed yet</span></div>';
    }
    h += '</div>';
  }
  if (st.signed && !editing) h += '<div class="bn">✓ Unit ' + u + ' signed</div>';
  h += '<div class="actions">';
  if (editing) h += '<button class="btn" id="saveSig">Save signatures</button>';
  else if (S.editor) h += '<button class="btn alt" id="redo">Redo signatures</button>';
  h += '<button class="btn alt" id="exp">Export Unit ' + u + ' PDF</button></div>';
  $('#view').innerHTML = h;
  document.querySelectorAll('.pad canvas').forEach(setupPad);
  document.querySelectorAll('.clr').forEach(b => b.onclick = () => { const c = $('canvas[data-role="' + b.dataset.role + '"]'); c.clear(); });
  if ($('#saveSig')) $('#saveSig').onclick = () => saveSignatures(f, u);
  if ($('#redo')) $('#redo').onclick = () => { S.redo = rk; render(); };
  $('#exp').onclick = () => exportUnit(f, u);
}

function setupPad(c) {
  const r = c.getBoundingClientRect(), dpr = Math.max(2, window.devicePixelRatio || 1);
  c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
  const x = c.getContext('2d');
  x.scale(dpr, dpr); x.lineWidth = 2.6; x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = '#13223a';
  let last = null, mid = null;
  c.inked = false;
  const pt = e => { const b = c.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  c.onpointerdown = e => { c.setPointerCapture(e.pointerId); last = pt(e); mid = last; x.beginPath(); x.arc(last[0], last[1], 1.2, 0, 7); x.fillStyle = '#13223a'; x.fill(); c.inked = true; c.parentNode.classList.add('inked'); };
  c.onpointermove = e => {
    if (!last) return;
    const p = pt(e), m = [(last[0] + p[0]) / 2, (last[1] + p[1]) / 2];
    x.beginPath(); x.moveTo(mid[0], mid[1]); x.quadraticCurveTo(last[0], last[1], m[0], m[1]); x.stroke();
    last = p; mid = m;
  };
  c.onpointerup = c.onpointercancel = () => { last = null; };
  c.clear = () => { x.clearRect(0, 0, c.width, c.height); c.inked = false; c.parentNode.classList.remove('inked'); };
}

function trimCanvas(c) {
  const x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let xx = 0; xx < c.width; xx++) {
    if (d[(y * c.width + xx) * 4 + 3] > 10) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return c;
  const pad = Math.round(c.height * 0.06);
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(c.width - 1, x1 + pad); y1 = Math.min(c.height - 1, y1 + pad);
  const o = document.createElement('canvas'); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1;
  o.getContext('2d').drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height);
  return o;
}

async function saveSignatures(f, u) {
  const jobs = [];
  for (const role of ['donato', 'ccm']) {
    const c = $('canvas[data-role="' + role + '"]');
    if (!c) continue;
    const name = $('.nm[data-role="' + role + '"]').value.trim(), date = $('.dd[data-role="' + role + '"]').value || todayISO();
    if (c.inked && !name) { toast('Add the print name for the ' + (role === 'donato' ? 'Donato' : 'CCM') + ' rep.'); return; }
    if (c.inked) jobs.push({ role, name, date, c });
  }
  if (!jobs.length) { toast('Sign in the box first.'); return; }
  busy('Saving signatures…');
  try {
    for (const j of jobs) {
      const blob = await toBlob(trimCanvas(j.c), 'image/png');
      const path = 'sig/f' + f + '/u' + u + '/' + j.role + '-' + Date.now() + '.png';
      await sb.upload(path, blob, 'image/png');
      const old = S.sigs[pkey(f, u, j.role)];
      const rows = await sb.upsert('signatures', [{ floor: f, unit: u, role: j.role, print_name: j.name, signed_on: j.date, path }], 'floor,unit,role');
      if (rows && rows[0]) S.sigs[pkey(f, u, j.role)] = rows[0];
      if (old && old.path !== path) sb.removeFiles([old.path]).catch(() => {});
    }
    S.redo = null;
    busy(false); render();
    toast(unitStats(f, u).signed ? '✓ Unit ' + u + ' signed' : '✓ Signature saved');
  } catch (e) {
    busy(false);
    toast(isNetworkError(e) ? 'No signal. Try saving again when you have signal.' : 'Couldn’t save: ' + e.message, 4200);
  }
}

// ---------------------------------------------------------------- PDF export
// Photos download several at a time, and the copies already on the server go into the PDF as they are.
// (Before, each photo was downloaded, opened and saved again one by one, which made a floor take minutes.)
const EMAIL_MAX = 19.5e6;                          // "under 20 MB", with room to spare however it is counted
const fmtMB = n => (n / 1e6).toFixed(1) + ' MB';
const wait = ms => new Promise(r => setTimeout(r, ms));

const FETCH_GAPS = [600, 1200, 2500, 4000, 6000, 8000];   // about 20 seconds of tries, enough to ride out a signal drop
async function fetchBytes(url) {
  for (let a = 0; ; a++) {
    let r = null;
    try { r = await fetch(url, { cache: 'force-cache' }); } catch (e) { /* no signal */ }
    if (r && r.ok) { try { return await r.blob(); } catch (e) { /* cut off halfway: try again */ } }
    else if (r && (r.status === 400 || r.status === 404)) { const e = new Error('missing'); e.missing = true; throw e; }
    if (a >= FETCH_GAPS.length) throw new Error('download failed');
    await wait(FETCH_GAPS[a]);
  }
}

async function pool(list, n, fn) {                 // run fn over list, n at a time; stop at the first error
  let next = 0, err = null;
  const run = async () => { while (!err && next < list.length) { const i = next++; try { await fn(list[i], i); } catch (e) { err = err || e; } } };
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, run));
  if (err) throw err;
}

async function asJpeg(blob, maxW, maxH, white, q = 0.82) {
  const { img, done } = await loadImage(blob);
  const s = Math.min(1, maxW / img.naturalWidth, maxH / img.naturalHeight);
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
  const x = c.getContext('2d');
  if (white) { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
  x.drawImage(img, 0, 0, c.width, c.height);
  done();
  const b = await toBlob(c, 'image/jpeg', q);
  return { jpeg: new Uint8Array(await b.arrayBuffer()), w: c.width, h: c.height };
}

// A JPEG can go into the PDF untouched when it is plain colour or grey, not too big, and has no Exif block
// (Exif can say "turn this photo", which a phone obeys and a PDF does not). Our own copies never have one.
function plainJpeg(bytes, maxSide) {
  try {
    const info = jpegInfo(bytes);
    if ((info.comps !== 3 && info.comps !== 1) || Math.max(info.w, info.h) > maxSide) return false;
    for (let i = 2; i + 8 < bytes.length && bytes[i] === 0xFF;) {
      const m = bytes[i + 1];
      if (m === 0xDA) break;
      if (m === 0xE1 && bytes[i + 4] === 0x45 && bytes[i + 5] === 0x78 && bytes[i + 6] === 0x69 && bytes[i + 7] === 0x66) return false;
      i += 2 + ((bytes[i + 2] << 8) | bytes[i + 3]);
    }
    return true;
  } catch (e) { return false; }
}

// small: the 360×480 preview (email size); otherwise the 720×960 copy. Older photos may only have the original.
async function photoJpeg(row, small) {
  const W = small ? 360 : 720, H = small ? 480 : 960;
  for (const path of small ? [thumbOf(row.path), medOf(row.path), row.path] : [medOf(row.path), row.path]) {
    let blob;
    try { blob = await fetchBytes(sb.publicUrl(path)); } catch (e) { if (e.missing) continue; throw e; }
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (plainJpeg(bytes, path === row.path ? H * 1.7 : 2000)) return { jpeg: bytes };
    return asJpeg(blob, W, H, false);
  }
  return null;                                     // no file on the server at all: the box stays empty
}

// everything the PDF needs for these units, downloaded 6 at a time
async function gatherUnits(f, units, small, progress) {
  const jobs = [];
  const data = units.map(u => {
    const items = itemsFor(f, u);
    const d = { unit: u, label: 'FLOOR ' + f + ' · UNIT ' + u, items, photos: items.map(() => null), sigs: {} };
    items.forEach((it, i) => {
      const row = S.photos[pkey(f, u, it.key)];
      if (row) jobs.push(async () => { d.photos[i] = await photoJpeg(row, small); });
    });
    for (const role of ['donato', 'ccm']) {
      const s = S.sigs[pkey(f, u, role)];
      if (s) jobs.push(async () => {
        const j = await asJpeg(await fetchBytes(sb.publicUrl(s.path)), 1200, 400, true);
        d.sigs[role] = { name: s.print_name, date: fmtISODay(s.signed_on), jpeg: j.jpeg, w: j.w, h: j.h };
      });
    }
    return d;
  });
  let k = 0;
  await pool(jobs, 6, async job => { await job(); progress(++k, jobs.length); });
  return data;
}

// the compressor: if an email-size PDF still comes out over 20 MB, every photo is saved smaller, step by step
const SHRINK = [[360, 480, 0.6], [330, 440, 0.5], [285, 380, 0.45], [240, 320, 0.4]];
async function shrinkPhotos(data, level, progress) {
  const [W, H, q] = SHRINK[level], list = [];
  data.forEach(d => d.photos.forEach((ph, i) => { if (ph) list.push([d, i]); }));
  let k = 0;
  await pool(list, 3, async ([d, i]) => {
    const src = d.photos[i].src || d.photos[i].jpeg;
    const j = await asJpeg(new Blob([src], { type: 'image/jpeg' }), W, H, false, q);
    d.photos[i] = { jpeg: j.jpeg, src };
    progress(++k, list.length);
  });
}

async function makeSmallEnough(data, build) {
  let pdf = await build();
  for (let lv = 0; pdf.size > EMAIL_MAX && lv < SHRINK.length; lv++) {
    await shrinkPhotos(data, lv, (k, n) => busy('Making it smaller… ' + Math.round(k / n * 100) + '%'));
    busy('Putting the PDF together…'); await wait(30);
    pdf = await build();
  }
  return pdf;
}

const letterheadBytes = async () => new Uint8Array(await (await fetchBytes('letterhead.jpg')).arrayBuffer());

function pdfReady(title, name, pdf, smaller) {
  const file = new File([pdf], name, { type: 'application/pdf' });
  const url = URL.createObjectURL(file), fits = file.size <= EMAIL_MAX;
  openSheet('<div class="sh-title">' + esc(title) + ' is ready</div>' +
    '<div class="sh-size' + (fits ? ' fits' : '') + '">' + fmtMB(file.size) + (fits ? ' · small enough to email' : ' · too big for most email') + '</div>' +
    (navigator.canShare && navigator.canShare({ files: [file] }) ? '<button class="sh-btn strong" id="shr">Share or save</button>' : '') +
    '<a class="sh-btn" href="' + url + '" download="' + esc(name) + '" target="_blank" rel="noopener">Open PDF</a>' +
    (!fits && smaller ? '<button class="sh-btn" id="smaller">Make it under 20 MB</button>' : '') +
    '<button class="sh-btn cancel" id="cls">Close</button>', (el, close) => {
    const bye = () => { close(); setTimeout(() => URL.revokeObjectURL(url), 60000); };
    $('#cls', el).onclick = bye;
    const b = $('#shr', el);
    if (b) b.onclick = async () => { try { await navigator.share({ files: [file], title: name }); } catch (e) { /* cancelled */ } };
    const sm = $('#smaller', el);
    if (sm) sm.onclick = () => { bye(); smaller(); };
  });
}

async function exportUnit(f, u, small) {
  try {
    busy('Getting photos…');
    const lh = await letterheadBytes();
    const data = await gatherUnits(f, [u], !!small, (k, n) => busy('Getting photos… ' + k + ' of ' + n));
    busy('Putting the PDF together…'); await wait(30);
    const build = async () => buildUnitPdf({ ...data[0] }, lh, 'Plumbing Finishes - Floor ' + f + ', Unit ' + u);
    const pdf = small ? await makeSmallEnough(data, build) : await build();
    busy(false);
    pdfReady('Floor ' + f + ', Unit ' + u + ' PDF', 'Floor ' + f + ' Unit ' + u + ' - Plumbing Finishes.pdf', pdf, small ? null : () => exportUnit(f, u, true));
  } catch (e) {
    busy(false);
    toast('Couldn’t build the PDF. Check your signal and try again.', 4200);
  }
}

async function exportFloor(f, mode) {
  mode = mode || await choose('Floor ' + f + ' PDF', [
    { label: 'Email size', sub: 'Under 20 MB · quicker', value: 'small', style: 'strong' },
    { label: 'Full quality', sub: 'Sharpest photos · large file', value: 'full' }]);
  if (!mode) return;
  const small = mode === 'small';
  try {
    busy('Getting photos…');
    const lh = await letterheadBytes();
    const data = await gatherUnits(f, unitNums(f), small, (k, n) => busy('Getting photos… ' + k + ' of ' + n));
    busy('Putting the PDF together…'); await wait(30);
    const build = () => buildFloorPdf({ floor: f, project: S.project.project_location || '', units: data.map(d => ({ unit: d.unit, items: d.items })) }, lh,
      'Plumbing Finishes - Floor ' + f, i => ({ ...data[i] }));
    const pdf = small ? await makeSmallEnough(data, build) : await build();
    busy(false);
    pdfReady('Floor ' + f + ' PDF', 'Floor ' + f + ' - Plumbing Finishes' + (small ? ' (email size)' : '') + '.pdf', pdf, small ? null : () => exportFloor(f, 'small'));
  } catch (e) {
    busy(false);
    toast('Couldn’t build the PDF. Check your signal and try again.', 4200);
  }
}

// ---------------------------------------------------------------- start screen
const live = new Live(sb, ['photos', 'signatures', 'project'], (table, d) => applyChange(table, d), up => { S.live = up; if (route().view === 'home') { const l = $('.live'); if (l) { l.classList.toggle('up', up); l.lastChild.textContent = up ? 'Live' : 'Connecting'; } } });
const EASE = 'cubic-bezier(.65,0,.35,1)';
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const box = el => el.getBoundingClientRect();
const brandPairs = () => [[$('.st-lh'), $('header .lh'), 'scale'], [$('.st-dbl'), $('header .dbl'), 'scaleX'], [$('.st-ttl'), $('header .tb .l'), 'scale']];
let startMode = 'in';

function startChoices() {
  const st = $('#start');
  st.classList.remove('form', 'busy');
  $('.st-brand').style.transform = '';
  $('#stErr').textContent = '';
}

function startForm() {
  const st = $('#start');
  startMode = 'in'; drawForm();
  st.classList.add('form');
  requestAnimationFrame(() => {          // lift the logo so it clears the form
    const b = box($('.st-brand .st-flr')), f = box($('#stForm'));
    const lift = Math.max(0, b.bottom + 28 - f.top);
    $('.st-brand').style.transform = lift ? 'translateY(' + (-lift) + 'px)' : '';
  });
}

function drawForm() {
  $('#stFtitle').textContent = startMode === 'in' ? 'Editor sign in' : 'Create your editor password';
  $('#stPw').placeholder = startMode === 'in' ? 'Password' : 'At least 6 characters';
  $('#stPw').autocomplete = startMode === 'in' ? 'current-password' : 'new-password';
  $('#stGo .lbl').textContent = startMode === 'in' ? 'Sign in' : 'Create password';
  $('#stMode').textContent = startMode === 'in' ? 'First time? Create your password' : 'I already have a password';
  $('#stErr').textContent = '';
}

async function submitForm(e) {
  e.preventDefault();
  const em = $('#stEm').value.trim(), pw = $('#stPw').value, err = $('#stErr'), st = $('#start');
  if (!em || !pw) { err.textContent = 'Enter your email and password.'; return; }
  st.classList.add('busy'); err.textContent = '';
  try {
    if (startMode === 'in') await sb.signIn(em, pw);
    else {
      const now = await sb.signUp(em, pw, APP_URL);
      if (!now) { st.classList.remove('busy'); err.textContent = ''; $('#stNotice').textContent = 'We sent a confirmation link to ' + em + '. Tap it, then come back here and sign in.'; startMode = 'in'; drawForm(); return; }
    }
    await checkEditor();
    if (!S.editor) { await sb.signOut(); st.classList.remove('busy'); err.textContent = 'This email isn’t on the editor list.'; return; }
    $('#stPw').value = '';
    live.restart(); flushQueue();
    await enterApp();
    toast('✓ Signed in as editor');
  } catch (ex) {
    st.classList.remove('busy');
    err.textContent = /invalid login/i.test(ex.message) ? 'Wrong email or password.' : /not confirmed/i.test(ex.message) ? 'Confirm your email first: tap the link we sent you.' : isNetworkError(ex) ? 'No signal. Try again when you have signal.' : ex.message;
  }
}

// Slide from the start screen into the app: the letterhead, rule and title glide into the header,
// then the page content rises in.
async function enterApp() {
  const st = $('#start');
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  window.scrollTo(0, 0);
  render();
  const D = reduceMotion() ? 0 : 640;
  st.classList.add('leaving');
  const anims = brandPairs().map(([src, dst, kind]) => {
    const a = box(src), b = box(dst), s = b.width / a.width;
    const to = 'translate(' + (b.left - a.left) + 'px,' + (b.top - a.top) + 'px) ' + (kind === 'scaleX' ? 'scaleX(' + s + ')' : 'scale(' + s + ')');
    return src.animate([{ transform: 'none' }, { transform: to }], { duration: D, delay: D ? 140 : 0, easing: EASE, fill: 'forwards' });
  });
  await Promise.all(anims.map(x => x.finished.catch(() => {})));
  document.body.classList.add('arrive');
  st.classList.add('seen');
  st.classList.remove('on', 'leaving', 'busy');
  anims.forEach(x => x.cancel());
  startChoices();
  setTimeout(() => document.body.classList.remove('arrive'), 1000);
}

// The reverse, after signing out.
async function exitToStart() {
  const st = $('#start');
  window.scrollTo(0, 0);
  startChoices();
  st.classList.add('on', 'returning');
  const D = reduceMotion() ? 0 : 600;
  const anims = brandPairs().map(([src, dst, kind]) => {
    const a = box(src), b = box(dst), s = b.width / a.width;
    const from = 'translate(' + (b.left - a.left) + 'px,' + (b.top - a.top) + 'px) ' + (kind === 'scaleX' ? 'scaleX(' + s + ')' : 'scale(' + s + ')');
    return src.animate([{ transform: from }, { transform: 'none' }], { duration: D, easing: EASE, fill: 'backwards' });
  });
  await Promise.all(anims.map(x => x.finished.catch(() => {})));
  st.classList.remove('returning');
}

async function start() {
  const st = $('#start');
  $('#stEditor').onclick = startForm;
  $('#stGuest').onclick = () => { S.guest = true; enterApp(); };
  $('#stAsGuest').onclick = () => { S.guest = true; enterApp(); };
  $('#stMode').onclick = () => { startMode = startMode === 'in' ? 'up' : 'in'; drawForm(); };
  $('#stForm').onsubmit = submitForm;
  render();
  loadAll().then(() => { $('.st-addr').textContent = S.project.project_location || '1011 1st AVE'; });
  if (sb.session) {
    st.classList.add('checking');
    await sb.fresh(); await checkEditor();
    if (!S.editor && sb.session) await sb.signOut();
    st.classList.remove('checking');
  }
  if (S.editor) { await new Promise(r => setTimeout(r, reduceMotion() ? 0 : 650)); await enterApp(); }
  live.start();
  try { (await Queue.all()).forEach(r => setPending(r, 'queued')); render(); } catch (e) { /* no storage */ }
  flushQueue();
  // Battery: nothing runs while the app is in the background (the live link is closed and reopened on return).
  // While it's open and the live link is down (weak signal), ask once a minute whether anything changed - a reply
  // of a few bytes - and download the list only when it did. It used to download everything every 30 seconds.
  let tick = 0;
  const checkForChanges = async () => {
    try { if (await sb.rpc('data_version') !== S.ver) loadAll(); }
    catch (e) { if (e.status === 404) loadAll(); }       // check not on the server: fall back to the plain reload
  };
  setInterval(() => {
    if (document.hidden) return;
    flushQueue();
    if (!S.live && ++tick % 2 === 0) checkForChanges();
  }, 30000);
  window.addEventListener('online', () => { flushQueue(); reloadBroken(); });
  // back in the app: draw the page again right away (iPhone can drop pictures while the app is in the background), then refresh
  const wake = () => { if (S.loaded) render(); reloadBroken(); loadAll(); flushQueue(); live.start(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) live.stop(); else wake(); });
  window.addEventListener('pageshow', e => { if (e.persisted) wake(); });
  const standalone = window.navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  let dismissed = false;
  try { dismissed = localStorage.getItem('df_a2hs') === '1'; } catch (e) { /* ignore */ }
  if (!standalone && /iPhone|iPad/.test(navigator.userAgent) && !dismissed) {
    const b = $('#a2hs'); b.classList.add('on'); document.body.classList.add('a2hs-on');
    b.querySelector('button').onclick = () => { b.classList.remove('on'); document.body.classList.remove('a2hs-on'); try { localStorage.setItem('df_a2hs', '1'); } catch (e) { /* ignore */ } };
  }
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
start();
