export type AgentOrganization = {id:string;name:string;profileStatus:string;state:string|null;missionStatement:string|null;orgType:string};
export function profileGaps(org:AgentOrganization){return [org.profileStatus!=='ACTIVE'?'Owner confirmation or activation':null,!org.state?'State':null,!org.missionStatement?.trim()?'Mission / funding purpose':null].filter((x):x is string=>!!x);}
export function authorizeSelection(ids:unknown,orgs:AgentOrganization[]){
 if(!Array.isArray(ids)||!ids.length||ids.length>20||ids.some(id=>typeof id!=='string'))throw Error('Choose between 1 and 20 organizations.');
 const selected=Array.from(new Set(ids)) as string[];
 if(selected.some(id=>!orgs.some(o=>o.id===id)))throw Error('One or more organizations are not accessible.');
 if(selected.some(id=>profileGaps(orgs.find(o=>o.id===id)!).length))throw Error('Complete and confirm the selected organization profiles first.');
 return selected;
}
export function allowedSummaryIds(configured:string|undefined,accessible:string[]){const requested=(configured||'').split(',').map(s=>s.trim()).filter(Boolean);return Array.from(new Set(requested)).filter(id=>accessible.includes(id));}
