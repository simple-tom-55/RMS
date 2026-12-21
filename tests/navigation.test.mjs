import assert from 'node:assert/strict';
import {test} from 'node:test';
import {demoUsers, seedState} from '../shared/seed.mjs';
import {destination, panelDepth, parentRoute, plainClick, readRoute, routeHash} from '../client/navigation.mjs';
import {renderer} from './renderer.mjs';

const state=seedState();
const read=hash=>readRoute(hash,state,true);

test('internal links stay on the same file or deployment path and restore the selected view',()=>{
  for(const hash of ['#trace','#results','#attributes','#reports','#page=tests&project=HBR&attributes=1','#page=trace&project=ATL&attributes=1',
    '#page=settings&project=BLM&section=account','#page=baselines&project=ATL&baseline=baseline-1&compare=ATL-001',
    '#page=trace&project=ATL&item=ATL-001&tab=links','#page=reports&project=ATL&report=ATL-R001&revision=1&item=ATL-T003&tab=runs']){
    const view=read(hash);
    const href=routeHash(view);
    for(const base of ['file:///My%20Projects/demo.html','https://example.org/RMS/','http://localhost:4312/demo.html']){
      const target=new URL(href,base);
      assert.equal(target.href,base+href);
      assert.deepEqual(read(target.hash),view);
    }
  }
  assert.equal(routeHash({...read('#page=requirements'),startRun:'run-1',title:'Draft',notes:'Private'}),'#page=requirements&project=ATL');
});

test('record references select the right project and preserve hosted report revisions',()=>{
  const hosted=hash=>readRoute(hash,state,false);
  assert.deepEqual(hosted('#item=HBR-001'),{page:'requirements',project:'HBR',item:'HBR-001',tab:'details'});
  assert.equal(hosted('#item=ATL-T003').page,'tests');
  const report=hosted('#report=ATL-R001&revision=1');
  assert.deepEqual(report,{page:'reports',project:'ATL',report:'ATL-R001',revision:1});
  const cited=destination(report,{item:'ATL-003'});
  assert.deepEqual(parentRoute(hosted(routeHash(cited))),report);
  assert.equal(hosted('#item=missing').error,'That record is unavailable.');
  assert.equal(hosted('#report=missing').error,'That report is unavailable.');
  assert.equal(read('#page=unknown&project=unknown&item=ATL-001&tab=runs').tab,'details');
  assert.deepEqual(hosted('#attributes'),hosted(''));
  assert.deepEqual(hosted('#reports'),hosted(''));
});

test('Close unwinds tabs and related records only when the underlying page opened them',()=>{
  const matrix=read('#trace');
  const record=destination(matrix,{item:'ATL-001'});
  const links=destination(record,{item:'ATL-001',tab:'links'});
  const testCase=destination(links,{item:'ATL-T001'});
  assert.equal(panelDepth(matrix,record),1);
  assert.equal(panelDepth(record,links,1),2);
  assert.equal(panelDepth(links,testCase,2),3);
  assert.equal(panelDepth(record,links),0,'direct link has no known opener');
  assert.equal(panelDepth(links,destination(links,{page:'tests'}),2),0);
  assert.deepEqual(parentRoute(testCase),matrix);
  const comparison=read('#page=baselines&project=ATL&baseline=baseline-1&compare=ATL-001');
  assert.equal(parentRoute(comparison).baseline,'baseline-1');
  assert.equal(panelDepth(parentRoute(comparison),comparison,1),1);
});

test('the browser handles modified clicks, middle-click and right-click',()=>{
  assert.ok(plainClick({button:0}));
  for(const event of [{button:1},{button:2},{ctrlKey:true},{metaKey:true},{shiftKey:true},{altKey:true},{defaultPrevented:true}]){
    assert.equal(plainClick({button:0,...event}),false);
  }
});

test('the demo renders real destinations for titles, IDs, navigation, tabs and report citations',async t=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'location');
  Object.defineProperty(globalThis,'location',{configurable:true,value:{hash:''}});
  t.after(()=>original?Object.defineProperty(globalThis,'location',original):delete globalThis.location);
  const render=await renderer(true);
  const root=hash=>{
    globalThis.location.hash=hash;
    return render({state,user:demoUsers[0],users:demoUsers},'root');
  };
  assert.match(root(''),/All projects/);
  const register=root('#page=requirements&project=ATL');
  assert.match(register,/<a [^>]*href="#page=trace&amp;project=ATL">.*?Traceability<\/a>/);
  assert.match(register,/<a [^>]*href="#page=requirements&amp;project=ATL&amp;item=ATL-001">ATL-001<\/a>/);
  assert.match(register,/<a href="#page=requirements&amp;project=ATL&amp;item=ATL-001">Sensor sampling interval and accuracy<\/a>/);
  assert.match(root('#page=trace&project=ATL&item=ATL-001'),/<a [^>]*href="#page=trace&amp;project=ATL&amp;item=ATL-001&amp;tab=history">History<\/a>/);
  assert.match(root('#page=trace&project=ATL&item=ATL-001&tab=history'),/Revision 3 · Current/);
  assert.match(root('#reports'),/<a class="paper-id paper-screen" [^>]*href="#page=reports&amp;project=ATL&amp;report=ATL-R001&amp;item=ATL-003">ATL-003 v1<\/a><span class="paper-id paper-print">ATL-003 v1<\/span>/);
});
