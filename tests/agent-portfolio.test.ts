import test from 'node:test';
import assert from 'node:assert/strict';
import {authorizeSelection,allowedSummaryIds,profileGaps} from '../lib/agent-portfolio';
const org={id:'mine',name:'Example',profileStatus:'ACTIVE',state:'IN',missionStatement:'Research',orgType:'FOR_PROFIT'};
test('selected organizations are isolated and deduplicated',()=>assert.deepEqual(authorizeSelection(['mine','mine'],[org]),['mine']));
test('foreign and incomplete organizations cannot run',()=>{assert.throws(()=>authorizeSelection(['other'],[org]));assert.throws(()=>authorizeSelection(['mine'],[{...org,profileStatus:'PENDING_OWNER_CONFIRMATION'}]));assert.throws(()=>authorizeSelection(['mine'],[{...org,state:null}]));assert.throws(()=>authorizeSelection([],[]));});
test('read-only scope is explicit and intersects current access',()=>{assert.deepEqual(allowedSummaryIds(undefined,['mine']),[]);assert.deepEqual(allowedSummaryIds('mine,foreign,mine',['mine']),['mine']);});
test('missing facts are visible, never inferred',()=>assert.deepEqual(profileGaps({...org,state:null,missionStatement:null}),['State','Mission / funding purpose']));
