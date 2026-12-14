// ---------- extras: reply, reactions, edit, message info, banner, online dot ----------
// Reply / reaction / edit travel as normal messages whose text starts with a marker:
//   ~~re~~<id>~~<snippet>~~<text>   a reply to message <id>
//   ~~rx~~<id>~~<emoji>             a reaction to message <id> (empty emoji = removed)
//   ~~ed~~<id>~~<new text>          the sender edited message <id>
// Reactions and edits are hidden (never a bubble). Everything is encrypted like any other message.

const REPLY_RE = /^~~re~~([^~]*)~~([^~]*)~~([\s\S]*)$/;
const REACT_RE = /^~~rx~~([^~]*)~~([\s\S]*)$/;
const EDIT_RE = /^~~ed~~([^~]*)~~([\s\S]*)$/;
const EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

let composeMode = null; // { kind: "reply" | "edit", id, sender, snippet }
let actionMessage = null; // message the action sheet is open for
const lastActive = {}; // username -> time of the last message I received from them
const ACTIVE_MS = 5 * 60 * 1000;

// After I send something the chat must show the very end, even while pictures / previews are still loading.
let pinBottomUntil = 0;
function pinBottom() {
  stickNext = true;
  pinBottomUntil = Date.now() + 3000;
}

function lastReal(log) {
  for (let i = log.length - 1; i >= 0; i--) {
    if (!log[i].system) {
      return log[i];
    }
  }
  return undefined;
}

// A centered line inside the chat ("You turned on vanish mode").
function addSystemLine(key, text) {
  if (!chatLogs[key]) {
    chatLogs[key] = [];
  }
  chatLogs[key].push({ id: "sys-" + Date.now() + "-" + Math.floor(Math.random() * 1000), system: true, vanish: true, text: text, mine: false, time: Date.now() });
  if (key === currentContact && !chatScreen.classList.contains("hidden")) {
    pinBottom();
    renderMessages();
  }
}

const PIN_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16.5V22"/><path d="M8.5 3h7l-1 6.2 3 3.3v1.5h-12v-1.5l3-3.3z"/></svg>';
const UNPIN_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16.5V22"/><path d="M8.5 3h7l-1 6.2 3 3.3v1.5h-12v-1.5l3-3.3z"/><path d="M4 4l16 16"/></svg>';
const READ_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/></svg>';
const UNREAD_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5" fill="currentColor"/></svg>';

function pinIcon() {
  const s = document.createElement("span");
  s.className = "pin-icon";
  s.innerHTML = PIN_SVG;
  return s;
}

function vanishRing() {
  const s = document.createElement("span");
  s.className = "vanish-ring";
  s.title = "Vanish mode is on";
  return s;
}

function snippetOf(text) {
  return text.replace(/~/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
}

// Splits a normal message's text into the real text and its reply info (if any).
const GIPHY_KEY = "MxEwa5QScIbmAqiZYyIHSpovCOk0Ho26";
const GIF_PREFIX = "~~gif~~"; // ~~gif~~ + the address of a GIPHY picture
const GIF_URL_OK = /^https:\/\/media[0-9]*\.giphy\.com\//; // only GIPHY pictures are ever loaded
const VAN_PREFIX = "~~van~~"; // a message sent in vanish mode
const VM_RE = /^~~vm~~(on|off)$/;
const IMG_PREFIX = "~~img~~"; // ~~img~~ + a picture as a data: URL
function splitReply(text) {
  if (text.startsWith(VAN_PREFIX)) {
    const inner = splitReplyCore(text.slice(VAN_PREFIX.length));
    inner.vanish = true;
    return inner;
  }
  return splitReplyCore(text);
}

function splitReplyCore(text) {
  if (text.startsWith(IMG_PREFIX)) {
    return { text: "\uD83D\uDCF7 Photo", reply: null, image: text.slice(IMG_PREFIX.length) };
  }
  if (text.startsWith(GIF_PREFIX) && GIF_URL_OK.test(text.slice(GIF_PREFIX.length))) {
    return { text: "GIF", reply: null, image: text.slice(GIF_PREFIX.length) };
  }
  const m = REPLY_RE.exec(text);
  if (!m) {
    return { text: text, reply: null };
  }
  return { text: m[3], reply: { id: m[1], snippet: m[2] } };
}

function findInChat(key, id) {
  return (chatLogs[key] || []).find(function (m) { return m.id === id; }) || null;
}

// Handles a hidden reaction / edit message. Returns true if the text was one of them.
function applyHidden(key, sender, text, fromHistory) {
  let m = VM_RE.exec(text);
  if (m) {
    if (!fromHistory) {
      vanishOn[key] = m[1] === "on";
      addSystemLine(key, displayName(sender, key) + (vanishOn[key] ? " turned on vanish mode" : " turned off vanish mode"));
      if (key === currentContact) {
        updateVanishUI();
      }
      renderChatList();
    }
    return true;
  }
  m = REACT_RE.exec(text);
  if (m) {
    const target = findInChat(key, m[1]);
    if (target) {
      target.reactions = target.reactions || {};
      if (m[2]) {
        target.reactions[sender] = m[2];
      } else {
        delete target.reactions[sender];
      }
      scheduleRenderIfOpen(key);
    }
    return true;
  }
  m = EDIT_RE.exec(text);
  if (m) {
    const target = findInChat(key, m[1]);
    if (target && target.sender === sender && m[2].trim() !== "") {
      target.text = m[2];
      target.edited = true;
      scheduleRenderIfOpen(key);
      renderChatList();
    }
    return true;
  }
  return false;
}

function scheduleRenderIfOpen(key) {
  if (key === currentContact && !chatScreen.classList.contains("hidden")) {
    scheduleRender();
  }
}

function sendHidden(receiver, plain) {
  sendToServer({
    type: "msg",
    id: myName + "-h-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
    sender: myName,
    receiver: receiver,
    timestamp: Date.now(),
    body: cryptoKey ? cryptoModule.encrypt(cryptoKey, plain) : plain,
  });
}

// ----- reactions -----

function toggleReaction(message, emoji) {
  message.reactions = message.reactions || {};
  const now = message.reactions[myName] === emoji ? "" : emoji;
  if (now) {
    message.reactions[myName] = now;
  } else {
    delete message.reactions[myName];
  }
  sendHidden(currentContact, "~~rx~~" + message.id + "~~" + now);
  renderMessages();
}

function buildReactions(message) {
  const all = message.reactions || {};
  const counts = {};
  Object.keys(all).forEach(function (user) {
    counts[all[user]] = (counts[all[user]] || 0) + 1;
  });
  const emojis = Object.keys(counts);
  if (emojis.length === 0) {
    return null;
  }
  const row = document.createElement("div");
  row.className = "reactions";
  emojis.forEach(function (e) {
    const chip = document.createElement("button");
    chip.className = "reaction" + (all[myName] === e ? " mine" : "");
    chip.textContent = e + (counts[e] > 1 ? " " + counts[e] : "");
    chip.addEventListener("click", function (event) {
      event.stopPropagation();
      toggleReaction(message, e);
    });
    row.appendChild(chip);
  });
  return row;
}

// ----- reply quote inside a bubble -----

function buildQuote(message) {
  if (!message.reply) {
    return null;
  }
  const original = findInChat(currentContact, message.reply.id);
  const quote = document.createElement("div");
  quote.className = "quote";
  const who = document.createElement("div");
  who.className = "quote-name";
  who.textContent = original ? (original.mine ? "You" : displayName(original.sender, currentContact)) : "Message";
  const text = document.createElement("div");
  text.className = "quote-text";
  text.textContent = original ? snippetOf(original.text) : message.reply.snippet;
  quote.appendChild(who);
  quote.appendChild(text);
  quote.addEventListener("click", function (event) {
    event.stopPropagation();
    const el = messages.querySelector('[data-id="' + message.reply.id + '"]');
    if (el) {
      el.scrollIntoView({ block: "center" });
      el.classList.remove("flash");
      void el.offsetWidth;
      el.classList.add("flash");
    }
  });
  return quote;
}

// ----- compose bar: replying / editing -----

function showComposeBar() {
  const bar = document.getElementById("reply-bar");
  if (!composeMode) {
    bar.classList.add("hidden");
    return;
  }
  document.getElementById("reply-bar-title").textContent =
    composeMode.kind === "edit" ? "Editing message" : "Replying to " + composeMode.sender;
  document.getElementById("reply-bar-text").textContent = composeMode.snippet;
  bar.classList.remove("hidden");
}

function startReply(message) {
  composeMode = {
    kind: "reply",
    id: message.id,
    sender: message.mine ? "yourself" : displayName(message.sender, currentContact),
    snippet: snippetOf(message.text),
  };
  showComposeBar();
  messageInput.focus();
}

function startEdit(message) {
  composeMode = { kind: "edit", id: message.id, sender: "", snippet: snippetOf(message.text) };
  messageInput.value = message.text;
  autosizeInput();
  showComposeBar();
  messageInput.focus();
}

function cancelCompose(clearInput) {
  if (composeMode && composeMode.kind === "edit" && clearInput) {
    messageInput.value = "";
    autosizeInput();
  }
  composeMode = null;
  showComposeBar();
}

document.getElementById("reply-bar-close").addEventListener("click", function () {
  cancelCompose(true);
});

// ----- action sheet (tap a bubble) -----

function closeActionSheet() {
  document.getElementById("action-sheet").classList.add("hidden");
  actionMessage = null;
}

function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).catch(function () {});
    return;
  }
  const box = document.createElement("textarea"); // plain http pages have no clipboard API
  box.value = text;
  box.style.position = "fixed";
  box.style.opacity = "0";
  document.body.appendChild(box);
  box.focus();
  box.setSelectionRange(0, text.length);
  try { document.execCommand("copy"); } catch (e) {}
  document.body.removeChild(box);
}

function messageInfoText(message) {
  const state = message.mine ? (message.status === "sending" ? "Sending..." : message.status === "failed" ? "Failed: " + (message.error || "") : "Delivered") : "Received";
  const lines = [
    ["From", message.mine ? "You" : displayName(message.sender, currentContact)],
    ["Time", new Date(message.time || Date.now()).toLocaleString()],
    ["Status", state],
    ["Length", message.text.length + (message.text.length === 1 ? " character" : " characters")],
  ];
  if (message.edited) {
    lines.push(["Edited", "yes"]);
  }
  return lines;
}

function openActions(message) {
  actionMessage = message;
  const sheet = document.getElementById("action-sheet");
  const row = document.getElementById("action-emojis");
  row.innerHTML = "";
  EMOJIS.forEach(function (e) {
    const b = document.createElement("button");
    b.className = "emoji-pick" + (message.reactions && message.reactions[myName] === e ? " mine" : "");
    b.textContent = e;
    b.addEventListener("click", function () {
      const target = actionMessage;
      closeActionSheet();
      toggleReaction(target, e);
    });
    row.appendChild(b);
  });
  const more = document.createElement("button");
  more.className = "emoji-pick more";
  more.textContent = "+";
  more.setAttribute("aria-label", "More emojis");
  more.addEventListener("click", function () {
    const target = actionMessage;
    closeActionSheet();
    openEmojiPanel(target);
  });
  row.appendChild(more);
  document.getElementById("action-edit").classList.toggle(
    "hidden", !(message.mine && !message.image && message.status !== "sending" && message.status !== "failed")
  );
  document.getElementById("action-copy").classList.toggle("hidden", !!message.image);
  document.getElementById("action-star").textContent = starred[message.id] ? "Unstar" : "Star";
  document.getElementById("action-star").classList.toggle("hidden", !!message.vanish);
  document.getElementById("action-info").classList.add("hidden");
  document.getElementById("action-buttons").classList.remove("hidden");
  row.classList.remove("hidden");
  sheet.classList.remove("hidden");
}

document.getElementById("action-sheet").addEventListener("click", function (event) {
  if (event.target.id === "action-sheet") {
    closeActionSheet();
  }
});
document.getElementById("action-cancel").addEventListener("click", closeActionSheet);
document.getElementById("action-reply").addEventListener("click", function () {
  const m = actionMessage;
  closeActionSheet();
  startReply(m);
});
document.getElementById("action-edit").addEventListener("click", function () {
  const m = actionMessage;
  closeActionSheet();
  startEdit(m);
});
document.getElementById("action-copy").addEventListener("click", function () {
  copyText(actionMessage.text);
  closeActionSheet();
});
document.getElementById("action-info-button").addEventListener("click", function () {
  const box = document.getElementById("action-info");
  box.innerHTML = "";
  messageInfoText(actionMessage).forEach(function (pair) {
    const line = document.createElement("div");
    line.className = "info-line";
    const k = document.createElement("span");
    k.textContent = pair[0];
    const v = document.createElement("span");
    v.textContent = pair[1];
    line.appendChild(k);
    line.appendChild(v);
    box.appendChild(line);
  });
  box.classList.remove("hidden");
  document.getElementById("action-buttons").classList.add("hidden");
  document.getElementById("action-emojis").classList.add("hidden");
});

// ----- in-app banner for a message in another chat -----

let bannerTimer = null;

function showBanner(chatKey, sender, text) {
  const banner = document.getElementById("banner");
  const isGroup = contacts.some(function (c) { return c.isGroup && c.name === chatKey; });
  document.getElementById("banner-title").textContent = displayName(chatKey);
  document.getElementById("banner-text").textContent =
    (isGroup ? displayName(sender, chatKey) + ": " : "") + snippetOf(text);
  setAvatar(document.getElementById("banner-avatar"), chatKey);
  banner.onclick = function () {
    banner.classList.add("hidden");
    openChat(chatKey);
  };
  banner.classList.remove("hidden");
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(function () { banner.classList.add("hidden"); }, 4000);
}

// ----- "active recently" dot -----

function isActive(name) {
  return lastActive[name] !== undefined && Date.now() - lastActive[name] < ACTIVE_MS;
}

setInterval(function () {
  if (authToken) {
    renderChatList();
  }
}, 30000);

// ----- search across all chats -----

function findMessageHits(query) {
  const q = query.trim().toLowerCase();
  const hits = [];
  if (q.length < 2) {
    return hits;
  }
  Object.keys(chatLogs).forEach(function (key) {
    chatLogs[key].forEach(function (m) {
      if (!m.system && m.text.toLowerCase().includes(q)) {
        hits.push({ key: key, message: m });
      }
    });
  });
  hits.sort(function (a, b) { return (b.message.time || 0) - (a.message.time || 0); });
  return hits.slice(0, 30);
}

function openChatAtSearch(key, query) {
  openChat(key);
  chatSearch.open = true;
  chatSearch.query = query.trim();
  chatSearch.index = 0;
  document.getElementById("chat-search-bar").classList.remove("hidden");
  document.getElementById("chat-search-input").value = chatSearch.query;
  renderMessages();
  jumpToMatch(0);
}


// ----- sending pictures -----

// Shrinks a picture so the message stays small. Small GIFs are sent untouched so they keep moving.
function preparePicture(file, done) {
  const reader = new FileReader();
  reader.onload = function () {
    if (file.type === "image/gif" && file.size <= 400 * 1024) {
      done(reader.result);
      return;
    }
    const img = new Image();
    img.onload = function () {
      const max = 640;
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      done(canvas.toDataURL("image/jpeg", 0.65));
    };
    img.onerror = function () { alert("Could not read that picture"); };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

function sendPicture(dataUrl) {
  if (!currentContact) {
    return;
  }
  if (!chatLogs[currentContact]) {
    chatLogs[currentContact] = [];
  }
  const id = myName + "-" + Date.now();
  const plain = wrapOut(IMG_PREFIX + dataUrl, currentContact);
  chatLogs[currentContact].push({
    id: id, text: "\uD83D\uDCF7 Photo", image: dataUrl, vanish: !!vanishOn[currentContact], status: "sending", mine: true, sender: myName, time: Date.now(),
  });
  sendToServer({
    type: "msg",
    id: id,
    sender: myName,
    receiver: currentContact,
    timestamp: Date.now(),
    body: cryptoKey ? cryptoModule.encrypt(cryptoKey, plain) : plain,
  });
  pinBottom();
  renderMessages();
  renderChatList();
}

document.getElementById("attach-button").addEventListener("click", function () {
  const input = document.getElementById("image-input");
  input.value = "";
  input.onchange = function () {
    if (input.files[0]) {
      cancelCompose(true);
      preparePicture(input.files[0], sendPicture);
    }
  };
  input.click();
});

function buildImage(message) {
  if (!message.image) {
    return null;
  }
  const img = document.createElement("img");
  img.className = "chat-image";
  img.src = message.image;
  img.alt = "Photo";
  img.addEventListener("load", function () {
    if (Date.now() < pinBottomUntil || isNearBottom() || stickNext) { messages.scrollTop = messages.scrollHeight; }
  });
  img.addEventListener("click", function (event) {
    event.stopPropagation();
    document.getElementById("image-viewer-img").src = message.image;
    document.getElementById("image-viewer").classList.remove("hidden");
  });
  return img;
}

document.getElementById("image-viewer").addEventListener("click", function () {
  this.classList.add("hidden");
});


// ----- GIF search (GIPHY) -----

let gifTimer = null;

function sendGif(url) {
  if (!currentContact || !GIF_URL_OK.test(url)) {
    return;
  }
  if (!chatLogs[currentContact]) {
    chatLogs[currentContact] = [];
  }
  const id = myName + "-" + Date.now();
  const plain = wrapOut(GIF_PREFIX + url, currentContact);
  chatLogs[currentContact].push({
    id: id, text: "GIF", image: url, vanish: !!vanishOn[currentContact], status: "sending", mine: true, sender: myName, time: Date.now(),
  });
  sendToServer({
    type: "msg",
    id: id,
    sender: myName,
    receiver: currentContact,
    timestamp: Date.now(),
    body: cryptoKey ? cryptoModule.encrypt(cryptoKey, plain) : plain,
  });
  pinBottom();
  renderMessages();
  renderChatList();
}

function showGifs(query) {
  const box = document.getElementById("gif-results");
  box.textContent = "Loading...";
  const q = query.trim();
  const url = q === ""
    ? "https://api.giphy.com/v1/gifs/trending?api_key=" + GIPHY_KEY + "&limit=24&rating=g"
    : "https://api.giphy.com/v1/gifs/search?api_key=" + GIPHY_KEY + "&q=" + encodeURIComponent(q) + "&limit=24&rating=g";
  fetch(url)
    .then(function (res) { return res.json(); })
    .then(function (data) {
      if (document.getElementById("gif-search").value.trim() !== q) {
        return; // the person kept typing: a newer search is on its way
      }
      box.textContent = "";
      const list = data.data || [];
      if (list.length === 0) {
        box.textContent = "No GIFs found";
        return;
      }
      list.forEach(function (g) {
        const small = g.images && (g.images.fixed_width || g.images.fixed_height);
        if (!small || !GIF_URL_OK.test(small.url)) {
          return;
        }
        const img = document.createElement("img");
        img.src = small.url;
        img.alt = g.title || "GIF";
        img.addEventListener("click", function () {
          closeGifPanel();
          sendGif(small.url);
        });
        box.appendChild(img);
      });
    })
    .catch(function () {
      box.textContent = "Could not load GIFs (is the phone online?)";
    });
}

function closeGifPanel() {
  document.getElementById("gif-panel").classList.add("hidden");
}

document.getElementById("gif-button").addEventListener("click", function () {
  cancelCompose(true);
  document.getElementById("gif-panel").classList.remove("hidden");
  document.getElementById("gif-search").value = "";
  showGifs("");
});
document.getElementById("gif-close").addEventListener("click", closeGifPanel);
document.getElementById("gif-panel").addEventListener("click", function (event) {
  if (event.target.id === "gif-panel") {
    closeGifPanel();
  }
});
document.getElementById("gif-search").addEventListener("input", function (event) {
  clearTimeout(gifTimer);
  gifTimer = setTimeout(function () { showGifs(event.target.value); }, 400);
});


// ----- every emoji ("+" next to the reactions) -----

function allEmojis() {
  const ranges = [[0x1F600, 0x1F64F], [0x1F910, 0x1F92F], [0x1F970, 0x1F976], [0x1F440, 0x1F4AB], [0x1F44A, 0x1F4FC], [0x1F680, 0x1F6A4], [0x1F9D0, 0x1F9FF], [0x1F330, 0x1F37F], [0x1F380, 0x1F393], [0x2600, 0x2604], [0x2614, 0x2615], [0x2728, 0x2728], [0x2764, 0x2764]];
  const out = [];
  ranges.forEach(function (r) {
    for (let c = r[0]; c <= r[1]; c++) {
      out.push(String.fromCodePoint(c));
    }
  });
  return out;
}

let emojiTarget = null;

function openEmojiPanel(message) {
  emojiTarget = message;
  const grid = document.getElementById("emoji-grid");
  if (grid.children.length === 0) {
    allEmojis().forEach(function (em) {
      const b = document.createElement("button");
      b.textContent = em;
      b.addEventListener("click", function () {
        document.getElementById("emoji-panel").classList.add("hidden");
        toggleReaction(emojiTarget, em);
      });
      grid.appendChild(b);
    });
  }
  document.getElementById("emoji-panel").classList.remove("hidden");
}

document.getElementById("emoji-close").addEventListener("click", function () {
  document.getElementById("emoji-panel").classList.add("hidden");
});
document.getElementById("emoji-panel").addEventListener("click", function (event) {
  if (event.target.id === "emoji-panel") {
    document.getElementById("emoji-panel").classList.add("hidden");
  }
});

// ----- starred messages -----

document.getElementById("action-star").addEventListener("click", function () {
  const m = actionMessage;
  closeActionSheet();
  toggleStar(m, currentContact);
  renderMessages();
});

function jumpToMessage(chat, id) {
  openChat(chat);
  const el = messages.querySelector('[data-id="' + id + '"]');
  if (el) {
    el.scrollIntoView({ block: "center" });
    el.classList.add("flash");
  }
}

function drawStarredList() {
  const list = document.getElementById("starred-list");
  list.innerHTML = "";
  const ids = Object.keys(starred).sort(function (a, b) { return starred[b].time - starred[a].time; });
  if (ids.length === 0) {
    const li = document.createElement("li");
    li.className = "list-heading";
    li.textContent = "No starred messages yet. Tap a message, then Star.";
    list.appendChild(li);
    return;
  }
  ids.forEach(function (id) {
    const s = starred[id];
    const li = document.createElement("li");
    li.className = "hit";
    const info = document.createElement("div");
    info.className = "info";
    const name = document.createElement("div");
    name.className = "name";
    name.textContent = displayName(s.chat) + " · " + (s.mine ? "You" : displayName(s.sender || s.chat, s.chat));
    const text = document.createElement("div");
    text.className = "preview";
    text.textContent = s.text;
    info.appendChild(name);
    info.appendChild(text);
    li.appendChild(info);
    li.addEventListener("click", function () {
      document.getElementById("starred-sheet").classList.add("hidden");
      document.getElementById("profile-sheet").classList.add("hidden");
      jumpToMessage(s.chat, id);
    });
    list.appendChild(li);
  });
}

document.getElementById("starred-button").addEventListener("click", function () {
  drawStarredList();
  document.getElementById("starred-sheet").classList.remove("hidden");
});
document.getElementById("starred-close").addEventListener("click", function () {
  document.getElementById("starred-sheet").classList.add("hidden");
});

// ----- link previews -----

const previewCache = {}; // address -> {title, description, image, site} or "none" (while loading: "loading")
const URL_RE = /https?:\/\/[^\s<>"']+/i;

function loadPreview(url) {
  previewCache[url] = "loading";
  fetch("https://api.microlink.io/?url=" + encodeURIComponent(url))
    .then(function (res) { return res.json(); })
    .then(function (data) {
      const d = data && data.data;
      previewCache[url] = d && (d.title || d.description)
        ? { title: d.title || "", description: d.description || "", image: d.image && d.image.url ? d.image.url : "", site: d.publisher || "" }
        : "none";
      scheduleRenderIfOpen(currentContact);
    })
    .catch(function () {
      previewCache[url] = "none";
      scheduleRenderIfOpen(currentContact);
    });
}

function buildLinkCard(message) {
  if (message.image || message.system) {
    return null;
  }
  const found = URL_RE.exec(message.text);
  if (!found) {
    return null;
  }
  const url = found[0].replace(/[.,;:!?)]+$/, "");
  let host = url;
  try { host = new URL(url).hostname.replace(/^www\./, ""); } catch (e) { return null; }
  if (previewCache[url] === undefined) {
    loadPreview(url);
  }
  const info = previewCache[url];
  const card = document.createElement("a");
  card.className = "link-card";
  card.href = url;
  card.target = "_blank";
  card.rel = "noopener noreferrer";
  card.addEventListener("click", function (event) { event.stopPropagation(); });
  if (info && info !== "loading" && info !== "none" && info.image && /^https:\/\//.test(info.image)) {
    const img = document.createElement("img");
    img.src = info.image;
    img.alt = "";
    img.addEventListener("load", function () {
      if (Date.now() < pinBottomUntil) { messages.scrollTop = messages.scrollHeight; }
    });
    card.appendChild(img);
  }
  const t = document.createElement("div");
  t.className = "link-title";
  t.textContent = info && typeof info === "object" && info.title ? info.title : host;
  card.appendChild(t);
  if (info && typeof info === "object" && info.description) {
    const d = document.createElement("div");
    d.className = "link-desc";
    d.textContent = info.description;
    card.appendChild(d);
  }
  const site = document.createElement("div");
  site.className = "link-site";
  site.textContent = host;
  card.appendChild(site);
  return card;
}

// ----- swipe right on a chat: pin / read -----

function makeSwipeable(li, name) {
  const inner = document.createElement("div");
  inner.className = "row-inner";
  while (li.firstChild) {
    inner.appendChild(li.firstChild);
  }
  const actions = document.createElement("div");
  actions.className = "row-actions";
  const pin = document.createElement("button");
  pin.className = "row-pin";
  pin.innerHTML = (pinned[name] ? UNPIN_SVG : PIN_SVG) + "<span>" + (pinned[name] ? "Unpin" : "Pin") + "</span>";
  const read = document.createElement("button");
  read.className = "row-read";
  read.innerHTML = (unread[name] > 0 ? READ_SVG : UNREAD_SVG) + "<span>" + (unread[name] > 0 ? "Read" : "Unread") + "</span>";
  actions.appendChild(pin);
  actions.appendChild(read);
  li.classList.add("swipe-row");
  li.appendChild(actions);
  li.appendChild(inner);

  const WIDTH = 150;
  let startX = 0, startY = 0, base = 0, x = 0, dragging = false, down = false, isOpen = false, justSwiped = false;

  function setX(v, animate) {
    x = Math.max(0, Math.min(WIDTH, v));
    inner.style.transition = animate ? "transform 0.2s" : "none";
    inner.style.transform = "translateX(" + x + "px)";
  }

  inner.addEventListener("pointerdown", function (e) {
    if (e.pointerType === "mouse" && e.button !== 0) { return; }
    down = true; dragging = false;
    startX = e.clientX; startY = e.clientY; base = isOpen ? WIDTH : 0;
  });
  inner.addEventListener("pointermove", function (e) {
    if (!down) { return; }
    const dx = e.clientX - startX, dy = e.clientY - startY;
    if (!dragging && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
      dragging = true;
      try { inner.setPointerCapture(e.pointerId); } catch (err) {}
    }
    if (dragging) { setX(base + dx, false); }
  });
  function end() {
    if (!down) { return; }
    down = false;
    if (dragging) {
      isOpen = x > WIDTH / 2;
      setX(isOpen ? WIDTH : 0, true);
      justSwiped = true;
      setTimeout(function () { justSwiped = false; }, 50);
    }
    dragging = false;
  }
  inner.addEventListener("pointerup", end);
  inner.addEventListener("pointercancel", end);

  pin.addEventListener("click", function (e) {
    e.stopPropagation();
    togglePin(name);
    renderChatList();
  });
  read.addEventListener("click", function (e) {
    e.stopPropagation();
    unread[name] = unread[name] > 0 ? 0 : 1;
    renderChatList();
  });

  return {
    // false when this tap was the end of a swipe, or the row was open (a tap then just closes it)
    allowClick: function () {
      if (justSwiped) { return false; }
      if (isOpen) { isOpen = false; setX(0, true); return false; }
      return true;
    },
  };
}

// ----- vanish mode (swipe up at the bottom of a chat) -----

const vanishOn = {}; // chat -> true while vanish mode is on

function wrapOut(plain, key) {
  return vanishOn[key] ? VAN_PREFIX + plain : plain;
}

function updateVanishUI() {
  const on = !!vanishOn[currentContact];
  document.getElementById("vanish-bar").classList.toggle("hidden", !on);
  chatScreen.classList.toggle("vanish", on);
  const btn = document.getElementById("vanish-button");
  if (btn) { btn.textContent = vanishOn[infoTarget] ? "Vanish mode: on" : "Vanish mode"; }
}

function toggleVanish(key) {
  vanishOn[key] = !vanishOn[key];
  sendHidden(key, "~~vm~~" + (vanishOn[key] ? "on" : "off"));
  addSystemLine(key, vanishOn[key] ? "You turned on vanish mode" : "You turned off vanish mode");
  if (key === currentContact) { updateVanishUI(); }
  renderChatList();
}

// Removes the vanish messages of a chat (called when leaving it).
function purgeVanish(key) {
  if (chatLogs[key]) {
    chatLogs[key] = chatLogs[key].filter(function (m) { return !m.vanish; });
  }
}

document.getElementById("vanish-button").addEventListener("click", function () {
  toggleVanish(infoTarget);
  updateVanishUI();
});

(function () {
  const area = document.getElementById("messages");
  const ring = document.getElementById("swipe-ring");
  const fg = document.getElementById("ring-fg");
  const label = document.getElementById("swipe-ring-label");
  const LENGTH = 2 * Math.PI * 18;
  const NEEDED = 110; // pixels of swipe to fill the circle
  fg.style.strokeDasharray = LENGTH;
  let startY = 0, atBottom = false, progress = 0;

  function hideRing() {
    ring.classList.add("hidden");
    progress = 0;
  }

  area.addEventListener("touchstart", function (e) {
    startY = e.touches[0].clientY;
    atBottom = area.scrollTop + area.clientHeight >= area.scrollHeight - 6;
    progress = 0;
  }, { passive: true });

  area.addEventListener("touchmove", function (e) {
    if (!atBottom || !currentContact) { return; }
    const dy = startY - e.touches[0].clientY; // positive when swiping up
    if (dy < 14) { hideRing(); return; }
    progress = Math.min(1, dy / NEEDED);
    fg.style.strokeDashoffset = LENGTH * (1 - progress);
    ring.classList.toggle("full", progress >= 1);
    label.textContent = progress >= 1 ? "Release" : (vanishOn[currentContact] ? "Swipe up to leave vanish mode" : "Swipe up for vanish mode");
    ring.classList.remove("hidden");
  }, { passive: true });

  function release() {
    const done = progress >= 1;
    hideRing();
    if (done && currentContact) { toggleVanish(currentContact); }
  }
  area.addEventListener("touchend", release, { passive: true });
  area.addEventListener("touchcancel", hideRing, { passive: true });
})();


// ----- photos, GIFs and links of a chat (shown in its info sheet) -----

function fillMedia(chat) {
  const section = document.getElementById("media-section");
  const grid = document.getElementById("media-grid");
  const links = document.getElementById("links-list");
  grid.innerHTML = "";
  links.innerHTML = "";
  const log = (chatLogs[chat] || []).filter(function (m) { return !m.system && !m.vanish; });
  const pics = log.filter(function (m) { return m.image; });
  pics.slice().reverse().forEach(function (m) {
    const img = document.createElement("img");
    img.src = m.image;
    img.alt = "Photo";
    img.addEventListener("click", function () {
      document.getElementById("image-viewer-img").src = m.image;
      document.getElementById("image-viewer").classList.remove("hidden");
    });
    grid.appendChild(img);
  });
  if (pics.length === 0) {
    grid.textContent = "None yet";
    grid.classList.add("empty");
  } else {
    grid.classList.remove("empty");
  }
  const seen = {};
  log.slice().reverse().forEach(function (m) {
    const f = !m.image && URL_RE.exec(m.text);
    if (!f) { return; }
    const url = f[0].replace(/[.,;:!?)]+$/, "");
    if (seen[url]) { return; }
    seen[url] = true;
    const li = document.createElement("li");
    li.className = "link-row";
    const a = document.createElement("a");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = url.replace(/^https?:\/\/(www\.)?/, "");
    li.appendChild(a);
    links.appendChild(li);
  });
  if (Object.keys(seen).length === 0) {
    const li = document.createElement("li");
    li.className = "link-row none";
    li.textContent = "None yet";
    links.appendChild(li);
  }
  section.classList.remove("hidden");
}
