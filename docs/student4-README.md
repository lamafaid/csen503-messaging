# Student 4: Data, Metrics and Performance

Branch: `student4-db-stats`

This part covers persistent storage (SQLite), the live `/stats` page, and the performance experiments.

## Status

| Item | State |
|---|---|
| SQLite storage (users, messages, groups) | Written, unit-checked in isolation |
| Live `/stats` page | Written, not yet run on the real server |
| Server and auth hooks | Written, not yet run on the real server |
| History endpoint `/api/history` | Written, needs Student 3's page to call it |
| Benchmarks (`perf/`) | Written, not yet run |
| Benchmark results and PDF tables | Pending (needs a running server) |

## Files

| File | What it does |
|---|---|
| `server/db.js` | SQLite database (Node's built-in `node:sqlite`, no package to install) |
| `server/stats.js` | `/stats` page and `/stats.json`, with messages per second and bytes per second |
| `server/persistence.js` | Connects Student 1's server to the database and the stats page |
| `server/start.js` | Entry point: starts the server and then the persistence layer |
| `perf/adapter.js` | Logs in and connects like a phone does; uses Student 2's real protocol modules |
| `perf/bench.js` | Runs the performance experiments and writes tables and CSV files to `results/` |

## Changes to teammates' files (small)

`server/server.js` (Student 1), 5 lines:
- exports `app` and `tokens`
- emits a `join` event when a user joins a group
- adds `isGroup` to the `message` event
- ping interval changed from 15 s to 4 s, so a dead phone is dropped in about 8 s

`auth/auth.js` (Student 2):
- users are stored in SQLite instead of an in-memory Map, so accounts survive a server restart

## How to run

Requires Node 22.13 or newer (checked with `node -v`).

```
node server/start.js
```

- Phones open `http://<laptop-ip>:8080`
- Live metrics: `http://<laptop-ip>:8080/stats`
- The database file is created at `data/chat.db` (ignored by git)

The old `node server/server.js` still starts the chat, but without storage and without `/stats`.

## Database design

- `users`: username, bcrypt hash, created_at (never a plain-text password)
- `messages`: id (primary key), sender, receiver, is_group, ts, body
- `group_members`: group_id, username

Key decisions:
- The message `id` is the primary key and saving uses `INSERT OR IGNORE`, so a re-sent message is never stored twice.
- `is_group` keeps group messages out of one-to-one chats.
- `body` is stored exactly as received, so special characters, Arabic text and `\n` or `\t` survive, and encrypted messages stay ciphertext.
- WAL mode with `synchronous = FULL` means an accepted message survives a server restart.
- History uses a row cursor, not client timestamps, so reconnect sync has no gaps or repeats even if phone clocks differ.

## Endpoints

| Endpoint | Purpose |
|---|---|
| `GET /stats` | Live metrics page (updates every second without reload) |
| `GET /stats.json` | The same numbers as JSON |
| `GET /api/history?user=NAME&token=TOKEN&after=CURSOR` | Full history for a user, oldest first. `after` is optional (default 0) |

History response: `{ messages: [{ cursor, id, sender, receiver, isGroup, timestamp, body }] }`.
The client keeps the highest `cursor` and ignores any message whose `id` it already shows.

## Metrics shown on `/stats`

Active connections, messages per second, bytes per second, total messages, total bytes, connections so far, duplicates ignored, errors, uptime.

## Performance experiments

With the server running:

```
node perf/bench.js all
```

| Experiment | Compares |
|---|---|
| `latency` | Average end-to-end delay, Protocol 1, plain |
| `protocol` | Protocol 1 (JSON) vs Protocol 2 (text) |
| `encryption` | Unencrypted vs AES-GCM (the team's real `crypto.js`) |
| `scalability` | 1, 2 and 4 sender/receiver pairs (optional) |

Method: each run sends 50 messages (plus 3 warm-up that are discarded), 5 runs per setup, 100-byte messages.
Latency is measured from send to receipt on the other client, by message id.
A message not received within 2 seconds counts as lost.
Reported: mean, median, P95, standard deviation, run-to-run deviation, lost messages.
Results are written to `results/summary.md` and `results/*.csv`.

The benchmark creates users named `bench_a1`, `bench_b1`, and so on.

## Known limits

- Accepted-message ids (duplicate detection), the offline queue and login tokens are in server memory. After a restart, clients log in again and fetch what they missed from `/api/history`.
- SQLite has a single writer. This is fine for a handful of phones, not for large scale.
- Benchmarks run sender and receiver on one machine, so they do not include the effect of Wi-Fi distance.
- `node:sqlite` is marked experimental in Node and prints a warning on start. This is harmless.
- Metrics are kept in memory and reset on restart.

## Still to do

- [ ] Run the server for the first time and check `/stats`
- [ ] Student 3: load history from `/api/history` in the phone page
- [ ] Test with real phones (restart check, airplane-mode drop check)
- [ ] Run `node perf/bench.js all` and add the tables to the PDF
- [ ] Open the pull request to `main`
