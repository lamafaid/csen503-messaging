// perf/bench.js  (Student 4)
// Usage:  node perf/bench.js latency | protocol | encryption | scalability | all
// Env:    HOST PORT N (msgs per run, default 50) RUNS (default 5) SIZE (bytes, default 100) WARM (default 3)
// Measures end-to-end time A -> server -> B (sender and receiver run in this one process = same clock).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { connect, encode, decode } = require('./adapter');

const N = +process.env.N || 50, RUNS = +process.env.RUNS || 5;
const SIZE = +process.env.SIZE || 100, WARM = +process.env.WARM || 3;
const OUT = path.join(__dirname, '..', 'results');
fs.mkdirSync(OUT, { recursive: true });

// ---- AES-GCM (Web Crypto, same primitive as the client) ----
const { subtle } = globalThis.crypto;
const te = new TextEncoder(), td = new TextDecoder();
let keyP;
const getKey = () => (keyP ||= (async () => {
  const base = await subtle.importKey('raw', te.encode('bench-passphrase'), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'PBKDF2', salt: te.encode('csen503'), iterations: 100000, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
})());
async function encryptText(t) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, await getKey(), te.encode(t)));
  return Buffer.concat([iv, ct]).toString('base64');
}
async function decryptText(b64) {
  const buf = Buffer.from(b64, 'base64');
  return td.decode(await subtle.decrypt({ name: 'AES-GCM', iv: buf.subarray(0, 12) }, await getKey(), buf.subarray(12)));
}

// ---- one sender/receiver pair ----
async function runPair({ protocol, size, encrypted }) {
  const tag = crypto.randomBytes(3).toString('hex');
  const A = 'benchA' + tag, B = 'benchB' + tag;
  const [a, b] = await Promise.all([connect(A, protocol), connect(B, protocol)]);
  const pending = new Map();
  b.on('message', async (raw) => {
    const m = decode(protocol, raw.toString());
    const p = m && pending.get(m.id);
    if (!p) return;
    pending.delete(m.id);
    if (encrypted) await decryptText(m.body);
    p.resolve(performance.now() - p.t0);
  });
  const lat = []; let lost = 0;
  for (let i = 0; i < N + WARM; i++) {
    const id = crypto.randomUUID();
    const t0 = performance.now();                       // includes sender-side encryption time
    let body = 'x'.repeat(size);
    if (encrypted) body = await encryptText(body);
    const got = new Promise((resolve) => pending.set(id, { resolve, t0 }));
    a.send(encode(protocol, { id, from: A, to: B, body }));
    const l = await Promise.race([got, new Promise((r) => setTimeout(() => r(null), 2000))]);
    if (l === null) { pending.delete(id); if (i >= WARM) lost++; }
    else if (i >= WARM) lat.push(l);                    // first WARM msgs are warm-up, discarded
  }
  a.close(); b.close();
  return { lat, lost };
}

// ---- stats helpers ----
const mean = (x) => x.reduce((s, v) => s + v, 0) / (x.length || 1);
const sd = (x) => { const m = mean(x); return Math.sqrt(mean(x.map((v) => (v - m) ** 2))); };
const pct = (x, p) => { const s = [...x].sort((u, v) => u - v); return s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? NaN; };

const experiments = {
  latency: [{ label: `Protocol 1, plain, ${SIZE} B`, opts: { protocol: 1, size: SIZE, encrypted: false } }],
  protocol: [
    { label: 'Protocol 1 (JSON)', opts: { protocol: 1, size: SIZE, encrypted: false } },
    { label: 'Protocol 2 (text)', opts: { protocol: 2, size: SIZE, encrypted: false } },
  ],
  encryption: [
    { label: 'Unencrypted', opts: { protocol: 1, size: SIZE, encrypted: false } },
    { label: 'AES-GCM encrypted', opts: { protocol: 1, size: SIZE, encrypted: true } },
  ],
  scalability: [1, 2, 4].map((k) => ({ label: `${k} pair(s) = ${2 * k} clients`, pairs: k,
    opts: { protocol: 1, size: SIZE, encrypted: false } })),
};

async function runExperiment(name) {
  const rows = [], csv = ['label,run,latency_ms'];
  for (const cfg of experiments[name]) {
    const all = [], runMeans = []; let lost = 0;
    for (let r = 1; r <= RUNS; r++) {
      const res = await Promise.all(Array.from({ length: cfg.pairs || 1 }, () => runPair(cfg.opts)));
      const lat = res.flatMap((x) => x.lat); lost += res.reduce((s, x) => s + x.lost, 0);
      lat.forEach((v) => csv.push(`${cfg.label},${r},${v.toFixed(3)}`));
      all.push(...lat); runMeans.push(mean(lat));
      await new Promise((ok) => setTimeout(ok, 500));
    }
    rows.push(`| ${cfg.label} | ${RUNS} | ${all.length} | ${mean(all).toFixed(2)} | ${pct(all, 0.5).toFixed(2)} | ` +
              `${pct(all, 0.95).toFixed(2)} | ${sd(all).toFixed(2)} | ${sd(runMeans).toFixed(2)} | ${lost} |`);
  }
  const table = `\n### ${name}  (msg size ${SIZE} B, ${N} msgs x ${RUNS} runs, ms)\n\n` +
    '| Setup | Runs | Samples | Mean | Median | P95 | Std dev | Std dev of run means | Lost |\n' +
    '|---|---|---|---|---|---|---|---|---|\n' + rows.join('\n') + '\n';
  fs.writeFileSync(path.join(OUT, `${name}.csv`), csv.join('\n'));
  fs.appendFileSync(path.join(OUT, 'summary.md'), table);
  console.log(table);
}

(async () => {
  const arg = process.argv[2];
  const names = arg === 'all' ? Object.keys(experiments) : [arg];
  if (!names.every((n) => experiments[n])) {
    console.log('Usage: node perf/bench.js latency|protocol|encryption|scalability|all'); process.exit(1);
  }
  for (const n of names) await runExperiment(n);
  process.exit(0);
})().catch((e) => { console.error('Benchmark failed:', e.message); process.exit(1); });
