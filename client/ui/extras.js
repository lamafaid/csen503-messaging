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

function snippetOf(text) {
  return text.replace(/~/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
}

// Splits a normal message's text into the real text and its reply info (if any).
function splitReply(text) {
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
function applyHidden(key, sender, text) {
  let m = REACT_RE.exec(text);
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
  who.textContent = original ? (original.mine ? "You" : displayName(original.sender)) : "Message";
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
    sender: message.mine ? "yourself" : displayName(message.sender),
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
    ["From", message.mine ? "You" : displayName(message.sender)],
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
  document.getElementById("action-edit").classList.toggle(
    "hidden", !(message.mine && message.status !== "sending" && message.status !== "failed")
  );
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
    (isGroup ? displayName(sender) + ": " : "") + snippetOf(text);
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
      if (m.text.toLowerCase().includes(q)) {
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
