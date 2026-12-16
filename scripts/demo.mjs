// Dedicated loopback-only preview. No database, sessions, or filesystem routing.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const html = readFileSync(new URL('../demo.html',import.meta.url));
const port = 4312;
createServer((req,res) => {
  if (req.method !== 'GET' || !['127.0.0.1:4312','localhost:4312'].includes(req.headers.host)
      || !['/','/demo.html'].includes(req.url)) {
    res.writeHead(404);
    return res.end();
  }
  res.writeHead(200, {
    'Content-Type':'text/html; charset=utf-8',
    'Cache-Control':'no-store',
    'X-Frame-Options':'DENY',
    'Referrer-Policy':'no-referrer',
  });
  res.end(html);
}).on('error', err => {
  console.error('Could not start the demo:',err.message,'You can also open demo.html directly.');
  process.exitCode=1;
}).listen(port,'127.0.0.1',()=>console.log('Demo ready at http://127.0.0.1:4312/ · Ctrl+C to stop'));
