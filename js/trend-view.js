/**
 * Visitors by month in the province in view (time-series plan TS-21), read with the shared trend module (citymeter-shell,
 * js/shell/trend.js) the way every demo reads a series. The file is CityMETER · Administrative Area's shared one
 * (`data/trend/visitors.json`: the Ministry of Tourism and Sports' visitors per province, 24 months, the months the
 * ministry still marks preliminary shaded), read by its address beside this page (time-series plan OD-T7) — no
 * production call, no copy in this repository. The file is optional: a site that does not carry it does not offer the
 * section. It holds provinces only (a visit is counted in every province a person visits, so there is no country
 * total): a district shows its province, the country view shows nothing. The season chart shows the latest 12 months
 * against the 12 before; its source joins the view's one provenance line. No caveat on screen: what the file counts
 * (visits, not people) is the measure's own name, and the rest is in DATA_METHOD.md.
 */
import {summaryText, chartHtml, badgeHtml, tableHtml, direction, dateLabel, TREND_SCHEMA} from './shell/trend.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

/** The address of Administrative Area's shared visitors file, relative to this page (its own directory). */
export const VISITORS_FILE = '../administrativearea/data/trend/visitors.json';

const STATES = ['measured', 'measured_zero', 'no_data', 'out_of_scope', 'suppressed', 'not_yet'];
/** What this page relies on in a trend file: the schema, the measure, a segment, every point a [period, value, state]. */
export function validTrend(doc) {
  if (!doc || doc.schema !== TREND_SCHEMA || !doc.measure?.id || !doc.time?.start || !Array.isArray(doc.segments) || !doc.segments.length) return false;
  return Object.entries(doc.areas || {}).every(([at, points]) => /^(TH|[A-Z]{2,4}(\/[A-Z]\/[0-9A-Za-z-]+)*)$/.test(at) && Array.isArray(points)
    && points.every(p => Array.isArray(p) && /^\d{4}(-\d{2})?$/.test(p[0]) && STATES.includes(p[2])
      && ((p[2] === 'measured' || p[2] === 'measured_zero') ? Number.isFinite(p[1]) : p[1] === null) && (p[2] !== 'measured_zero' || p[1] === 0)));
}

/** The province whose visitors a view shows: the province filter or the district's province; '' for the country. */
export const visitorsAt = ({province = '', area = null} = {}) => (area?.province || province || '');

/**
 * The visitors reading of a province: the question, the sentence, the season chart, the badge and the table behind
 * “ดูเป็นตาราง”. '' when the file holds no row for the province (the section is then left out, never drawn empty).
 */
export function visitorsBlock(doc, at, {lang = 'th', nameOf = a => a} = {}) {
  if (!validTrend(doc) || !at || !doc.areas?.[at]) return '';
  const e = lang === 'en';
  const question = e ? doc.display?.questionEn : doc.display?.question;
  return `<div class="trend" data-schema="${TREND_SCHEMA}" data-measure="${esc(doc.measure.id)}" data-scale="${esc(doc.display?.scale || 'landometer-series-10-v8')}">`
    + (question ? `<p class="trend-question">${esc(question)}</p>` : '')
    + `<p class="trend-summary">${esc(summaryText(doc, at, {lang, nameOf}))}</p>`
    + chartHtml(doc, at, {lang, nameOf})
    + badgeHtml(direction(doc, at, {}), {lang})
    + `<details class="trend-table-fold"><summary>${e ? 'Show as a table' : 'ดูเป็นตาราง'}</summary>${tableHtml(doc, at, {lang, nameOf})}</details>`
    + '</div>';
}

/**
 * The file's part of the provenance line: “ผู้เยี่ยมเยือนรายเดือน: กระทรวงการท่องเที่ยวและกีฬา ผ่าน CityMETER
 * Administrative Area อ่าน 12 ธ.ค. 2569” (the research sheet behind the file is method, kept for DATA_METHOD.md).
 */
export function visitorsSource(doc, {lang = 'th'} = {}) {
  if (!validTrend(doc)) return '';
  const e = lang === 'en';
  const provider = String(doc.source?.name || '').split(' · ')[0];
  const read = dateLabel(doc.source?.retrievedAt || '', lang);
  return e ? `Monthly visitors: ${provider === 'กระทรวงการท่องเที่ยวและกีฬา' ? 'Ministry of Tourism and Sports' : provider} through CityMETER Administrative Area, read ${read}`
    : `ผู้เยี่ยมเยือนรายเดือน: ${provider} ผ่าน CityMETER Administrative Area อ่าน ${read}`;
}
