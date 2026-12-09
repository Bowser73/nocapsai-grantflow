import test from "node:test";
import assert from "node:assert/strict";
import {extractFundingLinks, parseOfficialPage} from "../lib/opportunity-import";
test("discovery follows real same-host program links, excluding script, external and unsafe targets",()=>{
 const html = `<main><a href="/grants/school">School learning grants</a>
 <a href="/grants/school#apply">School grants</a>
 <a href="https://elsewhere.example/grants">External grants</a>
 <a href="javascript:alert(1)">Grant</a>
 <a href="/grants/file.pdf">Grant file</a>
 <a href="/donate">Donate to grants</a>
 <script><a href="/grants/fake">Fake grant</a></script></main>`;
 const links=extractFundingLinks(html,"https://foundation.example/funding");
 assert.equal(links.length,1);
 assert.equal(links[0].url,"https://foundation.example/grants/school");
 assert.equal(parseOfficialPage(html,"https://foundation.example/funding").links.length,1);
});
test("discovery bounds source links",()=>{
 const html=Array.from({length:100},(_,i)=>`<a href="/grants/${i}">Grant ${i}</a>`).join("");
 assert.equal(extractFundingLinks(html,"https://foundation.example/funding").length,40);
});

test("quoted angle brackets in attributes cannot leak into labels or promote newsletter links",()=>{
 const html = `<a href="/email-subscriptions.html" data-title="<h1>Funding Opportunities</h1>">Sign Up for Funding Alerts</a><a href="/grants/education" title="A > B">Education grants</a><a href="/our-grantees/">Our Grantees</a>`;
 assert.deepEqual(extractFundingLinks(html,"https://foundation.example/grants"),[{title:"Education grants",url:"https://foundation.example/grants/education"}]);
});

test("past awards, process pages and grantee stories are not discovered programs",()=>{
 const html=`<a href="/grants/awarded-grants.html">Explore recent grants</a><a href="/grants/grant-process.html">Get started</a><a href="/grants/grantee-stories.html">Explore stories</a><a href="/grants/active-funding-opportunities/education.html">Education</a>`;
 assert.deepEqual(extractFundingLinks(html,"https://foundation.example/grants"),[{title:"Education",url:"https://foundation.example/grants/active-funding-opportunities/education.html"}]);
});
