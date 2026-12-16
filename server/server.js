// =====================================================================
// server/server.js  (Student 1: Server and transport)
//
// Student 1 checklist and where each item is done in this file:
//   [1] Laptop server: fixed IP, port, firewall   -> section 1 (port + address) and the firewall command
//   [2] One record per client, route both ways    -> section 2 (clients map) and section 6 (routing)
//   [3] Unique ID, sequence number, dedup, acks   -> section 2 (seenIds, seqCounter) and section 6
//   [4] Offline queue, deliver on reconnect       -> section 4 (deliver, flushQueue)
//   [5] A crashed socket removes only that client -> section 8 (close/error handlers)
//   [6] Rooms (group messages)                    -> section 5 (rooms, joinRoom, sendToRoom)
//   [7] Hand-off: sendToUser, sendToRoom, events, server address -> section 9 (exports)
// =====================================================================

import express from 'express';
import { createServer } from 'http';
import { WebSocketServer } from 'ws';
import { EventEmitter } from 'events';
import { randomUUID } from 'crypto';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

import * as json from '../protocols/protocol1.js'; // Protocol 1: WebSocket + JSON (Student 2)
import * as text from '../protocols/protocol2.js'; // Protocol 2: WebSocket + custom text (Student 2)
import { register, login, getUser, listUsers } from '../auth/auth.js'; // bcrypt registration and login (Student 2)

// ---------------------------------------------------------------------
// 1. SERVER SETUP  [checklist 1]
// The port is fixed here. The server listens on 0.0.0.0 so phones on the
// same Wi-Fi can reach it. The fixed IP (router reservation or manual IP)
// and the Windows firewall rule are set outside the code, see README.
// ---------------------------------------------------------------------
const PORT = 8080;
const PROTOCOLS = { json, text }; // server picks the protocol per client, no other code changes

// ---------------------------------------------------------------------
// 2. STATE  [checklist 2 and 3]
// ---------------------------------------------------------------------
// One record per connected client: username -> { socket, proto }.      [checklist 2]
const clients = new Map();
// Room name -> set of member usernames.                                 [checklist 6]
const rooms = new Map();
// Messages the receiver has not acked yet: username -> Map(id -> { seq, message }).  [checklist 4]
// This is the offline queue, and it also covers messages written into a socket that
// was already dead (airplane mode) before the heartbeat noticed.
const unacked = new Map();
// Login token -> username. A WebSocket is only accepted with a valid token.
export const tokens = new Map(); // exported so /api/history can check the login token
// Message ids already accepted. Used to ignore re-sent messages.        [checklist 3]
const seenIds = new Set();
// Server-wide sequence number. It gives every delivery an order.        [checklist 3]
// It lives on the server only, because the shared message format has no seq field.
let seqCounter = 0;

// Counters for Student 4's /stats page.
export const stats = { connections: 0, totalConnections: 0, messages: 0, duplicates: 0, bytes: 0, errors: 0 };

// Events for the other students.                                         [checklist 7]
//   events.on('connect', user => ...)    a client connected
//   events.on('disconnect', user => ...) a client disconnected
//   events.on('message', msg => ...)     a message was accepted (Student 4 stores it in SQLite)
export const events = new EventEmitter();

// ---------------------------------------------------------------------
// 3. LOW-LEVEL SENDING
// ---------------------------------------------------------------------
// Builds a message sent by the server itself (acks and errors).
function makeMessage(type, receiver, body, id = randomUUID()) {
  return { type, id, sender: 'server', receiver, timestamp: Date.now(), body };
}

// Writes one message to one user's socket, encoded with THEIR protocol.
// Returns false if the user is offline. Callers use that to decide whether to queue.
function sendRaw(user, message) {
  const c = clients.get(user);
  if (!c || c.socket.readyState !== 1) return false; // 1 = socket OPEN
  const wire = PROTOCOLS[c.proto].encode(message);
  stats.bytes += Buffer.byteLength(wire);
  c.socket.send(wire);
  return true;
}

// ---------------------------------------------------------------------
// 4. OFFLINE QUEUE  [checklist 4]
// ---------------------------------------------------------------------
// Offline queue, part 1: every message is stored with a sequence number until the
// receiver acks it, and sent now if the receiver is online.
// Why not drop it after sending? A phone in airplane mode keeps its socket "open" on
// the server for a few seconds, so a send can succeed and still never arrive.
// Only the receiver's ack proves it arrived.
function deliver(user, message) {
  const seq = ++seqCounter;
  if (!unacked.has(user)) unacked.set(user, new Map());
  unacked.get(user).set(message.id, { seq, message });
  sendRaw(user, message); // if the user is offline, it simply waits in unacked
}

// Offline queue, part 2: the receiver acked this message, so it is delivered.
function confirmDelivery(user, id) {
  unacked.get(user)?.delete(id);
}

// Offline queue, part 3: called when a user reconnects.
// Re-sends everything not acked yet, oldest first (ordered by seq). The client ignores
// ids it already shows, so a message that did arrive but whose ack was lost is not shown twice.
function flushQueue(user) {
  const pending = unacked.get(user);
  if (!pending) return;
  const ordered = [...pending.values()].sort((a, b) => a.seq - b.seq);
  for (const { message } of ordered) {
    if (!sendRaw(user, message)) return; // socket died again: the rest stays queued
  }
}

// ---------------------------------------------------------------------
// 5. ROOMS  [checklist 6]
// A message sent to a group goes to every member except the sender.
// Offline members get it through the same queue as normal messages.
// ---------------------------------------------------------------------
export function joinRoom(user, room) {
  if (!rooms.has(room)) rooms.set(room, new Set());
  rooms.get(room).add(user);
}

export function sendToRoom(message) { // message.receiver is the room name
  const members = rooms.get(message.receiver);
  if (!members) return;
  for (const member of members) {
    if (member !== message.sender) deliver(member, message);
  }
}

// ---------------------------------------------------------------------
// 6. ROUTING OF INCOMING MESSAGES  [checklist 2 and 3]
// Every message from a client goes through here.
// ---------------------------------------------------------------------
// Routing to one user. This is the hand-off function.                    [checklist 7]
export function sendToUser(message) {
  deliver(message.receiver, message);
}

function handleMessage(username, proto, raw) {
  // Strict decoding: malformed input gets an error reply, the server never crashes.
  const { message, error } = PROTOCOLS[proto].decode(raw);
  if (error) {
    stats.errors++;
    sendRaw(username, makeMessage('error', username, error));
    return;
  }

  // Never trust the sender field. Use the name this socket logged in with.
  message.sender = username;

  // A client acks every message it receives, so the server can stop re-sending it.
  if (message.type === 'ack') {
    confirmDelivery(username, message.id);
    return;
  }

  // Join a room. Needs "join" in TYPES in protocols/message.js.          [checklist 6]
  // The creator lists the other members in body ("sara,omar"), so they are added
  // too and get the group's messages without having to join themselves.
  if (message.type === 'join') {
    const room = message.receiver;
    // A group may not take a username, or messages to that user would go to the group.
    if (!rooms.has(room) && getUser(room)) {
      stats.errors++;
      sendRaw(username, makeMessage('error', username, 'group name is taken by a user', message.id));
      return;
    }
    const listed = message.body.split(',').map((m) => m.trim()).filter((m) => getUser(m));
    for (const member of new Set([username, ...listed])) {
      joinRoom(member, room);
      events.emit('join', member, room); // Student 4 stores group membership
    }
    sendRaw(username, makeMessage('ack', username, '', message.id));
    return;
  }

  if (message.type !== 'msg') return;

  // No duplication: the client re-sends until it gets an ack. If we already routed
  // this id, we only ack again (so the client stops re-sending) and do NOT route it again.
  if (seenIds.has(message.id)) {
    stats.duplicates++;
    sendRaw(username, makeMessage('ack', username, '', message.id));
    return;
  }

  // Validate the receiver before accepting the message.
  const room = rooms.get(message.receiver);
  if (room && !room.has(username)) { // group exists but the sender never joined it
    stats.errors++;
    sendRaw(username, makeMessage('error', username, 'join the group first', message.id));
    return;
  }
  if (!room && !getUser(message.receiver)) { // not a group and not a registered user
    stats.errors++;
    sendRaw(username, makeMessage('error', username, 'unknown receiver', message.id));
    return;
  }

    // Typing signal (id starts with "typ-"): live only. It is not saved, not queued for
  // offline users and not counted. We still ack it so the client does not re-send it.
  if (message.id.startsWith('typ-')) {
    sendRaw(username, makeMessage('ack', username, '', message.id));
    if (room) {
      for (const member of room) if (member !== username) sendRaw(member, message);
    } else {
      sendRaw(message.receiver, message);
    }
    return;
  }

  // Accepted: remember the id, confirm receipt to the sender, tell Student 4, then route.
  seenIds.add(message.id);
  stats.messages++;
  // Log what the server actually sees. With encryption on, body is only ciphertext (hex).
  // [P1 json] / [P2 text] = the sender's protocol; the byte count shows P2 is smaller on the wire.
  const label = proto === 'text' ? 'P2 text' : 'P1 json';
  console.log(`msg [${label}, ${Buffer.byteLength(raw)} B] ${message.sender} -> ${message.receiver}: ${message.body}`);
  sendRaw(username, makeMessage('ack', username, '', message.id));
  events.emit('message', { ...message, isGroup: !!room }); // Student 4 stores it (isGroup tells db 1-to-1 from group)

  if (room) sendToRoom(message); // group message goes to all members   [checklist 6]
  else sendToUser(message);      // direct message goes to one user      [checklist 2]
}

// ---------------------------------------------------------------------
// 7. HTTP: SERVE THE CLIENT AND LOG IN
// The phones load the page over plain HTTP from this server.
// Register and login use Student 2's bcrypt code. Login returns a token,
// which the client must present when opening the WebSocket.
// ---------------------------------------------------------------------
export const app = express(); // exported so Student 4 can add /stats and /api/history
app.use(express.json());

const here = path.dirname(fileURLToPath(import.meta.url));
app.use(express.static(path.join(here, '..', 'client'))); // Student 3's page
// The page imports the shared protocol code and the @noble encryption libraries
// directly in the browser (see the import map in client/index.html), so serve them too.
// Only @noble is exposed from node_modules, not the server's other packages.
app.use('/protocols', express.static(path.join(here, '..', 'protocols')));
app.use('/node_modules/@noble', express.static(path.join(here, '..', 'node_modules', '@noble')));

app.post('/api/register', async (req, res) => {
  const { username, password } = req.body || {};
  const result = await register(username, password);
  res.status(result.error ? 400 : 200).json(result);
});

app.post('/api/login', async (req, res) => {
  const { username, password } = req.body || {};
  const result = await login(username, password);
  if (result.error) return res.status(401).json(result);
  const token = randomUUID();
  tokens.set(token, username);
  res.json({ ok: true, token });
});

// GET /api/users?token=TOKEN -> { users: ["farah", "sara", ...] }  (usernames only, never hashes)
// The client fills its chat list from this, so newly registered users show up.
app.get('/api/users', (req, res) => {
  if (!tokens.has(String(req.query.token || ''))) {
    return res.status(401).json({ error: 'not logged in' });
  }
  res.json({ users: listUsers() });
});

// GET /api/online?token=TOKEN -> { online: ["farah", "sara"] }  (who is connected right now)
// The client uses it for the green "online" dot.
app.get('/api/online', (req, res) => {
  if (!tokens.has(String(req.query.token || ''))) {
    return res.status(401).json({ error: 'not logged in' });
  }
  res.json({ online: [...clients.keys()] });
});

// ---------------------------------------------------------------------
// 8. WEBSOCKET CONNECTIONS  [checklist 2 and 5]
// Client connects to:
//   ws://<ip>:8080/?user=hala&token=<token from /api/login>&proto=json   (proto = json | text)
// ---------------------------------------------------------------------
const server = createServer(app);
const wss = new WebSocketServer({ server });

wss.on('connection', (socket, req) => {
  const url = new URL(req.url, 'http://x');
  const username = url.searchParams.get('user') || '';
  const token = url.searchParams.get('token') || '';
  const proto = url.searchParams.get('proto') === 'text' ? 'text' : 'json';

  // Reject sockets that did not log in first.
  if (!username || tokens.get(token) !== username) {
    socket.close(4001, 'not logged in');
    return;
  }

  // Same user connecting again (phone reconnect, or a second tab/phone): keep the new socket.
  // Close code 4002 tells the old page it was replaced, so it does not reconnect and kick
  // this one out again (two tabs of the same user used to kick each other forever).
  const old = clients.get(username);
  if (old) old.socket.close(4002, 'logged in somewhere else');

  // Create the record for this client.                                   [checklist 2]
  clients.set(username, { socket, proto });
  stats.connections = clients.size;
  stats.totalConnections++;
  socket.isAlive = true;
  console.log(`+ ${username} connected (${proto === 'text' ? 'P2 text' : 'P1 json'}), online: ${clients.size}`);
  events.emit('connect', username); // hand-off event                     [checklist 7]

  // Reconnect sync: deliver everything this user missed while offline.   [checklist 4]
  flushQueue(username);

  socket.on('pong', () => { socket.isAlive = true; }); // heartbeat reply, see section 10

  socket.on('message', (data) => {
    stats.bytes += data.length;
    // try/catch: a bug while handling one message must not take the server down.  [checklist 5]
    try { handleMessage(username, proto, data.toString()); }
    catch (err) { stats.errors++; console.log('handler error:', err.message); }
  });

  // A closed or crashed socket removes ONLY this client.                 [checklist 5]
  // The check makes sure a newer socket for the same user is not removed by mistake.
  socket.on('close', () => {
    if (clients.get(username)?.socket === socket) {
      clients.delete(username);
      stats.connections = clients.size;
      console.log(`- ${username} disconnected, online: ${clients.size}`);
      events.emit('disconnect', username); // hand-off event               [checklist 7]
    }
  });

  // Socket errors are logged and counted, they never reach other clients. [checklist 5]
  socket.on('error', (err) => { stats.errors++; console.log(`socket error (${username}):`, err.message); });
});

// ---------------------------------------------------------------------
// 9. SERVER ADDRESS (hand-off)  [checklist 1 and 7]
// Prints the IP:port the phones should open. Also exported for other modules.
// ---------------------------------------------------------------------
export function getServerAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list) if (i.family === 'IPv4' && !i.internal) out.push(`${i.address}:${PORT}`);
  }
  return out;
}

// ---------------------------------------------------------------------
// 10. HEARTBEAT  [checklist 5]
// A phone that leaves the Wi-Fi may never send a close event. Every 4 s we ping
// each client. If one did not answer the previous ping, we terminate that socket
// (which triggers the close handler above) so dead clients do not pile up, and the
// active-connection count drops within ~8 s (the rubric allows ~10 s).
// ---------------------------------------------------------------------
setInterval(() => {
  for (const { socket } of clients.values()) {
    if (!socket.isAlive) { socket.terminate(); continue; }
    socket.isAlive = false;
    socket.ping();
  }
}, 4000); // ping every 4 s: a dead phone is dropped within ~8 s (rubric wants ~10 s)

// ---------------------------------------------------------------------
// START  [checklist 1]
// ---------------------------------------------------------------------
server.listen(PORT, '0.0.0.0', () => {
  console.log('Server listening. Open on phones:');
  getServerAddresses().forEach((a) => console.log(`  http://${a}`));
});