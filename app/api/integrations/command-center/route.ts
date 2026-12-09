import {NextRequest,NextResponse} from 'next/server';
import {timingSafeEqual} from 'node:crypto';
import {agentOrganizations,portfolioSummary} from '@/lib/agent-portfolio-data';
import {allowedSummaryIds} from '@/lib/agent-portfolio';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export async function GET(req:NextRequest){
 const token=process.env.COMMAND_CENTER_READ_TOKEN;const userId=process.env.COMMAND_CENTER_USER_ID;
 if(!token||token.length<32||!userId)return NextResponse.json({error:'Read-only connection is not configured.'},{status:503});
 const supplied=req.headers.get('authorization')||'';const expected=`Bearer ${token}`;
 if(Buffer.byteLength(supplied)!==Buffer.byteLength(expected)||!timingSafeEqual(Buffer.from(supplied),Buffer.from(expected)))return NextResponse.json({error:'Unauthorized'},{status:401});
 try{const orgs=await agentOrganizations(userId);const ids=allowedSummaryIds(process.env.COMMAND_CENTER_ORG_IDS,orgs.map(o=>o.id));if(!ids.length)return NextResponse.json({error:'No accessible organizations are allowed for this connection.'},{status:503});return NextResponse.json(await portfolioSummary(userId,ids),{headers:{'Cache-Control':'no-store'}});}catch{return NextResponse.json({error:'GrantFlow data is unavailable.'},{status:503});}
}
