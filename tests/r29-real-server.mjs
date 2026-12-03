import { createServer, request } from 'node:http';
import '../scripts/serve.mjs';

let online = true;
createServer((req, res) => {
  if (req.method === 'POST' && ['/acceptance-online', '/acceptance-offline'].includes(req.url)) {
    online = req.url === '/acceptance-online';
    res.writeHead(204).end();
    return;
  }
  if (!online) {
    req.socket.destroy();
    return;
  }
  const upstream = request({ host: '127.0.0.1', port: 8125, path: req.url,
    method: req.method, headers: req.headers }, response => {
    res.writeHead(response.statusCode, response.headers);
    response.pipe(res);
  });
  upstream.on('error', () => res.destroy());
  req.pipe(upstream);
}).listen(8126, '127.0.0.1');
