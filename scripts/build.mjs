import { build } from 'esbuild';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
// Compare both generated clients against the checkout without modifying it.
const check = process.argv.includes('--check');
function output(path, contents) {
  if (!check) return writeFileSync(path, contents);
  if (!existsSync(path) || readFileSync(path, 'utf8') !== contents) {
    console.error(path + ' is out of date. Run npm run build and commit the regenerated files.');
    process.exitCode = 1;
  }
}
const read = path => readFileSync('client/' + path, 'utf8');
const css = ['base','workspace','projects','trace','details','editors','settings','attribute-values','attributes','reports','report-editor','print','report-paper','modules'].map(name => read(name + '.css')).join('\n');
const icon = 'data:image/svg+xml;base64,' + Buffer.from(read('mark.svg')).toString('base64');

async function bundle(demo) {
  const result = await build({
    entryPoints: ['client/main.jsx'], target: 'es2023', format: 'iife',
    jsx: 'automatic', bundle: true, minify: true, legalComments: 'inline', write: false,
    alias: { 'rms-transport': demo ? './client/demoTransport.mjs' : './client/transport.mjs' },
    define: { 'process.env.NODE_ENV': '"production"', __DEMO__: String(demo), __MARK__: JSON.stringify(icon) },
  });
  return result.outputFiles[0].text;
}

output('client/app.css', css);
output('client/app.js', await bundle(false));
// The standalone build needs no server, internet, fonts, service worker or network requests.
const demoScript = (await bundle(true)).replaceAll(/<\/script/gi, "<\\/script");
const demo = read('index.html')
  .replace('<head>', `<head>
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'; form-action 'none'; base-uri 'none'">`)
  .replace('href="/mark.svg"', 'href="' + icon + '"')
  .replace('<link rel="stylesheet" href="/app.css">', () => '<style>' + css + '</style>')
  .replace('<script src="/app.js"></script>', () => '<script>' + demoScript + '</script>');
output('demo.html', demo);
