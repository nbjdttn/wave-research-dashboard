// "Today" — the front page: what is new in papers and funding since you last looked.
import { esc, icon, longToday, daysTo, num, plural, fmtDate, safeUrl } from './util.js';
import { storyHTML, oppRow, isLive, citationTrend, paperIndex } from './cards.js';
import { sparkline } from './charts.js';
import { mountWave } from './wave.js';

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };

export function renderToday(root, D, ctx) {
  let stopSea = null;
  const draw = () => {
    const { profile, papers, grants } = D;
    const feed = (papers?.papers || []).filter((p) => !ctx.away.papers.has(p.id));          // archived items stay off this page
    const newDays = papers?.new_days || 10;
    const isNew = (p) => { const d = daysTo(p.news_date); return d != null && d >= -newDays; };
    const fresh = feed.filter(isNew).sort((a, b) => b.score - a.score);
    const stories = fresh.filter((p) => !p.cites?.length);
    const citing = feed.filter((p) => p.cites?.length).sort((a, b) => (b.news_date || '').localeCompare(a.news_date || '') || b.score - a.score);
    const citingNew = citing.filter(isNew);
    const opps = (grants?.opportunities || []).filter((o) => isLive(o) && !ctx.away.grants.has(o.id));
    const deadlines = opps.filter((o) => o.bucket === 'deadline').sort((a, b) => a.closes.localeCompare(b.closes));
    const newOpps = opps.filter((o) => o.is_new);
    const prepare = opps.filter((o) => o.bucket === 'prepare');
    const next = deadlines[0];
    const nextDays = next ? daysTo(next.closes) : null;
    const m = profile?.metrics;
    const first = (profile?.researcher?.short_name || '').split(' ')[0];
    const own = Object.fromEntries((profile?.publications || []).map((p) => [p.id, p.title]));
    const ownTitle = (id) => own[id];

    const lead = stories[0];
    const rest = stories.slice(1, 6);
    const sea = stopSea && root.querySelector('#mast-wave');     // a redraw keeps the sea that is already running
    root.innerHTML = `
      <header class="masthead">
        <div class="mast-date">${esc(longToday())}</div>
        <h1 class="mast-title">${esc(greeting())}${first ? `, <em>${esc(first)}</em>` : ''}</h1>
        <div class="mast-wave" id="mast-wave"></div>
        <nav class="ticker" aria-label="Today at a glance">
          <a href="#papers"><b>${num(stories.length)}</b><span>new papers</span></a>
          <a href="#papers/citing"><b>${num(citingNew.length || citing.length)}</b><span>${citingNew.length ? 'new citations' : 'recent citations'}</span></a>
          <a href="#funding"><b>${num(opps.length)}</b><span>funding calls</span></a>
          <a href="#funding">${next ? `<b>${nextDays === 0 ? 'Today' : `${num(nextDays)} d`}</b><span>next deadline</span>` : '<b>–</b><span>no deadline</span>'}</a>
        </nav>
      </header>
      ${briefingHTML(D.briefing, ctx, D)}
      ${recordHTML(D)}

      <div class="cols split">
        <div>
          <section class="section" aria-labelledby="h-stories">
            <div class="section-head"><h2 class="eyebrow" id="h-stories">New papers<span class="count">${num(stories.length)}</span></h2><a class="more" href="#papers">All papers ${icon('arrow', 'xs')}</a></div>
            ${lead ? `<div class="stories">${[lead, ...rest].map((p) => storyHTML(p, { saved: ctx.papers.has(p.id), ownTitle, plain: true, showNew: false })).join('')}</div>`
              : `<div class="empty"><h3>No new papers this week</h3></div>`}
          </section>
        </div>

        <div>
          <section class="section" aria-labelledby="h-fund">
            <div class="section-head"><h2 class="eyebrow" id="h-fund">Funding desk</h2><a class="more" href="#funding">All funding ${icon('arrow', 'xs')}</a></div>
            ${fundingDesk(newOpps, deadlines, prepare, opps, grants)}
          </section>

          ${citing.length ? `<section class="section" aria-labelledby="h-cite">
            <div class="section-head"><h2 class="eyebrow" id="h-cite">Citing your work<span class="count">${num(citing.length)}</span></h2><a class="more" href="#papers/citing">All ${icon('arrow', 'xs')}</a></div>
            <div class="stories">${citing.slice(0, 3).map((p) => storyHTML(p, { saved: ctx.papers.has(p.id), ownTitle, abstract: false })).join('')}</div>
          </section>` : ''}

          ${m ? `<section class="section" aria-labelledby="h-num">
            <div class="section-head"><h2 class="eyebrow" id="h-num">Your numbers</h2><a class="more" href="#profile">Profile ${icon('arrow', 'xs')}</a></div>
            <div class="kpis" style="grid-template-columns:repeat(2,minmax(0,1fr))">
              <div class="card kpi"><div class="kpi-label">Citations</div><div class="kpi-value">${num(m.citations)}</div>
                <div class="kpi-delta">${citationTrend(profile)}</div>
                ${sparkline((profile.citations_by_year || []).map((c) => c.count))}</div>
              <div class="card kpi"><div class="kpi-label">h-index</div><div class="kpi-value">${num(m.h_index)}</div>
                <div class="kpi-delta">i10 ${num(m.i10_index)} · ${num(m.outputs)} outputs</div></div>
            </div>
            ${D.citations ? `<p class="scan"><a class="more" href="#profile/citations">${num(D.citations.totals.last_12_months)} citing papers this year · ${num(D.citations.totals.countries)} countries ${icon('arrow', 'xs')}</a></p>` : ''}
          </section>` : ''}
        </div>
      </div>

      <p class="scan" style="margin-top:28px">${esc(ctx.updatedLine || '')}</p>`;
    if (sea) root.querySelector('#mast-wave').replaceWith(sea);
    else stopSea = mountWave(root.querySelector('#mast-wave'));
  };
  ctx.onLeave(() => stopSea?.());
  ctx.redraw = draw;
  draw();
}

function fundingDesk(newOpps, deadlines, prepare, opps, grants) {
  if (!opps.length) {
    const pending = grants?.counts?.awaiting_review || 0;
    return `<div class="card pad"><div class="notice">${icon('info', 'sm')}<span>${pending
      ? `<b>${pending} calls awaiting review.</b>`
      : '<b>No calls selected yet.</b>'}</span></div></div>`;
  }
  const seen = new Set();
  const take = (list, n) => list.filter((o) => !seen.has(o.id)).slice(0, n).map((o) => { seen.add(o.id); return o; });
  const blocks = [];
  const a = take(deadlines, 3);
  if (a.length) blocks.push(['Next deadlines', a]);
  const b = take(newOpps, 3);
  if (b.length) blocks.push(['New', b]);
  const c = take(prepare.slice().sort((x, y) => (x.analysis.recurrence.next_expected_close || '9').localeCompare(y.analysis.recurrence.next_expected_close || '9')), 2);
  if (c.length) blocks.push(['Prepare ahead', c]);
  if (!blocks.length) blocks.push(['Always open', take(opps, 3)]);
  return `<div class="card pad">${blocks.map(([title, list], i) => `
    <h3 class="fact-label" style="margin:${i ? '18px' : '0'} 0 10px">${esc(title)}</h3>
    <div>${list.map(oppRow).join('')}</div>`).join('')}</div>`;
}

/** What the daily agent found: a headline and a few lines, shown for four days. */
function briefingHTML(B, ctx, D) {
  if (!B?.items?.length || daysTo(String(B.generated_at || '').slice(0, 10)) < -4) return '';
  const lines = B.items.map((it) => ({ it, paper: briefPaper(it, D, ctx) }));
  const archived = ({ it, paper }) => {
    if (paper) return ctx.away.papers.has(paper.id);
    const m = /^#funding\/(.+)$/.exec(it.url || '');
    return !!m && ctx.away.grants.has(decodeURIComponent(m[1]));
  };
  const items = lines.filter((l) => !archived(l));               // nothing the reader has archived
  if (!items.length) return '';
  const headline = archived(lines[0]) ? '' : B.headline;         // the headline speaks of the first item
  const ICON = { funding: 'spark', deadline: 'clock', paper: 'pdf', citation: 'quote', note: 'info' };
  const action = ({ it, paper }) => {
    if (paper) {                                                  // a paper opens in the app, where it can be read and kept
      paperIndex.set(paper.id, paper);
      const saved = ctx.papers.has(paper.id);
      return ` <a href="#papers/${encodeURIComponent(paper.id)}">Read</a><button class="brief-save" type="button" data-save-paper="${esc(paper.id)}" aria-pressed="${saved}" aria-label="Save to reading list">${icon('save', 'xs')}<span class="off">Save</span><span class="on">Saved</span></button>`;
    }
    if (!it.url) return '';
    const inApp = /^#[a-z]+(\/[\w.%-]+)?$/i.test(it.url);          // a screen of this app (#funding/<id>); safeUrl takes only https
    return ` <a href="${inApp ? esc(it.url) : safeUrl(it.url)}"${inApp ? '' : ' target="_blank" rel="noopener"'}>Open</a>`;
  };
  return `<section class="card briefing" aria-label="From your agent">
    <div class="record-top"><span class="kpi-label">From your agent · ${esc(fmtDate(String(B.generated_at).slice(0, 10)))}</span></div>
    ${headline ? `<h2>${esc(headline)}</h2>` : ''}
    <ul>${items.slice(0, 5).map((l) => `<li class="${l.it.important ? 'hot' : ''}">${icon(ICON[l.it.kind] || 'info')}
      <span><b>${esc(l.it.title)}</b>${esc(l.it.text || '')}${action(l)}</span></li>`).join('')}</ul>
  </section>`;
}

/** The paper a briefing line is about: named by #papers/<id>, or found by its link or DOI. */
function briefPaper(it, D, ctx) {
  const m = /^#papers\/(.+)$/.exec(it.url || '');
  if (!m && (it.kind !== 'paper' || !it.url)) return null;
  const all = [...(D.papers?.papers || []), ...ctx.papers.all()];
  if (m) return all.find((p) => p.id === decodeURIComponent(m[1])) || null;
  const key = (u) => String(u || '').trim().toLowerCase().replace(/^https?:\/\/(dx\.)?(www\.)?/, '').replace(/^doi\.org\//, '').replace(/\/+$/, '');
  const want = key(it.url);
  return all.find((p) => [p.url, p.pdf_url, p.doi, p.arxiv && `arxiv.org/abs/${p.arxiv}`].some((u) => u && key(u) === want)) || null;
}

/** The record at a glance: citations in large figures, who cites, four small numbers. */
function recordHTML(D) {
  const m = D.profile?.metrics;
  if (!m) return '';
  const t = D.citations?.totals;
  const KIND = [['independent', 'Independent', 'var(--series-1)'], ['collaborator', 'Co-authors', 'var(--series-2)'], ['self', 'Own', 'var(--series-3)']];
  const total = t ? KIND.reduce((a, [k]) => a + (t[k] || 0), 0) : 0;
  return `<section class="card record" aria-label="Your record">
    <a href="#profile/citations" aria-label="${num(m.citations)} citations: who cites you">
      <div class="record-top"><span class="kpi-label">Citations · all time</span>${m.citations_this_year ? `<span class="trend"><b>↗ +${num(m.citations_this_year)}</b> this year</span>` : ''}</div>
      <div class="bignum">${num(m.citations)}</div>
      ${total ? `<div class="segbar" role="img" aria-label="${KIND.map(([k, l]) => `${l} ${Math.round(((t[k] || 0) / total) * 100)}%`).join(', ')}">${KIND.filter(([k]) => t[k]).map(([k, , c]) => `<span style="flex:${t[k]};background:${c}"></span>`).join('')}</div>
      <div class="legend">${KIND.filter(([k]) => t[k]).map(([k, l, c]) => `<span><i style="background:${c}"></i>${l} ${Math.round((t[k] / total) * 100)}%</span>`).join('')}</div>` : ''}
    </a>
    <div class="ministats">
      <a href="#profile"><b>${num(m.h_index)}</b><span>h-index</span></a>
      <a href="#profile"><b>${num(m.i10_index)}</b><span>i10</span></a>
      <a href="#profile/publications"><b>${num(m.outputs)}</b><span>papers</span></a>
      <a href="#profile/citations"><b>${num(t?.citing_papers)}</b><span>citing papers</span></a>
    </div></section>`;
}
