import test from "node:test";
import assert from "node:assert/strict";
import {generateFundingScout} from "../lib/funding-scout";
test("school profiles get education topics without Indiana or software assumptions",()=>{
 const report=generateFundingScout({name:"Ohio School",orgType:"SCHOOL_K12",state:"OH",missionStatement:"Support student literacy and teacher learning"});
 assert.ok(report.searchStrategies.some(s=>s.term==="education"));
 assert.ok(!report.searchStrategies.some(s=>s.term==="technology"));
 assert.ok(!report.sourceBuckets.some(s=>s.name.includes("Indiana")||s.name.includes("Rush")));
 assert.ok(!JSON.stringify(report).includes("NoCapsAI"));
});
test("nonprofit arts and farming businesses retain their own topics",()=>{
 const arts=generateFundingScout({name:"Arts charity",orgType:"NONPROFIT_501C3",state:"CA",programsServices:"Community arts and cultural programming"});
 assert.ok(arts.searchStrategies.some(s=>s.term==="arts"));
 const farm=generateFundingScout({name:"Farm LLC",orgType:"SMALL_BUSINESS",state:"IN",programsServices:"Agriculture and food production"});
 assert.ok(farm.searchStrategies.some(s=>s.term==="agriculture and food"));
 assert.ok(!farm.searchStrategies.some(s=>s.term==="technology"));
 assert.equal(farm.fundingBuckets,undefined);
});
test("an empty individual profile has no invented mission or corporate identity",()=>{
 const r=generateFundingScout({name:"Student",orgType:"INDIVIDUAL"});
 assert.equal(r.searchStrategies.length,0);
 assert.ok(!r.disqualifierIntro.includes("for-profit"));
});
