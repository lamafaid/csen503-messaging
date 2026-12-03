// server/stats.js  (Student 4)
// Live /stats page. Reads the counters Student 1's server already keeps (the exported `stats`
// object) and adds per-second rates. The page polls /stats.json every second -> no reload needed.
const startedAt = Date.now();

export function mountStats(app, stats) {
  const rates = { msgPerSec: 0, bytesPerSec: 0 };
  let lastMsgs = stats.messages, lastBytes = stats.bytes;
  setInterval(() => {                                   // 1-second window -> rates
    rates.msgPerSec = stats.messages - lastMsgs;
    rates.bytesPerSec = stats.bytes - lastBytes;
    lastMsgs = stats.messages; lastBytes = stats.bytes;
  }, 1000).unref();

  const snapshot = () => ({
    active: stats.connections, totalConnections: stats.totalConnections,
    totalMessages: stats.messages, totalBytes: stats.bytes,
    duplicates: stats.duplicates, errors: stats.errors, ...rates,
    uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
  });

  app.get('/stats.json', (req, res) => res.set('Cache-Control', 'no-store').json(snapshot()));
  app.get('/stats', (req, res) => res.type('html').send(PAGE));
}

const PAGE = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Server stats</title>
<style>body{font-family:system-ui,sans-serif;background:#111;color:#eee;margin:2rem}
.g{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px}
.c{background:#1e1e1e;border-radius:10px;padding:14px}.c b{display:block;font-size:2rem;margin-top:4px}
small{color:#888}</style>
<h2>Server real-time stats</h2><div class="g" id="g"></div><p><small id="t"></small></p>
<script>
const L={active:'Active connections',msgPerSec:'Messages / sec',bytesPerSec:'Bytes / sec (in+out)',
totalMessages:'Total messages',totalBytes:'Total bytes',totalConnections:'Connections so far',
duplicates:'Duplicates ignored',errors:'Errors',uptimeSec:'Uptime (s)'};
async function tick(){try{const d=await (await fetch('/stats.json',{cache:'no-store'})).json();
g.innerHTML=Object.keys(L).map(k=>'<div class="c">'+L[k]+'<b>'+d[k]+'</b></div>').join('');
t.textContent='updated '+new Date().toLocaleTimeString();}catch(e){t.textContent='server unreachable'}}
tick();setInterval(tick,1000);
</script>`;
