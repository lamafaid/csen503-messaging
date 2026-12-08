// server/persistence.js  (Student 4)
// Connects Student 1's server to the database and the stats page.
//  - every accepted message is saved in SQLite   (events 'message')
//  - group membership is saved and restored      (events 'join', + restore on startup)
//  - GET /api/history gives a device the full history (second device / after restart)
//  - /stats and /stats.json
import { app, events, joinRoom, stats, tokens } from './server.js';
import * as db from './db.js';
import { mountStats } from './stats.js';

// Restore group rooms after a server restart (rooms live in memory in server.js).
for (const { group_id, username } of db.getAllMemberships()) joinRoom(username, group_id);

events.on('message', (msg) => {
  try { db.saveMessage(msg); }                       // duplicate ids are ignored by the database
  catch (err) { stats.errors++; console.log('db save error:', err.message); }
});

events.on('join', (user, room) => {
  try { db.addGroupMember(room, user); }
  catch (err) { stats.errors++; console.log('db join error:', err.message); }
});

// GET /api/history?user=NAME&token=TOKEN&after=CURSOR   (after is optional, default 0 = everything)
// Returns { messages: [{ cursor, id, sender, receiver, isGroup, timestamp, body }, ...] } oldest first.
// The client keeps the highest `cursor` it has seen and de-duplicates by `id`.
app.get('/api/history', (req, res) => {
  const user = String(req.query.user || '');
  if (!user || tokens.get(String(req.query.token || '')) !== user) {
    return res.status(401).json({ error: 'not logged in' });
  }
  res.json({ messages: db.getHistoryForUser(user, Number(req.query.after) || 0) });
});

mountStats(app, stats);
console.log('Persistence + /stats ready (database file: data/chat.db)');
