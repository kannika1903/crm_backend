import type { Request, Response, NextFunction } from 'express';

const salesWrite = ['leads','contacts','accounts','deals','activities','students','recorded_demos'];
const sales = ['leads','contacts','accounts','deals','activities','reports','forecasts','followups','recorded_demos'];
export const ACCESS_PROFILES = {
  administrator: {name:'Administrator', role:'admin', modules:['delivery',...sales,'catalogue','batches','attendance','transfers','placements','students','learning','fees','course_tracking','team','audit'], write:['delivery',...salesWrite,'learning','fees','team','audit','catalogue','batches','attendance','transfers','placements'], actions:['export','reassign','convert','enrol']},
  sales_manager: {name:'Sales Manager', role:'admin', modules:[...sales,'students'], write:salesWrite, actions:['export','reassign','convert','enrol']},
  counsellor: {name:'Counsellor / Sales Executive', role:'counsellor', modules:['leads','contacts','accounts','deals','activities','followups','catalogue','batches','students','fees','course_tracking','recorded_demos'], write:[...salesWrite,'fees'], actions:['convert','enrol']},
  marketing: {name:'Marketing Executive', role:'counsellor', modules:['leads','activities','followups','reports'], write:['leads','activities'], actions:[]},
  finance: {name:'Finance Officer', role:'admin', modules:['students','fees'], write:['fees'], actions:[]},
  placement: {name:'Placement Officer', role:'admin', modules:['students','course_tracking','placements'], write:['placements'], actions:[]},
  trainer: {name:'Trainer', role:'counsellor', modules:['delivery','learning','course_tracking','batches','attendance','placements'], write:['delivery','learning','course_tracking','attendance','placements'], actions:[]},
  student: {name:'Student', role:'student', modules:['delivery','fees','course_tracking','learning','placements'], write:['learning','placements'], actions:[]},
} as const;
type Member = {role:string; access_profile?:string};
export function accessFor(user: Member) {
  const key = user.access_profile || (user.role==='admin'?'administrator':user.role==='student'?'student':user.role==='counsellor'?'counsellor':'');
  const profile=ACCESS_PROFILES[key as keyof typeof ACCESS_PROFILES];
  return profile?.role===user.role?profile:undefined;
}
export function allowed(user:Member, module:string, write=false):boolean {
  const access=accessFor(user);
  return Boolean(access && (write ? access.write : access.modules).some(item=>item===module));
}
export function actionAllowed(user:Member, action:string):boolean {
  return Boolean(accessFor(user)?.actions.some(item=>item===action));
}
export function accessView(user:Member) {
  const access=accessFor(user);
  return {name:access?.name || 'No access',modules:access?.modules || [],write:access?.write || [],actions:access?.actions || []};
}
export function filterCrmWorkspace<T extends Record<string,any>>(user:Member, workspace:T) {
  for(const module of ['accounts','contacts','deals','activities']) if(!allowed(user,module)) (workspace as Record<string,any>)[module]=[];
  if (Array.isArray(workspace.activities)) (workspace as Record<string,any>).activities=workspace.activities.filter((activity:any)=>allowed(user,`${activity.entity}s`));
  if (!['leads','contacts','accounts','deals','activities'].some(module=>allowed(user,module))) (workspace as Record<string,any>).owners=[];
  return workspace;
}
export function enforceAccess(req:Request,res:Response,next:NextFunction) {
  // Match Express's case-insensitive, trailing-slash tolerant routing.
  const path=req.path.toLowerCase().replace(/\/+$/,'')||'/',write=!['GET','HEAD','OPTIONS'].includes(req.method);
  if(['/workspace','/me','/logout','/password'].includes(path)||path==='/profile'||path.startsWith('/profile/')) {next();return;}
  if(path==='/crm/workspace') {
    if(!['leads','contacts','accounts','deals','activities'].some(module=>allowed(req.user,module))){res.status(403).json({error:'Sales workspace access is not permitted.'});return;}
    next();return;
  }
  let module='';
  if(path==='/course-delivery'||path.startsWith('/course-delivery/'))module='delivery';
  else if(path==='/recorded-demos'||path.startsWith('/recorded-demos/'))module='recorded_demos';
  else if(path==='/placements'||path.startsWith('/placements/'))module='placements';
  else if(/^\/enrolments\/[^/]+\/transfer$/.test(path))module='transfers';
  else if(/^\/batches\/[^/]+\/attendance$/.test(path))module='attendance';
  else if(path==='/learning'||path.startsWith('/learning/'))module='learning';
  else if(path==='/batches'||path.startsWith('/batches/'))module='batches';
  else if(path.startsWith('/users'))module='team';
  else if(path.startsWith('/audit'))module='audit';
  else if(path.startsWith('/courses'))module='catalogue';
  else if(path==='/payments')module='fees';
  else if(path.startsWith('/enrolments/'))module='course_tracking';
  else if(/^\/leads\/\d+\/enrol$/.test(path))module='students';
  else if(path.startsWith('/leads'))module='leads';
  else if(/^\/crm\/deals\/\d+\/enrol(?:ment)?$/.test(path))module='students';
  else if(path.startsWith('/crm/records/')) {
    const entity=path.split('/')[3];module=({lead:'leads',contact:'contacts',account:'accounts',deal:'deals'} as Record<string,string>)[entity||'']||'';
  } else if(path.startsWith('/crm/leads'))module='leads';
  else if(path.startsWith('/crm/activities'))module='activities';
  else if(path.startsWith('/crm/contacts'))module='contacts';
  else if(path.startsWith('/crm/accounts'))module='accounts';
  else if(path.startsWith('/crm/deals'))module='deals';
  else if(path==='/crm/exports') {
    const requested=req.body?.module;
    module=['tasks','calls','meetings'].includes(requested)?'activities':requested;
    if(!allowed(req.user,module)||!actionAllowed(req.user,'export')) {res.status(403).json({error:'Export access is not permitted.'});return;}
    next();return;
  }
  if(!module) {res.status(404).json({error:'Endpoint not found.'});return;}
  if(!allowed(req.user,module,write)) {res.status(403).json({error:'Your access profile does not permit this module or action.'});return;}
  if(module==='students'&&write&&!actionAllowed(req.user,'enrol')){res.status(403).json({error:'Student enrolment is not permitted.'});return;}
  if(path==='/crm/leads/bulk'&&req.body?.action==='owner'&&!actionAllowed(req.user,'reassign')){res.status(403).json({error:'Owner reassignment is not permitted.'});return;}
  if(module==='students'&&path.startsWith('/crm/deals/')&&!allowed(req.user,'deals')) {
    res.status(403).json({error:'Deal access is required.'});return;
  }
  if(/^\/crm\/leads\/\d+\/(convert|conversion)$/.test(path)&&(!allowed(req.user,'contacts',true)||!actionAllowed(req.user,'convert'))) {
    res.status(403).json({error:'Lead conversion requires Contacts access.'});return;
  }
  next();
}
