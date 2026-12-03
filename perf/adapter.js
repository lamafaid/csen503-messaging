// perf/adapter.js  (Student 4) - talks to the real server exactly like a phone does:
//   1. POST /api/register (once) and POST /api/login -> token
//   2. ws://HOST:8080/?user=NAME&token=TOKEN&proto=json|text
// Messages are built/parsed with Student 2's real protocol modules.
import WebSocket from 'ws';
import * as json from '../protocols/protocol1.js';
import * as text from '../protocols/protocol2.js';
import { createMessage } from '../protocols/message.js';

const HOST = process.env.HOST || 'localhost';
const PORT = process.env.PORT || 8080;
const PASSWORD = 'bench-pass-1';
const P = { 1: { mod: json, name: 'json' }, 2: { mod: text, name: 'text' } };
const post = (url, body) => fetch(`http://${HOST}:${PORT}${url}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

// "username already taken" (HTTP 400) is fine: it means the bench user exists from an earlier run.
export const ensureUser = (name) => post('/api/register', { username: name, password: PASSWORD });

export async function connect(user, protocol) {
  const res = await post('/api/login', { username: user, password: PASSWORD });
  const { token } = await res.json();
  if (!token) throw new Error(`login failed for ${user}`);
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://${HOST}:${PORT}/?user=${user}&token=${token}&proto=${P[protocol].name}`);
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
}

export const encode = (protocol, { id, from, to, body }) =>
  P[protocol].mod.encode(createMessage({ type: 'msg', id, sender: from, receiver: to, body }));

export function decode(protocol, raw) {            // {id, body} for chat messages, null for acks/errors
  const { message } = P[protocol].mod.decode(raw);
  return message && message.type === 'msg' ? { id: message.id, body: message.body } : null;
}
