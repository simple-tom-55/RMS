import { readFileSync } from 'node:fs';
import { build } from 'esbuild';

// Render the exact React components in Node. The portal wrapper alone is
// replaced with an inline fragment so server rendering can inspect dialogs.
export async function renderer(standalone) {
  const bundle=await build({
    stdin:{
      contents:`
        import { renderToStaticMarkup as render } from 'react-dom/server';
        import { AttributeManager } from './client/AttributeManager.jsx';
        import { AttributeValue } from './client/AttributeValues.jsx';
        import { Reports } from './client/Reports.jsx';
        import { ReportEditor } from './client/ReportEditor.jsx';
        import { ReportPaper } from './client/ReportPaper.jsx';
        import { AllProjects } from './client/Projects.jsx';
        import { Root } from './client/main.jsx';
        import { App } from './client/ui.jsx';
        import { Overview, Register, Activity, Baselines } from './client/Workspace.jsx';
        import { Details } from './client/Details.jsx';
        import { Editors } from './client/Editors.jsx';
        import { Settings } from './client/Settings.jsx';
        export function screen(ctx,view,props={}) {
          if(view==='root')return render(<Root initialSession={ctx}/>);
          const Widget={AllProjects,Reports,ReportEditor,ReportPaper,Overview,Register,Activity,Baselines,Details,Editors,Settings,AttributeManager,AttributeValue}[view];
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
