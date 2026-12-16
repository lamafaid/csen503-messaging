// Fun extras that are only for us (not part of the graded network code):
//   1. Draw and send   2. Games in chat   3. Stories / Notes
// Everything here travels as ordinary messages, so the server needs no changes.

// ======================================================================
// 1. DRAW AND SEND: a sketch pad. The drawing is sent as a normal picture.
// ======================================================================
const DRAW_COLORS = ["#111111", "#ffffff", "#e11d48", "#f97316", "#facc15", "#16a34a", "#0ea5e9", "#7c3aed", "#ec4899"];
const DRAW_SIZES = [4, 9, 18];
const drawState = { strokes: [], color: DRAW_COLORS[0], size: DRAW_SIZES[1], current: null };

function drawRedraw() {
  const canvas = document.getElementById("draw-canvas");
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  drawState.strokes.forEach(function (s) {
    ctx.strokeStyle = s.color;
    ctx.fillStyle = s.color;
    ctx.lineWidth = s.size * canvas.width / canvas.clientWidth;
    const k = canvas.width / canvas.clientWidth;
    if (s.points.length === 1) { // a single tap = a dot
      ctx.beginPath();
      ctx.arc(s.points[0][0] * k, s.points[0][1] * k, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.beginPath();
    s.points.forEach(function (p, i) {
      if (i === 0) { ctx.moveTo(p[0] * k, p[1] * k); } else { ctx.lineTo(p[0] * k, p[1] * k); }
    });
    ctx.stroke();
  });
}

function drawFitCanvas() {
  // one fixed shape (3 wide : 4 tall) on every device, so a drawing looks the same everywhere
  const canvas = document.getElementById("draw-canvas");
  const area = document.getElementById("draw-area");
  const scale = Math.min(area.clientWidth / 300, area.clientHeight / 400);
  const cssW = Math.max(60, Math.floor(300 * scale)), cssH = Math.max(80, Math.floor(400 * scale));
  canvas.style.width = cssW + "px";
  canvas.style.height = cssH + "px";
  canvas.width = Math.min(900, Math.round(cssW * (window.devicePixelRatio || 1)));
  canvas.height = Math.round(canvas.width * 4 / 3);
  drawRedraw();
}

function drawTools() {
  const colors = document.getElementById("draw-colors");
  colors.innerHTML = "";
  DRAW_COLORS.forEach(function (c) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "draw-color" + (c === drawState.color ? " selected" : "");
    b.style.background = c;
    b.setAttribute("aria-label", c);
    b.addEventListener("click", function () { drawState.color = c; drawTools(); });
    colors.appendChild(b);
  });
  const sizes = document.getElementById("draw-sizes");
  sizes.innerHTML = "";
  DRAW_SIZES.forEach(function (n) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "draw-size" + (n === drawState.size ? " selected" : "");
    b.setAttribute("aria-label", "Brush " + n);
    const dot = document.createElement("i");
    dot.style.width = dot.style.height = Math.min(26, n + 4) + "px";
    b.appendChild(dot);
    b.addEventListener("click", function () { drawState.size = n; drawTools(); });
    sizes.appendChild(b);
  });
}

function openDraw() {
  closeAttachMenu();
  drawState.strokes = [];
  document.getElementById("draw-sheet").classList.remove("hidden");
  drawTools();
  drawFitCanvas();
}

function closeDraw() {
  document.getElementById("draw-sheet").classList.add("hidden");
}

(function () {
  const canvas = document.getElementById("draw-canvas");
  function pos(e) {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }
  canvas.addEventListener("pointerdown", function (e) {
    canvas.setPointerCapture(e.pointerId);
    drawState.current = { color: drawState.color, size: drawState.size, points: [pos(e)] };
    drawState.strokes.push(drawState.current);
    drawRedraw();
    e.preventDefault();
  });
  canvas.addEventListener("pointermove", function (e) {
    if (!drawState.current) { return; }
    drawState.current.points.push(pos(e));
    drawRedraw();
  });
  function end() { drawState.current = null; }
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
  window.addEventListener("resize", function () {
    if (!document.getElementById("draw-sheet").classList.contains("hidden")) { drawFitCanvas(); }
  });
})();

document.getElementById("draw-button").addEventListener("click", openDraw);
document.getElementById("draw-close").addEventListener("click", closeDraw);
document.getElementById("draw-undo").addEventListener("click", function () { drawState.strokes.pop(); drawRedraw(); });
document.getElementById("draw-clear").addEventListener("click", function () { drawState.strokes = []; drawRedraw(); });
document.getElementById("draw-send").addEventListener("click", function () {
  if (drawState.strokes.length === 0) { toast("Draw something first"); return; }
  const url = document.getElementById("draw-canvas").toDataURL("image/jpeg", 0.8);
  closeDraw();
  cancelCompose(true);
  sendPicture(url);
});


// ======================================================================
// 2. GAMES IN CHAT (1-to-1), iMessage style: every game is a card in the chat.
// Tic-tac-toe, Connect 4 and rock-paper-scissors. You can have several games going at once.
// Every step is a hidden message  ~~gm~~{json}  (never shown as a bubble).
// Both phones apply the same messages in the same order, so they always agree.
// ======================================================================
const GAME_PREFIX = "~~gm~~";
const GAME_NAMES = { ttt: "Tic-tac-toe", c4: "Connect 4", rps: "Rock-paper-scissors" };
// small picture for each game: drawn icons (X and O, two discs); the hands of rock-paper-scissors stay as emoji
function gameIconHtml(t) {
  if (t === "ttt") { return '<span class="gi"><svg class="i"><use href="#i-close"/></svg><svg class="i"><use href="#i-o"/></svg></span>'; }
  if (t === "c4") { return '<span class="gi"><i class="disc red"></i><i class="disc yellow"></i></span>'; }
  return '<span class="gi">\u270A\u270B\u270C\uFE0F</span>';
}
const GAME_ICONS = { ttt: "❌⭕", c4: "🔴🟡", rps: "✊✋✌️" };
const RPS_ICON = { r: "✊", p: "✋", s: "✌️" };
const RPS_WORD = { r: "Rock", p: "Paper", s: "Scissors" };
const GAME_STALE = 2 * 60 * 60 * 1000; // a game nobody finished in 2 hours counts as ended
const games = {};        // game id -> game
let openGameId = "";     // the game shown in the window
let pickerChat = "";     // set while choosing a new game
let gameCounter = 0;

function sendGame(chat, obj) {
  const plain = GAME_PREFIX + JSON.stringify(obj);
  sendToServer({
    type: "msg",
    id: myName + "-gm-" + Date.now() + "-" + (++gameCounter),
    sender: myName,
    receiver: chat,
    timestamp: Date.now(),
    body: cryptoKey ? cryptoModule.encrypt(cryptoKey, plain) : plain,
  });
}

function myRole(game) { return game.host === myName ? "host" : "guest"; }
function otherRole(role) { return role === "host" ? "guest" : "host"; }

function isStale(g) { return (g.status === "waiting" || g.status === "playing") && Date.now() - g.created > GAME_STALE; }

const TTT_LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
function tttCheck(board) {
  for (let i = 0; i < TTT_LINES.length; i++) {
    const l = TTT_LINES[i];
    if (board[l[0]] && board[l[0]] === board[l[1]] && board[l[0]] === board[l[2]]) { return { who: board[l[0]], line: l }; }
  }
  return board.every(Boolean) ? { who: "draw", line: [] } : null;
}

// Connect 4: 7 columns x 6 rows, row 0 is the top. 1 = host (red), 2 = guest (yellow).
function c4Check(board, at) {
  const r0 = Math.floor(at / 7), c0 = at % 7, me = board[at];
  const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
  for (let d = 0; d < dirs.length; d++) {
    const cells = [at];
    [1, -1].forEach(function (sign) {
      let r = r0 + dirs[d][0] * sign, c = c0 + dirs[d][1] * sign;
      while (r >= 0 && r < 6 && c >= 0 && c < 7 && board[r * 7 + c] === me) {
        cells.push(r * 7 + c);
        r += dirs[d][0] * sign;
        c += dirs[d][1] * sign;
      }
    });
    if (cells.length >= 4) { return { who: me, line: cells }; }
  }
  return board.every(Boolean) ? { who: "draw", line: [] } : null;
}

function newGame(gid, type, host, guest, chat, created) {
  const g = { gid: gid, g: type, host: host, guest: guest, chat: chat, created: created, status: "waiting", winner: null, line: [], last: -1 };
  if (type === "ttt") { g.board = ["", "", "", "", "", "", "", "", ""]; g.turn = "host"; }
  if (type === "c4") { g.board = new Array(42).fill(0); g.turn = "host"; }
  if (type === "rps") { g.round = 1; g.picks = { host: "", guest: "" }; g.score = { host: 0, guest: 0 }; g.rounds = []; }
  games[gid] = g;
  return g;
}

// the card that shows the game inside the chat
function addGameCard(g) {
  chatLogs[g.chat] = chatLogs[g.chat] || [];
  const entry = { id: "game-" + g.gid, gameId: g.gid, text: "🎮 " + GAME_NAMES[g.g], mine: g.host === myName, sender: g.host, time: g.created };
  const log = chatLogs[g.chat];
  let at = log.length;
  while (at > 0 && log[at - 1].time > g.created) { at--; } // keep the chat in time order
  log.splice(at, 0, entry);
}

function gameStatusText(g) {
  const them = displayName(g.host === myName ? g.guest : g.host, g.chat);
  const role = myRole(g);
  if (isStale(g)) { return "Game ended"; }
  if (g.status === "declined") { return g.declinedBy === myName ? (g.host === myName ? "Cancelled" : "You said not now") : (g.declinedBy === g.host ? "Cancelled" : them + " said not now"); }
  if (g.status === "waiting") { return g.host === myName ? "Waiting for " + them + "…" : "Tap to play"; }
  if (g.status === "done") { return g.winner === "draw" ? "It's a draw" : (g.winner === role ? "You won! 🎉" : them + " won"); }
  if (g.g === "rps") { return g.picks[role] ? "Waiting for " + them + "…" : "Round " + g.round + " · your pick"; }
  return g.turn === role ? "Your turn" : them + "'s turn";
}

function refreshGame(g) {
  if (g.status === "done" || g.status === "declined") { /* keep the card as a record */ }
  const log = chatLogs[g.chat] || [];
  const entry = log.find(function (m) { return m.gameId === g.gid; });
  if (entry) { entry.text = "🎮 " + GAME_NAMES[g.g] + " · " + gameStatusText(g); }
  if (openGameId === g.gid) { renderGame(); }
  if (g.chat === currentContact && !chatScreen.classList.contains("hidden")) {
    renderMessages();
  }
  renderChatList();
}

function handleGameMessage(key, sender, text, fromHistory, ts) {
  let d;
  try { d = JSON.parse(text.slice(GAME_PREFIX.length)); } catch (err) { return; }
  if (!d || typeof d.gid !== "string") { return; }
  let game = games[d.gid];
  const role = game ? (sender === game.host ? "host" : "guest") : "";
  if (d.a === "invite") {
    if (game || !GAME_NAMES[d.g]) { return; }
    game = newGame(d.gid, d.g, sender, sender === myName ? key : myName, key, ts || Date.now());
    addGameCard(game);
    if (sender !== myName && !fromHistory) {
      const open = key === currentContact && !chatScreen.classList.contains("hidden");
      if (!open) {
        unread[key] = (unread[key] || 0) + 1;
        showBanner(key, sender, "🎮 Invited you to play " + GAME_NAMES[d.g]);
      }
    }
  } else if (!game) {
    return;
  } else if (d.a === "accept") {
    if (game.status === "waiting" && sender === game.guest) { game.status = "playing"; }
  } else if (d.a === "decline") {
    if (game.status === "waiting" && (sender === game.guest || sender === game.host)) { game.status = "declined"; game.declinedBy = sender; }
  } else if (d.a === "move" && game.status === "playing" && role === game.turn) {
    let res = null;
    if (game.g === "ttt") {
      const i = Number(d.i);
      if (i >= 0 && i < 9 && !game.board[i]) {
        game.board[i] = role === "host" ? "X" : "O";
        game.last = i;
        res = tttCheck(game.board);
        if (res) { res.winner = res.who === "draw" ? "draw" : (res.who === "X" ? "host" : "guest"); }
      } else { return; }
    } else if (game.g === "c4") {
      const c = Number(d.c);
      let r = 5;
      while (r >= 0 && game.board[r * 7 + c]) { r--; }
      if (c >= 0 && c < 7 && r >= 0) {
        game.board[r * 7 + c] = role === "host" ? 1 : 2;
        game.last = r * 7 + c;
        res = c4Check(game.board, game.last);
        if (res) { res.winner = res.who === "draw" ? "draw" : (res.who === 1 ? "host" : "guest"); }
      } else { return; }
    }
    if (res) { game.status = "done"; game.winner = res.winner; game.line = res.line; game.fresh = !fromHistory; }
    else { game.turn = otherRole(role); }
  } else if (d.a === "pick" && game.g === "rps" && game.status === "playing") {
    if (Number(d.r) === game.round && !game.picks[role] && RPS_WORD[d.v]) {
      game.picks[role] = d.v;
      if (game.picks.host && game.picks.guest) {
        const a = game.picks.host, b = game.picks.guest;
        let win = "draw";
        if (a !== b) { win = (a === "r" && b === "s") || (a === "p" && b === "r") || (a === "s" && b === "p") ? "host" : "guest"; }
        if (win !== "draw") { game.score[win]++; }
        game.rounds.push({ host: a, guest: b, win: win });
        if (game.score.host >= 2 || game.score.guest >= 2) { game.status = "done"; game.winner = game.score.host >= 2 ? "host" : "guest"; game.fresh = !fromHistory; }
        else { game.round++; game.picks = { host: "", guest: "" }; }
      }
    }
  } else {
    return;
  }
  refreshGame(game);
}

// ----- the card in the chat -----
function buildGameCard(message) {
  const g = games[message.gameId];
  const card = document.createElement("button");
  card.type = "button";
  card.className = "game-card " + (message.mine ? "sent" : "received");
  if (!g) { card.textContent = message.text; return card; }
  const head = document.createElement("div");
  head.className = "game-card-head";
  head.innerHTML = gameIconHtml(g.g) + "<span></span>";
  head.lastChild.textContent = GAME_NAMES[g.g];
  card.appendChild(head);
  const prev = document.createElement("div");
  prev.className = "game-card-preview " + g.g;
  if (g.g === "ttt") {
    g.board.forEach(function (v) { const c = document.createElement("i"); c.textContent = v; prev.appendChild(c); });
  } else if (g.g === "c4") {
    g.board.forEach(function (v, i) { const c = document.createElement("i"); c.className = v === 1 ? "r" : (v === 2 ? "y" : ""); if (g.line.indexOf(i) !== -1) { c.classList.add("win"); } prev.appendChild(c); });
  } else {
    prev.textContent = RPS_ICON.r + RPS_ICON.p + RPS_ICON.s;
  }
  card.appendChild(prev);
  const role = myRole(g);
  if (g.g === "rps" && (g.status === "playing" || g.status === "done")) {
    const sc = document.createElement("div");
    sc.className = "game-card-score";
    sc.textContent = g.score[role] + " – " + g.score[otherRole(role)];
    card.appendChild(sc);
  }
  const st = document.createElement("div");
  st.className = "game-card-status" + (g.status === "playing" && g.turn === role && g.g !== "rps" ? " your-turn" : "");
  st.textContent = gameStatusText(g);
  card.appendChild(st);
  card.addEventListener("click", function () { openGameSheet(g.gid); });
  return card;
}

// ----- the game window -----
function openGameSheet(gid) {
  openGameId = gid;
  pickerChat = "";
  document.getElementById("game-sheet").classList.remove("hidden");
  renderGame();
}

function openGamePicker(chat) {
  if (groupOf(chat)) { toast("Games are for 1-to-1 chats"); return; }
  openGameId = "";
  pickerChat = chat;
  document.getElementById("game-sheet").classList.remove("hidden");
  renderGame();
}

function closeGameSheet() {
  openGameId = "";
  pickerChat = "";
  document.getElementById("game-sheet").classList.add("hidden");
}

function gameButton(label, cls, fn) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = cls || "";
  b.textContent = label;
  b.addEventListener("click", fn);
  document.getElementById("game-actions").appendChild(b);
}

function startGame(type, chat) {
  const gid = myName + "-" + Date.now().toString(36);
  const g = newGame(gid, type, myName, chat, chat, Date.now());
  addGameCard(g);
  sendGame(chat, { a: "invite", g: type, gid: gid });
  openGameId = gid;
  pickerChat = "";
  refreshGame(g);
}

function confetti(box) {
  if (reducedMotion()) { return; }
  const colors = ["#f43f5e", "#f59e0b", "#22c55e", "#0ea5e9", "#a855f7", "#facc15"];
  for (let i = 0; i < 36; i++) {
    const p = document.createElement("i");
    p.className = "confetti";
    p.style.left = Math.random() * 100 + "%";
    p.style.background = colors[i % colors.length];
    p.style.animationDelay = Math.random() * 0.5 + "s";
    p.style.animationDuration = 1.4 + Math.random() * 1.2 + "s";
    box.appendChild(p);
  }
  setTimeout(function () { box.querySelectorAll(".confetti").forEach(function (n) { n.remove(); }); }, 3200);
}

function renderGame() {
  const status = document.getElementById("game-status");
  const body = document.getElementById("game-body");
  const actions = document.getElementById("game-actions");
  const box = document.getElementById("game-box");
  body.innerHTML = "";
  actions.innerHTML = "";
  body.className = "";
  box.querySelectorAll(".confetti").forEach(function (n) { n.remove(); });
  if (pickerChat) {
    document.getElementById("game-title").textContent = "Play with " + displayName(pickerChat, pickerChat);
    status.textContent = "Pick a game. You can start as many as you like.";
    body.className = "game-picker";
    Object.keys(GAME_NAMES).forEach(function (t) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "game-pick";
      b.innerHTML = '<span class="game-emoji">' + gameIconHtml(t) + "</span><b></b>";
      b.querySelector("b").textContent = GAME_NAMES[t];
      b.addEventListener("click", function () { startGame(t, pickerChat); });
      body.appendChild(b);
    });
    gameButton("Close", "ghost", closeGameSheet);
    return;
  }
  const game = games[openGameId];
  if (!game) { closeGameSheet(); return; }
  const chat = game.chat;
  const them = displayName(game.host === myName ? game.guest : game.host, chat);
  const role = myRole(game);
  document.getElementById("game-title").textContent = GAME_NAMES[game.g] + " · " + them;
  status.textContent = gameStatusText(game);
  const ended = isStale(game);

  if (game.status === "waiting" && !ended) {
    body.className = "game-wait";
    body.innerHTML = gameIconHtml(game.g);
    if (game.host === myName) {
      gameButton("Cancel game", "ghost", function () { sendGame(chat, { a: "decline", gid: game.gid }); game.status = "declined"; game.declinedBy = myName; refreshGame(game); closeGameSheet(); });
    } else {
      gameButton("Play", "", function () { sendGame(chat, { a: "accept", gid: game.gid }); game.status = "playing"; refreshGame(game); });
      gameButton("Not now", "ghost", function () { sendGame(chat, { a: "decline", gid: game.gid }); game.status = "declined"; game.declinedBy = myName; refreshGame(game); });
    }
    return;
  }

  if (game.g === "ttt") {
    body.className = "game-ttt";
    game.board.forEach(function (v, i) {
      const c = document.createElement("button");
      c.type = "button";
      c.className = "ttt-cell" + (v ? " " + v : "") + (i === game.last ? " pop" : "") + (game.line.indexOf(i) !== -1 ? " win" : "");
      c.textContent = v;
      c.disabled = !!v || game.status !== "playing" || game.turn !== role || ended;
      c.addEventListener("click", function () {
        const msg = { a: "move", gid: game.gid, i: i };
        handleGameMessage(chat, myName, GAME_PREFIX + JSON.stringify(msg), false, Date.now());
        sendGame(chat, msg);
      });
      body.appendChild(c);
    });
  } else if (game.g === "c4") {
    body.className = "game-c4";
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 7; c++) {
        const i = r * 7 + c, v = game.board[i];
        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = "c4-cell";
        cell.setAttribute("aria-label", "Column " + (c + 1));
        const disc = document.createElement("i");
        disc.className = "c4-disc" + (v === 1 ? " r" : (v === 2 ? " y" : "")) + (i === game.last ? " drop" : "") + (game.line.indexOf(i) !== -1 ? " win" : "");
        cell.appendChild(disc);
        cell.disabled = game.status !== "playing" || game.turn !== role || ended || game.board[c] !== 0;
        cell.addEventListener("click", function () {
          const msg = { a: "move", gid: game.gid, c: c };
          handleGameMessage(chat, myName, GAME_PREFIX + JSON.stringify(msg), false, Date.now());
          sendGame(chat, msg);
        });
        body.appendChild(cell);
      }
    }
  } else {
    body.className = "game-rps";
    const me = game.picks[role], other = game.picks[otherRole(role)];
    const score = document.createElement("div");
    score.className = "rps-score";
    score.textContent = "You " + game.score[role] + "  –  " + game.score[otherRole(role)] + " " + them;
    body.appendChild(score);
    const lastRound = game.rounds[game.rounds.length - 1];
    if (lastRound) {
      const l = document.createElement("div");
      l.className = "rps-last";
      l.textContent = "Last round: " + RPS_ICON[lastRound[role]] + " vs " + RPS_ICON[lastRound[otherRole(role)]] + " – " + (lastRound.win === "draw" ? "draw" : (lastRound.win === role ? "you won it" : them + " won it"));
      body.appendChild(l);
    }
    if (game.status === "playing" && !ended) {
      const row = document.createElement("div");
      row.className = "rps-row";
      Object.keys(RPS_WORD).forEach(function (v) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "rps-btn" + (me === v ? " selected" : "");
        b.innerHTML = "<span>" + RPS_ICON[v] + "</span><small>" + RPS_WORD[v] + "</small>";
        b.disabled = !!me;
        b.addEventListener("click", function () {
          const msg = { a: "pick", gid: game.gid, r: game.round, v: v };
          handleGameMessage(chat, myName, GAME_PREFIX + JSON.stringify(msg), false, Date.now());
          sendGame(chat, msg);
        });
        row.appendChild(b);
      });
      body.appendChild(row);
      status.textContent = "Round " + game.round + " · first to 2 wins · " + (me ? (other ? "" : "waiting for " + them + "…") : "pick one");
    }
  }

  if (game.status === "done" && game.winner === role && game.fresh && !game.celebrated) {
    game.celebrated = true;
    confetti(box);
  }
  if (game.status === "done" || game.status === "declined" || ended) {
    gameButton("Play again", "", function () { startGame(game.g, chat); });
    gameButton("Close", "ghost", closeGameSheet);
  } else {
    gameButton("Close", "ghost", closeGameSheet);
  }
}

document.getElementById("game-button").addEventListener("click", function () {
  closeAttachMenu();
  if (currentContact) { openGamePicker(currentContact); }
});
document.getElementById("game-close").addEventListener("click", closeGameSheet);
document.getElementById("game-sheet").addEventListener("click", function (event) {
  if (event.target.id === "game-sheet") { closeGameSheet(); }
});


// ======================================================================
// 3. STORIES: a photo or a short text that your contacts can see for 24 hours.
// A story is a hidden message ~~story~~{json} sent to each contact (a delete is ~~sdel~~id).
// Stories come back from the server's history when you log in, so they are not saved on the phone.
// Only "which stories I watched" is saved on this device.
// ======================================================================
const STORY_PREFIX = "~~story~~";
const STORY_DEL = "~~sdel~~";
const STORY_LIFE = 24 * 60 * 60 * 1000;
const STORY_SECONDS = 5;
const STORY_BGS = [
  "linear-gradient(160deg, #ff512f, #dd2476)", "linear-gradient(160deg, #8e2de2, #4a00e0)", "linear-gradient(160deg, #2193b0, #6dd5ed)",
  "linear-gradient(160deg, #11998e, #38ef7d)", "linear-gradient(160deg, #f7971e, #ffd200)", "linear-gradient(160deg, #232526, #414345)",
  "linear-gradient(160deg, #ee9ca7, #ffdde1)", "linear-gradient(160deg, #141e30, #243b55)",
];
const stories = {};    // person -> [ story ]   (other people's stories)
let myStories = [];    // my own stories
let storyBg = 0;
let storyPhoto = "";
let storyTimer = null;
const view = { who: "", list: [], index: 0 };

function liveStories(list) {
  const now = Date.now();
  return (list || []).filter(function (s) { return now - s.at < STORY_LIFE; });
}

// "new" = something I have not watched, "seen" = all watched, "" = no story
function storyState(name) {
  const list = liveStories(name === myName ? myStories : stories[name]);
  if (list.length === 0) { return ""; }
  return list.some(function (s) { return !storySeen[s.sid]; }) ? "new" : "seen";
}

function handleStoryMessage(key, sender, text, fromHistory, ts) {
  if (text.startsWith(STORY_DEL)) {
    const sid = text.slice(STORY_DEL.length);
    if (sender === myName) { myStories = myStories.filter(function (s) { return s.sid !== sid; }); }
    else if (stories[sender]) { stories[sender] = stories[sender].filter(function (s) { return s.sid !== sid; }); }
    renderChatList();
    return;
  }
  let d;
  try { d = JSON.parse(text.slice(STORY_PREFIX.length)); } catch (err) { return; }
  if (!d || typeof d.sid !== "string" || (d.t !== "text" && d.t !== "photo")) { return; }
  const at = ts || Date.now();
  if (Date.now() - at > STORY_LIFE) { return; }
  if (d.t === "photo" && !/^data:image\/jpeg;base64,/.test(d.img || "")) { return; }
  const list = sender === myName ? myStories : (stories[sender] = stories[sender] || []);
  if (list.some(function (s) { return s.sid === d.sid; })) { return; }
  list.push({ sid: d.sid, t: d.t, text: String(d.text || "").slice(0, 120), bg: Number(d.bg) || 0, img: d.img || "", at: at });
  list.sort(function (a, b) { return a.at - b.at; });
  renderChatList();
}

function ago(at) {
  const m = Math.floor((Date.now() - at) / 60000);
  if (m < 1) { return "just now"; }
  if (m < 60) { return m + " min ago"; }
  return Math.floor(m / 60) + " h ago";
}

// ----- the row of circles above the chat list -----
function renderStoryBar() {
  const bar = document.getElementById("story-bar");
  if (!bar) { return; }
  bar.innerHTML = "";
  function circle(name, label, state, onTap, plus) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "story-circle";
    const av = document.createElement("div");
    av.className = "avatar" + (state ? " has-story " + state : "");
    setAvatar(av, name);
    if (plus) {
      const p = document.createElement("span");
      p.className = "story-plus";
      p.innerHTML = iconSvg("plus");
      p.addEventListener("click", function (event) { event.stopPropagation(); openNewStory(); }); // the + always adds another story
      av.appendChild(p);
    }
    b.appendChild(av);
    const l = document.createElement("span");
    l.textContent = label;
    b.appendChild(l);
    b.addEventListener("click", onTap);
    bar.appendChild(b);
  }
  const mine = storyState(myName);
  circle(myName, "Your story", mine, function () { if (mine) { openStories(myName); } else { openNewStory(); } }, true);
  const people = Object.keys(stories).filter(function (n) { return storyState(n) && !leftGroups[n]; });
  people.sort(function (a, b) { return (storyState(a) === "new" ? 0 : 1) - (storyState(b) === "new" ? 0 : 1); });
  people.forEach(function (n) {
    circle(n, displayName(n, n), storyState(n), function () { openStories(n); });
  });
  bar.classList.toggle("hidden", !authToken);
}

// ----- watching -----
function openStories(who) {
  const list = liveStories(who === myName ? myStories : stories[who]);
  if (list.length === 0) { return; }
  const firstNew = list.findIndex(function (s) { return !storySeen[s.sid]; });
  view.who = who;
  view.list = list;
  view.index = firstNew === -1 ? 0 : firstNew;
  document.getElementById("story-viewer").classList.remove("hidden");
  setAvatar(document.getElementById("story-avatar"), who);
  document.getElementById("story-name").textContent = who === myName ? "Your story" : displayName(who, who);
  document.getElementById("story-delete").classList.toggle("hidden", who !== myName);
  document.getElementById("story-add").classList.toggle("hidden", who !== myName);
  document.getElementById("story-reply").classList.toggle("hidden", who === myName); // you cannot reply to yourself
  showStory();
}

function showStory() {
  clearTimeout(storyTimer);
  const s = view.list[view.index];
  if (!s) { closeStories(); return; }
  if (!storySeen[s.sid] && view.who !== myName) { storySeen[s.sid] = true; saveProfile(); }
  document.getElementById("story-time").textContent = ago(s.at);
  const bars = document.getElementById("story-bars");
  bars.innerHTML = "";
  view.list.forEach(function (_, i) {
    const b = document.createElement("div");
    b.className = "story-bar-seg" + (i < view.index ? " done" : "");
    const fill = document.createElement("i");
    if (i === view.index) { fill.style.animation = "story-fill " + STORY_SECONDS + "s linear forwards"; }
    b.appendChild(fill);
    bars.appendChild(b);
  });
  const stage = document.getElementById("story-stage");
  stage.innerHTML = "";
  stage.style.background = s.t === "text" ? STORY_BGS[s.bg % STORY_BGS.length] : "#000";
  if (s.t === "photo") {
    const img = document.createElement("img");
    img.src = s.img;
    img.alt = "";
    stage.appendChild(img);
  }
  if (s.text) {
    const t = document.createElement("div");
    t.className = s.t === "text" ? "story-big" : "story-caption";
    t.textContent = s.text;
    stage.appendChild(t);
  }
  view.startedAt = Date.now();
  view.remain = STORY_SECONDS * 1000;
  storyTimer = setTimeout(nextStory, view.remain);
  closeStoryReply(true); // a new story starts with the reply box closed
}

function nextStory() {
  if (view.index + 1 >= view.list.length) { closeStories(); return; }
  view.index++;
  showStory();
}

function closeStories() {
  clearTimeout(storyTimer);
  closeStoryReply(true);
  document.getElementById("story-viewer").classList.add("hidden");
  renderChatList();
}

document.getElementById("story-next").addEventListener("click", nextStory);
document.getElementById("story-prev").addEventListener("click", function () {
  view.index = Math.max(0, view.index - 1);
  showStory();
});
document.getElementById("story-close").addEventListener("click", closeStories);
document.getElementById("story-add").addEventListener("click", function () { closeStories(); openNewStory(); });
document.getElementById("story-delete").addEventListener("click", function () {
  const s = view.list[view.index];
  if (!s) { return; }
  myStories = myStories.filter(function (x) { return x.sid !== s.sid; });
  contacts.forEach(function (c) {
    if (c.isGroup || c.name === myName) { return; }
    sendStoryNotice(c.name, STORY_DEL + s.sid, "del-" + s.sid);
  });
  closeStories();
  toast("Story deleted");
});

// ----- making a story -----
function sendStoryNotice(to, plain, tag) {
  sendToServer({
    type: "msg",
    id: myName + "-st-" + tag + "-" + to,
    sender: myName,
    receiver: to,
    timestamp: Date.now(),
    body: cryptoKey ? cryptoModule.encrypt(cryptoKey, plain) : plain,
  });
}

function openNewStory() {
  storyPhoto = "";
  document.getElementById("story-text").value = "";
  document.getElementById("story-caption").value = "";
  document.getElementById("story-photo-preview").classList.add("hidden");
  pickStoryTab("text");
  drawStoryBgs();
  document.getElementById("story-new").classList.remove("hidden");
}

function pickStoryTab(which) {
  document.getElementById("story-tab-text").classList.toggle("active", which === "text");
  document.getElementById("story-tab-photo").classList.toggle("active", which === "photo");
  document.getElementById("story-text-pane").classList.toggle("hidden", which !== "text");
  document.getElementById("story-photo-pane").classList.toggle("hidden", which !== "photo");
}

function drawStoryBgs() {
  const box = document.getElementById("story-bgs");
  box.innerHTML = "";
  STORY_BGS.forEach(function (css, i) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "story-bg" + (i === storyBg ? " selected" : "");
    b.style.background = css;
    b.setAttribute("aria-label", "Background " + (i + 1));
    b.addEventListener("click", function () { storyBg = i; drawStoryBgs(); });
    box.appendChild(b);
  });
  document.getElementById("story-preview").style.background = STORY_BGS[storyBg];
}

document.getElementById("story-tab-text").addEventListener("click", function () { pickStoryTab("text"); });
document.getElementById("story-tab-photo").addEventListener("click", function () { pickStoryTab("photo"); });
document.getElementById("story-new-close").addEventListener("click", function () { document.getElementById("story-new").classList.add("hidden"); });

// a small photo (480 px wide) so a story is cheap to send to everybody
function smallPhoto(file, done) {
  const reader = new FileReader();
  reader.onload = function () {
    const img = new Image();
    img.onload = function () {
      const scale = Math.min(1, 480 / img.width);
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      done(c.toDataURL("image/jpeg", 0.55));
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

document.getElementById("story-pick").addEventListener("click", function () {
  const input = document.getElementById("image-input");
  input.value = "";
  input.onchange = function () {
    if (!input.files[0]) { return; }
    smallPhoto(input.files[0], function (url) {
      storyPhoto = url;
      const prev = document.getElementById("story-photo-preview");
      prev.src = url;
      prev.classList.remove("hidden");
    });
  };
  input.click();
});

document.getElementById("story-post").addEventListener("click", function () {
  const photoMode = !document.getElementById("story-photo-pane").classList.contains("hidden");
  let d;
  if (photoMode) {
    if (!storyPhoto) { toast("Choose a photo first"); return; }
    d = { t: "photo", img: storyPhoto, text: document.getElementById("story-caption").value.trim() };
  } else {
    const text = document.getElementById("story-text").value.trim();
    if (!text) { shakeField(document.getElementById("story-text")); toast("Write something first", "warn"); return; }
    d = { t: "text", text: text, bg: storyBg };
  }
  d.sid = myName + "-" + Date.now().toString(36);
  const plain = STORY_PREFIX + JSON.stringify(d);
  let count = 0;
  contacts.forEach(function (c) {
    if (c.isGroup || c.name === myName || leftGroups[c.name]) { return; }
    sendStoryNotice(c.name, plain, d.sid);
    count++;
  });
  handleStoryMessage("", myName, plain, false, Date.now());
  document.getElementById("story-new").classList.add("hidden");
  toast("Story shared with " + count + (count === 1 ? " person" : " people"));
});

// swipe down to close the viewer
(function () {
  const v = document.getElementById("story-viewer");
  let y0 = 0;
  v.addEventListener("touchstart", function (e) { y0 = e.touches[0].clientY; }, { passive: true });
  v.addEventListener("touchend", function (e) {
    const dy = e.changedTouches[0].clientY - y0;
    if (dy > 90) { closeStories(); }
  }, { passive: true });
})();


// ======================================================================
// 4-6. WHITEBOARD, EVENTS, SHARED NOTES. Same trick as the games: hidden messages
//   ~~wb~~{json}   ~~ev~~{json}   ~~nt~~{json}     They work in 1-to-1 chats and in groups.
// ======================================================================
const WB_PREFIX = "~~wb~~", EV_PREFIX = "~~ev~~", NT_PREFIX = "~~nt~~";
let funCounter = 0;

function sendFun(chat, prefix, obj) {
  const plain = prefix + JSON.stringify(obj);
  sendToServer({
    type: "msg",
    id: myName + "-fn-" + Date.now() + "-" + (++funCounter),
    sender: myName,
    receiver: chat,
    timestamp: Date.now(),
    body: cryptoKey ? cryptoModule.encrypt(cryptoKey, plain) : plain,
  });
}

// put a card into a chat, keeping the chat in time order
function addCard(chat, entry) {
  chatLogs[chat] = chatLogs[chat] || [];
  const log = chatLogs[chat];
  let at = log.length;
  while (at > 0 && log[at - 1].time > entry.time) { at--; }
  log.splice(at, 0, entry);
}

function redrawChat(chat) {
  if (chat === currentContact && !chatScreen.classList.contains("hidden")) { renderMessages(); }
  renderChatList();
}

function buildCard(message) {
  if (message.gameId) { return buildGameCard(message); }
  if (message.cardKind === "event") { return buildEventCard(message); }
  return buildBoardCard(message);
}

function handleFunMessage(key, sender, text, fromHistory, ts) {
  const which = text.startsWith(WB_PREFIX) ? "wb" : text.startsWith(EV_PREFIX) ? "ev" : text.startsWith(NT_PREFIX) ? "nt" : "";
  if (!which) { return false; }
  let d;
  try { d = JSON.parse(text.slice(which === "wb" ? WB_PREFIX.length : which === "ev" ? EV_PREFIX.length : NT_PREFIX.length)); } catch (err) { return true; }
  if (!d) { return true; }
  if (which === "wb") { handleBoardMessage(key, sender, d, fromHistory, ts); }
  if (which === "ev") { handleEventMessage(key, sender, d, fromHistory, ts); }
  if (which === "nt") { handleNoteMessage(key, sender, d); }
  return true;
}

function notifyCard(key, sender, fromHistory, what) {
  if (sender === myName || fromHistory) { return; }
  const open = key === currentContact && !chatScreen.classList.contains("hidden");
  if (!open) {
    unread[key] = (unread[key] || 0) + 1;
    showBanner(key, sender, what);
  }
}

// ---------------------------------------------------------------- WHITEBOARD
const boards = {}; // id -> { bid, chat, host, created, strokes: [ {sid, who, c, w, pts} ] }
const BOARD_W = 300, BOARD_H = 400;
const wbState = { id: "", color: DRAW_COLORS[0], size: DRAW_SIZES[1], current: null, timer: null, sent: 0 };

function handleBoardMessage(key, sender, d, fromHistory, ts) {
  if (typeof d.b !== "string") { return; }
  let b = boards[d.b];
  if (d.a === "open") {
    if (b) { return; }
    b = boards[d.b] = { bid: d.b, chat: key, host: sender, created: ts || Date.now(), strokes: [] };
    addCard(key, { id: "wb-" + d.b, cardKind: "board", boardId: d.b, text: "🎨 Whiteboard", mine: sender === myName, sender: sender, time: b.created });
    notifyCard(key, sender, fromHistory, "🎨 Started a whiteboard");
  } else if (!b) {
    return;
  } else if (d.a === "s" && typeof d.sid === "string" && Array.isArray(d.pts)) {
    let st = b.strokes.find(function (x) { return x.sid === d.sid; });
    if (!st) { st = { sid: d.sid, who: sender, c: String(d.c || "#111111").slice(0, 9), w: Math.min(40, Number(d.w) || 6), pts: [] }; b.strokes.push(st); }
    d.pts.forEach(function (p) { if (Array.isArray(p) && p.length === 2) { st.pts.push([Number(p[0]), Number(p[1])]); } });
  } else if (d.a === "u") {
    b.strokes = b.strokes.filter(function (x) { return x.sid !== d.sid || x.who !== sender; });
  } else if (d.a === "x") {
    b.strokes = [];
  }
  if (wbState.id === b.bid && wbState.current === null) { wbRedraw(); }
  redrawChat(b.chat);
}

function paintBoard(canvas, b, scale) {
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  b.strokes.forEach(function (s) {
    ctx.strokeStyle = s.c;
    ctx.fillStyle = s.c;
    ctx.lineWidth = s.w * scale;
    if (s.pts.length === 1) {
      ctx.beginPath();
      ctx.arc(s.pts[0][0] * scale, s.pts[0][1] * scale, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.beginPath();
    s.pts.forEach(function (p, i) { if (i === 0) { ctx.moveTo(p[0] * scale, p[1] * scale); } else { ctx.lineTo(p[0] * scale, p[1] * scale); } });
    ctx.stroke();
  });
}

function buildBoardCard(message) {
  const b = boards[message.boardId];
  const card = document.createElement("button");
  card.type = "button";
  card.className = "game-card board-card " + (message.mine ? "sent" : "received");
  const head = document.createElement("div");
  head.className = "game-card-head";
  head.innerHTML = iconSvg("palette") + "<span>Whiteboard</span>";
  card.appendChild(head);
  const thumb = document.createElement("canvas");
  thumb.className = "board-thumb";
  thumb.width = 180;
  thumb.height = 240;
  if (b) { paintBoard(thumb, b, 180 / BOARD_W); }
  card.appendChild(thumb);
  const st = document.createElement("div");
  st.className = "game-card-status";
  st.textContent = b && b.strokes.length ? "Tap to draw together" : "Empty · tap to draw together";
  card.appendChild(st);
  card.addEventListener("click", function () { openBoard(message.boardId); });
  return card;
}

function wbRedraw() {
  const b = boards[wbState.id];
  if (!b) { return; }
  const canvas = document.getElementById("wb-canvas");
  paintBoard(canvas, b, canvas.width / BOARD_W);
}

function wbFit() {
  const area = document.getElementById("wb-area"), canvas = document.getElementById("wb-canvas");
  const scale = Math.min(area.clientWidth / BOARD_W, area.clientHeight / BOARD_H);
  canvas.style.width = BOARD_W * scale + "px";
  canvas.style.height = BOARD_H * scale + "px";
  canvas.width = BOARD_W * Math.min(3, (window.devicePixelRatio || 1) * scale);
  canvas.height = BOARD_H * Math.min(3, (window.devicePixelRatio || 1) * scale);
  wbRedraw();
}

function wbTools() {
  const colors = document.getElementById("wb-colors");
  colors.innerHTML = "";
  DRAW_COLORS.forEach(function (c) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "draw-color" + (c === wbState.color ? " selected" : "");
    b.style.background = c;
    b.addEventListener("click", function () { wbState.color = c; wbTools(); });
    colors.appendChild(b);
  });
  const sizes = document.getElementById("wb-sizes");
  sizes.innerHTML = "";
  DRAW_SIZES.forEach(function (n) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "draw-size" + (n === wbState.size ? " selected" : "");
    const dot = document.createElement("i");
    dot.style.width = dot.style.height = Math.min(26, n + 4) + "px";
    b.appendChild(dot);
    b.addEventListener("click", function () { wbState.size = n; wbTools(); });
    sizes.appendChild(b);
  });
}

function openBoard(bid) {
  const b = boards[bid];
  if (!b) { return; }
  wbState.id = bid;
  document.getElementById("wb-title").textContent = "Whiteboard · " + displayName(b.chat, b.chat);
  document.getElementById("wb-sheet").classList.remove("hidden");
  wbTools();
  wbFit();
}

function closeBoard() {
  document.getElementById("wb-sheet").classList.add("hidden");
  wbState.id = "";
}

function startBoard() {
  if (!currentContact) { return; }
  const bid = myName + "-" + Date.now().toString(36);
  const msg = { a: "open", b: bid };
  handleFunMessage(currentContact, myName, WB_PREFIX + JSON.stringify(msg), false, Date.now());
  sendFun(currentContact, WB_PREFIX, msg);
  openBoard(bid);
}

(function () {
  const canvas = document.getElementById("wb-canvas");
  function pos(e) {
    const r = canvas.getBoundingClientRect();
    return [Math.round((e.clientX - r.left) / r.width * BOARD_W), Math.round((e.clientY - r.top) / r.height * BOARD_H)];
  }
  function flush(st) {
    const b = boards[wbState.id];
    if (!b || st.pts.length <= wbState.sent) { return; }
    sendFun(b.chat, WB_PREFIX, { a: "s", b: b.bid, sid: st.sid, c: st.c, w: st.w, pts: st.pts.slice(wbState.sent) });
    wbState.sent = st.pts.length;
  }
  canvas.addEventListener("pointerdown", function (e) {
    const b = boards[wbState.id];
    if (!b) { return; }
    canvas.setPointerCapture(e.pointerId);
    const st = { sid: myName + "-" + Date.now().toString(36), who: myName, c: wbState.color, w: wbState.size, pts: [pos(e)] };
    b.strokes.push(st);
    wbState.current = st;
    wbState.sent = 0;
    clearInterval(wbState.timer);
    wbState.timer = setInterval(function () { flush(st); }, 400); // friends see it appear while you draw
    wbRedraw();
    e.preventDefault();
  });
  canvas.addEventListener("pointermove", function (e) {
    if (!wbState.current) { return; }
    wbState.current.pts.push(pos(e));
    wbRedraw();
  });
  function end() {
    const st = wbState.current;
    if (!st) { return; }
    clearInterval(wbState.timer);
    flush(st);
    wbState.current = null;
    redrawChat(boards[wbState.id] ? boards[wbState.id].chat : "");
  }
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
  window.addEventListener("resize", function () { if (wbState.id) { wbFit(); } });
})();

document.getElementById("board-button").addEventListener("click", function () { closeAttachMenu(); startBoard(); });
document.getElementById("wb-close").addEventListener("click", closeBoard);
document.getElementById("wb-undo").addEventListener("click", function () {
  const b = boards[wbState.id];
  if (!b) { return; }
  const mine = b.strokes.filter(function (s) { return s.who === myName; });
  const last = mine[mine.length - 1];
  if (!last) { return; }
  b.strokes = b.strokes.filter(function (s) { return s !== last; });
  sendFun(b.chat, WB_PREFIX, { a: "u", b: b.bid, sid: last.sid });
  wbRedraw();
});
document.getElementById("wb-clear").addEventListener("click", function () {
  const b = boards[wbState.id];
  if (!b) { return; }
  b.strokes = [];
  sendFun(b.chat, WB_PREFIX, { a: "x", b: b.bid });
  wbRedraw();
});

// ---------------------------------------------------------------- EVENTS
const events = {}; // id -> { eid, chat, host, title, date, time, place, created, rsvp: { name: "y"|"m"|"n" } }

function prettyWhen(e) {
  if (!e.date) { return e.time || ""; }
  const d = new Date(e.date + "T" + (e.time || "12:00"));
  if (isNaN(d.getTime())) { return e.date + " " + (e.time || ""); }
  const day = d.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
  return e.time ? day + " · " + d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : day;
}

function handleEventMessage(key, sender, d, fromHistory, ts) {
  if (typeof d.eid !== "string") { return; }
  let ev = events[d.eid];
  if (d.a === "new") {
    if (ev) { return; }
    ev = events[d.eid] = { eid: d.eid, chat: key, host: sender, title: String(d.t || "Event").slice(0, 50), date: String(d.d || "").slice(0, 10), time: String(d.tm || "").slice(0, 5), place: String(d.pl || "").slice(0, 50), created: ts || Date.now(), rsvp: {} };
    ev.rsvp[sender] = "y";
    addCard(key, { id: "ev-" + d.eid, cardKind: "event", eventId: d.eid, text: "📅 " + ev.title, mine: sender === myName, sender: sender, time: ev.created });
    notifyCard(key, sender, fromHistory, "📅 New event: " + ev.title);
  } else if (!ev) {
    return;
  } else if (d.a === "r" && (d.v === "y" || d.v === "m" || d.v === "n")) {
    ev.rsvp[sender] = d.v;
  }
  redrawChat(ev.chat);
}

function buildEventCard(message) {
  const ev = events[message.eventId];
  const card = document.createElement("div");
  card.className = "game-card event-card " + (message.mine ? "sent" : "received");
  if (!ev) { card.textContent = message.text; return card; }
  const head = document.createElement("div");
  head.className = "game-card-head";
  head.innerHTML = iconSvg("calendar") + "<span></span>";
  head.lastChild.textContent = ev.title;
  card.appendChild(head);
  const when = prettyWhen(ev);
  if (when) { const w = document.createElement("div"); w.className = "event-line"; w.innerHTML = iconSvg("clock") + "<span></span>"; w.lastChild.textContent = when; card.appendChild(w); }
  if (ev.place) { const p = document.createElement("div"); p.className = "event-line"; p.innerHTML = iconSvg("map-pin") + "<span></span>"; p.lastChild.textContent = ev.place; card.appendChild(p); }
  const names = { y: [], m: [], n: [] };
  Object.keys(ev.rsvp).forEach(function (n) { names[ev.rsvp[n]].push(n === myName ? "You" : displayName(n, ev.chat)); });
  const count = document.createElement("div");
  count.className = "event-count";
  count.textContent = names.y.length + " going" + (names.m.length ? " · " + names.m.length + " maybe" : "") + (names.n.length ? " · " + names.n.length + " can't" : "");
  const shown = count.textContent;
  if (ev.shown !== undefined && ev.shown !== shown && !reducedMotion()) { count.classList.add("bump"); } // the numbers changed
  ev.shown = shown;
  card.appendChild(count);
  if (names.y.length) { const who = document.createElement("div"); who.className = "event-who"; who.textContent = names.y.slice(0, 4).join(", ") + (names.y.length > 4 ? " +" + (names.y.length - 4) : ""); card.appendChild(who); }
  const row = document.createElement("div");
  row.className = "event-rsvp";
  [["y", "Going"], ["m", "Maybe"], ["n", "Can't"]].forEach(function (p) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = p[1];
    if (ev.rsvp[myName] === p[0]) { b.classList.add("on"); }
    b.addEventListener("click", function () {
      const msg = { a: "r", eid: ev.eid, v: p[0] };
      handleFunMessage(ev.chat, myName, EV_PREFIX + JSON.stringify(msg), false, Date.now());
      sendFun(ev.chat, EV_PREFIX, msg);
    });
    row.appendChild(b);
  });
  card.appendChild(row);
  return card;
}

document.getElementById("event-button").addEventListener("click", function () {
  closeAttachMenu();
  document.getElementById("event-title").value = "";
  document.getElementById("event-place").value = "";
  const d = new Date(Date.now() + 24 * 3600 * 1000);
  document.getElementById("event-date").value = d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
  document.getElementById("event-time").value = "19:00";
  document.getElementById("event-new").classList.remove("hidden");
});
document.getElementById("event-close").addEventListener("click", function () { document.getElementById("event-new").classList.add("hidden"); });
document.getElementById("event-post").addEventListener("click", function () {
  const title = document.getElementById("event-title").value.trim();
  if (!title) { fieldError(document.getElementById("event-title"), "Give the event a name"); return; }
  const chat = currentContact;
  if (!chat) { return; }
  const msg = { a: "new", eid: myName + "-" + Date.now().toString(36), t: title, d: document.getElementById("event-date").value, tm: document.getElementById("event-time").value, pl: document.getElementById("event-place").value.trim() };
  handleFunMessage(chat, myName, EV_PREFIX + JSON.stringify(msg), false, Date.now());
  sendFun(chat, EV_PREFIX, msg);
  document.getElementById("event-new").classList.add("hidden");
});

// ---------------------------------------------------------------- SHARED NOTES
const notes = {}; // chat -> [ { id, t, done, by } ]

function handleNoteMessage(key, sender, d) {
  const list = notes[key] = notes[key] || [];
  if (d.a === "add" && typeof d.id === "string" && !list.some(function (n) { return n.id === d.id; })) {
    list.push({ id: d.id, t: String(d.t || "").slice(0, 80), done: false, by: sender });
  } else if (d.a === "tog") {
    const n = list.find(function (x) { return x.id === d.id; });
    if (n) { n.done = !!d.v; }
  } else if (d.a === "del") {
    notes[key] = list.filter(function (x) { return x.id !== d.id; });
  }
  if (document.getElementById("notes-sheet") && !document.getElementById("notes-sheet").classList.contains("hidden") && notesChat === key) { renderNotes(); }
}

let notesChat = "";
const notesShown = {};   // ids already on screen, so only NEW notes slide in
let notesToggled = "";   // the note that was just ticked
function renderNotes() {
  const list = notes[notesChat] || [];
  const ul = document.getElementById("notes-list");
  ul.innerHTML = "";
  if (list.length === 0) {
    const li = document.createElement("li");
    li.className = "notes-empty";
    li.textContent = "Nothing here yet. Add the first thing.";
    ul.appendChild(li);
  }
  list.forEach(function (n) {
    const li = document.createElement("li");
    li.className = (n.done ? "done" : "") + (notesShown[n.id] ? "" : " fresh");
    notesShown[n.id] = true;
    const box = document.createElement("button");
    box.type = "button";
    box.className = "note-check" + (n.done ? " on" : "") + (n.id === notesToggled ? " just" : "");
    box.setAttribute("aria-label", "Tick");
    box.addEventListener("click", function () { notesToggled = n.id; sendNote({ a: "tog", id: n.id, v: !n.done }); notesToggled = ""; });
    const text = document.createElement("span");
    text.textContent = n.t;
    const by = document.createElement("small");
    by.textContent = n.by === myName ? "you" : displayName(n.by, notesChat);
    const del = document.createElement("button");
    del.type = "button";
    del.className = "note-del";
    del.innerHTML = iconSvg("close");
    del.setAttribute("aria-label", "Remove");
    del.addEventListener("click", function () {
      li.classList.add("leaving"); // slides away, then the note is removed
      setTimeout(function () { sendNote({ a: "del", id: n.id }); }, 240);
    });
    li.appendChild(box);
    li.appendChild(text);
    li.appendChild(by);
    li.appendChild(del);
    ul.appendChild(li);
  });
  const open = list.filter(function (n) { return !n.done; }).length;
  document.getElementById("notes-sub").textContent = list.length ? open + " to do · " + (list.length - open) + " done" : "Everyone in this chat sees and ticks the same list.";
}

function sendNote(d) {
  handleNoteMessage(notesChat, myName, d);
  sendFun(notesChat, NT_PREFIX, d);
}

document.getElementById("notes-button").addEventListener("click", function () {
  closeAttachMenu();
  if (!currentContact) { return; }
  notesChat = currentContact;
  document.getElementById("notes-title").textContent = "Notes · " + displayName(notesChat, notesChat);
  document.getElementById("notes-sheet").classList.remove("hidden");
  renderNotes();
});
document.getElementById("notes-close").addEventListener("click", function () { document.getElementById("notes-sheet").classList.add("hidden"); });
document.getElementById("notes-sheet").addEventListener("click", function (event) { if (event.target.id === "notes-sheet") { event.target.classList.add("hidden"); } });
function addNoteFromInput() {
  const input = document.getElementById("notes-input");
  const t = input.value.trim();
  if (!t) { shakeField(input); return; }
  input.value = "";
  sendNote({ a: "add", id: myName + "-" + Date.now().toString(36), t: t });
}
document.getElementById("notes-add-button").addEventListener("click", addNoteFromInput);
document.getElementById("notes-input").addEventListener("keydown", function (e) { if (e.key === "Enter") { addNoteFromInput(); } });


// ---------------------------------------------------------------- STORY REPLIES AND REACTIONS
// Swipe up on a story (or tap the box) to react with an emoji or write a reply. It is sent to the
// person as a normal chat message that quotes the story, so it works with the server as it is.
function pauseStory() {
  if (view.paused) { return; }
  view.paused = true;
  clearTimeout(storyTimer);
  view.remain = Math.max(300, view.remain - (Date.now() - view.startedAt));
  document.querySelectorAll("#story-bars .story-bar-seg i").forEach(function (i) { i.style.animationPlayState = "paused"; });
}

function resumeStory() {
  if (!view.paused) { return; }
  view.paused = false;
  view.startedAt = Date.now();
  storyTimer = setTimeout(nextStory, view.remain);
  document.querySelectorAll("#story-bars .story-bar-seg i").forEach(function (i) { i.style.animationPlayState = "running"; });
}

function openStoryReply() {
  const box = document.getElementById("story-reply");
  if (box.classList.contains("hidden") || box.classList.contains("open")) { return; }
  box.classList.add("open");
  pauseStory();
  setTimeout(function () { document.getElementById("story-reply-input").focus(); }, 120);
}

function closeStoryReply(quiet) {
  const box = document.getElementById("story-reply");
  if (!box) { return; }
  const wasOpen = box.classList.contains("open");
  box.classList.remove("open");
  document.getElementById("story-reply-input").blur();
  document.getElementById("story-reply-input").value = "";
  if (wasOpen && !quiet) { resumeStory(); }
  if (quiet) { view.paused = false; }
}

function floatEmoji(emoji) {
  if (reducedMotion()) { return; }
  const viewer = document.getElementById("story-viewer");
  for (let i = 0; i < 9; i++) {
    const e = document.createElement("span");
    e.className = "story-float";
    e.textContent = emoji;
    e.style.left = 30 + Math.random() * 40 + "%";
    e.style.setProperty("--dx", Math.round(Math.random() * 120 - 60) + "px");
    e.style.fontSize = 26 + Math.round(Math.random() * 18) + "px";
    e.style.animationDelay = i * 70 + "ms";
    viewer.appendChild(e);
    setTimeout(function () { e.remove(); }, 2000);
  }
}

function sendStoryReply(text, isReaction) {
  const s = view.list[view.index];
  const to = view.who;
  text = String(text || "").trim();
  if (!s || !to || to === myName || !text) { return false; }
  const snippet = s.t === "photo" ? "Photo" : (String(s.text || "").replace(/~/g, "").slice(0, 40) || "Story");
  const replyId = "story:" + s.sid;
  if (!chatLogs[to]) { chatLogs[to] = []; }
  const id = myName + "-" + Date.now() + "-sr" + (++funCounter);
  const plain = wrapOut("~~re~~" + replyId + "~~" + snippet + "~~" + text, to);
  chatLogs[to].push({ id: id, text: text, reply: { id: replyId, snippet: snippet }, vanish: !!vanishOn[to], status: "sending", mine: true, sender: myName, time: Date.now() });
  sendToServer({
    type: "msg",
    id: id,
    sender: myName,
    receiver: to,
    timestamp: Date.now(),
    body: cryptoKey ? cryptoModule.encrypt(cryptoKey, plain) : plain,
  });
  if (to === currentContact && !chatScreen.classList.contains("hidden")) { renderMessages(); }
  renderChatList();
  if (isReaction) { floatEmoji(text); toast("Reaction sent"); } else { toast("Reply sent to " + displayName(to, to)); }
  return true;
}

(function () {
  const viewer = document.getElementById("story-viewer");
  const input = document.getElementById("story-reply-input");
  let startX = 0, startY = 0, swiped = false;
  viewer.addEventListener("pointerdown", function (e) {
    startX = e.clientX; startY = e.clientY; swiped = false;
  });
  viewer.addEventListener("pointerup", function (e) {
    const dy = e.clientY - startY, dx = e.clientX - startX;
    if (e.target.closest("#story-reply-panel")) { return; }
    if (dy < -60 && Math.abs(dx) < 70) { swiped = true; openStoryReply(); }              // swipe up: reply
    else if (dy > 70 && Math.abs(dx) < 70) {
      if (document.getElementById("story-reply").classList.contains("open")) { swiped = true; closeStoryReply(); } // swipe down: close it
    }
  });
  // a swipe must not also count as a tap on the left or right side of the story
  viewer.addEventListener("click", function (e) { if (swiped) { e.stopPropagation(); e.preventDefault(); swiped = false; } }, true);

  document.getElementById("story-dim").addEventListener("click", function () { closeStoryReply(); });
  input.addEventListener("focus", function () { openStoryReply(); });
  document.getElementById("story-reply-panel").addEventListener("click", function (e) {
    if (e.target === input) { openStoryReply(); }
  });
  document.querySelectorAll("#story-react-row button").forEach(function (b) {
    b.addEventListener("click", function () {
      if (sendStoryReply(b.dataset.emoji, true)) { closeStoryReply(); }
    });
  });
  document.getElementById("story-like").addEventListener("click", function () {
    if (!sendStoryReply("\u2764\uFE0F", true)) { return; }
    const like = document.getElementById("story-like"); // the heart fills red for a moment
    like.classList.add("liked");
    setTimeout(function () { like.classList.remove("liked"); }, 900);
  });
  function sendTyped() {
    if (sendStoryReply(input.value, false)) { closeStoryReply(); }
  }
  document.getElementById("story-reply-send").addEventListener("click", sendTyped);
  input.addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); sendTyped(); }
    if (e.key === "Escape") { e.stopPropagation(); closeStoryReply(); }
  });
})();
