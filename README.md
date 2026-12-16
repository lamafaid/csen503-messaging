# csen503-messaging

A real-time client-server messaging system. One laptop runs the server, and each team member's phone is a client in the mobile browser, all on the same Wi-Fi.

## Design Document (submission PDF)

- **[docs/Design-Document.pdf](docs/Design-Document.pdf)**: the 3-page design document (bullet points, 11 pt)
  - Covers the design for each layer (network/link, transport, application), both protocols, the additional features (registration + storage, group chat, encryption) and the performance evaluation
- Source: [docs/design-document.html](docs/design-document.html). To rebuild the PDF after editing it (Windows, Edge):
  - `& "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --headless=new --no-pdf-header-footer --print-to-pdf="$PWD\docs\Design-Document.pdf" "$PWD\docs\design-document.html"`
- Performance numbers come from `node perf/bench.js all`; the raw data is in [results/](results/) (`summary.md` and one `.csv` per experiment)

## How to Run

- Install Node.js (LTS), then run `npm install` in the repo root
- Start the server: `node server/start.js`
- The server prints its address (`http://<ip>:8080`); open it on each phone connected to the same Wi-Fi
- Run the unit tests: `node --test`

## Tech Stack

- Language: JavaScript (Node.js LTS), used for both server and client
- Server: `express` + `ws` (WebSocket)
- Client: plain HTML, CSS and JavaScript (mobile browser, nothing to install)
- Protocol 1: WebSocket + JSON
- Protocol 2: WebSocket + custom text format
- Database: SQLite (`node:sqlite`, built into Node 22+)
- Passwords: `bcryptjs`
- Encryption: AES-GCM via `@noble/ciphers`
- Transport: TCP (via WebSocket) on the local Wi-Fi

## Application Layer: Message Structure (Student 2)

- All messages share one structure, defined in `protocols/message.js`
- Fields: `type`, `id`, `sender`, `receiver`, `timestamp`, `body`
- `id` is a unique string (UUID), so ids from different clients never collide
- `receiver` is a username, or a group name for group chat
- Types:
  - `msg`: normal chat message
  - `ack`: server confirms receipt (same `id`); clients re-send until they get one
  - `error`: reply to a malformed message; `body` holds the reason
  - `join`: a client joins the group named in `receiver`; the first join creates the group
- `validateMessage()` checks every decoded message and returns `null` if valid, or an error string
- Strict validation means malformed input gets an `error` reply instead of crashing the server

## Application Layer: Protocols (Student 2)

- Protocol 1: WebSocket + JSON
  - Each message is sent as a JSON string
  - Example: `{"type":"msg","id":"1","sender":"hala","receiver":"sara","timestamp":1793616564156,"body":"hi"}`
  - Larger on the wire, because every field name is sent in every message
- Protocol 2: WebSocket + custom text format
  - Format: `TYPE|id|sender|receiver|timestamp|body`
  - Example: `MSG|1|hala|sara|1793616564156|hi`
  - Smaller on the wire, because the position of a field decides its meaning
  - The body is last because it is the only field that can contain `|`. The decoder splits off the first 5 fields and treats everything after as the body
  - Usernames cannot contain `|`
- Both modules export `encode(message)` and `decode(data)`, so the server can switch protocols without other changes
- `decode()` returns `{ message }` on success or `{ error }` on failure, for both protocols
- Strict decoding:
  - Protocol 1 catches invalid JSON; protocol 2 rejects messages with fewer than 6 fields
  - Both then run `validateMessage()`
  - Malformed input gets an `error` reply instead of crashing the server
- Unit tests in `protocols/protocols.test.js` (run with `node --test`)

## Encryption (Student 2)

- AES-256-GCM, done on the client with `@noble/ciphers`
- Key: derived from a shared passphrase with PBKDF2-SHA256 (`@noble/hashes`)
  - Fixed salt and 100,000 iterations, giving a 32-byte key
  - The same passphrase gives the same key on every phone, so the key never travels over the network
  - One passphrase per group chat
- Nonce: 12 random bytes generated for every message
  - AES-GCM breaks if a nonce is reused with the same key
  - It is not secret, so it is sent in front of the ciphertext
  - `body` = nonce (hex) + ciphertext (hex)
- Pipeline:
  - Sender: `encrypt()` the body, then `encode()` the message
  - Receiver: `decode()` the message, then `decrypt()` the body
- The server only sees ciphertext in `body`
  - Sender, receiver and timestamp are not encrypted, since the server needs them to route messages
- GCM adds an integrity tag
  - A wrong key or a tampered body makes `decrypt()` return `null` instead of garbage, and nothing crashes
- Why not Web Crypto: `crypto.subtle` only works on HTTPS or localhost, and the phones load the page over plain HTTP
- Key sharing: the group agrees on a passphrase outside the app and types it on each phone; it is never sent to the server
- Known limits:
  - Sender, receiver and timestamp are visible to the server (needed for routing)
  - The passphrase has to be shared by hand, and anyone who knows it can read that chat
  - No forward secrecy: one leaked passphrase exposes every message encrypted with it

## Registration and Login (Student 2)

- Passwords are hashed with `bcryptjs` and never stored as plain text
  - A random salt is added to every password and stored inside the hash, so two users with the same password get different hashes
  - Cost 10 means 2^10 rounds of work, which makes bcrypt deliberately slow and guessing passwords expensive
- Usernames: `validateUsername()` accepts 3-20 characters, using letters, digits and `_`
  - `|` is not allowed because it would break field splitting in protocol 2
- `register(username, password)` returns `{ ok: true }` or `{ error }`
  - Checks, in order: valid username, password of at least 6 characters, username not already taken
- `login(username, password)` returns `{ ok: true }` or `{ error }`
  - A wrong username and a wrong password give the same error, so an attacker cannot find out which usernames exist
- `listUsers()` returns the registered usernames (never the hashes), for the contact list
- Storage: users are stored in SQLite (`server/db.js`, Student 4), behind `getUser()` and `saveUser()`
  - `register`, `login` and their tests did not change; `username` is the table's primary key, so duplicates are impossible
  - `listUsers()` reads the usernames from the database (never the hashes)
  - `node --test` uses an in-memory database, so tests never touch real data
- Every function returns an error object instead of throwing, so bad input cannot crash the server
- Known limits: usernames and password hashes survive a restart, but login tokens are kept in memory by the server, so after a restart users have to log in again

## Running Encryption in the Phone Browser (Student 2)

- Web Crypto (`crypto.subtle`) only exists on HTTPS or localhost, and the phones load the page over plain HTTP
- We use `@noble/ciphers` and `@noble/hashes` instead, which run in any browser
- The page needs `protocols/` and `node_modules/` served as static files, and an import map in the page tells the browser where the `@noble` packages live
- Tested on a phone over HTTP: encryption and decryption work while `crypto.subtle` is `undefined`

## Server and Transport (Student 1)

Code: `server/server.js` (Express + `ws`). Run with `node server/server.js`.

### Task checklist

**Laptop server setup**
- [x] Fixed port: 8080 (TCP), listening on all interfaces (`0.0.0.0`)
- [x] Server prints its address at startup (`http://<ip>:8080`), and the phones open that address
- [x] Firewall rule: inbound TCP 8080, all network profiles
  - `New-NetFirewallRule -DisplayName "CSEN503 Messaging" -Direction Inbound -Protocol TCP -LocalPort 8080 -Action Allow -Profile Any` (Administrator PowerShell, once)
- [x] Serves the client page (`client/`) over plain HTTP, plus `/protocols/` and `/node_modules/@noble/`, which the page imports in the browser (only `@noble` is exposed from `node_modules`)
- [ ] Fixed IP on the demo network: waiting for the TA's answer. Nothing in the code depends on a specific IP, so the server works on any network

**Clients and routing**
- [x] One record per connected client: username, socket, chosen protocol
- [x] Messages are routed both ways between any two clients
- [x] Login required: `POST /api/register` and `POST /api/login` use Student 2's bcrypt code and return a token. A WebSocket without a valid token is closed (code 4001)
- [x] Each client can use a different protocol (`proto=json` or `proto=text`)
- [x] `sender` is overwritten with the logged-in username, so nobody can pretend to be someone else
- [x] Malformed input gets an `error` reply and the server keeps running
- [x] A message to an unknown user gets an `error` reply

**Unique IDs, sequence numbers, acks**
- [x] The client creates a unique `id`, and the server ignores ids it has already seen
- [x] The server acks every accepted message, and acks repeats too, so the client stops re-sending
- [x] Clients re-send until they get an ack (server side done; the re-send loop is in the client)
- [~] Sequence number: kept on the server only, to order the offline queue. The shared message format has no `seq` field

**Offline users**
- [x] Every message stays queued for its receiver until the receiver acks it (the client acks every message it receives)
  - Why: a phone in airplane mode still looks connected for a few seconds, so a send can "succeed" and never arrive. Only the receiver's ack proves delivery
- [x] On reconnect, everything not acked is re-sent, oldest first (by sequence number)
- [x] A message that arrived but whose ack was lost is re-sent too; the client ignores ids it already shows, so it is not shown twice
- [ ] The queue is in memory, so a server restart clears it

**Crash handling**
- [x] A closed or crashed socket removes only that client
- [x] A reconnect replaces the old socket and is not removed by the old socket's close event
- [x] Errors are caught per message, so one bad message cannot stop the server
- [x] Heartbeat: ping every 4 s, and terminate clients that did not answer, to clear phones that left the Wi-Fi silently. The active-connection count drops within ~8 s (rubric: ~10 s)

**Rooms (group chat)**
- [x] `join` message type (`receiver` = group name), added to `TYPES` in `protocols/message.js`
- [x] The creator lists the other members in `body` (`"sara,omar"`); registered ones are added too, so they get messages without joining themselves
- [x] A group cannot take the name of a user (otherwise messages to that user would go to the group)
- [x] Each member added emits a `join` event, so Student 4 can store membership
- [x] A group message goes to every member except the sender
- [x] Offline members get group messages through the same queue
- [x] A client that has not joined cannot post to the group
- [ ] Room membership is in memory, so a restart clears it

**Hand-off to the other students**
- [x] `sendToUser(msg)` and `sendToRoom(msg)`
- [x] `events`: `connect`, `disconnect`, and `message` (every accepted message, for Student 4's SQLite storage)
- [x] `getServerAddresses()`: the `IP:port` the phones should open
- [x] `stats`: active connections, total connections, messages, duplicates, bytes, errors (for Student 4's `/stats` page)

### How a client connects
- Login: `POST /api/login` with `{ "username": "...", "password": "..." }` returns `{ "token": "..." }`
- WebSocket: `ws://<host>/?user=NAME&token=TOKEN&proto=json` (`proto=text` for Protocol 2)
- The client should use `location.host` instead of a hardcoded IP

### Testing
- [x] Routing, acks and login checked with two clients (sender gets an ack, receiver gets the message)
- [x] Offline queue checked by sending to a disconnected user and then reconnecting them
- [x] Script checks, all passing:
  - duplicate id delivered once and acked twice
  - group message reaches members, not the sender or non-members
  - non-member blocked from posting
  - unknown receiver gives an error
  - malformed message gives an error with no crash
  - bad token rejected
  - Protocol 2 message routed and acked
  - one client dying does not affect the others
- [x] End-to-end checks with all branches merged (client + database), all passing:
  - the page loads both protocols and the encryption library in the browser
  - group created with members reaches them; non-members get nothing
  - Arabic, quotes, braces, `|`, `\`, literal `\n`/`\t` and newlines arrive unchanged
  - silent dead socket (airplane mode) is dropped in under 10 s
  - messages sent while the receiver was in airplane mode arrive on reconnect, once each, in order
  - two phones sending at the same moment: both arrive
- [x] The server logs every accepted message body, so the TA can see that it only holds ciphertext
- [ ] Not yet tested with the real client on phones over Wi-Fi

### Known limits
- Users, tokens, the offline queue and room membership are in memory (a server restart clears them)
- A client that never acks would get its unacked messages again on every reconnect (our client always acks)

## Client (Student 3)

Code: `client/` (plain HTML, CSS and JavaScript, no framework, no build step). The server serves the page at `http://<ip>:8080`. A longer checklist is in [docs/student3-README.md](docs/student3-README.md).

### Code layout
- `client/state/state.js`: contacts, chats, outbox, token and key
- `client/network/network.js`: WebSocket, reconnect, sending, login requests
- `client/ui/`: everything on screen
  - `ui.js`: login, chat list, chat, new group, rendering and buttons
  - `extras.js`, `fun.js`, `profile.js`, `shell.js`, `emoji.js`, `polish.js`: the extra features below
- `client/dev/mock-server.js`: small fake server used only to test the page before the real server was ready (not needed to run the project)

### Task checklist

**Login and connection**
- [x] Register and log in with username + password (`POST /api/register`, `POST /api/login`)
- [x] The token opens `ws://<host>:8080/?user=NAME&token=TOKEN&proto=json|text`; the host comes from the page address, no hardcoded IP
- [x] A close with code 4001 (not logged in) returns the page to the login screen; code 4002 (logged in elsewhere) stops the page from reconnecting
- [x] Connection status (Connected / Reconnecting / Offline) always visible at the top, with a short "Back online" message after a reconnect

**Unique IDs, acks, reconnect**
- [x] Every message gets a unique id and waits in an outbox until the server acks it
- [x] The outbox is re-sent on reconnect, oldest first, after the groups are joined again
- [x] Automatic reconnect with growing delay (1 s up to 10 s); it also reconnects at once when the network comes back, when the phone wakes up, or when a sent message is not acked within 6 s
- [x] The client acks every message it receives and ignores an id it already shows, so nothing appears twice
- [x] Each message shows Sending..., Delivered, Seen or Failed (with the server's reason)

**Protocols and encryption**
- [x] A switch chooses Protocol 1 (JSON) or Protocol 2 (text); the page reconnects with the new proto
- [x] Both protocols use the shared code in `protocols/`
- [x] Messages are encrypted in the browser (AES-256-GCM, key from a passphrase typed on each phone); the server only sees ciphertext and the key is never sent

**Chats and groups**
- [x] Start a chat by typing a username; search box and All/Direct/Groups tabs; unread badge and time per chat
- [x] Registered users appear in the chat list automatically; online dot (`GET /api/online`)
- [x] Create a group with a name and chosen members (`"sara,omar"` in the join body); sender name and color on group messages
- [x] After login the page loads the history (`GET /api/history`), so a second device or a restart shows the full chat
- [x] "Send N test messages" button: sends N messages in a burst and shows how many were acked and the average round-trip time

### Extra features (client only)
- Every extra travels as an **ordinary encrypted `msg`** (same six fields, unique id, ack, outbox), so the server and both protocols are unchanged
- A hidden message starts with a marker (for example `~~rx~~`); the client reads the marker after decrypting and does not show it as a bubble
- Chatting
  - Reply with a quote, edit, delete (for me / for everyone), forward, star, copy, emoji reactions, double tap for a heart
  - Photos, GIFs (needs internet), polls with live counts, translate a message (needs internet), `@everyone` in groups
  - Typing dots, seen ticks, online status, disappearing messages, search inside and across chats
  - Pin, mute, mark as read, clear and delete a chat, Do not disturb
- Groups: group picture, name and description shared with everybody; add members; leave
- Profile and look: shared profile picture, nicknames, dark and light mode, 25 app colors, wallpapers, bubble colors per chat, chat details page
- Stories: text or photo stories, several at once, 24 hours; swipe up to send an emoji reaction or a reply that arrives as a normal message quoting the story
- In the chat: draw and send a picture, games (Tic-tac-toe, Connect 4, Rock-paper-scissors, several at once), a shared whiteboard, events with Going / Maybe / Can't go, shared notes
- Layout works on phones and laptops; drawing and story pages keep one fixed shape on every screen; animations respect "reduce motion"

| Marker | Used for |
|---|---|
| `~~group~~`, `~~gadd~~`, `~~gleave~~`, `~~gtitle~~`, `~~gdesc~~`, `~~gpic~~` | group creation and changes |
| `~~pfp~~` | profile picture |
| `~~re~~`, `~~rx~~`, `~~ed~~`, `~~del~~`, `~~fw~~`, `~~pinmsg~~` | reply, reaction, edit, delete, forward, pin |
| `~~img~~`, `~~gif~~`, `~~poll~~`, `~~pv~~` | picture, GIF, poll, vote |
| `~~van~~`, `~~seen~~` | disappearing messages, seen |
| `~~gm~~` | game invite and moves |
| `~~story~~`, `~~sdel~~` | story and story delete |
| `~~wb~~`, `~~ev~~`, `~~nt~~` | whiteboard, events, notes |
| id starts with `typ-` | typing dots |

### Testing
- [x] Login, wrong password, acks, errors, protocol switch and groups checked with two browser tabs
- [x] Offline outbox checked by turning the connection off, sending, and reconnecting
- [x] Extra features checked with scripted browser tests at phone and laptop size, in light and dark mode
- [ ] Final check with the real server and phones together over Wi-Fi

### Known limits
- A page refresh returns to the login screen (the session is kept only in memory)
- Group names cannot contain `|`, because it is the field separator of Protocol 2
- Hidden messages (typing, game moves, story and whiteboard updates) are stored in the database and counted by `/stats` like normal messages
- Photos, drawings, stories and profile pictures are long messages, so the server log prints very long lines for them
- GIF search and translation need internet access; everything else works on the local Wi-Fi alone
- Voice and video calls are not included: browsers only allow the microphone and camera on HTTPS
