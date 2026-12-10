# Client (Student 3)

Code: `client/` (plain HTML, CSS and JavaScript). The page is served by the server at `http://<ip>:8080`.

## Task checklist

### Code layout

- [x] `client/ui/ui.js`: screens (login, chat list, chat, new group), rendering and buttons
- [x] `client/network/network.js`: WebSocket connection, reconnect, sending, login requests
- [x] `client/state/state.js`: contacts, chats, outbox, token and key
- [x] `client/dev/mock-server.js`: small fake server used only to test the page before the real server was ready (not needed to run the project)

### Login and connection

- [x] Register and log in with username + password (`POST /api/register`, `POST /api/login`)
- [x] The token opens `ws://<host>:8080/?user=NAME&token=TOKEN&proto=json|text`; the host comes from the page address, no hardcoded IP
- [x] A close with code 4001 (not logged in) returns the page to the login screen
- [x] Connection status (Connected / Offline) always visible

### Unique IDs, acks, reconnect

- [x] Every message gets a unique id and waits in an outbox until the server acks it
- [x] The outbox is re-sent on reconnect, so airplane mode loses nothing
- [x] Automatic reconnect with growing delay (1 s up to 10 s)
- [x] The client acks every message it receives, and ignores an id it already shows, so nothing appears twice
- [x] Each message shows Sending..., Delivered or Failed (with the server's reason)

### Protocols and encryption

- [x] A switch chooses Protocol 1 (JSON) or Protocol 2 (text); the page reconnects with the new proto
- [x] Both protocols use the shared code in `protocols/`
- [x] Messages are encrypted in the browser (AES-256-GCM, key derived from a passphrase typed on each phone); the server only sees ciphertext and the key is never sent

### Chats and groups

- [x] Start a chat by typing a username; search box and All/Direct/Groups tabs; unread badge and time per chat
- [x] Registered users appear in the chat list automatically
- [x] Create a group with a name and chosen members; the member names go in the join body (`"sara,omar"`)
- [x] A group also appears when a message to it arrives
- [x] Sender name and avatar on group messages; member names under the group title
- [x] After login the page loads the history (`GET /api/history`), so a second device or a restart shows the full chat

### Phone details

- [x] On phones, Enter adds a new line and the Send button sends
- [x] The layout follows the on-screen keyboard (no empty space on iPhone)
- [x] "Send N test messages" button: sends N messages in a burst and shows how many were acked and the average round-trip time

## Testing

- [x] Login, wrong password, acks, errors, protocol switch and groups checked with two browser tabs against the mock server
- [x] Tested on an iPhone over Wi-Fi against the mock server
- [x] Offline outbox checked by turning the connection off, sending, and reconnecting
- [x] Tested with the real server and phones together over Wi-Fi

## Known limits

- A page refresh returns to the login screen (the session is kept only in memory)
- Group names cannot contain `|`, because it is the field separator of Protocol 2
