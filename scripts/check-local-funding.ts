import assert from "node:assert/strict";
import { PROGRAMS } from "@/lib/funding-discovery/catalog";
import { discoverPrograms, fitProgram, matchesQuery, trackedFor, programAvailability, checkSource, visiblePageText } from "@/lib/funding-discovery/discover";
const org = { name: "Example business", orgType: "SMALL_BUSINESS", state: "IN", city: "Rushville", missionStatement: "AI consulting and software automation for local small businesses" };
const now = new Date("2026-12-09T12:00:00Z");
const program = (id: string) => PROGRAMS.find(p => p.id === id)!;
const fakeFetch: typeof fetch = async input => {
  const p = PROGRAMS.find(p => p.sourceUrl === input)!;
  return new Response(`<html><body>${p.evidence.join(" <p> ")}</body></html>`, { headers: {"content-type":"text/html"} });
};
async function main() {
  const results = await discoverPrograms(org, [{ id:"owned",status:"SUBMITTED",title:"Shophand Small Business Boost Grant",sourceUrl:"https://www.shophand.com/older-cycle" }], now, fakeFetch);
  assert.equal(results.results.length, PROGRAMS.length);
  assert.equal(results.results[0].program.id, "business-freedom");
  assert.equal(results.results[0].fit, "Potential direct fit");
  assert.ok(matchesQuery(results.results[0], "Find AI startup grants in Indiana", "IN"));
  assert.ok(matchesQuery(results.results[0], "software", "IN"));
  assert.equal(matchesQuery(results.results[0], "marine fisheries", "IN"), false);
  for (const query of ["school education grants in Indiana", "food assistance in Rushville", "marine fisheries in Indiana"]) {
    assert.equal(results.results.some(r => r.program.forProfitOnly && matchesQuery(r, query, "IN")), false, 'Geography must not substitute unrelated technology or business results');
  }
  assert.equal(results.results.find(r=>r.program.id==='shophand')!.tracked[0].id, 'owned');
  assert.equal(trackedFor(program('verizon'), [{id:'v',status:'SUBMITTED',title:'Verizon Small Business Digital Ready $10,000 National Grant',sourceUrl:'https://lisc.org/grants'}]).length, 1);
  assert.equal(trackedFor(program('verizon'), [{id:'other',status:'DRAFTING',title:'Unrelated program',sourceUrl:'https://example.org'}]).length, 0);
  console.log('PASS Broad business eligibility, natural-language search and duplicate recognition');
  assert.equal(fitProgram(program('rushville-loan'), org).fit, 'Potential direct fit');
  assert.equal(fitProgram(program('rushville-loan'), {...org,city:'Indianapolis'}).fit, 'Conditional project fit');
  assert.equal(fitProgram(program('intap'), {...org,state:'OH'}).fit, 'Profile mismatch');
  assert.equal(fitProgram(program('business-freedom'), {...org,orgType:'NONPROFIT_501C3'}).fit, 'Profile mismatch');
  assert.equal(fitProgram(program('awesome-disability'), org).fit, 'Conditional project fit');
  assert.ok(fitProgram(program('awesome-disability'), org).gaps.some(g=>g.includes('does not establish')));
  assert.equal(program('elevate').kind,'Investment'); assert.equal(program('rushville-loan').kind,'Loan');
  assert.equal(fitProgram(program('nea-student-success'), org).fit, 'Profile mismatch');
  assert.equal(fitProgram(program('nea-student-success'), {...org,orgType:'SCHOOL'}).fit, 'Conditional project fit');
  assert.equal(programAvailability(program('walmart-spark-good'),now),'Needs recheck');
  assert.equal(programAvailability(program('nea-student-success'),now),'Open application');
  assert.equal(programAvailability(program('nea-student-success'),new Date('2027-02-19T00:00:00Z')),'Closed / upcoming');
  console.log('PASS Geographic rules, for-profit eligibility and conditional project fit without identity inference');
  assert.equal(programAvailability(program('business-freedom'),new Date('2027-01-01T04:59:59Z')),'Needs recheck');
  assert.equal(programAvailability(program('business-freedom'),new Date('2027-01-01T05:00:00Z')),'Closed / upcoming');
  assert.equal(programAvailability(program('awesome-disability'),new Date('2026-12-10T20:00:00Z')),'Open application');
  assert.equal(programAvailability(program('awesome-disability'),new Date('2026-12-11T12:00:00Z')),'Closed / upcoming');
  assert.equal(programAvailability(program('shophand'),new Date('2027-02-01T12:00:00Z')),'Needs recheck');
  assert.equal(programAvailability(program('intap'),now),'Closed / upcoming');
  assert.equal(programAvailability(program('verizon'),now),'Closed / upcoming');
  console.log('PASS Known deadlines, monthly windows and stale-review expiry');
  const failed = await discoverPrograms(org, [], now, async()=>{throw new Error('outage')});
  assert.equal(failed.results.length,PROGRAMS.length);
  assert.equal(failed.results.find(r=>r.program.id==='business-freedom')!.availability,'Needs recheck');
  assert.equal(failed.results.find(r=>r.program.id==='intap')!.availability,'Closed / upcoming');
  assert.equal(await checkSource(program('business-freedom'),async()=>new Response('<html>Maintenance</html>',{headers:{'content-type':'text/html'}})), 'Evidence not found');
  assert.equal(await checkSource(program('business-freedom'),async()=>new Response('blocked',{status:403})), 'Unavailable');
  assert.equal(visiblePageText('<script>applications open</script><p>Closed</p>'),'closed');
  console.log('PASS Outage and changed-page handling preserves leads without claiming open applications');

}
main().catch(e=>{console.error(e);process.exitCode=1});
