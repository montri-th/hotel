/**
 * TS-21: visitors by month in the province in view, from Administrative Area's shared file (js/trend-view.js), the
 * section in the overview of a province and in a district (js/panel.js#visitorsSection), and its source in the view's
 * one provenance line. The fixture is three provinces of the shared file as read on 12 Dec 2026.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {load} from './helpers.js';
import {VISITORS_FILE, validTrend, visitorsAt, visitorsBlock, visitorsSource} from '../js/trend-view.js';
import {renderArea, renderOverview, visitorsSection, provenance} from '../js/panel.js';
import {buildAreaProfile, buildOverview, stationsOf} from '../js/profile-model.js';
import {summarizeAreaInsight, filterAreaRows} from '../js/area-insight.js';
import {summarize, unitWords} from '../js/model.js';

const DOC = JSON.parse(readFileSync(new URL('./fixtures/visitors-sample.json', import.meta.url), 'utf8'));
const text = html => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const NAMES = {BKK: 'กรุงเทพมหานคร', CMI: 'เชียงใหม่', PKT: 'ภูเก็ต'};
const nameOf = code => NAMES[code] || code;

test('the shared file is read by its address beside this page, never from production', () => {
  assert.equal(VISITORS_FILE, '../administrativearea/data/trend/visitors.json');
  assert.ok(validTrend(DOC));
  assert.ok(!validTrend({...DOC, schema: 'other'}));
  assert.ok(!validTrend({...DOC, areas: {CMI: [['2026-10', null, 'measured']]}}), 'a measured point carries a number');
  assert.ok(!validTrend({...DOC, areas: {CMI: [['2026-10', 0, 'no_data']]}}), 'missing is never 0');
});

test('a district shows its province, a province filter its province, the country nothing (the file has no country total)', () => {
  assert.equal(visitorsAt({area: {province: 'PKT'}}), 'PKT');
  assert.equal(visitorsAt({province: 'CMI'}), 'CMI');
  assert.equal(visitorsAt({}), '');
  assert.equal(DOC.areas.TH, undefined);
  assert.equal(visitorsBlock(DOC, 'TH', {nameOf}), '', 'no row → no section, never an empty chart');
  assert.equal(visitorsBlock(DOC, 'NAN', {nameOf}), '');
  assert.equal(visitorsBlock({...DOC, schema: 'x'}, 'CMI', {nameOf}), '', 'a file of the wrong shape is left out');
});

test('the season reading: latest 12 months against the 12 before, the badge and the table behind “ดูเป็นตาราง”', () => {
  const th = text(visitorsBlock(DOC, 'CMI', {nameOf}));
  assert.ok(th.includes('12 เดือนล่าสุด (พ.ย. 2568 – ต.ค. 2569) 12.31 ล้าน คน-ครั้ง จาก 11.95 ล้าน ใน 12 เดือนก่อน (+3.0%)'), th.slice(0, 300));
  assert.ok(th.includes('ดูเป็นตาราง') && th.includes('1,070,052'), 'the table holds every month');
  const html = visitorsBlock(DOC, 'CMI', {nameOf});
  assert.ok(html.includes('data-measure="visitors"') || html.includes(`data-measure="${DOC.measure.id}"`));
  assert.ok(!html.includes('trend-source'), 'no source line inside the block: the source joins the provenance line');
  const notes = [...html.matchAll(/class="trend-notes">([^<]*)</g)].map(m => m[1]);
  assert.deepEqual(notes, ['แท่งขอบประ: เดือนที่เป็นตัวเลขเบื้องต้น'], 'the only note is the chart\'s key for the preliminary months');
  const en = text(visitorsBlock(DOC, 'PKT', {lang: 'en', nameOf: c => ({PKT: 'Phuket'})[c] || c}));
  assert.ok(en.includes('latest 12 months (Nov 2025 – Oct 2026) 14.05 million visits, from 14.29 million in the 12 months before (−1.7%)'), en.slice(0, 300));
  assert.ok(en.includes('Show as a table') && !/[฀-๿]/.test(en), 'English carries no Thai');
});

test('the source of the file joins the provenance line, in the words of the file', () => {
  assert.equal(visitorsSource(DOC), 'ผู้เยี่ยมเยือนรายเดือน: กระทรวงการท่องเที่ยวและกีฬา ผ่าน CityMETER Administrative Area อ่าน 12 ธ.ค. 2569');
  assert.equal(visitorsSource(DOC, {lang: 'en'}), 'Monthly visitors: Ministry of Tourism and Sports through CityMETER Administrative Area, read 12 Dec 2026');
  const {data} = load();
  const ctx = {meta: data.meta, unit: unitWords('rooms')};
  const plain = text(provenance(ctx, 'เขตวัฒนา'));
  const withTrend = text(provenance({...ctx, trend: '<section></section>', trendSource: visitorsSource(DOC)}, 'เขตวัฒนา'));
  assert.ok(!plain.includes('ผู้เยี่ยมเยือน'));
  assert.ok(withTrend.includes('ผู้เยี่ยมเยือนรายเดือน: กระทรวงการท่องเที่ยวและกีฬา'), withTrend);
  assert.ok(!text(provenance({...ctx, trendSource: visitorsSource(DOC)}, 'เขตวัฒนา')).includes('ผู้เยี่ยมเยือน'), 'only when the view shows the section');
});

test('a district and a province overview carry the section before the one provenance line, with no caveat on screen', () => {
  const {data, index} = load();
  const rows = data.rows, metric = 'rooms';
  const html = visitorsBlock(DOC, 'BKK', {nameOf});
  const ctx = {meta: data.meta, unit: unitWords(metric), index, filtered: false, trend: visitorsSection(html, 'BKK'), trendSource: visitorsSource(DOC)};
  const area = renderArea(buildAreaProfile(rows, '1039', index, data.groups, {metric}), () => '#000', ctx);
  const insight = summarizeAreaInsight(rows, index, {metric});
  const overview = renderOverview({insight, summary: summarize(filterAreaRows(rows, new Set(insight.areaIds))), overview: buildOverview(rows, index, {province: 'BKK', groups: data.groups, metric}),
    focusMode: 'auto', provinces: [], unknownProvince: 0, province: 'BKK', stations: stationsOf(rows, metric), ctx});
  for (const [name, view] of Object.entries({area, overview})) {
    const t = text(view);
    assert.ok(t.includes('ผู้เยี่ยมเยือนกรุงเทพมหานคร') && t.includes('คน-ครั้งต่อเดือน'), `${name}: the heading names the province and the unit`);
    assert.ok(view.indexOf('trend-section') < view.indexOf('class="hint panel-foot provenance"'), `${name}: before the provenance line`);
    assert.equal((view.match(/class="hint panel-foot provenance"/g) || []).length, 1, `${name}: exactly one provenance line`);
    assert.ok(!/ไม่ใช่|ยังไม่ได้ตรวจ|อาจเป็น|ไม่ได้แปลว่า|ไม่ทราบช่วงเวลา|ยืนยันแล้ว|ค่าประมาณ|นับในยอดรวม/.test(t), `${name}: no caveat on screen`);
    assert.ok(!/ยอดขาย|อัตราการเข้าพัก|รายได้|ความหนาแน่น/.test(t), `${name}: no sales, occupancy, revenue or density claim`);
  }
  assert.equal(visitorsSection('', 'BKK'), '', 'nothing to show → no section');
});
