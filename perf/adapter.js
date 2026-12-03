// perf/adapter.js  (Student 4)
// The ONLY file you edit to match Student 1/2's real server + protocol formats.
// ASSUMPTIONS (change if the team decided otherwise):
//   - connect URL:  ws://HOST:PORT/?user=NAME&protocol=1|2   (add login/token here if auth is required)
//   - Protocol 1:   JSON  {type:'message', id, sender, receiver, timestamp, body}
//   - Protocol 2:   send  SEND|id|to|body      receive  MSG|id|from|body
const WebSocket = require('ws');
const HOST = process.env.HOST || 'localhost';
const PORT = process.env.PORT || 3000;

function connect(user, protocol) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://${HOST}:${PORT}/?user=${encodeURIComponent(user)}&protocol=${protocol}`);
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
}

function encode(protocol, { id, from, to, body }) {
  if (protocol === 1) {
    return JSON.stringify({ type: 'message', id, sender: from, receiver: to, timestamp: Date.now(), body });
  }
  return `SEND|${id}|${to}|${body}`;
}

function decode(protocol, raw) {            // returns {id, body} or null if not a chat message
  try {
    if (protocol === 1) {
      const m = JSON.parse(raw);
      return m.type === 'message' ? { id: m.id, body: m.body } : null;
    }
    const p = raw.split('|');
    return p[0] === 'MSG' ? { id: p[1], body: p.slice(3).join('|') } : null;
  } catch { return null; }
}

module.exports = { connect, encode, decode };
