// Interactive DOM regression checks. All network calls are fixtures, never production requests.
process.env.TSX_TSCONFIG_PATH = require('node:path').join(__dirname, '../tsconfig.tests.json');
require('tsx/cjs');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/search' });
global.window = dom.window;
global.document = dom.window.document;
Object.defineProperty(global, 'navigator', { value: dom.window.navigator, configurable: true });
global.HTMLElement = dom.window.HTMLElement;
global.self = dom.window;
global.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { GrantSearchBox } = require('../components/search/grant-search-box.tsx');
const { discoverPrograms } = require('../lib/funding-discovery/discover.ts');
const { PROGRAMS } = require('../lib/funding-discovery/catalog.ts');
let localFixture = {organization:'Test org',results:[],coverage:PROGRAMS.length,reviewedOn:'2026-12-09',checkedAt:'2026-12-09T12:00:00Z'};
const { FundingScoutView } = require('../components/funding-scout/funding-scout-view.tsx');
const container = document.getElementById('root');
const root = createRoot(container);
let calls = [];
let respond;
global.fetch = async (url, options) => {
  if (url === "/api/funding/discover") return new Response(JSON.stringify(localFixture));
  const body = JSON.parse(options.body);
  calls.push({ url, body, signal: options.signal });
  return respond(body);
};
const item = (id) => ({ externalId: id, title: `Source result ${id} — suicide prevention and artificial intelligence`, funder: 'Test agency', description: 'Source description: suicide prevention and artificial intelligence', sourceUrl: `https://www.grants.gov/search-results-detail/${id}`, status: 'posted', deadline: null, awardMin: null, awardMax: null, eligibility: [], category: 'Federal funding', detailsAvailable: true });
const result = (q, items = [item('123')], nextOffset = null) => ({ opportunities: items, totalFound: items.length, originalQuery: q.query, searchedQuery: q.query, applicant: q.applicant, checkedAt: '2026-12-09T12:00:00Z', nextOffset, warnings: [] });
const ok = (body) => new Response(JSON.stringify(body));
const button = text => Array.from(container.querySelectorAll('button')).find(x => x.textContent.trim() === text);
const click = async text => {
  const element = button(text);
  assert.ok(element, `Button missing: ${text}`);
  assert.equal(element.disabled, false, `Button unexpectedly disabled: ${text}`);
  await act(async () => { element.dispatchEvent(new window.MouseEvent('click', { bubbles: true })); });
};
const render = async (component, props) => { await act(async () => root.render(React.createElement(component, props))); };

async function main() {
  respond = q => ok(result(q, [item('123')], 1));
  await render(GrantSearchBox, {});
  assert.equal(calls.length, 0, 'No surprise request before user searches');
  await click('opioid');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/grants/discover');
  assert.equal(calls[0].body.query, 'opioid');
  assert.ok(container.textContent.includes('Source result 123'));
  assert.ok(container.textContent.includes('Not provided — check announcement'));
  assert.equal(container.textContent.includes('No federal matches'), false);
  console.log('PASS Suggested topic performs live search and displays direct results');

  respond = q => ok(result(q, [item('124')], null));
  await click('Load more results');
  assert.equal(calls[1].body.offset, 1);
  assert.ok(container.textContent.includes('Source result 123'));
  assert.ok(container.textContent.includes('Source result 124'));
  console.log('PASS Pagination appends results without losing the first page');

  respond = () => new Response(JSON.stringify({ error: 'Provider unavailable' }), { status: 502 });
  await click('mental health');
  assert.ok(container.querySelector('[role="alert"]'));
  assert.equal(container.textContent.includes('No federal matches'), false);
  assert.equal(container.textContent.includes('Source result 123'), false);
  respond = q => ok(result(q, []));
  await click('Retry search');
  assert.ok(container.textContent.includes('No federal matches for this search'));
  assert.equal(container.querySelector('[role="alert"]'), null);
  console.log('PASS Provider failure stays distinct from genuine zero results and retry recovers');

  let resolveOld;
  respond = q => q.query === 'old' ? new Promise(resolve => { resolveOld = resolve; }) : ok(result(q, [item('999')]));
  await render(GrantSearchBox, { initialQuery: 'old', autoSearch: true });
  const oldCall = calls.at(-1);
  await render(GrantSearchBox, { initialQuery: 'new', autoSearch: true });
  assert.equal(oldCall.signal.aborted, true);
  await act(async () => resolveOld(ok(result(oldCall.body, [item('000')]))));
  assert.ok(container.textContent.includes('Source result 999'));
  assert.equal(container.textContent.includes('Source result 000'), false);
  console.log('PASS A late response cannot overwrite a newer search');

  respond = q => ok(result(q));
  const org = { name: 'Test nonprofit', orgType: 'NONPROFIT_501C3', missionStatement: 'Suicide prevention and mental health outreach', profileCompleteness: 90 };
  await render(FundingScoutView, { org });
  const before = calls.length;
  await click('Run Funding Scout');
  assert.equal(calls.length, before + 1);
  assert.equal(calls.at(-1).body.query, 'suicide prevention');
  assert.equal(calls.at(-1).body.applicant, 'nonprofit');
  assert.ok(container.textContent.includes('Source result 123'));
  assert.ok(container.textContent.includes('Funding plan and research sources'));
  console.log('PASS Funding Scout runs a profile-based live search alongside its research plan');

  await render(FundingScoutView, { org: { name: 'Test company', orgType: 'SMALL_BUSINESS', missionStatement: 'AI automation and software' } });
  assert.equal(container.textContent.includes('Source result 123'), false);
  await click('Run Funding Scout');
  assert.equal(calls.at(-1).body.query, 'artificial intelligence');
  assert.equal(calls.at(-1).body.applicant, 'business');
  console.log('PASS Switching organization clears old results and uses the new applicant category');
  respond = q => ok(result(q, [
    { ...item('200'), title: 'Clinical vision research', description: 'artificial intelligence in clinical trials' },
    { ...item('201'), title: 'Artificial intelligence innovation' },
    { ...item('202'), title: 'Youth sports', description: 'Recreation only' },
  ]));
  await render(GrantSearchBox, { initialQuery: 'technology', profile: { name: 'Example business', orgType: 'SMALL_BUSINESS', missionStatement: 'AI and automation technology' }, initialApplicant: 'business' });
  await click('Search current opportunities');
  assert.ok(container.textContent.includes('Artificial intelligence innovation'));
  assert.equal(container.textContent.includes('Clinical vision research'), true);
  assert.equal(container.textContent.includes('Youth sports'), true);
  assert.ok(container.textContent.includes('Profile review is separate from your search'));
  await act(async () => container.querySelector('input[type=checkbox]').click());
  assert.equal(container.textContent.includes('Clinical vision research'), false);
  assert.equal(container.textContent.includes('Youth sports'), false);
  console.log('PASS Manual search preserves all source keyword results; profile-only screening is opt-in');
  for (const [topic, applicant, title] of [
    ['education', 'school', 'School literacy and classroom learning'],
    ['food assistance', 'nonprofit', 'Community food assistance'],
    ['agriculture', 'all', 'Agriculture conservation support'],
  ]) {
    respond = q => ok(result(q, [{ ...item('300'), title, description: title }]));
    await render(GrantSearchBox, { initialQuery: topic, initialApplicant: applicant, autoSearch: true, profile: { name: 'Technology company', orgType: 'SMALL_BUSINESS', missionStatement: 'AI software' } });
    assert.equal(calls.at(-1).body.query, topic);
    assert.equal(calls.at(-1).body.applicant, applicant);
    assert.ok(container.textContent.includes(title), 'Different saved profile must not hide explicit search results');
    assert.equal(container.querySelector('input[type=checkbox]').checked, false);
  }
  console.log('PASS School, nonprofit food assistance and agriculture searches retain requested topics despite a technology profile');
  localFixture = await discoverPrograms({name:'Test org',orgType:'SCHOOL',state:'IN'},[],new Date('2026-12-09T12:00:00Z'),async u=>new Response(PROGRAMS.find(p=>p.sourceUrl===u).evidence.join(' '),{headers:{'content-type':'text/html'}}));
  await render(GrantSearchBox, {initialQuery:'school education', initialApplicant:'school', autoSearch:true, localCatalog:{organizationKey:'Test org',state:'IN'}});
  await click('Local & private programs');
  assert.equal(container.querySelectorAll('input[type=search]').length,1,'One query form across both sources');
  assert.ok(container.textContent.includes('NEA Foundation Student Success Grants'));
  assert.ok(container.textContent.includes('Walmart Spark Good Local Grants'));
  assert.equal(container.textContent.includes('Business Freedom Grant'),false,'School filter excludes commercial applicants');
  assert.ok(container.textContent.includes('Needs recheck'),'Conflicting official dates cannot become open');
  await click('Federal opportunities');
  assert.equal(container.querySelectorAll('input[type=search]').length,1);
  console.log('PASS One submitted query and applicant choice carry across federal and local/private sources');
  await act(async () => root.unmount());
  dom.window.close();
  console.log('9 interactive DOM regression checks passed. No real login, database or external API called.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
