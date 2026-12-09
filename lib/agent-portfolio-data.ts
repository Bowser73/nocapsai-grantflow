import prisma from '@/lib/db/prisma';
import {profileGaps} from './agent-portfolio';
export async function agentOrganizations(userId:string){return prisma.organization.findMany({where:{OR:[{users:{some:{id:userId}}},{createdByUserId:userId}]},select:{id:true,name:true,profileStatus:true,state:true,missionStatement:true,orgType:true},orderBy:{name:'asc'}});}
export async function portfolioSummary(userId:string,allowIds?:string[]){
 const accessible=await agentOrganizations(userId);
 const orgs=allowIds?accessible.filter(o=>allowIds.includes(o.id)):accessible;
 const now=new Date();
 const organizations=await Promise.all(orgs.map(async org=>{
  const [newMatches,applications,latestMatch]=await Promise.all([
   prisma.grantOrgMatch.count({where:{organizationId:org.id,reviewDecision:'NEW',opportunity:{isActive:true,duplicateOfId:null,OR:[{deadline:null},{deadline:{gte:now}},{isRolling:true}]}}}),
   prisma.grantApplication.findMany({where:{organizationId:org.id,status:{notIn:['DENIED','CLOSED']}},select:{id:true,status:true,deadline:true,updatedAt:true,tasks:{where:{status:{in:['PENDING','IN_PROGRESS']}},select:{title:true,dueDate:true},orderBy:{dueDate:'asc'},take:1}},orderBy:{deadline:'asc'}}),
   prisma.grantOrgMatch.findFirst({where:{organizationId:org.id},orderBy:{evaluatedAt:'desc'},select:{evaluatedAt:true,scoutRun:{select:{status:true,startedAt:true,completedAt:true}}}})
  ]);
  const gaps=profileGaps(org);const task=applications.flatMap(a=>a.tasks)[0];
  const working=applications.filter(a=>!['SUBMITTED','AWARDED'].includes(a.status));
  const dates=working.map(a=>a.deadline).filter((d):d is Date=>!!d).sort((a,b)=>a.getTime()-b.getTime());
  const activity=[latestMatch?.evaluatedAt,...applications.map(a=>a.updatedAt)].filter((d):d is Date=>!!d).sort((a,b)=>b.getTime()-a.getTime())[0];
  return {id:org.id,name:org.name,orgType:org.orgType,profileStatus:org.profileStatus,gaps,ready:!gaps.length,newMatches,activeApplications:working.length,waitingApplications:applications.filter(a=>a.status==='SUBMITTED').length,deadline:dates[0]?.toISOString()||null,lastActivity:activity?.toISOString()||null,lastMatchedScout:latestMatch?.scoutRun||null,nextAction:gaps.length?`Complete profile: ${gaps.join(', ')}`:task?task.title:newMatches?`Review ${newMatches} new grant matches`:working.length?'Review the next application milestone':'Run a focused grant search'};
 }));
 return {version:1,source:'GrantFlow',checkedAt:now.toISOString(),organizations};
}
