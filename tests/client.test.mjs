import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Script } from 'node:vm';
import { build } from 'esbuild';
import { workspace, writeAction } from '../client/demoTransport.mjs';
import { demoUsers, seedState } from '../shared/seed.mjs';
import { applyAction, emptyState } from '../shared/domain.mjs';

test('offline profile changes persist, editing is role checked, and reset clears local changes', async t=>{
  const storage=new Map();
  const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),
  }});
  t.after(()=>{if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage;});
  const start=await workspace({reset:true});
  assert.equal(start.user.name,'John Smith');
  assert.equal(start.user.email,'john.smith@example.org');
  const read=await workspace({userId:'u3'});
  const msg={type:'comment',itemId:'ATL-001',text:'Please clarify.'};
  await assert.rejects(writeAction(msg,start),/Another tab/);
  await assert.rejects(writeAction({type:'createTest'},read),/Light users/);
  const next=await writeAction(msg,read);
  assert.equal(next.comments.at(-1).authorId,'u3');
  assert.equal((await workspace()).state.comments.at(-1).text,msg.text);
  assert.equal((await workspace({reset:true})).state.comments.length,start.state.comments.length);
});

test('standalone asset has embedded code, local styles and no transport, and seed data stays out of the server UI',()=>{
  const demo=readFileSync('demo.html','utf8');
  const real=readFileSync('client/app.js','utf8');
  assert.match(demo,/Sensor sampling interval/);
  assert.ok(demo.includes('<title>RMS</title>'));
  assert.ok(real.includes('Requirement Management System'));
  assert.match(demo,/connect-src 'none'/);
  assert.doesNotMatch(demo,/\bfetch\(|<script[^>]+src=|<link rel="stylesheet"|@import\s/i);
  assert.doesNotMatch(real,/John Smith|Sensor sampling interval|rms-demo-v1/);
  assert.match(real,/\/api\/session/);
  assert.equal(demo.match(/<\/script>/gi).length,1);
  new Script(demo.slice(demo.indexOf('<script>')+8,demo.lastIndexOf('</script>')));
  new Script(real);
});

// Render the exact React components in Node. The portal wrapper alone is
// replaced with an inline fragment so server rendering can inspect dialogs.
async function renderer(standalone) {
  const bundle=await build({
    stdin:{
      contents:`
        import { renderToStaticMarkup as render } from 'react-dom/server';
        import { AttributeManager } from './client/AttributeManager.jsx';
        import { AttributeValue } from './client/AttributeValues.jsx';
        import { Root } from './client/main.jsx';
        import { App } from './client/ui.jsx';
        import { Overview, Register, Activity, Baselines } from './client/Workspace.jsx';
        import { Details } from './client/Details.jsx';
        import { Editors } from './client/Editors.jsx';
        import { Settings } from './client/Settings.jsx';
        export function screen(ctx,view,props={}) {
          if(view==='root')return render(<Root initialSession={ctx}/>);
          const Widget={Overview,Register,Activity,Baselines,Details,Editors,Settings,AttributeManager,AttributeValue}[view];
          return render(<App.Provider value={ctx}><Widget {...props}/></App.Provider>);
        }
      `,resolveDir:process.cwd(),loader:'jsx',
    },
    alias:{'rms-transport':standalone?'./client/demoTransport.mjs':'./client/transport.mjs'},
    plugins:[{name:'inline-dialogs',setup(builder){
      builder.onLoad({filter:/[/\\]ui\.jsx$/},({path})=>({
        contents:readFileSync(path,'utf8')
          .replace("import { createPortal } from 'react-dom';",'const createPortal = body => body;')
          .replace('document.body);','null);'),loader:'jsx'
      }));
    }}],
    jsx:'automatic',format:'cjs',platform:'node',write:false,bundle:true,
    define:{__MARK__:'"icon"',__DEMO__:String(standalone),'process.env.NODE_ENV':'"production"'},
  });
  const {createRequire}=await import('node:module');
  const module={exports:{}};
  new Function('require','module','exports',bundle.outputFiles[0].text)(createRequire(import.meta.url),module,module.exports);
  return module.exports.screen;
}

test('server shell renders login, then an empty workspace for its first admin',async()=>{
  const screen=await renderer(false);
  assert.match(screen({user:null},'root'),/Sign in/);
  const html=screen({user:demoUsers[0],state:emptyState(),users:demoUsers},'root');
  assert.match(html,/Your first project/);
  assert.doesNotMatch(html,/Offline demo/);
});

// Inspect the visible text of a single row, excluding IDs in button titles,
// tooltips or other rows. A related ID may appear many times in the same table.
function rowText(html, id) {
  for (const [row] of html.matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/g)) {
    const text = row.replace(/<[^>]+>/g, ' ').trim();
    if (text.startsWith(id + ' ')) return text;
  }
  assert.fail('Missing table row for ' + id);
}

function groupMarkup(html,id) {
  const group=html.split('<tbody data-parent="'+id+'">')[1]?.split('</tbody>')[0];
  assert.ok(group,'Missing Level 1 group '+id);
  return group;
}

test('traceability shows each ID once at its level and current wording to both roles', async () => {
  const initial=seedState();
  const child=initial.requirements.find(r=>r.id==='ATL-004');
  const parent=initial.requirements.find(r=>r.id===child.parentId);
  const statement='The station shall display <reading> & units.\n'+'Sample '.repeat(70)+'end of statement.';
  const escaped=statement.replace('<reading> &','&lt;reading&gt; &amp;');
  const state=applyAction(initial,{
    type:'updateRequirement',id:child.id,revision:child.revision,data:{...child,statement},
  },demoUsers[1],demoUsers);
  const project=state.projects.find(p=>p.id===child.projectId);

  for(const isDemo of [true,false]) {
    const screen=await renderer(isDemo);
    for(const user of [demoUsers[1],demoUsers[2]]) {
      const ctx={state,project,users:demoUsers,user,isDemo,isAdmin:false,canEdit:user.role==='full'};
      const register=screen({...ctx,page:'requirements'},'Register');
      assert.ok(/<thead[\s\S]*?>Level<[\s\S]*?Requirement text[\s\S]*?<\/thead>/i.test(register));
      assert.ok(rowText(register,child.id).includes(escaped),'complete wording in Requirements');
      assert.ok(rowText(register,child.id).includes('Level 2'));
      assert.ok(rowText(register,parent.id).includes('Level 1'));

      const trace=screen({...ctx,page:'trace'},'Register');
      assert.ok(trace.includes('Level 1 · Parent')&&trace.includes('Level 2 · Children'));
      assert.ok(!trace.includes('Related requirements'));
      assert.deepEqual([...trace.matchAll(/<tbody data-parent="([^"]+)"/g)].map(m=>m[1]),
        ['ATL-001','ATL-002','ATL-003','ATL-005','ATL-008','ATL-012']);
      assert.equal((trace.match(/class="matrix-root"/g)||[]).length,6);
      assert.equal((trace.match(/class="matrix-child"/g)||[]).length,20);
      for(const item of state.requirements) {
        const id='>'+item.id+'<';
        const count=trace.split(id).length-1;
        if(item.projectId!==project.id){assert.equal(count,0);continue;}
        assert.equal(count,1,item.id+' should appear exactly once');
        const group=groupMarkup(trace,item.parentId||item.id);
        const [root,...children]=group.split('</th>');
        assert.ok((item.parentId?children.join(''):root).includes(id),'Wrong placement for '+item.id);
      }
      const group=groupMarkup(trace,parent.id);
      assert.ok(group.includes(parent.statement)&&group.includes(escaped));
      assert.ok(group.includes('ATL-T004')&&group.includes('Level 1 tests'));
      assert.ok(!trace.includes(child.statement),'superseded wording stays in history');
      assert.equal(trace.includes('Add child'),ctx.canEdit);
      assert.equal(trace.includes('New test'),ctx.canEdit);
    }
  }
});

test('compact and full text preferences preserve the hierarchy independently of test columns',async t=>{
  const screen=await renderer(true);
  const state=seedState(),project=state.projects[0];
  const ctx={state,project,users:demoUsers,user:demoUsers[2],isDemo:true,isAdmin:false,canEdit:false};
  const render=page=>screen({...ctx,page},'Register');
  const store=new Map();
  const original=Object.getOwnPropertyDescriptor(globalThis,'window');
  Object.defineProperty(globalThis,'window',{configurable:true,value:{
    localStorage:{getItem:key=>store.get(key)??null},
  }});
  t.after(()=>{if(original)Object.defineProperty(globalThis,'window',original);else delete globalThis.window;});
  const set=(mode,fields)=>store.set('rms-columns-v1-'+mode,JSON.stringify(fields));
  const parent=state.requirements.find(r=>r.id==='ATL-001');
  const child=state.requirements.find(r=>r.id==='ATL-004');
  set('requirements',['status','ownerId']);
  assert.ok(!render('requirements').includes(parent.statement));
  assert.ok(render('trace').includes(parent.statement));
  set('trace',['linked','verification']);
  const compact=groupMarkup(render('trace'),parent.id);
  assert.ok(compact.includes(parent.id)&&compact.includes(child.id)&&compact.includes('ATL-T004'));
  assert.ok(!compact.includes(parent.statement)&&!compact.includes(child.statement));
  set('trace',['statement']);
  const text=groupMarkup(render('trace'),parent.id);
  assert.ok(text.includes(parent.statement)&&text.includes(child.statement)&&!text.includes('ATL-T004'));
  set('trace',['unknown']);
  assert.ok(render('trace').includes(child.statement));
  store.set('rms-columns-v1-requirements','broken preference');
  assert.ok(render('requirements').includes(parent.statement));
  assert.ok(!render('tests').includes('class="req-wording"'));
});

test('Add child preselects the requested Level 1 parent and lists only eligible options',async()=>{
  const screen=await renderer(true),state=seedState(),project=state.projects[0];
  const ctx={state,users:demoUsers,user:demoUsers[0],project,isDemo:true,isAdmin:true,canEdit:true};
  const form=props=>screen(ctx,'Editors',{editor:{kind:'requirement',...props}});
  const parent=state.requirements.find(r=>r.id==='ATL-001');
  const childForm=form({parentId:parent.id});
  assert.ok(childForm.includes(parent.statement));
  const options=[...childForm.matchAll(/<option ([^>]*value="(ATL-\d+)".*?)>/g)];
  assert.deepEqual(options.map(o=>o[2]),state.requirements.filter(r=>!r.parentId&&r.projectId===project.id).map(r=>r.id));
  assert.ok(options[0][1].includes('selected'));
  assert.ok(!childForm.includes('HBR-')&&!childForm.includes('BLM-'));
  assert.ok(!form({}).includes('Choose a parent'));
  assert.ok(form({item:parent}).includes('Move the children'));
  const links=id=>screen(ctx,'Details',{id,tab:'links'});
  assert.ok(links(parent.id).includes('New child'));
  assert.ok(!links('ATL-004').includes('New child'));
  assert.ok(links('ATL-004').includes(parent.statement));
});

test('demo screens, evidence, reviews, editor forms and light role render consistently',async()=>{
  const screen=await renderer(true),state=seedState(),project=state.projects[0];
  const ctx={state,users:demoUsers,user:demoUsers[0],project,isDemo:true,isAdmin:true,canEdit:true};
  const home=screen(ctx,'root');
  assert.match(home,/Sensor sampling interval/);
  assert.match(home,/New requirement/);
  assert.match(home,/Offline demo/);
  for(const page of ['requirements','tests','trace','mine','review','gap'])
    assert.match(screen({...ctx,page},'Register'),/<table/);
  for(const view of ['Overview','Activity','Baselines']) assert.match(screen(ctx,view),/<h1/);
  for(const section of ['members','backups','integrations','account'])
    assert.match(screen(ctx,'Settings',{section}),/Settings/);
  for(const id of ['ATL-001','ATL-T001']) {
    for(const tab of ['details','links','comments','history',...(id.includes('T0')?['runs']:[])])
      assert.match(screen(ctx,'Details',{id,tab}),new RegExp(id));
  }
  const light={...ctx,user:demoUsers[2],isAdmin:false,canEdit:false};
  assert.doesNotMatch(screen(light,'root'),/New requirement/);
  assert.doesNotMatch(screen(light,'Details',{id:'ATL-001',tab:'details'}),/>Edit</);
  assert.match(screen(light,'Details',{id:'ATL-001',tab:'comments'}),/Post comment/);
  for(const editor of [{kind:'test'},{kind:'project'},{kind:'baseline'},{kind:'requirement'},
    {kind:'requirement',item:state.requirements[0]},{kind:'test',item:state.tests[0]},{kind:'run',item:state.tests[0]}])
    assert.match(screen(ctx,'Editors',{editor}),/<form/);
});

test('the offline traceability shortcut opens the matrix and keeps server navigation independent',async t=>{
  const old=Object.getOwnPropertyDescriptor(globalThis,'location');
  Object.defineProperty(globalThis,'location',{configurable:true,value:{hash:'#trace'}});
  t.after(()=>{if(old)Object.defineProperty(globalThis,'location',old);else delete globalThis.location;});
  const ctx={state:seedState(),user:demoUsers[0],users:demoUsers};
  const offline=await renderer(true),hosted=await renderer(false);
  assert.ok(offline(ctx,'root').includes('class="trace-matrix"'));
  assert.ok(hosted(ctx,'root').includes('class="register requirements full-text"'));
});

test('earlier links are marked for review without implying they are direct Level 2 children',async()=>{
  const screen=await renderer(true),state=seedState(),project=state.projects[0];
  const ctx={state,project,users:demoUsers,user:demoUsers[0],canEdit:true};
  const older=state.requirements.find(r=>r.id==='ATL-007');
  older.parentId='ATL-004';
  const register=screen({...ctx,page:'requirements'},'Register');
  assert.ok(rowText(register,older.id).includes('Review hierarchy'));
  const trace=screen({...ctx,page:'trace'},'Register');
  assert.ok(trace.includes('Children and earlier links'));
  const group=groupMarkup(trace,'ATL-001');
  assert.ok(group.includes('Earlier hierarchy · via ATL-004'));
  assert.equal(group.split('>ATL-007<').length,2);
  assert.equal(older.parentId,'ATL-004');
});

test('both builds display typed editable fields, new-tab references, archived history and read-only controls',async()=>{
  const state=seedState(),project=state.projects[0],item=state.requirements[0];
  const ctx={state,project,users:demoUsers,user:demoUsers[0],isAdmin:true,canEdit:true};
  for (const offline of [true,false]) {
    const screen=await renderer(offline);
    const manager=screen(ctx,'AttributeManager');
    for(const label of ['SharePoint memo','GitLab reference','Review checklist','Source reference','New attribute','Set values']) {
      assert.ok(manager.includes(label),label);
    }
    const form=screen(ctx,'Editors',{editor:{kind:'requirement',item}});
    for(const def of project.attributes) assert.ok(form.includes(def.name));
    assert.equal(form.split('type="url"').length-1,2);
    assert.ok(form.includes('type="checkbox"')&&form.includes('TM-014'));
    const light={...ctx,isAdmin:false,canEdit:false,user:demoUsers[2]};
    const inspect=screen(light,'AttributeManager');
    assert.ok(inspect.includes('SharePoint memo'));
    assert.doesNotMatch(inspect,/New attribute|Set values|>Edit<|>Restore</);
    for(const tab of ['details','links']) {
      const detail=screen(light,'Details',{id:item.id,tab});
      assert.ok(detail.includes('href="'+item.attributes['ATL-A001']+'"'));
      assert.ok(detail.includes('href="'+item.attributes['ATL-A002']+'"'));
      assert.ok(detail.includes('target="_blank"')&&detail.includes('rel="noopener noreferrer"'));
      assert.ok(detail.includes('referrerPolicy="no-referrer"'));
    }
    const invalid=screen(ctx,'AttributeValue',{definition:project.attributes[0],value:'javascript:bad()'});
    assert.ok(!invalid.includes('<a '));
    const archived=applyAction(state,{type:'saveAttribute',projectId:'ATL',id:'ATL-A001',data:{archived:true}},ctx.user,ctx.users);
    const after={...ctx,state:archived,project:archived.projects[0]};
    assert.ok(!screen(after,'Details',{id:item.id,tab:'details'}).includes('SharePoint memo'));
    assert.ok(!screen(after,'Editors',{editor:{kind:'requirement',item}}).includes('SharePoint memo'));
    const history=screen(after,'Details',{id:item.id,tab:'history'});
    assert.ok(history.includes('SharePoint memo')&&history.includes('Review checklist'));
    assert.ok(history.includes('Check that intervals stay between 59 and 61 seconds'));
  }
});

test('selected attributes are visible per project in the register and alongside both traceability levels',async t=>{
  const store=new Map();
  const old=Object.getOwnPropertyDescriptor(globalThis,'window');
  Object.defineProperty(globalThis,'window',{configurable:true,value:{localStorage:{getItem:key=>store.get(key)??null}}});
  t.after(()=>{if(old)Object.defineProperty(globalThis,'window',old);else delete globalThis.window;});
  const state=seedState(),project=state.projects[0],user=demoUsers[2];
  const ctx={state,project,user,users:demoUsers,canEdit:false};
  const screen=await renderer(true);
  const show=page=>screen({...ctx,page},'Register');
  const selected=JSON.stringify(['statement','ATL-A001','ATL-A003','ATL-A004','ATL-A006']);
  store.set('rms-columns-v1-requirements-ATL',selected);
  const table=show('requirements');
  const row=rowText(table,'ATL-001');
  assert.ok(row.includes('TM-014.pdf')&&row.includes('Sensing')&&row.includes('Analysis'));
  assert.ok(row.includes('Check that intervals stay between 59 and 61 seconds'));
  assert.ok(!table.includes('gitlab.example.org'));
  assert.ok(show('trace').includes('sharepoint.example.org'),'fresh trace view shows example references');
  store.set('rms-columns-v1-trace-ATL',JSON.stringify(['statement']));
  assert.ok(!show('trace').includes('sharepoint.example.org'));
  assert.ok(show('requirements').includes('sharepoint.example.org'),'each view keeps its own choices');
  store.set('rms-columns-v1-trace-ATL',selected);
  const [root,children]=groupMarkup(show('trace'),'ATL-001').split('</th>');
  for(const block of [root,children]) assert.ok(block.includes('TM-014.pdf')&&block.includes('Verification method'));
  const other=screen({...ctx,page:'requirements',project:state.projects[1]},'Register');
  assert.ok(!other.includes('SharePoint memo')&&!other.includes('TM-014'));
});

test('the default demo shows attributes in the register and the shortcut opens the same saved workspace',async t=>{
  const old=Object.getOwnPropertyDescriptor(globalThis,'location');
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const data=new Map();
  Object.defineProperty(globalThis,'location',{configurable:true,value:{hash:''}});
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),
  }});
  t.after(()=>{
    if(old)Object.defineProperty(globalThis,'location',old);else delete globalThis.location;
    if(original)Object.defineProperty(globalThis,'localStorage',original);else delete globalThis.localStorage;
  });
  const render=await renderer(true),server=await renderer(false);
  const initial=await workspace({reset:true});
  const html=render(initial,'root');
  assert.ok(html.includes('SharePoint memo')&&html.includes('Verification method')&&html.includes('TM-014.pdf'));
  assert.ok(html.includes('>Attributes</button>')&&!html.includes('Requirement attributes'));
  const hosted=server(initial,'root');
  assert.ok(!hosted.includes('TM-014.pdf'),'sample columns are specific to the offline demo');
  await writeAction({type:'saveAttribute',projectId:'ATL',data:{name:'Team notes',kind:'text'}},initial);
  globalThis.location.hash='#attributes';
  const fromShortcut=await workspace();
  assert.equal(fromShortcut.volatile,false);
  const dialog=render(fromShortcut,'root');
  assert.ok(dialog.includes('Requirement attributes')&&dialog.includes('New attribute')&&dialog.includes('Team notes'));
  assert.ok(!server(fromShortcut,'root').includes('Requirement attributes'));
  const field=fromShortcut.state.projects[0].attributes.at(-1);
  await writeAction({type:'setAttributeValues',projectId:'ATL',id:field.id,
    targets:[{id:'ATL-001',revision:3}],value:'Review in the main demo'},fromShortcut);
  globalThis.location.hash='';
  const reopened=await workspace();
  assert.equal(reopened.state.requirements[0].attributes[field.id],'Review in the main demo');
  assert.equal(data.size,1);
});
