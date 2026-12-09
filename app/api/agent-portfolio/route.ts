import {NextRequest,NextResponse} from 'next/server';
import {auth} from '@/auth';
import {agentOrganizations,portfolioSummary} from '@/lib/agent-portfolio-data';
import {authorizeSelection} from '@/lib/agent-portfolio';
import {runScoutAgent,ScoutRunInProgressError} from '@/lib/agents/scout-agent';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export async function GET(){const session=await auth();if(!session?.user?.id)return NextResponse.json({error:'Sign in first.'},{status:401});try{return NextResponse.json(await portfolioSummary(session.user.id),{headers:{'Cache-Control':'no-store'}});}catch{return NextResponse.json({error:'GrantFlow data is unavailable. No empty success summary was substituted.'},{status:503});}}
export async function POST(req:NextRequest){
 const session=await auth();if(!session?.user?.id)return NextResponse.json({error:'Sign in first.'},{status:401});
 if(!['OWNER','ADMIN'].includes(session.user.role||''))return NextResponse.json({error:'An owner or admin must run the scout.'},{status:403});
 if(req.headers.get('origin')!==new URL(req.url).origin)return NextResponse.json({error:'Use the GrantFlow agent screen to run searches.'},{status:403});
 let body;try{body=await req.json();}catch{return NextResponse.json({error:'Invalid search request.'},{status:400});}
 if(!body||typeof body.query!=='string'||!body.query.trim()||body.query.length>200)return NextResponse.json({error:'Enter a focused search topic (1–200 characters).'},{status:400});
 try{
  const orgs=await agentOrganizations(session.user.id);let ids:string[];
  try{ids=authorizeSelection(body.organizationIds,orgs);}catch(error){return NextResponse.json({error:(error as Error).message},{status:400});}
  const result=await runScoutAgent({triggeredBy:`MANUAL:${session.user.id}`,scope:{type:'SPECIFIC_ORGANIZATIONS',organizationIds:ids},query:body.query.trim()});
  return NextResponse.json(result);
 }catch(error){if(error instanceof ScoutRunInProgressError)return NextResponse.json({error:'A scout is already running. Wait for it to finish.'},{status:409});return NextResponse.json({error:'The grant scout could not complete. Check GrantFlow run history before retrying.'},{status:503});}
}
