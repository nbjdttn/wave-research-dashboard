// Wave Research — bootstrap, routing and the settings sheet.
import { $, $$, esc, icon, store, shelf, awayList, toast, ago, daysTo, fmtDate, safeUrl, num, shellHeight } from './util.js';
import { clearCharts } from './charts.js';
import { paperIndex, isLive, paperPrompt, oppPrompt } from './cards.js';
import { agents, agentSheetHTML, agentClick, agentSettingsHTML } from './agents.js';
import { enableSwipe, sendOff } from './swipe.js';
import { renderToday } from './view-today.js';
import { renderPapers } from './view-papers.js';
import { renderFunding } from './view-funding.js';
import { renderProfile } from './view-profile.js';

const VIEWS = { today: renderToday, papers: renderPapers, funding: renderFunding, profile: renderProfile };
const TITLES = { today: 'Today', papers: 'Papers', funding: 'Funding', profile: 'Profile' };
const D = { profile: null, papers: null, grants: null, citations: null, briefing: null };
const view = $('#view');
const scroller = $('#scroller');                       // the only thing that scrolls (see index.html)
let leave = [];
let currentTab = null;
let similarityPromise = null;
let installEvent = null;

const ctx = {
  papers: shelf('saved.papers'),
  grants: shelf('saved.grants'),
  away: { papers: awayList('archived.papers'), grants: awayList('archived.grants') },   // archived: off every list, on this device
  onLeave: (fn) => { if (typeof fn === 'function') leave.push(fn); },
  similarity: () => (similarityPromise ||= fetch('data/similarity.json').then((r) => { if (!r.ok) throw new Error('similarity model missing'); return r.json(); })),
  redraw: null,
  updatedLine: '',
};

async function load(name, fresh = false) {
  // `fresh` (pull to refresh) also gets past the ten-minute cache of the web host
  const res = await fetch(`data/${name}.json${fresh ? `?t=${Date.now()}` : ''}`, { cache: fresh ? 'no-store' : 'no-cache' });
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  return res.json();
}

function route() {
  const [tabRaw, sub] = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/');
  const tab = VIEWS[tabRaw] ? tabRaw : 'today';
  leave.forEach((fn) => { try { fn(); } catch { /* ignore */ } });
  leave = [];
  view.classList.remove('quiet');
  clearCharts();
  ctx.redraw = null;
  view.onclick = view.oninput = view.onsubmit = view.onchange = null;
  $$('[data-tab]', document.querySelector('.tabbar')).forEach((a) => a.classList.toggle('is-active', a.dataset.tab === tab));
  $$('[data-tab]', document.querySelector('.topnav')).forEach((a) => { a.classList.toggle('is-active', a.dataset.tab === tab); a.toggleAttribute('aria-current', a.dataset.tab === tab); });
  document.title = tab === 'today' ? 'Wave Research' : `${TITLES[tab]} · Wave Research`;
  try {
    VIEWS[tab](view, D, ctx, sub);
  } catch (err) {
    console.error(err);
    view.innerHTML = `<div class="empty"><h3>This screen could not be drawn</h3><p>${esc(err.message)}</p></div>`;
  }
  if (tab !== currentTab) scroller.scrollTo(0, 0);
  currentTab = tab;
}

// ── actions shared by every screen ───────────────────────────────────────────
function savePaper(id) {
  const p = paperIndex.get(id) || ctx.papers.all().find((x) => x.id === id);
  if (!p) return;
  const on = ctx.papers.toggle(p);
  $$(`[data-save-paper="${CSS.escape(p.id)}"]`).forEach((b) => b.setAttribute('aria-pressed', String(on)));
  toast(on ? 'Saved to your reading list' : 'Removed from your reading list');
  const n = $('.seg [data-tab="saved"] .n', view);
  if (n && currentTab === 'papers') n.textContent = ctx.papers.all().filter((x) => !ctx.away.papers.has(x.id)).length;
}
function saveOpp(id) {
  const o = (D.grants?.opportunities || []).find((x) => x.id === id);
  if (!o) return;
  const on = ctx.grants.toggle({ id: o.id, title: o.title });
  $$(`[data-save-opp="${CSS.escape(o.id)}"]`).forEach((b) => b.setAttribute('aria-pressed', String(on)));
  toast(on ? 'Added to your shortlist' : 'Removed from your shortlist');
}

// ── archive: put a paper or a call away so it stops appearing; it can be brought back ──
const awayOf = (kind) => (kind === 'paper' ? ctx.away.papers : ctx.away.grants);
/** Draw the current screen again where it stands: no scrolling, no entrance animation. */
function redrawInPlace() {
  const top = scroller.scrollTop;
  view.classList.add('quiet');
  if (ctx.redraw) ctx.redraw(); else route();
  scroller.scrollTop = top;
  tabBadges();
}
function restore(kind, id) {
  awayOf(kind).remove(id);
  redrawInPlace();
}
function putAway(kind, id) {
  awayOf(kind).add(id);
  redrawInPlace();
  toast('Archived', { label: 'Undo', run: () => restore(kind, id) });
}
enableSwipe(scroller, {
  sides(el) {
    const kind = el.dataset.swipe, id = el.dataset.id;
    if (awayOf(kind).has(id)) return { right: { label: 'Restore', icon: icon('undo'), leaves: true } };
    const saved = kind === 'paper' ? ctx.papers.has(id) : ctx.grants.has(id);
    return {
      right: { label: saved ? 'Unsave' : kind === 'paper' ? 'Save' : 'Shortlist', icon: icon('save') },
      left: { label: 'Archive', icon: icon('archive'), leaves: true },
    };
  },
  act(el, side) {
    const kind = el.dataset.swipe, id = el.dataset.id;
    if (awayOf(kind).has(id)) { restore(kind, id); toast('Back on your list'); }
    else if (side === 'left') putAway(kind, id);
    else if (kind === 'paper') savePaper(id);
    else saveOpp(id);
  },
});

document.addEventListener('click', (e) => {
  const sp = e.target.closest('[data-save-paper]');
  if (sp) { savePaper(sp.dataset.savePaper); return; }
  const so = e.target.closest('[data-save-opp]');
  if (so) { saveOpp(so.dataset.saveOpp); return; }
  const away = e.target.closest('[data-away]');
  if (away) {                                             // the Archive / Restore button: the same as a swipe
    const kind = away.dataset.away, id = away.dataset.id;
    const back = awayOf(kind).has(id);
    const card = away.closest('[data-swipe]');
    const done = () => { if (back) { restore(kind, id); toast('Back on your list'); } else putAway(kind, id); };
    if (card) sendOff(card, back ? 'right' : 'left').then(done); else done();
    return;
  }
  const ask = e.target.closest('[data-ask]');
  if (ask) {
    const r = D.profile?.researcher;
    const who = r ? `${r.title}, ${r.institution}. ${r.tagline || ''}`.trim() : '';
    const paper = ask.dataset.ask === 'paper' && (paperIndex.get(ask.dataset.id) || ctx.papers.all().find((x) => x.id === ask.dataset.id));
    const opp = ask.dataset.ask === 'opp' && [...(D.grants?.opportunities || []), ...ctx.grants.all()].find((o) => o.id === ask.dataset.id);
    if (paper) openAgents(paperPrompt(paper), paper.title);
    else if (opp) openAgents(oppPrompt(opp, who), opp.title);
    return;
  }
  const more = e.target.closest('[data-more]');
  if (more) {                                             // swap a shortened line for the full text
    const rest = more.nextElementSibling, lede = more.previousElementSibling;
    if (rest) rest.hidden = false;
    if (lede?.classList.contains('lede')) lede.hidden = true;
    more.hidden = true;
    return;
  }
  const absBtn = e.target.closest('[data-abs]');
  if (absBtn) {
    const para = absBtn.closest('article')?.querySelector('.abstract');
    if (para) {
      para.hidden = !para.hidden;
      para.classList.toggle('open', !para.hidden);
      absBtn.setAttribute('aria-expanded', String(!para.hidden));
    }
    return;
  }
  const ab = e.target.closest('[data-toggle="abstract"]');
  if (ab) ab.classList.toggle('open');
});

// ── top bar ──────────────────────────────────────────────────────────────────
// ── getting back to the top: a button after a long scroll, or tap the current tab ──
const toTop = $('#to-top');
const onScroll = () => { toTop.hidden = scroller.scrollTop < 1400; if (scroller.scrollLeft) scroller.scrollLeft = 0; };   // the page never sits sideways
scroller.addEventListener('scroll', onScroll, { passive: true });
toTop.addEventListener('click', () => scroller.scrollTo({ top: 0, behavior: 'smooth' }));
document.querySelector('.tabbar').addEventListener('click', (e) => {
  const a = e.target.closest('a[data-tab]');
  if (a && a.classList.contains('is-active') && location.hash === a.getAttribute('href')) {
    e.preventDefault();
    scroller.scrollTo({ top: 0, behavior: 'smooth' });
  }
});

function freshness() {
  const stamps = [D.profile?.generated_at, D.papers?.generated_at, D.grants?.generated_at].filter(Boolean).sort();
  const el = $('#fresh');
  if (!stamps.length) { el.hidden = true; return; }
  const latest = stamps.at(-1);
  const hours = (Date.now() - new Date(latest).getTime()) / 36e5;
  el.textContent = `Updated ${ago(latest)}`;
  el.classList.toggle('is-stale', hours > 40);
  el.hidden = false;
  const d = new Date(latest);
  ctx.updatedLine = `Built ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}

function tabBadges() {
  const urgent = (D.grants?.opportunities || []).filter((o) => o.bucket === 'deadline' && isLive(o) && daysTo(o.closes) <= 14 && !ctx.away.grants.has(o.id)).length;
  const tab = $('.tabbar [data-tab="funding"]');
  tab.querySelector('.dot')?.remove();
  if (urgent) tab.insertAdjacentHTML('beforeend', `<span class="dot" aria-label="${urgent} deadlines within two weeks">${urgent}</span>`);
}

// ── settings sheet ───────────────────────────────────────────────────────────
const sheet = $('#sheet'), backdrop = $('#sheet-backdrop');
let lastFocus = null;

function repoUrl() {
  const m = /^([a-z0-9-]+)\.github\.io$/i.exec(location.hostname);
  const repo = location.pathname.split('/').filter(Boolean)[0];
  return m && repo ? `https://github.com/${m[1]}/${repo}` : null;
}

function sourceRows(group, labels) {
  return Object.entries(labels).map(([key, label]) => {
    const s = group?.[key];
    if (!s) return '';
    const when = s.ok ? ago(s.checked) : (s.last_success ? `blocked · last read ${ago(s.last_success)}` : 'not available');
    return `<div class="src${s.ok ? '' : ' bad'}"><b style="font-weight:500">${esc(label)}</b><span>${esc(when)}</span></div>`;
  }).join('');
}

/** A small preview of one palette, drawn in its own colours and typeface (its home mode). */
function swatch(key, pal, on) {
  const t = pal[pal.home];
  const ty = pal.type;
  const cites = D.profile?.metrics?.citations;
  return `<button class="swatch" type="button" role="radio" aria-checked="${on}" data-palette-set="${esc(key)}">
    <span class="swatch-view" aria-hidden="true" style="background:${esc(t.bg)};color:${esc(t.ink)};font-family:${esc(ty.font)}">
      <span class="swatch-card" style="background:${esc(t.surface)};border-color:${esc(t.edge)}">
        <b style="font-family:${esc(ty.num || ty.font)};font-weight:${esc(ty.wNum)};letter-spacing:${esc(ty.lsNum)}">${cites ? num(cites) : '631'}</b>
        <svg viewBox="0 0 64 22" preserveAspectRatio="none"><path d="M1 13c5 0 6-2 9-2s4 6 7 6 4-15 8-15 4 13 7 13 4-5 7-5 4 3 7 3 6-1 17-1" fill="none" stroke="${esc(t.wave)}" stroke-width="1.8" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>
      </span>
      <span class="swatch-row"><i style="font-weight:${esc(ty.wHead)};letter-spacing:${esc(ty.lsHead)}">Funding</i><em style="background:${esc(t.accent)};color:${esc(t.onAccent)}">Open</em></span>
    </span>
    <span class="swatch-name">${esc(pal.name)}<small>${esc(pal.face)}</small></span></button>`;
}

let sheetRequest = null;                                  // set while the sheet is the "send to an agent" chooser
function openAgents(request, subject) {
  sheetRequest = request;
  lastFocus = document.activeElement;
  $('#sheet-title').textContent = 'Send to an agent';
  $('#sheet-body').innerHTML = agentSheetHTML(request, subject);
  $('#sheet-body').scrollTop = 0;
  sheet.hidden = false;
  backdrop.hidden = false;
  $('#close-sheet').focus();
}

function openSettings(focus) {
  sheetRequest = null;
  $('#sheet-title').textContent = 'Settings';
  const theme = store.raw('theme') || 'auto';
  const ai = D.grants?.ai || {};
  const repo = repoUrl();
  const WP = window.WavePalettes;
  const seg = (v, label) => `<button type="button" role="tab" data-theme-set="${v}" aria-selected="${theme === v}">${label}</button>`;
  $('#sheet-body').innerHTML = `
    ${WP ? `<h3>Palette</h3>
    <div class="palettes" role="radiogroup" aria-label="Colour palette">${Object.entries(WP.all).map(([k, pal]) => swatch(k, pal, WP.current() === k)).join('')}</div>` : ''}

    <h3>Light or dark</h3>
    <div class="seg" role="tablist" aria-label="Theme">${seg('auto', 'Auto')}${seg('light', 'Light')}${seg('dark', 'Dark')}</div>

    <h3 id="agents-h">Agents</h3>
    ${agentSettingsHTML()}

    <h3>Daily update</h3>
    <p>${D.grants?.generated_at ? `Last run <b>${esc(ago(D.grants.generated_at))}</b> · ` : ''}every morning, 05:17 UTC</p>
    ${repo ? `<p style="margin-top:10px"><a class="btn sm" href="${safeUrl(repo + '/actions/workflows/update.yml')}" target="_blank" rel="noopener">Run now ${icon('ext', 'xs')}</a></p>` : ''}

    <h3>Claude funding review</h3>
    ${ai.mode === 'hand'
      ? `<p><b>By hand.</b> The daily agent reviews new calls and writes the money figures and paper summaries each morning; no paid API calls. API spend before the switch: $${Number(ai.total_cost_usd || 0).toFixed(2)}.</p>`
      : ai.key_present
      ? `<p><b>On</b> · ${esc(ai.model || 'Claude')} · ${num(ai.total_calls || 0)} calls · $${Number(ai.total_cost_usd || 0).toFixed(2)} so far</p>`
      : `<p><b>Waiting for your key.</b> Add the repository secret <b>ANTHROPIC_API_KEY</b>${repo ? ` <a href="${safeUrl(repo + '/settings/secrets/actions')}" target="_blank" rel="noopener" style="text-decoration:underline">here</a>` : ''}.</p>`}
    ${ai.errors?.length ? `<div class="notice warn" style="margin-top:10px">${icon('alert', 'sm')}<span>${esc(ai.errors[0])}</span></div>` : ''}

    <h3>Sources</h3>
    <div class="srcs">${sourceRows(D.profile?.sources, { scholar: 'Google Scholar', orcid: 'ORCID', crossref: 'Crossref', openalex: 'OpenAlex' })}
      ${sourceRows(D.papers?.sources, { semantic_scholar: 'Semantic Scholar', arxiv: 'arXiv', citing: 'Papers citing you' })}
      ${sourceRows(D.grants?.sources, { ukri: 'UKRI Funding Finder', eu: 'EU Funding & Tenders', schemes: 'Funder schemes' })}</div>

    <h3>On your phone</h3>
    <p id="install-slot">${installEvent ? '<button class="btn sm primary" type="button" id="install-btn">Install the app</button>'
      : 'Safari: <b>Share → Add to Home Screen</b>. Chrome: <b>⋮ → Add to Home screen</b>.'}</p>
    <p class="small muted" style="margin-top:12px">Swipe a card right for Save, left for Archive, then tap the button. Saved and archived items and ticks stay on this device.</p>`;
  if (sheet.hidden) lastFocus = document.activeElement;
  backdrop.hidden = false;
  sheet.hidden = false;
  $('#close-sheet').focus();
  if (focus === 'agents') $('#agents-h')?.scrollIntoView({ block: 'start' });
}
function closeSettings() {
  sheetRequest = null;
  sheet.hidden = true;
  backdrop.hidden = true;
  lastFocus?.focus?.();
}
$('#open-settings').addEventListener('click', () => openSettings());
$('#close-sheet').addEventListener('click', closeSettings);
backdrop.addEventListener('click', closeSettings);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) closeSettings(); });
sheet.addEventListener('click', async (e) => {
  if (sheetRequest != null) {
    if (e.target.closest('[data-manage-agents]')) { openSettings('agents'); return; }
    if (await agentClick(e, sheetRequest)) { setTimeout(closeSettings, 60); return; }    // after the link has opened
  }
  const gone = e.target.closest('[data-agent-remove]');
  if (gone) { agents.remove(gone.dataset.agentRemove); openSettings('agents'); return; }
  const pal = e.target.closest('[data-palette-set]');
  if (pal && window.WavePalettes) {
    const chosen = pal.dataset.paletteSet;
    window.WavePalettes.choose(chosen);                   // shown as drawn on the swatch: in the palette's home mode
    openSettings();                                       // "Light or dark" may have moved with it
    $(`[data-palette-set="${chosen}"]`, sheet)?.focus();
    return;
  }
  const t = e.target.closest('[data-theme-set]');
  if (t) {
    const v = t.dataset.themeSet;
    if (v === 'auto') { document.documentElement.removeAttribute('data-theme'); store.raw('theme', 'auto'); }
    else { document.documentElement.setAttribute('data-theme', v); store.raw('theme', v); }
    window.WavePalettes?.apply();                         // each palette has its own light and dark set
    openSettings();
    return;
  }
  if (e.target.closest('#install-btn') && installEvent) {
    installEvent.prompt();
    await installEvent.userChoice.catch(() => {});
    installEvent = null;
    closeSettings();
  }
});
sheet.addEventListener('submit', (e) => {
  if (e.target.id !== 'agent-form') return;
  e.preventDefault();
  const problem = agents.add(e.target.name.value, e.target.link.value);
  if (problem) { toast(problem); return; }
  toast('Agent added');
  openSettings('agents');
});
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; });

// ── start ────────────────────────────────────────────────────────────────────
async function loadAll(fresh = false) {
  const names = Object.keys(D);
  const got = await Promise.allSettled(names.map((n) => load(n, fresh)));
  got.forEach((r, i) => { if (r.status === 'fulfilled') D[names[i]] = r.value; });
}

async function start() {
  await loadAll();
  if (!D.profile && !D.papers && !D.grants) {
    view.innerHTML = `<div class="empty"><h3>No data yet</h3><p>Run the “Update data” workflow.</p></div>`;
    return;
  }
  freshness();
  tabBadges();
  window.addEventListener('hashchange', route);
  route();
  onScroll();
}
start();

// ── the shell is exactly as tall as the visible screen ───────────────────────
// A page opened from the home screen can report a viewport taller than the screen, which pushes
// anything anchored to its bottom out of sight. The shell's height is therefore measured, and never
// allowed to exceed the screen itself.
let insetProbe = null;
function fitShell() {
  if (!insetProbe) {                                     // reads env(safe-area-inset-top): the strip under the status bar
    insetProbe = document.createElement('div');
    insetProbe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;height:0;padding-top:env(safe-area-inset-top,0px)';
    document.body.appendChild(insetProbe);
  }
  const h = shellHeight({
    inner: window.innerHeight, visual: window.visualViewport?.height, screenW: window.screen?.width, screenH: window.screen?.height,
    portrait: window.innerWidth <= window.innerHeight, top: parseFloat(getComputedStyle(insetProbe).paddingTop) || 0,
    standalone: window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches,
  });
  if (h > 100) document.documentElement.style.setProperty('--app-h', `${h}px`);
}
fitShell();
['resize', 'orientationchange', 'pageshow'].forEach((ev) => window.addEventListener(ev, fitShell));
window.visualViewport?.addEventListener('resize', fitShell);
document.addEventListener('visibilitychange', () => { if (!document.hidden) fitShell(); });
[250, 1000, 2500].forEach((ms) => setTimeout(fitShell, ms));       // phones settle their bars after launch

// ── no accidental zoom ───────────────────────────────────────────────────────
// CSS touch-action switches off double-tap and pinch zoom; this covers Safari versions that ignore it.
document.addEventListener('gesturestart', (e) => e.preventDefault());

// ── pull down to refresh ─────────────────────────────────────────────────────
const ptr = $('#ptr');
const PULL_AT = 72;
let pull = null, refreshing = false;

async function refresh() {
  const stamp = () => [D.profile, D.papers, D.grants].map((x) => x?.generated_at).join();
  const before = stamp();
  let newVersion = false;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      reg.addEventListener('updatefound', () => { newVersion = true; }, { once: true });
      await reg.update().catch(() => {});
    }
  } catch { /* no service worker: data only */ }
  await loadAll(true);
  loadedAt = Date.now();
  freshness();
  tabBadges();
  route();
  if (newVersion) { toast('New version — reloading'); setTimeout(() => location.reload(), 900); return; }
  toast(!navigator.onLine ? 'Offline — showing the saved edition' : stamp() === before ? `Up to date · ${ctx.updatedLine.replace('Built', 'built')}` : 'Updated');
}

// Coming back to the app after a while: fetch the latest edition quietly if you are at the top.
let loadedAt = Date.now();
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || refreshing || Date.now() - loadedAt < 2 * 36e5 || scroller.scrollTop > 40 || !sheet.hidden) return;
  loadedAt = Date.now();
  await loadAll(true);
  freshness();
  tabBadges();
  route();
});

scroller.addEventListener('touchstart', (e) => {
  const ok = !refreshing && sheet.hidden && scroller.scrollTop <= 2 && e.touches.length === 1
    && !e.target.closest('.chart') && e.target !== document.activeElement;
  pull = ok ? { x: e.touches[0].clientX, y: e.touches[0].clientY, d: 0, on: false } : null;
}, { passive: true });
scroller.addEventListener('touchmove', (e) => {
  if (!pull) return;
  const dx = e.touches[0].clientX - pull.x, dy = e.touches[0].clientY - pull.y;
  if (!pull.on) {
    if (dy < -6 || Math.abs(dx) > 14 || scroller.scrollTop > 2) { pull = null; return; }   // scrolling or swiping instead
    if (dy < 10) return;
    pull.on = true;
  }
  pull.d = Math.max(0, Math.min(120, dy * 0.5));
  ptr.classList.remove('settle');
  ptr.style.opacity = String(Math.min(1, pull.d / 36));
  ptr.style.transform = `translateY(${pull.d - 52}px)`;
  ptr.firstElementChild.style.transform = `rotate(${Math.round(pull.d * 3.2)}deg)`;
}, { passive: true });
const endPull = async () => {
  if (!pull) return;
  const go = pull.on && pull.d >= PULL_AT;
  pull = null;
  ptr.classList.add('settle');
  ptr.firstElementChild.style.transform = '';
  if (!go) { ptr.style.opacity = '0'; ptr.style.transform = ''; return; }
  refreshing = true;
  ptr.classList.add('busy');
  ptr.style.opacity = '1';
  ptr.style.transform = 'translateY(16px)';
  try { await refresh(); } finally {
    ptr.classList.remove('busy');
    ptr.style.opacity = '0';
    ptr.style.transform = '';
    refreshing = false;
  }
};
scroller.addEventListener('touchend', endPull);
scroller.addEventListener('touchcancel', endPull);

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
