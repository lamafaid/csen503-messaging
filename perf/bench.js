// perf/bench.js  (Student 4)
// Usage:  node perf/bench.js latency | protocol | encryption | scalability | all
// Env:    HOST PORT N (msgs per run, default 50) RUNS (default 5) SIZE (bytes, default 100) WARM (default 3)
// Measures end-to-end time  A -> server -> B  (sender and receiver run in this one process = same clock).
// The server must be running:  node server/start.js
import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { fileURLToPath } from 'url';
import { connect, encode, decode, ensureUser } from './adapter.js';
import { deriveKey, encrypt, decrypt } from '../protocols/crypto.js';   // the team's real AES-GCM code

const N = +process.env.N || 50, RUNS = +process.env.RUNS || 5;
const SIZE = +process.env.SIZE || 100, WARM = +process.env.WARM || 3;
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'results');
fs.mkdirSync(OUT, { recursive: true });
const key = deriveKey('bench-passphrase');

// One sender/receiver pair. Fixed user names (bench_a1, bench_b1 ...) so no junk accounts pile up.
async function runPair({ protocol, size, encrypted }, k = 1) {
  const A = `bench_a${k}`, B = `bench_b${k}`;
  await ensureUser(A); await ensureUser(B);
  const [a, b] = await Promise.all([connect(A, protocol), connect(B, protocol)]);
  const pending = new Map();
  b.on('message', (raw) => {
    const m = decode(protocol, raw.toString());
    const p = m && pending.get(m.id);
    if (!p) return;
    pending.delete(m.id);
    if (encrypted) decrypt(key, m.body);
    p.resolve(performance.now() - p.t0);
  });
  const lat = []; let lost = 0;
  for (let i = 0; i < N + WARM; i++) {
    const id = randomUUID();
    const t0 = performance.now();                       // includes sender-side encryption time
    const body = encrypted ? encrypt(key, 'x'.repeat(size)) : 'x'.repeat(size);
    const got = new Promise((resolve) => pending.set(id, { resolve, t0 }));
    a.send(encode(protocol, { id, from: A, to: B, body }));
    const l = await Promise.race([got, new Promise((r) => setTimeout(() => r(null), 2000))]);
    if (l === null) { pending.delete(id); if (i >= WARM) lost++; }
    else if (i >= WARM) lat.push(l);                    // first WARM msgs are warm-up, discarded
  }
  a.close(); b.close();
  await new Promise((ok) => setTimeout(ok, 300));
  return { lat, lost };
}

const mean = (x) => x.reduce((s, v) => s + v, 0) / (x.length || 1);
const sd = (x) => { const m = mean(x); return Math.sqrt(mean(x.map((v) => (v - m) ** 2))); };
const pct = (x, p) => { const s = [...x].sort((u, v) => u - v); return s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? NaN; };

const base = { protocol: 1, size: SIZE, encrypted: false };
const experiments = {
  latency: [{ label: `Protocol 1 (JSON), plain, ${SIZE} B`, opts: base }],
  protocol: [
    { label: 'Protocol 1 (JSON)', opts: base },
    { label: 'Protocol 2 (text)', opts: { ...base, protocol: 2 } },
  ],
  encryption: [
    { label: 'Unencrypted', opts: base },
    { label: 'AES-GCM encrypted', opts: { ...base, encrypted: true } },
  ],
  scalability: [1, 2, 4].map((k) => ({ label: `${k} pair(s) = ${2 * k} clients`, pairs: k, opts: base })),
};

async function runExperiment(name) {
  const rows = [], csv = ['label,run,latency_ms'];
  for (const cfg of experiments[name]) {
    const all = [], runMeans = []; let lost = 0;
    for (let r = 1; r <= RUNS; r++) {
      const res = await Promise.all(Array.from({ length: cfg.pairs || 1 }, (_, i) => runPair(cfg.opts, i + 1)));
      const lat = res.flatMap((x) => x.lat); lost += res.reduce((s, x) => s + x.lost, 0);
      lat.forEach((v) => csv.push(`${cfg.label},${r},${v.toFixed(3)}`));
      all.push(...lat); runMeans.push(mean(lat));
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

const arg = process.argv[2];
const names = arg === 'all' ? Object.keys(experiments) : [arg];
if (!names.every((n) => experiments[n])) {
  console.log('Usage: node perf/bench.js latency|protocol|encryption|scalability|all'); process.exit(1);
}
try { for (const n of names) await runExperiment(n); process.exit(0); }
catch (e) { console.error('Benchmark failed:', e.message, '\nIs the server running (node server/start.js)?'); process.exit(1); }
