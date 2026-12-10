#!/usr/bin/env node
/**
 * Humanitix drift check.
 *
 * Compares the live Humanitix event list for the Acidity account against
 * assets/js/events-data.js (the single source of truth for the website) and
 * writes a Markdown report. It never edits events-data.js: curated fields
 * (poster, lineup, genres, early-bird timers) stay a human decision.
 *
 * Reports:
 *   MISSING   live on Humanitix, no matching ticketUrl in events-data.js
 *             (includes a paste-ready stub entry)
 *   ORPHAN    future events-data.js entry whose Humanitix URL is no longer
 *             a live, public event (cancelled, unpublished or slug changed)
 *   DATE      same Humanitix event, but the date differs from the file
 *
 * Usage:
 *   HUMANITIX_API_KEY=... node scripts/humanitix_drift.js [--out report.md]
 *   node scripts/humanitix_drift.js --fixture scripts/fixtures/humanitix-events.json --today 2026-12-07
 *
 * Exit codes: 0 = check ran (drift or not; see drift-report output),
 *             1 = could not run (missing key, API error, unexpected shape).
 * A failed run is deliberate: a silent pass would hide a broken sync.
 *
 * Outputs: the report file (default drift-report.md) and, when running in
 * GitHub Actions, `drift=true|false` appended to $GITHUB_OUTPUT.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const API_BASE = process.env.HUMANITIX_API_BASE || 'https://api.humanitix.com/v1';
const TZ = 'Australia/Melbourne';
// Humanitix events at the venue that Acidity does not organise, so the
// drift check skips them (Sound Sample Louis Armstrong Tribute).
const IGNORED_SLUGS = new Set(['wonderful-world-louis-armstrong-tribute-or-music-of-the-jazz-legend-and-superstar']);

function arg(name) {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : null;
}

function melbourneParts(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(d);
  const m = {};
  parts.forEach(p => { m[p.type] = p.value; });
  return { date: `${m.year}-${m.month}-${m.day}`, time: `${m.hour}:${m.minute}` };
}

function slugOf(url) {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.hostname !== 'events.humanitix.com') return null;
    return u.pathname.replace(/^\/+|\/+$/g, '').split('/')[0].toLowerCase() || null;
  } catch (e) {
    return null;
  }
}

// ---- Humanitix fetch --------------------------------------------------------

async function fetchAllEvents(apiKey) {
  const pageSize = 100;
  const all = [];
  for (let page = 1; page <= 20; page++) {
    const url = `${API_BASE}/events?page=${page}&pageSize=${pageSize}&inFutureOnly=true`;
    const res = await fetch(url, { headers: { 'x-api-key': apiKey, accept: 'application/json' } });
    if (!res.ok) {
      const body = (await res.text()).slice(0, 300);
      throw new Error(`Humanitix API ${res.status} ${res.statusText} for ${url.replace(apiKey, '***')}: ${body}`);
    }
    const json = await res.json();
    const list = Array.isArray(json) ? json : json.events;
    if (!Array.isArray(list)) {
      throw new Error(`Unexpected Humanitix response shape (no events array). Keys: ${Object.keys(json || {}).join(', ')}`);
    }
    all.push(...list);
    const total = typeof json.total === 'number' ? json.total : null;
    if (list.length < pageSize || (total !== null && all.length >= total)) break;
  }
  return all;
}

// Normalise whatever Humanitix returns into { slug, url, name, live, dates:[{date,time,endTime}] }
function normaliseEvent(ev) {
  const url = ev.url || (ev.slug ? `https://events.humanitix.com/${ev.slug}` : null);
  const slug = slugOf(url) || (ev.slug ? String(ev.slug).toLowerCase() : null);
  const rawDates = [];
  if (Array.isArray(ev.dates) && ev.dates.length) rawDates.push(...ev.dates);
  else if (Array.isArray(ev.eventDates) && ev.eventDates.length) rawDates.push(...ev.eventDates);
  else if (ev.startDate) rawDates.push({ startDate: ev.startDate, endDate: ev.endDate });
  const dates = rawDates.map(d => {
    const s = melbourneParts(d.startDate);
    const e = d.endDate ? melbourneParts(d.endDate) : null;
    return s ? { date: s.date, time: s.time, endTime: e ? e.time : null } : null;
  }).filter(Boolean);
  const live = ev.public !== false && ev.published !== false && ev.suspended !== true && ev.deleted !== true;
  return { slug, url, name: ev.name || slug, live, dates };
}

// ---- Compare ----------------------------------------------------------------

function stubFor(ev, d) {
  const idSlug = (ev.slug || 'event').replace(/-or-.*$/, '').slice(0, 40);
  const lines = [
    '  {',
    `    id: '${idSlug}-${d.date.slice(5).replace('-', '')}',`,
    `    dateStart: '${d.date}',`,
    `    title: '${String(ev.name).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}',`,
    `    genres: [],  // TODO`,
    `    music: '${d.time}',`
  ];
  if (d.endTime) lines.push(`    timeEnd: '${d.endTime}',`);
  lines.push(
    "    status: 'ticketed',  // TODO: 'free' + ctaType 'rsvp' if free entry",
    "    ctaType: 'book',",
    `    ticketUrl: '${ev.url}',`,
    '    poster: null,  // TODO: add poster path',
    "    calType: 'session',",
    '    isPublic: true',
    '  },'
  );
  return lines.join('\n');
}

function compare(venueEvents, humanitixEvents, today) {
  const live = humanitixEvents.filter(e => e.slug && e.live);
  const liveBySlug = new Map(live.map(e => [e.slug, e]));
    // Skip events Acidity does not organise (see IGNORED_SLUGS above).
    const checkedLive = live.filter(ev => !IGNORED_SLUGS.has(ev.slug));
  const fileBySlug = new Map();
  venueEvents.forEach(v => {
    const s = slugOf(v.ticketUrl);
    if (!s) return;
    if (!fileBySlug.has(s)) fileBySlug.set(s, []);
    fileBySlug.get(s).push(v);
  });

  const missing = [];
  const orphans = [];
  const dateMismatches = [];

  checkedLive.forEach(ev => {
    const futureDates = ev.dates.filter(d => d.date >= today);
    if (!futureDates.length) return;
    const mine = fileBySlug.get(ev.slug) || [];
    if (!mine.length) {
      const sameDay = venueEvents.filter(v => futureDates.some(d => d.date === v.dateStart) && v.isPublic !== false);
      missing.push({ ev, dates: futureDates, sameDay });
      return;
    }
    // Multi-date events may only expose their first date; only flag single-date mismatches.
    if (ev.dates.length === 1) {
      mine.forEach(v => {
        const vEnd = v.dateEnd || v.dateStart;
        if (vEnd >= today && v.dateStart !== ev.dates[0].date) {
          dateMismatches.push({ ev, file: v, humanitixDate: ev.dates[0].date });
        }
      });
    } else {
      // Multi-date: a file entry on a date Humanitix doesn't list is still suspicious.
      const known = new Set(ev.dates.map(d => d.date));
      mine.forEach(v => {
        if (v.dateStart >= today && !known.has(v.dateStart)) {
          dateMismatches.push({ ev, file: v, humanitixDate: [...known].join(', ') });
        }
      });
    }
  });

  venueEvents.forEach(v => {
    const s = slugOf(v.ticketUrl);
    const end = v.dateEnd || v.dateStart;
    if (!s || end < today) return;
    if (v.ticketStatus === 'cancelled' || v.ticketStatus === 'sold-out') return;
    if (!liveBySlug.has(s)) orphans.push(v);
  });

  return { missing, orphans, dateMismatches };
}

function buildReport(result, meta) {
  const { missing, orphans, dateMismatches } = result;
  const drift = missing.length + orphans.length + dateMismatches.length > 0;
  const out = [];
  out.push(`# Humanitix drift check — ${meta.today}`);
  out.push('');
  out.push(`Checked ${meta.humanitixCount} live Humanitix events against ${meta.fileCount} entries in \`assets/js/events-data.js\`.`);
  out.push('');
  if (!drift) {
    out.push('No drift found. The website programme matches Humanitix.');
    return { drift, text: out.join('\n') + '\n' };
  }

  if (missing.length) {
    out.push(`## Missing from the website (${missing.length})`);
    out.push('On Humanitix but not in `events-data.js`. Until added, the availability calendar shows these dates as open for enquiry.');
    out.push('');
    missing.forEach(({ ev, dates, sameDay }) => {
      out.push(`### ${ev.name}`);
      out.push(`- ${ev.url}`);
      out.push(`- Dates: ${dates.map(d => `${d.date} ${d.time}${d.endTime ? '–' + d.endTime : ''}`).join('; ')}`);
      if (sameDay.length) out.push(`- Same-date entry already in file (different URL?): ${sameDay.map(v => v.id).join(', ')}`);
      out.push('');
      out.push('```js');
      dates.forEach(d => out.push(stubFor(ev, d)));
      out.push('```');
      out.push('');
    });
  }

  if (orphans.length) {
    out.push(`## In the file but not live on Humanitix (${orphans.length})`);
    out.push('Future entries whose Humanitix URL is no longer a live, public event. Cancelled, unpublished, or the URL changed.');
    out.push('');
    orphans.forEach(v => out.push(`- \`${v.id}\` (${v.dateStart}) — ${v.ticketUrl}`));
    out.push('');
  }

  if (dateMismatches.length) {
    out.push(`## Date differs (${dateMismatches.length})`);
    out.push('');
    dateMismatches.forEach(m => out.push(`- \`${m.file.id}\`: file says ${m.file.dateStart}, Humanitix says ${m.humanitixDate} — ${m.ev.url}`));
    out.push('');
  }

  out.push('---');
  out.push('After editing `events-data.js`, bump the `?v=` string on its `<script>` tag in `index.html` and `events.html` so returning visitors get the new data.');
  return { drift, text: out.join('\n') + '\n' };
}

// ---- main -------------------------------------------------------------------

async function main() {
  const fixture = arg('--fixture');
  const outPath = arg('--out') || 'drift-report.md';
  const today = arg('--today') || melbourneParts(new Date().toISOString()).date;

  let raw;
  if (fixture) {
    raw = JSON.parse(fs.readFileSync(fixture, 'utf8'));
    raw = Array.isArray(raw) ? raw : raw.events;
  } else {
    const key = process.env.HUMANITIX_API_KEY;
    if (!key) {
      throw new Error('HUMANITIX_API_KEY is not set. Add it as a repository secret (Settings > Secrets and variables > Actions).');
    }
    raw = await fetchAllEvents(key);
  }

  const venueEvents = require(path.resolve(__dirname, '../assets/js/events-data.js'));
  const humanitixEvents = raw.map(normaliseEvent);
  const result = compare(venueEvents, humanitixEvents, today);
  const report = buildReport(result, {
    today,
    humanitixCount: humanitixEvents.filter(e => e.live).length,
    fileCount: venueEvents.length
  });

  fs.writeFileSync(outPath, report.text);
  process.stdout.write(report.text);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `drift=${report.drift}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, report.text);
}

main().catch(err => {
  console.error(`Humanitix drift check could not run: ${err.message}`);
  process.exit(1);
});
