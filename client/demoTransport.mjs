// Only included in the offline build. Profiles are examples, not credentials.
import { demoUsers, seedState } from '../shared/seed.mjs';
import { applyAction } from '../shared/domain.mjs';
import { previewPrefix } from './demoStorage.mjs';

const key = previewPrefix() + 'rms-demo-v1';
let inMemory, volatile = false;
export async function api() { throw Error('This action requires the self-hosted server.'); }

// Recreate the shape of the previous sample for an exact comparison. Only an
// untouched demo may be replaced with fictional procedure and execution links.
function beforeTestFields(sample) {
  const prior=structuredClone(sample);
  // Before saved reports the final sample action was a comment on ATL-T003.
  prior.history.pop();
  prior.version--;
  delete prior.reports;
  delete prior.reportFiles;
  for(const item of [...prior.projects,...prior.history.map(entry=>entry.snapshot)]) {
    delete item.testAttributes;
    delete item.runAttributes;
    if(item.steps) delete item.attributes;
  }
  for(const entry of prior.history) if(entry.snapshot.steps) delete entry.attributeDefinitions;
  for(const scope of [prior,...prior.baselines]) {
    delete scope.testAttributeDefinitions;
    delete scope.runAttributeDefinitions;
    for(const test of scope.tests) delete test.attributes;
    for(const run of scope.runs) {
      delete run.attributes;
      delete run.attributeDefinitions;
    }
  }
  return prior;
}

function upgradeAtlas(state) {
  const atlas=state.projects?.[0];
  if(state.schema!==1||atlas?.id!=='ATL'||state.version<90) return state;
  if(atlas.testAttributes||atlas.runAttributes) {
    if(state.version!==97)return state;
    const opened=Date.parse(atlas.createdAt)+30*86400000;
    return Number.isFinite(opened)&&JSON.stringify(state)===JSON.stringify(seedState(opened,false))?seedState(opened):state;
  }
  if(atlas.attributes&&state.version!==96) return state;

  // The original 90-action demo created Atlas exactly 30 days before opening.
  // Match its immutable history before touching any previously saved workspace.
  const start=Date.parse(atlas.createdAt);
  if(!Number.isFinite(start)) return state;
  const sample=seedState(start+30*86400000);
  const prior=beforeTestFields(seedState(start+30*86400000,false));
  if(atlas.attributes) return JSON.stringify(state)===JSON.stringify(prior)?sample:state;
  if(state.requirements.some(r=>r.projectId==='ATL'&&r.attributes)) return state;
  const fields=prior.projects[0].attributes;
  const history=prior.history.filter(h=>h.itemId!=='ATL'||h.revision===1);
  const original=value=>JSON.stringify(value,(key,v)=>key==='attributes'||key==='attributeDefinitions'?undefined:v);
  if(JSON.stringify(atlas)!==JSON.stringify(history[0].snapshot)||
    JSON.stringify(state.history.slice(0,history.length))!==original(history)) return state;
  const previous={...prior,version:prior.version-fields.length,history,
    projects:[history[0].snapshot,...prior.projects.slice(1)]};
  if(JSON.stringify(state)===original(previous)) return sample;

  // Edited demos receive definitions only. Never rewrite a saved requirement,
  // its revisions, test evidence or baseline to inject fictional references.
  const now=Date.now();
  return fields.reduce((next,{name,kind,options},i)=>applyAction(next,{
    type:'saveAttribute',projectId:'ATL',data:{name,kind,options:options.map(({label})=>({label}))},
  },demoUsers[0],demoUsers,new Date(now+i).toISOString()),state);
}

function loadDemo(reset=false) {
  if(!reset) {
    if (!volatile) {
      try {
        const snapshot=localStorage.getItem(key);
        if(snapshot) return JSON.parse(snapshot);
      } catch { volatile=true; }
    }
    if (inMemory) return inMemory;
  }
  return { state:seedState(), userId:demoUsers[0].id };
}
function saveDemo(demo) {
  if (!volatile) {
    try { localStorage.setItem(key,JSON.stringify(demo)); }
    catch(error) {
      if(inMemory && error.name==='QuotaExceededError') throw Error('Demo storage is full. Export your changes before resetting the demo.');
      volatile=true;
    }
  }
  inMemory=demo;
  return {state:demo.state,users:demoUsers,user:demoUsers.find(u=>u.id===demo.userId),volatile};
}
export async function workspace(options={}) {
  const demo=loadDemo(options.reset);
  demo.state=upgradeAtlas(demo.state);
  if (options.userId) demo.userId=options.userId;
  return saveDemo(demo);
}
export async function writeAction(action,{state,user,users}) {
  const latest=loadDemo();
  if(latest.state.version!==state.version||latest.userId!==user.id)
    throw Error('Another tab changed the demo. Reload to see its changes.');
  const next=applyAction(state,action,user,users);
  saveDemo({state:next,userId:user.id});
  return next;
}
