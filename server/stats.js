// server/stats.js  (Student 4)
// Live metrics + /stats page (HTML, polls /stats.json every second -> updates without reload).
const startedAt = Date.now();
const s = { active: 0, totalConnections: 0, totalMessages: 0, totalBytes: 0, errors: 0,
            msgPerSec: 0, bytesPerSec: 0 };
let winMsgs = 0, winBytes = 0;

setInterval(() => {                       // 1-second window -> rates
  s.msgPerSec = winMsgs; s.bytesPerSec = winBytes; winMsgs = 0; winBytes = 0;
}, 1000).unref();

// ---- hooks Student 1 calls ----
const connected    = () => { s.active++; s.totalConnections++; };
const disconnected = () => { s.active = Math.max(0, s.active - 1); };   // call on 'close' AND 'error'
const message      = (bytes = 0) => { s.totalMessages++; s.totalBytes += bytes; winMsgs++; winBytes += bytes; };
const error        = () => { s.errors++; };

const snapshot = () => ({ ...s, uptimeSec: Math.floor((Date.now() - startedAt) / 1000) });

const PAGE = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Server stats</title>
<style>body{font-family:system-ui,sans-serif;background:#111;color:#eee;margin:2rem}
.g{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px}
.c{background:#1e1e1e;border-radius:10px;padding:14px}.c b{display:block;font-size:2rem;margin-top:4px}
small{color:#888}</style>
<h2>Server real-time stats</h2><div class="g" id="g"></div><p><small id="t"></small></p>
<script>
const L={active:'Active connections',msgPerSec:'Messages / sec',bytesPerSec:'Bytes / sec',totalMessages:'Total messages',
totalBytes:'Total bytes',totalConnections:'Connections so far',errors:'Errors',uptimeSec:'Uptime (s)'};
async function tick(){try{const d=await (await fetch('/stats.json',{cache:'no-store'})).json();
g.innerHTML=Object.keys(L).map(k=>'<div class="c">'+L[k]+'<b>'+d[k]+'</b></div>').join('');
t.textContent='updated '+new Date().toLocaleTimeString();}catch(e){t.textContent='server unreachable'}}
tick();setInterval(tick,1000);
</script>`;

// Use inside Student 1's http server:  if (stats.handle(req, res)) return;
function handle(req, res) {
  const url = (req.url || '').split('?')[0];
  if (url === '/stats.json') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(snapshot())); return true;
  }
  if (url === '/stats') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(PAGE); return true;
  }
  return false;
}

module.exports = { connected, disconnected, message, error, snapshot, handle };
