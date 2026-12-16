// ---------- extras: reply, reactions, edit, message info, banner, online dot ----------
// Reply / reaction / edit travel as normal messages whose text starts with a marker:
//   ~~re~~<id>~~<snippet>~~<text>   a reply to message <id>
//   ~~rx~~<id>~~<emoji>             a reaction to message <id> (empty emoji = removed)
//   ~~ed~~<id>~~<new text>          the sender edited message <id>
// Reactions and edits are hidden (never a bubble). Everything is encrypted like any other message.

const REPLY_RE = /^~~re~~([^~]*)~~([^~]*)~~([\s\S]*)$/;
const REACT_RE = /^~~rx~~([^~]*)~~([\s\S]*)$/;
const EDIT_RE = /^~~ed~~([^~]*)~~([\s\S]*)$/;
const DEL_RE = /^~~del~~([\s\S]+)$/;
const GADD_RE = /^~~gadd~~([\s\S]*)$/;       // somebody added people to the group
const GLEAVE_RE = /^~~gleave~~$/;               // somebody left the group
const GTITLE_RE = /^~~gtitle~~([\s\S]*)$/;     // the group got a new name (shown to everyone)
const GDESC_RE = /^~~gdesc~~([\s\S]*)$/;       // the group got a new description
const SEEN_RE = /^~~seen~~([\s\S]+)$/;         // "I have read your messages up to this one"
const PINMSG_RE = /^~~pinmsg~~([\s\S]*)$/;     // pinned message of the chat (empty = unpinned)
const EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

let composeMode = null; // { kind: "reply" | "edit", id, sender, snippet }
let actionMessage = null; // message the action sheet is open for
const lastActive = {}; // username -> time of the last message I received from them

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
function addSystemLine(key, text, onTap) {
  if (!chatLogs[key]) {
    chatLogs[key] = [];
  }
  chatLogs[key].push({ id: "sys-" + Date.now() + "-" + Math.floor(Math.random() * 1000), system: true, vanish: true, text: text, onTap: onTap || null, mine: false, time: Date.now() });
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
const FWD_PREFIX = "~~fw~~"; // a forwarded message
const POLL_PREFIX = "~~poll~~"; // ~~poll~~ + {"q": question, "o": [options]}
const PV_RE = /^~~pv~~([^~]*)~~(\d+|x)$/; // a vote: poll id + option number (x = vote removed)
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
  if (text.startsWith(FWD_PREFIX)) {
    const inner = splitReplyCore(text.slice(FWD_PREFIX.length));
    inner.forwarded = true;
    inner.reply = null;
    return inner;
  }
  if (text.startsWith(POLL_PREFIX)) {
    try {
      const p = JSON.parse(text.slice(POLL_PREFIX.length));
      if (p && typeof p.q === "string" && Array.isArray(p.o) && p.o.length >= 2 && p.o.length <= 6) {
        const options = p.o.map(function (x) { return String(x).slice(0, 100); });
        return { text: "\uD83D\uDCCA " + p.q.slice(0, 200), reply: null, poll: { q: p.q.slice(0, 200), o: options } };
      }
    } catch (err) { /* not a poll: show as plain text */ }
  }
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

// ----- delete for everyone -----
// A hidden message ~~del~~<id>. Both sides then show "This message was deleted" instead of the message.
const deletedAll = {}; // message id -> who deleted it (the delete can arrive before the message itself)
const DELETED_TEXT = "This message was deleted";

function flagIfDeleted(m) {
  if (m && deletedAll[m.id] && deletedAll[m.id] === m.sender && !m.deleted) {
    m.deleted = true;
    m.text = DELETED_TEXT;
    delete m.image;
    delete m.poll;
    delete m.votes;
    delete m.reply;
    delete m.reactions;
    delete m.forwarded;
    delete m.edited;
    if (starred[m.id]) {
      delete starred[m.id];
      saveProfile();
    }
  }
}

function canDeleteForAll(m) {
  return !!(m && m.mine && !m.deleted && m.status !== "sending" && m.status !== "failed" && !m.system);
}

// Handles a hidden reaction / edit message. Returns true if the text was one of them.
function groupOf(key) {
  return contacts.find(function (c) { return c.isGroup && c.name === key; }) || null;
}

function who(sender, key) {
  return sender === myName ? "You" : displayName(sender, key);
}

const chatPins = {};     // chat -> { id, by }: the pinned message
const seenSent = {};     // chat -> id of the last message I told them I had read

function applyHidden(key, sender, text, fromHistory, ts) {
  if (handleFunMessage(key, sender, text, fromHistory, ts)) { return true; } // whiteboard, events, notes (fun.js)
  if (text.startsWith(STORY_PREFIX) || text.startsWith(STORY_DEL)) {
    handleStoryMessage(key, sender, text, fromHistory, ts); // stories (fun.js)
    return true;
  }
  if (text.startsWith(GAME_PREFIX)) {
    handleGameMessage(key, sender, text, fromHistory, ts); // games (fun.js)
    return true;
  }
  let m = GADD_RE.exec(text);
  if (m) {
    const names = m[1].split(",").filter(Boolean);
    const group = groupOf(key);
    if (group) {
      group.members = group.members || [];
      names.forEach(function (n) {
        if (n !== myName && !group.members.includes(n)) { group.members.push(n); }
      });
    }
    if (names.includes(myName) && leftGroups[key]) {
      delete leftGroups[key]; // I was added back
      saveProfile();
      markFresh(key);
    }
    if (!fromHistory) {
      addSystemLine(key, who(sender, key) + " added " + names.map(function (n) { return n === myName ? "you" : displayName(n, key); }).join(", "));
    }
    if (key === currentContact && !chatScreen.classList.contains("hidden")) { updateSubtitle(); }
    renderChatList();
    return true;
  }
  m = GLEAVE_RE.exec(text);
  if (m) {
    if (sender === myName) {
      leftGroups[key] = true; // I left (maybe from another device)
      saveProfile();
    } else {
      const group = groupOf(key);
      if (group && group.members) {
        group.members = group.members.filter(function (n) { return n !== sender; });
      }
      if (!fromHistory) { addSystemLine(key, displayName(sender, key) + " left"); }
      if (key === currentContact && !chatScreen.classList.contains("hidden")) { updateSubtitle(); }
    }
    renderChatList();
    return true;
  }
  m = GTITLE_RE.exec(text);
  if (m) {
    const when = ts || Date.now();
    const meta = groupMeta[key] || (groupMeta[key] = {});
    if (!meta.tT || when >= meta.tT) {
      const title = m[1].trim();
      if (title) { meta.title = title; } else { delete meta.title; }
      meta.tT = when;
      saveProfile();
      if (!fromHistory) {
        addSystemLine(key, who(sender, key) + (title ? " renamed the group to \u201C" + title + "\u201D" : " removed the group name"));
      }
      if (key === currentContact) { chatTitle.textContent = displayName(key); }
      renderChatList();
    }
    return true;
  }
  m = GDESC_RE.exec(text);
  if (m) {
    const when = ts || Date.now();
    const meta = groupMeta[key] || (groupMeta[key] = {});
    if (!meta.dT || when >= meta.dT) {
      const desc = m[1].trim();
      if (desc) { meta.desc = desc; } else { delete meta.desc; }
      meta.dT = when;
      saveProfile();
      if (!fromHistory) { addSystemLine(key, who(sender, key) + " changed the group description"); }
      if (infoTarget === key && !document.getElementById("group-info").classList.contains("hidden")) { openInfo(key); }
    }
    return true;
  }
  m = SEEN_RE.exec(text);
  if (m) {
    if (sender !== myName) {
      const log = chatLogs[key] || [];
      const at = log.findIndex(function (x) { return x.id === m[1]; });
      for (let i = 0; i <= at; i++) {
        if (log[i].mine) { log[i].seen = true; }
      }
      if (at >= 0) { scheduleRenderIfOpen(key); }
    }
    return true;
  }
  m = PINMSG_RE.exec(text);
  if (m) {
    chatPins[key] = m[1] ? { id: m[1], by: sender } : null;
    if (!fromHistory) {
      addSystemLine(key, who(sender, key) + (m[1] ? " pinned a message" : " unpinned the message"));
    }
    if (key === currentContact) { updatePinBar(); }
    return true;
  }
  m = VM_RE.exec(text);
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
  m = PV_RE.exec(text);
  if (m) {
    const poll = findInChat(key, m[1]);
    if (poll && poll.poll) {
      poll.votes = poll.votes || {};
      if (m[2] === "x") {
        delete poll.votes[sender];
      } else if (Number(m[2]) < poll.poll.o.length) {
        poll.votes[sender] = Number(m[2]);
      }
      scheduleRenderIfOpen(key);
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
  m = DEL_RE.exec(text);
  if (m) {
    // "delete for everyone": only the sender of a message may do it
    deletedAll[m[1]] = sender;
    const gone = findInChat(key, m[1]);
    if (gone) {
      flagIfDeleted(gone);
      scheduleRenderIfOpen(key);
      renderChatList();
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
  if (message.deleted) { return; }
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
  who.textContent = original ? (original.mine ? "You" : displayName(original.sender, currentContact)) : (message.reply.id.indexOf("story:") === 0 ? "Story" : "Message");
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
  if (message.deleted) { return; }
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
    "hidden", !(message.mine && !message.image && !message.poll && message.status !== "sending" && message.status !== "failed")
  );
  document.getElementById("action-forward").classList.toggle("hidden", !!(message.vanish || message.poll));
  document.getElementById("action-copy").classList.toggle("hidden", !!(message.image || message.poll));
  document.getElementById("action-translate").classList.toggle("hidden", !!(message.image || message.poll || message.deleted));
  document.querySelector("#action-star span").textContent = starred[message.id] ? "Unstar" : "Star";
  document.getElementById("action-star").classList.toggle("hidden", !!message.vanish);
  const gone = !!message.deleted; // a deleted message only offers "Delete for me"
  if (gone) {
    ["action-forward", "action-star", "action-copy", "action-edit", "action-translate"].forEach(function (id) {
      document.getElementById(id).classList.add("hidden");
    });
  }
  const pinBtn = document.getElementById("action-pin");
  pinBtn.classList.toggle("hidden", !canPinMessage(message));
  pinBtn.querySelector("span").textContent = chatPins[currentContact] && chatPins[currentContact].id === message.id ? "Unpin" : "Pin";
  document.getElementById("action-reply").classList.toggle("hidden", gone);
  document.getElementById("action-info-button").classList.toggle("hidden", gone);
  document.getElementById("action-delete-all").classList.toggle("hidden", !canDeleteForAll(message));
  document.getElementById("action-info").classList.add("hidden");
  document.getElementById("action-buttons").classList.remove("hidden");
  row.classList.toggle("hidden", gone);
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
  if (dnd) { return; } // do not disturb: no pop-ups
  const banner = document.getElementById("banner");
  const isGroup = contacts.some(function (c) { return c.isGroup && c.name === chatKey; });
  document.getElementById("banner-title").textContent = displayName(chatKey);
  document.getElementById("banner-text").textContent =
    (isGroup ? displayName(sender, chatKey) + ": " : "") + snippetOf(text);
  setAvatar(document.getElementById("banner-avatar"), chatKey);
  banner.onclick = function () {
    if (banner.dataset.swiped === "1") { return; } // that was a swipe, not a tap
    banner.classList.add("hidden");
    openChat(chatKey);
  };
  banner.style.animation = "";
  banner.style.transform = "";
  banner.style.opacity = "";
  banner.style.transition = "";
  banner.classList.remove("hidden");
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(function () { banner.classList.add("hidden"); }, 4500);
}

// Swipe a banner up (or flick it away) to get it out of the way.
(function () {
  const banner = document.getElementById("banner");
  let y0 = 0, dy = 0, active = false;
  banner.addEventListener("touchstart", function (e) {
    y0 = e.touches[0].clientY;
    dy = 0;
    active = true;
    banner.dataset.swiped = "0";
    clearTimeout(bannerTimer);
    banner.style.animation = "none";
    banner.style.transition = "none";
  }, { passive: true });
  banner.addEventListener("touchmove", function (e) {
    if (!active) { return; }
    dy = Math.min(0, e.touches[0].clientY - y0);
    if (dy < -6) { banner.dataset.swiped = "1"; }
    banner.style.transform = "translateX(-50%) translateY(" + dy + "px)";
    banner.style.opacity = String(Math.max(0.2, 1 + dy / 110));
  }, { passive: true });
  function end() {
    if (!active) { return; }
    active = false;
    banner.style.transition = "transform 0.22s var(--ease), opacity 0.22s";
    if (dy < -34) {
      banner.style.transform = "translateX(-50%) translateY(-140px)";
      banner.style.opacity = "0";
      setTimeout(function () { banner.classList.add("hidden"); }, 220);
    } else {
      banner.style.transform = "translateX(-50%)";
      banner.style.opacity = "1";
      bannerTimer = setTimeout(function () { banner.classList.add("hidden"); }, 3000);
    }
    setTimeout(function () { banner.dataset.swiped = "0"; }, 350);
  }
  banner.addEventListener("touchend", end, { passive: true });
  banner.addEventListener("touchcancel", end, { passive: true });
})();

// ----- online dot -----
// Best case the server tells us who is connected (GET /api/online). If it cannot,
// we guess: somebody who sent me something in the last 2 minutes counts as online.

let onlineSet = null;  // names the server says are connected, or null when the server cannot tell
const lastSeen = {};   // name -> when I last saw them online
const GUESS_MS = 2 * 60 * 1000;

function isActive(name) {
  if (onlineSet) {
    return onlineSet.has(name);
  }
  return lastActive[name] !== undefined && Date.now() - lastActive[name] < GUESS_MS;
}

// Text under the name of a direct chat.
function presenceText(name) {
  if (isActive(name)) {
    return "Online";
  }
  if (lastSeen[name]) {
    return "Last seen " + clockTime(lastSeen[name]);
  }
  return "";
}

function presenceChanged() {
  renderChatList();
  if (currentContact && !chatScreen.classList.contains("hidden")) {
    updateSubtitle();
  }
}

async function loadOnline() {
  if (!authToken) {
    return;
  }
  try {
    const res = await fetch(apiBase() + "/api/online?token=" + encodeURIComponent(authToken));
    if (!res.ok) {
      onlineSet = null; // this server has no such list: fall back to guessing
      return;
    }
    const data = await res.json();
    const next = new Set(data.online || []);
    let changed = !onlineSet || next.size !== onlineSet.size;
    if (onlineSet) {
      onlineSet.forEach(function (n) {
        if (!next.has(n)) { lastSeen[n] = Date.now(); changed = true; }
      });
      next.forEach(function (n) {
        if (!onlineSet.has(n)) { changed = true; }
      });
    }
    onlineSet = next;
    if (changed) {
      presenceChanged();
    }
  } catch (err) {
    // offline right now: keep the last list
  }
}

function resetPresence() {
  onlineSet = null;
  Object.keys(lastSeen).forEach(function (k) { delete lastSeen[k]; });
}

setInterval(loadOnline, 5000);
setInterval(function () {
  if (authToken) {
    presenceChanged(); // the guess expires after 2 minutes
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


// ----- emoji picker (reactions and the message box) -----

let emojiTarget = null; // the message being reacted to, or null = insert into the message box
let emojiTab = "recent";

// The picker covers the message box, so it shows the typed text itself (with delete and send).
function updateEmojiPreview() {
  const box = document.getElementById("emoji-preview");
  box.classList.toggle("hidden", !!emojiTarget);
  if (emojiTarget) { return; }
  const text = document.getElementById("message-input").value;
  const el = document.getElementById("emoji-preview-text");
  el.textContent = text || "Your message appears here";
  el.classList.toggle("empty", !text);
  el.scrollTop = el.scrollHeight;
}

function afterComposeChange() {
  const input = document.getElementById("message-input");
  drafts[currentContact] = input.value;
  autosizeInput();
  document.getElementById("send-button").classList.toggle("ready", input.value.trim() !== "");
  updateEmojiPreview();
}

function pickEmoji(em) {
  rememberEmoji(em);
  if (emojiTarget) {
    document.getElementById("emoji-panel").classList.add("hidden");
    toggleReaction(emojiTarget, em);
  } else {
    const input = document.getElementById("message-input");
    const pos = input.selectionStart === undefined ? input.value.length : input.selectionStart;
    input.value = input.value.slice(0, pos) + em + input.value.slice(input.selectionEnd);
    input.setSelectionRange(pos + em.length, pos + em.length);
    afterComposeChange();
    drawEmojiGrid(); // the "recent" tab gets this emoji
  }
}

document.getElementById("emoji-backspace").addEventListener("click", function () {
  const input = document.getElementById("message-input");
  input.value = Array.from(input.value).slice(0, -1).join("");
  afterComposeChange();
});

document.getElementById("emoji-send").addEventListener("click", function () {
  document.getElementById("emoji-panel").classList.add("hidden");
  document.getElementById("send-button").click();
});

function drawEmojiTabs() {
  const tabs = document.getElementById("emoji-tabs");
  tabs.innerHTML = "";
  const all = [{ id: "recent", icon: "🕒", name: "Recent" }].concat(EMOJI_CATEGORIES);
  all.forEach(function (c) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = c.icon;
    b.title = c.name;
    b.className = emojiTab === c.id ? "active" : "";
    b.addEventListener("click", function () {
      emojiTab = c.id;
      document.getElementById("emoji-search").value = "";
      drawEmojiTabs();
      drawEmojiGrid();
    });
    tabs.appendChild(b);
  });
}

function drawEmojiGrid() {
  const grid = document.getElementById("emoji-grid");
  const q = document.getElementById("emoji-search").value.trim().toLowerCase();
  grid.innerHTML = "";
  let list = [];
  let title = "";
  if (q !== "") {
    title = "Results";
    EMOJI_CATEGORIES.forEach(function (c) {
      c.emojis.forEach(function (x) { if (x.k.includes(q)) { list.push(x.e); } });
    });
  } else if (emojiTab === "recent") {
    title = "Recently used";
    list = recentEmojis();
    if (list.length === 0) { list = ["👍", "❤️", "😂", "😮", "😢", "🙏", "🔥", "🎉"]; title = "Popular"; }
  } else {
    const c = EMOJI_CATEGORIES.find(function (x) { return x.id === emojiTab; });
    title = c.name;
    list = c.emojis.map(function (x) { return x.e; });
  }
  const head = document.createElement("div");
  head.className = "emoji-heading";
  head.textContent = title;
  grid.appendChild(head);
  if (list.length === 0) {
    const none = document.createElement("div");
    none.className = "emoji-none";
    none.textContent = "No emoji found";
    grid.appendChild(none);
  }
  list.forEach(function (em, i) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = em;
    b.style.setProperty("--i", Math.min(i, 24));
    b.addEventListener("click", function () { pickEmoji(em); });
    grid.appendChild(b);
  });
  grid.scrollTop = 0;
}

function openEmojiPanel(message) {
  emojiTarget = message || null;
  document.getElementById("emoji-search").value = "";
  emojiTab = recentEmojis().length ? "recent" : "smileys";
  drawEmojiTabs();
  drawEmojiGrid();
  updateEmojiPreview();
  document.getElementById("emoji-panel").classList.remove("hidden");
  if (FINE_POINTER) { document.getElementById("emoji-search").focus(); }
}

document.getElementById("emoji-search").addEventListener("input", drawEmojiGrid);
document.getElementById("emoji-close").addEventListener("click", function () {
  document.getElementById("emoji-panel").classList.add("hidden");
});
document.getElementById("emoji-panel").addEventListener("click", function (event) {
  if (event.target.id === "emoji-panel") {
    document.getElementById("emoji-panel").classList.add("hidden");
  }
});
document.getElementById("emoji-compose-button").addEventListener("click", function () {
  openEmojiPanel(null);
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
  if (on) {
    refreshGhosts();
  }
  setTile("vanish-button", "Disappearing messages", vanishOn[infoTarget]);
  document.getElementById("header-vanish").classList.toggle("on", on);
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

// Turning vanish mode on or off by swiping up must be DELIBERATE, not an accident of scrolling:
//  - the swipe has to start while the chat is already at the very bottom (and the keyboard is closed)
//  - it needs a long, slow pull (not a flick), mostly straight up
//  - when the circle is full you must keep holding for a moment, then release
(function () {
  const area = document.getElementById("messages");
  const ring = document.getElementById("swipe-ring");
  const fg = document.getElementById("ring-fg");
  const label = document.getElementById("swipe-ring-label");
  const LENGTH = 2 * Math.PI * 18;
  const NEEDED = 170;     // pixels of pull to fill the circle
  const SHOW_AFTER = 40;  // the circle only appears after this much pull
  const HOLD_MS = 350;    // how long to keep holding once it is full
  const MAX_DRIFT = 45;   // sideways movement that cancels it
  fg.style.strokeDasharray = LENGTH;
  let startY = 0, startX = 0, startT = 0, startScroll = 0, atBottom = false, progress = 0, armed = false, cancelled = false, holdTimer = null;

  function reset() {
    ring.classList.add("hidden");
    ring.classList.remove("full");
    progress = 0;
    armed = false;
    clearTimeout(holdTimer);
    holdTimer = null;
  }

  area.addEventListener("touchstart", function (e) {
    reset();
    startY = e.touches[0].clientY;
    startX = e.touches[0].clientX;
    startT = Date.now();
    startScroll = area.scrollTop;
    cancelled = document.body.classList.contains("typing") || e.touches.length > 1;
    atBottom = area.scrollTop + area.clientHeight >= area.scrollHeight - 2;
  }, { passive: true });

  area.addEventListener("touchmove", function (e) {
    if (cancelled || !atBottom || !currentContact) { return; }
    if (startY - e.touches[0].clientY > SHOW_AFTER && e.cancelable) { e.preventDefault(); } // stop the phone's own bounce from cancelling the swipe
    const dy = startY - e.touches[0].clientY; // positive when swiping up
    const drift = Math.abs(e.touches[0].clientX - startX);
    if (drift > MAX_DRIFT || area.scrollTop < startScroll - 2) { cancelled = true; reset(); return; }
    if (dy < SHOW_AFTER) { reset(); return; }
    progress = Math.min(1, (dy - SHOW_AFTER) / (NEEDED - SHOW_AFTER));
    fg.style.strokeDashoffset = LENGTH * (1 - progress);
    if (progress >= 1 && !holdTimer && !armed) {
      label.textContent = "Keep holding…";
      holdTimer = setTimeout(function () {
        armed = true;
        ring.classList.add("full");
        label.textContent = "Let go now";
      }, HOLD_MS);
    } else if (progress < 1) {
      clearTimeout(holdTimer);
      holdTimer = null;
      armed = false;
      ring.classList.remove("full");
      label.textContent = vanishOn[currentContact] ? "Keep pulling to leave vanish mode" : "Keep pulling for vanish mode";
    }
    ring.classList.remove("hidden");
  }, { passive: false });

  function release() {
    const done = (armed || progress >= 1) && !cancelled && Date.now() - startT > 600;
    reset();
    if (done && currentContact) { toggleVanish(currentContact); }
  }
  area.addEventListener("touchend", release, { passive: true });
  area.addEventListener("touchcancel", reset, { passive: true });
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


// ----- small pop-up message -----

let toastTimer = null;
// kind is "ok" (green tick) or "warn" (amber !). If it is not given, it is guessed from the words.
function toast(text, kind) {
  const t = document.getElementById("toast");
  kind = kind || (/can't|cannot|couldn't|failed|error|please|write |give |choose |pick |draw something|nothing|already|at least/i.test(text) ? "warn" : "ok");
  t.className = kind;
  t.innerHTML = "";
  const icon = document.createElement("span");
  icon.className = "toast-icon";
  icon.textContent = kind === "warn" ? "!" : "\u2713";
  const words = document.createElement("span");
  words.textContent = text;
  const bar = document.createElement("i");
  bar.className = "toast-bar";
  const life = kind === "warn" ? 3800 : 2400;
  bar.style.setProperty("--life", life + "ms");
  t.appendChild(icon);
  t.appendChild(words);
  t.appendChild(bar);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { t.classList.add("hidden"); }, life);
  t.onmouseenter = function () { clearTimeout(toastTimer); };   // hovering keeps it
  t.onmouseleave = function () { toastTimer = setTimeout(function () { t.classList.add("hidden"); }, 1500); };
}

// ----- delete for me -----

document.getElementById("action-delete").addEventListener("click", function () {
  const m = actionMessage;
  closeActionSheet();
  deletedIds[m.id] = true;
  delete starred[m.id];
  saveProfile();
  Object.keys(chatLogs).forEach(function (k) {
    chatLogs[k] = chatLogs[k].filter(function (x) { return x.id !== m.id; });
  });
  renderMessages();
  renderChatList();
  toast("Deleted for you");
});

document.getElementById("action-delete-all").addEventListener("click", function () {
  const m = actionMessage;
  closeActionSheet();
  if (!canDeleteForAll(m)) { return; }
  deletedAll[m.id] = myName;
  flagIfDeleted(m);
  sendHidden(currentContact, "~~del~~" + m.id);
  renderMessages();
  renderChatList();
  toast("Deleted for everyone");
});

// ----- forward -----

let forwardSource = null;

function forwardTo(chat) {
  const m = forwardSource;
  if (!m) { return; }
  let inner = m.text;
  if (m.image) {
    inner = (GIF_URL_OK.test(m.image) ? GIF_PREFIX : IMG_PREFIX) + m.image;
  }
  if (!chatLogs[chat]) { chatLogs[chat] = []; }
  const id = myName + "-" + Date.now();
  chatLogs[chat].push({
    id: id, text: m.text, image: m.image, forwarded: true, vanish: !!vanishOn[chat],
    status: "sending", mine: true, sender: myName, time: Date.now(),
  });
  const plain = wrapOut(FWD_PREFIX + inner, chat);
  sendToServer({
    type: "msg", id: id, sender: myName, receiver: chat, timestamp: Date.now(),
    body: cryptoKey ? cryptoModule.encrypt(cryptoKey, plain) : plain,
  });
  document.getElementById("forward-sheet").classList.add("hidden");
  renderChatList();
  toast("Forwarded to " + displayName(chat));
}

document.getElementById("action-forward").addEventListener("click", function () {
  forwardSource = actionMessage;
  closeActionSheet();
  const list = document.getElementById("forward-list");
  list.innerHTML = "";
  contacts.forEach(function (c) {
    const li = document.createElement("li");
    li.className = "hit";
    const av = document.createElement("div");
    av.className = "avatar";
    setAvatar(av, c.name);
    const info = document.createElement("div");
    info.className = "info";
    const nm = document.createElement("div");
    nm.className = "name";
    nm.textContent = displayName(c.name) + (c.isGroup ? " (group)" : "");
    info.appendChild(nm);
    li.appendChild(av);
    li.appendChild(info);
    li.addEventListener("click", function () { forwardTo(c.name); });
    list.appendChild(li);
  });
  document.getElementById("forward-sheet").classList.remove("hidden");
});
document.getElementById("forward-close").addEventListener("click", function () {
  document.getElementById("forward-sheet").classList.add("hidden");
});
document.getElementById("forward-sheet").addEventListener("click", function (event) {
  if (event.target.id === "forward-sheet") { event.target.classList.add("hidden"); }
});

// ----- mentions (@name in a group) -----

const mentioned = {}; // chat -> true when someone mentioned me there and I have not opened it yet

function groupMembers() {
  const c = contacts.find(function (x) { return x.name === currentContact; });
  return c && c.isGroup ? (c.members || []) : [];
}

function hideMentionList() {
  document.getElementById("mention-list").classList.add("hidden");
}

document.getElementById("message-input").addEventListener("input", function () {
  const input = this;
  const members = groupMembers();
  const people = members.length > 0 ? ["everyone"].concat(members) : members; // groups can also @everyone
  const box = document.getElementById("mention-list");
  const before = input.value.slice(0, input.selectionStart);
  const m = /(^|\s)@([^\s@]*)$/.exec(before);
  if (!m || members.length === 0) {
    hideMentionList();
    return;
  }
  const typed = m[2].toLowerCase();
  const matches = people.filter(function (n) {
    return n.toLowerCase().startsWith(typed) || displayName(n, currentContact).toLowerCase().startsWith(typed);
  }).slice(0, 5);
  if (matches.length === 0) {
    hideMentionList();
    return;
  }
  box.innerHTML = "";
  matches.forEach(function (n) {
    const b = document.createElement("button");
    b.type = "button";
    const av = document.createElement("span");
    av.className = "avatar";
    setAvatar(av, n);
    b.appendChild(av);
    const label = document.createElement("span");
    label.textContent = n === "everyone" ? "everyone (notify the whole group)" : displayName(n, currentContact) === n ? n : displayName(n, currentContact) + "  @" + n;
    b.appendChild(label);
    b.addEventListener("mousedown", function (event) { event.preventDefault(); }); // keep the keyboard open
    b.addEventListener("click", function () {
      const start = input.selectionStart - m[2].length - 1;
      input.value = input.value.slice(0, start) + "@" + n + " " + input.value.slice(input.selectionStart);
      const pos = start + n.length + 2;
      input.setSelectionRange(pos, pos);
      input.focus();
      hideMentionList();
      autosizeInput();
    });
    box.appendChild(b);
  });
  box.classList.remove("hidden");
});

// Writes message text into a bubble, highlighting @mentions of people in this chat.
function renderBodyText(div, message) {
  const text = message.text;
  if (!text.includes("@")) {
    div.textContent = text;
    return;
  }
  const known = {};
  contacts.forEach(function (c) { known[c.name] = true; });
  known[myName] = true;
  if (isGroupChat(message)) { known.everyone = true; }
  let last = 0;
  const re = /@([^\s@]+)/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const name = m[1].replace(/[.,;:!?)]+$/, "");
    if (!known[name]) { continue; }
    div.append(text.slice(last, m.index));
    const span = document.createElement("span");
    span.className = "mention" + (name === myName || name === "everyone" ? " me" : "");
    span.textContent = "@" + name;
    div.appendChild(span);
    last = m.index + 1 + name.length;
  }
  div.append(text.slice(last));
}

// ----- polls -----

function castVote(poll, option) {
  poll.votes = poll.votes || {};
  const now = poll.votes[myName] === option ? "x" : String(option);
  if (now === "x") {
    delete poll.votes[myName];
  } else {
    poll.votes[myName] = option;
  }
  sendHidden(currentContact, "~~pv~~" + poll.id + "~~" + now);
  renderMessages();
}

function buildPoll(message) {
  if (!message.poll) { return null; }
  const votes = message.votes || {};
  const counts = message.poll.o.map(function () { return 0; });
  Object.keys(votes).forEach(function (u) { if (counts[votes[u]] !== undefined) { counts[votes[u]]++; } });
  const total = counts.reduce(function (a, b) { return a + b; }, 0);
  const card = document.createElement("div");
  card.className = "poll";
  const q = document.createElement("div");
  q.className = "poll-q";
  q.textContent = message.poll.q;
  card.appendChild(q);
  message.poll.o.forEach(function (label, i) {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "poll-opt-row" + (votes[myName] === i ? " mine" : "");
    const bar = document.createElement("span");
    bar.className = "poll-bar";
    bar.style.width = (total ? Math.round(counts[i] * 100 / total) : 0) + "%";
    const txt = document.createElement("span");
    txt.className = "poll-label";
    if (votes[myName] === i) { txt.innerHTML = iconSvg("check") + "<span></span>"; txt.lastChild.textContent = label; } else { txt.textContent = label; }
    const num = document.createElement("span");
    num.className = "poll-count";
    num.textContent = counts[i];
    row.appendChild(bar);
    row.appendChild(txt);
    row.appendChild(num);
    row.addEventListener("click", function (event) {
      event.stopPropagation();
      castVote(message, i);
    });
    card.appendChild(row);
  });
  const foot = document.createElement("div");
  foot.className = "poll-foot";
  foot.textContent = total + (total === 1 ? " vote" : " votes");
  card.appendChild(foot);
  return card;
}

document.getElementById("poll-button").addEventListener("click", function () {
  document.getElementById("poll-q").value = "";
  document.querySelectorAll(".poll-opt").forEach(function (i) { i.value = ""; });
  document.getElementById("poll-sheet").classList.remove("hidden");
  document.getElementById("poll-q").focus();
});
document.getElementById("poll-close").addEventListener("click", function () {
  document.getElementById("poll-sheet").classList.add("hidden");
});
document.getElementById("poll-sheet").addEventListener("click", function (event) {
  if (event.target.id === "poll-sheet") { event.target.classList.add("hidden"); }
});
document.getElementById("poll-create").addEventListener("click", function () {
  const q = document.getElementById("poll-q").value.replace(/\|/g, "/").trim();
  const options = Array.from(document.querySelectorAll(".poll-opt")).map(function (i) { return i.value.replace(/\|/g, "/").trim(); }).filter(Boolean);
  if (q === "" || options.length < 2) {
    if (q === "") { fieldError(document.getElementById("poll-q"), "Write your question first"); } else { toast("Add at least 2 options", "warn"); }
    return;
  }
  document.getElementById("poll-sheet").classList.add("hidden");
  if (!chatLogs[currentContact]) { chatLogs[currentContact] = []; }
  const id = myName + "-" + Date.now();
  const plain = wrapOut(POLL_PREFIX + JSON.stringify({ q: q, o: options }), currentContact);
  chatLogs[currentContact].push({
    id: id, text: "📊 " + q, poll: { q: q, o: options }, votes: {}, vanish: !!vanishOn[currentContact],
    status: "sending", mine: true, sender: myName, time: Date.now(),
  });
  sendToServer({
    type: "msg", id: id, sender: myName, receiver: currentContact, timestamp: Date.now(),
    body: cryptoKey ? cryptoModule.encrypt(cryptoKey, plain) : plain,
  });
  pinBottom();
  renderMessages();
  renderChatList();
});

// ----- wallpaper choices: my default one (profile) and one for a single chat (chat info) -----

// target = null: my default wallpaper.  target = a chat name: only that chat.
// A wallpaper is one base (Colors / photo) plus one optional pattern on top: pick one of each.
function drawWallpaperChoices(box, target, after) {
  box.innerHTML = "";
  const hasOwn = !target || !!chatWalls[target];
  const current = normWall(target ? (chatWalls[target] || wallpaper) : wallpaper);
  function setBase(kind, value) {
    if (target) { setChatWallpaper(target, kind, value); } else { setWallpaper(kind, value); }
    drawWallpaperChoices(box, target, after);
    if (after) { after(); }
  }
  function setPattern(id) {
    const next = current.pattern === id ? "" : id; // tapping the chosen pattern again turns it off
    if (target) { setChatWallpaper(target, "pattern", next); } else { setWallpaper("pattern", next); }
    drawWallpaperChoices(box, target, after);
    if (after) { after(); }
  }
  function tile(parent, cls, label, w, selected, onClick) {
    const t = document.createElement("button");
    t.type = "button";
    t.className = "wall-tile " + cls;
    t.setAttribute("aria-label", label || w.value || "Color");
    paintWallpaper(t, w);
    if (selected) { t.classList.add("selected"); }
    if (label) {
      const s = document.createElement("span");
      s.textContent = label;
      t.appendChild(s);
    }
    t.addEventListener("click", onClick);
    parent.appendChild(t);
    return t;
  }
  function heading(text) {
    const h = document.createElement("div");
    h.className = "wall-head";
    h.textContent = text;
    box.appendChild(h);
  }
  function same(kind, value) { return hasOwn && current.kind === kind && current.value === value; }

  const tab = box.dataset.tab === "patterns" ? "patterns" : "colors";
  const tabs = document.createElement("div");
  tabs.className = "seg";
  [["colors", "Colors"], ["patterns", "Patterns"]].forEach(function (p) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = p[1];
    b.className = tab === p[0] ? "active" : "";
    b.addEventListener("click", function () {
      box.dataset.tab = p[0];
      drawWallpaperChoices(box, target, after);
    });
    tabs.appendChild(b);
  });
  box.appendChild(tabs);
  const top = document.createElement("div");
  top.className = "wall-top";
  const reset = tile(top, "wall-big wall-default", target ? "Same as default" : "Default", { kind: "default" },
    target ? !chatWalls[target] : (current.kind === "default" && !current.pattern),
    function () {
      if (target) { setChatWallpaper(target, "default", ""); } else { setWallpaper("default", "", ""); }
      drawWallpaperChoices(box, target, after);
    if (after) { after(); }
    });
  const own = current.kind === "photo" && hasOwn ? { kind: "photo", value: current.value } : null;
  const photoTile = tile(top, "wall-big wall-photo", "My photo", own || { kind: "photo", value: "" }, !!own, function () {
    pickWallpaperPhoto(function (url) { setBase("photo", url); });
  });
  if (!own) { photoTile.classList.add("empty-photo"); }
  const colorsPane = document.createElement("div");
  colorsPane.className = "wall-pane" + (tab === "colors" ? "" : " hidden");
  colorsPane.appendChild(top);

  const colors = document.createElement("div");
  colors.className = "wall-grid wall-colors";
  WALL_COLORS.forEach(function (c) {
    tile(colors, "wall-dot", "", { kind: "color", value: c }, same("color", c), function () { setBase("color", c); });
  });
  WALL_GRADIENTS.filter(function (g) { return !g.hidden; }).forEach(function (g) {
    tile(colors, "wall-dot", "", { kind: "gradient", value: g.id }, same("gradient", g.id), function () { setBase("gradient", g.id); });
  });
  colorsPane.appendChild(colors);
  box.appendChild(colorsPane);

  const patsPane = document.createElement("div");
  patsPane.className = "wall-pane" + (tab === "patterns" ? "" : " hidden");
  const hint = document.createElement("div");
  hint.className = "wall-hint";
  hint.textContent = "Patterns sit on top of the color you picked.";
  patsPane.appendChild(hint);
  const pats = document.createElement("div");
  pats.className = "wall-grid wall-pats";
  const none = tile(pats, "wall-pat wall-none", "None", { kind: "default" }, !current.pattern, function () { setPattern(""); });
  none.style.backgroundImage = "none";
  WALL_PATTERNS.forEach(function (pt) {
    // the preview shows the pattern on the base that is chosen right now
    tile(pats, "wall-pat", pt.label, { kind: hasOwn && current.kind !== "photo" ? current.kind : "default", value: hasOwn && current.kind !== "photo" ? current.value : "", pattern: pt.id },
      current.pattern === pt.id, function () { setPattern(pt.id); });
  });
  patsPane.appendChild(pats);
  box.appendChild(patsPane);
}

function drawWallpaperOptions() {
  drawWallpaperChoices(document.getElementById("wall-options"), null);
}

// ----- chat theme: bubble colors + wallpaper + pattern of ONE chat -----
const SENT_COLORS = ["#7a1f36", "#e11d48", "#f97316", "#f59e0b", "#16a34a", "#0d9488", "#0ea5e9", "#2563eb", "#7c3aed", "#c026d3", "#334155"];
let themeChat = "";

function paintThemePreview() {
  const pv = document.getElementById("theme-preview");
  paintWallpaper(pv, chatWalls[themeChat] || wallpaper);
  styleChatElement(pv, chatStyle[themeChat]);
}

function drawThemeSwatches(box, part, colors) {
  box.innerHTML = "";
  const current = (chatStyle[themeChat] || {})[part] || "";
  function swatch(cls, hex, label) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "theme-sw " + cls;
    b.setAttribute("aria-label", label);
    if (hex) { b.style.background = hex; }
    if (hex && hex === current) { b.classList.add("selected"); }
    box.appendChild(b);
    return b;
  }
  const def = swatch("theme-default", "", "Theme default");
  if (!current) { def.classList.add("selected"); }
  def.addEventListener("click", function () { setChatStyle(themeChat, part, ""); redrawTheme(); });
  colors.forEach(function (hex) {
    swatch("", hex, hex).addEventListener("click", function () { setChatStyle(themeChat, part, hex); redrawTheme(); });
  });
  // the rainbow opens sliders (a normal color box jumps to the tapped color and cannot be dragged)
  const custom = swatch("theme-custom", "", "Pick any color");
  if (current && !colors.includes(current)) { custom.style.background = current; custom.classList.add("selected"); }
  custom.addEventListener("click", function () {
    const panel = document.getElementById("theme-custom-sent");
    const open = panel.classList.contains("hidden");
    panel.innerHTML = "";
    panel.classList.toggle("hidden", !open);
    if (!open) { return; }
    panel.appendChild(buildColorSliders((chatStyle[themeChat] || {}).sent || "#7a1f36", function (hex) {
      setChatStyle(themeChat, part, hex); // live, and nothing is redrawn while you slide
      paintThemePreview();
      box.querySelectorAll(".theme-sw.selected").forEach(function (s) { s.classList.remove("selected"); });
      custom.style.background = hex;
      custom.classList.add("selected");
    }));
  });
}

function redrawTheme() {
  drawThemeSwatches(document.getElementById("theme-sent"), "sent", SENT_COLORS);
  document.getElementById("theme-custom-sent").classList.add("hidden");
  paintThemePreview();
}

function openChatTheme(chat) {
  if (!chat) { return; }
  themeChat = chat;
  document.getElementById("theme-title").textContent = "Chat theme: " + displayName(chat);
  document.getElementById("theme-custom-sent").classList.add("hidden");
  pickThemeTab("bubbles");
  document.getElementById("theme-preview").innerHTML =
    '<div class="bubble received">Hey, what\'s up?</div><div class="bubble sent">All good, thanks!</div>';
  redrawTheme();
  drawWallpaperChoices(document.getElementById("theme-wall-options"), chat, paintThemePreview);
  document.getElementById("theme-sheet").classList.remove("hidden");
}

function closeChatTheme() {
  document.getElementById("theme-sheet").classList.add("hidden");
  document.getElementById("theme-preview").innerHTML = ""; // so no sample bubbles linger in the page
}

document.getElementById("theme-close").addEventListener("click", closeChatTheme);
document.getElementById("theme-sheet").addEventListener("click", function (event) {
  if (event.target.id === "theme-sheet") { closeChatTheme(); }
});
document.getElementById("theme-reset").addEventListener("click", function () {
  delete chatStyle[themeChat];
  delete chatWalls[themeChat];
  saveProfile();
  applyWallpaper();
  redrawTheme();
  drawWallpaperChoices(document.getElementById("theme-wall-options"), themeChat, paintThemePreview);
  toast("Chat theme reset");
});
document.getElementById("chat-theme-button").addEventListener("click", function () { openChatTheme(infoTarget); });
document.getElementById("header-theme").addEventListener("click", function () { openChatTheme(currentContact); });

// ----- messages: gestures (phone) and hover toolbar / right-click (computer) -----

const FINE_POINTER = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

// Double tap / double click: a quick heart on the message.
function heartMessage(bubble, message) {
  if (message.deleted) { return; }
  if (message.reactions && message.reactions[myName] === "❤️") {
    bump(bubble);
    return;
  }
  toggleReaction(message, "❤️");
  const fresh = messages.querySelector('[data-id="' + message.id + '"]');
  if (fresh) {
    burstHeart(fresh);
  }
}

function bump(el) {
  el.classList.remove("bumped");
  void el.offsetWidth;
  el.classList.add("bumped");
}

function burstHeart(bubble) {
  const h = document.createElement("div");
  h.className = "heart-burst";
  h.innerHTML = '<svg viewBox="0 0 24 24"><use href="#i-heart"/></svg>';
  bubble.appendChild(h);
  setTimeout(function () { h.remove(); }, 800);
}

const MENU_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

function hoverIcon(name) {
  return '<svg class="i" viewBox="0 0 24 24"><use href="#i-' + name + '"/></svg>';
}

// Called for every bubble.
function attachBubbleActions(bubble, message) {
  // a double tap / double click gives the message a heart (the same on phone and laptop)
  bubble.addEventListener("dblclick", function (event) {
    event.preventDefault();
    heartMessage(bubble, message);
  });

  if (message.deleted) { // nothing to react to or reply to: only the menu (Delete for me)
    if (FINE_POINTER) {
      bubble.addEventListener("contextmenu", function (event) {
        event.preventDefault();
        openMessageMenu(message, event.clientX, event.clientY);
      });
    } else {
      attachTouchGestures(bubble, message);
    }
    return;
  }

  if (!FINE_POINTER) {
    attachTouchGestures(bubble, message);
    return;
  }

  // laptop: little toolbar next to the bubble on hover, plus a real right-click menu
  const bar = document.createElement("div");
  bar.className = "hover-bar";
  [["smile", "React", function (r) { openEmojiPanel(message); }],
   ["reply", "Reply", function () { startReply(message); }],
   ["more", "More", function (r, ev) { const rect = ev.currentTarget.getBoundingClientRect(); openMessageMenu(message, rect.left, rect.bottom + 4); }]
  ].forEach(function (def) {
    const b = document.createElement("button");
    b.type = "button";
    b.title = def[1];
    b.setAttribute("aria-label", def[1]);
    b.innerHTML = hoverIcon(def[0]);
    b.addEventListener("click", function (event) { event.stopPropagation(); def[2](null, event); });
    bar.appendChild(b);
  });
  bubble.appendChild(bar);
  bubble.addEventListener("contextmenu", function (event) {
    event.preventDefault();
    openMessageMenu(message, event.clientX, event.clientY);
  });
}

// Phone: press and hold = menu, drag right = reply (with an arrow that follows the finger).
function attachTouchGestures(bubble, message) {
  let startX = 0, startY = 0, dx = 0, mode = "", timer = null, tracking = false, lastTap = 0;
  const LIMIT = 70;

  function reset(animate) {
    clearTimeout(timer);
    bubble.style.transition = animate ? "transform 0.25s cubic-bezier(.2,.9,.3,1.3)" : "none";
    bubble.style.transform = "";
    bubble.style.setProperty("--sw", "0");
    bubble.classList.remove("swiping");
    tracking = false;
    mode = "";
  }

  bubble.addEventListener("touchstart", function (e) {
    if (e.touches.length !== 1) { return; }
    tracking = true;
    mode = "";
    dx = 0;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    clearTimeout(timer);
    timer = setTimeout(function () {
      if (tracking && mode === "") {
        mode = "menu";
        if (navigator.vibrate) { try { navigator.vibrate(12); } catch (err) {} }
        bubble.classList.add("pressed");
        setTimeout(function () { bubble.classList.remove("pressed"); }, 220);
        openActions(message);
      }
    }, 430);
  }, { passive: true });

  bubble.addEventListener("touchmove", function (e) {
    if (!tracking) { return; }
    const x = e.touches[0].clientX - startX;
    const y = e.touches[0].clientY - startY;
    if (mode === "" && (Math.abs(x) > 10 || Math.abs(y) > 10)) {
      clearTimeout(timer);
      mode = (x > 0 && Math.abs(x) > Math.abs(y) * 1.4) ? "reply" : "scroll";
    }
    if (mode === "reply") {
      dx = Math.min(x, LIMIT * 1.4);
      const shown = dx < LIMIT ? dx : LIMIT + (dx - LIMIT) * 0.3;
      bubble.style.transition = "none";
      bubble.style.transform = "translateX(" + shown + "px)";
      bubble.style.setProperty("--sw", String(Math.min(1, dx / LIMIT)));
      bubble.classList.add("swiping");
    }
  }, { passive: true });

  bubble.addEventListener("touchend", function () {
    const wasReply = mode === "reply" && dx >= LIMIT;
    const wasTap = tracking && mode === "";
    reset(true);
    if (wasReply) {
      if (navigator.vibrate) { try { navigator.vibrate(8); } catch (err) {} }
      startReply(message);
    } else if (wasTap) {
      const now = Date.now();
      if (now - lastTap < 320) { // two quick taps: heart
        lastTap = 0;
        heartMessage(bubble, message);
      } else {
        lastTap = now;
      }
    }
  }, { passive: true });
  bubble.addEventListener("touchcancel", function () { reset(true); }, { passive: true });
  bubble.addEventListener("contextmenu", function (event) { event.preventDefault(); });
}

document.addEventListener("keydown", function (event) {
  if (event.key !== "Escape") { return; }
  const order = ["ctx-menu", "image-viewer", "translate-sheet", "forward-sheet", "poll-sheet", "emoji-panel", "gif-panel", "action-sheet", "new-chat-sheet", "starred-sheet", "profile-sheet", "group-info"];
  for (let i = 0; i < order.length; i++) {
    const el = document.getElementById(order[i]);
    if (el && !el.classList.contains("hidden")) {
      el.classList.add("hidden");
      return;
    }
  }
  const search = document.getElementById("chat-search-bar");
  if (!search.classList.contains("hidden")) {
    document.getElementById("chat-search-close").click();
    return;
  }
  if (composeMode) { cancelCompose(true); }
});

// ======================================================================
// Pinned message, "seen" ticks, mute, and group management
// ======================================================================

// ----- pinned message (one per chat, shown under the header) -----
function pinSnippet(message) {
  if (message.image) { return "Photo"; }
  if (message.poll) { return "Poll: " + message.poll.q; }
  return snippetOf(message.text || "");
}

function updatePinBar() {
  const bar = document.getElementById("pin-bar");
  const pin = chatPins[currentContact];
  const log = chatLogs[currentContact] || [];
  const message = pin ? log.find(function (x) { return x.id === pin.id && !x.deleted; }) : null;
  bar.classList.toggle("hidden", !message);
  if (message) {
    document.getElementById("pin-text").textContent = who(pin.by, currentContact) + " pinned: " + pinSnippet(message);
  }
}

function setPinnedMessage(message) {
  const unpin = !message || (chatPins[currentContact] && chatPins[currentContact].id === message.id);
  chatPins[currentContact] = unpin ? null : { id: message.id, by: myName };
  sendHidden(currentContact, "~~pinmsg~~" + (unpin ? "" : message.id));
  addSystemLine(currentContact, unpin ? "You unpinned the message" : "You pinned a message");
  updatePinBar();
}

document.getElementById("pin-unpin").addEventListener("click", function (event) {
  event.stopPropagation();
  setPinnedMessage(null);
});

document.getElementById("pin-bar").addEventListener("click", function () {
  const pin = chatPins[currentContact];
  const el = pin && messages.querySelector('[data-id="' + pin.id + '"]');
  if (el) {
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.classList.add("flash");
    setTimeout(function () { el.classList.remove("flash"); }, 1600);
  }
});

function canPinMessage(m) {
  return !!(m && !m.deleted && !m.system && !m.vanish);
}

document.getElementById("action-pin").addEventListener("click", function () {
  const m = actionMessage;
  closeActionSheet();
  if (canPinMessage(m)) { setPinnedMessage(m); }
});

// ----- seen ticks (direct chats only) -----
// When I look at a chat, I tell the other person up to which of her messages I have read.
function sendSeen(key) {
  if (!key || key === myName || groupOf(key) || document.hidden) { return; }
  if (chatScreen.classList.contains("hidden") || key !== currentContact) { return; }
  const log = chatLogs[key] || [];
  for (let i = log.length - 1; i >= 0; i--) {
    const m = log[i];
    if (!m.mine && !m.system) {
      if (seenSent[key] !== m.id) {
        seenSent[key] = m.id;
        sendHidden(key, "~~seen~~" + m.id);
      }
      return;
    }
  }
}

document.addEventListener("visibilitychange", function () { sendSeen(currentContact); });

// ----- mute -----
function toggleMute(name) {
  if (muted[name]) { delete muted[name]; } else { muted[name] = true; }
  saveProfile();
  renderChatList();
  toast(muted[name] ? "Chat muted" : "Chat unmuted");
}

// ----- group details: name, description, add members, leave -----
function refreshGroupDetails(name, own) {
  const group = groupOf(name);
  const meta = groupMeta[name] || {};
  const show = !!(group && own);
  document.getElementById("group-edit").classList.toggle("hidden", !show);
  document.getElementById("group-actions").classList.toggle("hidden", !show);
  const desc = document.getElementById("group-desc");
  desc.textContent = meta.desc || "";
  desc.classList.toggle("hidden", !(group && meta.desc));
  if (show) {
    document.getElementById("group-title-input").value = meta.title || "";
    document.getElementById("group-title-input").placeholder = "Group name (now: " + name + ")";
    document.getElementById("group-desc-input").value = meta.desc || "";
  }
  const leave = document.getElementById("leave-group-button");
  leave.querySelector("span").textContent = "Leave group";
  leave.classList.remove("armed");
}

document.getElementById("group-edit-save").addEventListener("click", function () {
  const key = infoTarget;
  if (!groupOf(key)) { return; }
  const meta = groupMeta[key] || {};
  const title = document.getElementById("group-title-input").value.trim();
  const desc = document.getElementById("group-desc-input").value.trim();
  let changed = false;
  if (title !== (meta.title || "")) {
    applyHidden(key, myName, "~~gtitle~~" + title, false, Date.now());
    sendHidden(key, "~~gtitle~~" + title);
    changed = true;
  }
  if (desc !== (meta.desc || "")) {
    applyHidden(key, myName, "~~gdesc~~" + desc, false, Date.now() + 1);
    sendHidden(key, "~~gdesc~~" + desc);
    changed = true;
  }
  toast(changed ? "Group details saved for everyone" : "Nothing changed");
  openInfo(key);
});

// "Add members" reuses the new-group page: no name field, only people who are not in the group yet.
let addingTo = null;

function endAddMode() {
  addingTo = null;
  newGroupScreen.classList.remove("adding");
  document.getElementById("group-name-input").classList.remove("hidden");
  document.getElementById("new-group-title").textContent = "New group";
  document.getElementById("create-group-button").textContent = "Create group";
}

document.getElementById("add-members-button").addEventListener("click", function () {
  const group = groupOf(infoTarget);
  if (!group) { return; }
  addingTo = group.name;
  buildMemberPicker();
  Array.from(memberPicker.querySelectorAll(".member-chip")).forEach(function (chip) {
    if ((group.members || []).includes(chip.dataset.name)) { chip.remove(); } // already in the group
  });
  if (memberPicker.children.length === 0) {
    toast("Everybody is already in this group");
    addingTo = null;
    return;
  }
  document.getElementById("group-name-input").classList.add("hidden");
  document.getElementById("new-group-title").textContent = "Add members";
  document.getElementById("create-group-button").textContent = "Add to group";
  newGroupScreen.classList.add("adding");
  newGroupScreen.classList.remove("hidden");
});

function addMembersToGroup(groupName, names) {
  const group = groupOf(groupName);
  names.forEach(function (n) {
    if (!group.members.includes(n)) { group.members.push(n); }
  });
  joinGroup(groupName, names);                        // the server lets them in
  sendHidden(groupName, "~~gadd~~" + names.join(",")); // the chat shows "X added Y"
  sendGroupNotice(groupName, group.members);          // everybody (also the new ones) gets the full member list
  const meta = groupMeta[groupName] || {};
  if (meta.title) { sendHidden(groupName, "~~gtitle~~" + meta.title); }
  if (meta.desc) { sendHidden(groupName, "~~gdesc~~" + meta.desc); }
  if (photos[groupName]) { sendGroupPhoto(groupName); }
  addSystemLine(groupName, "You added " + names.map(function (n) { return displayName(n, groupName); }).join(", "));
  if (groupName === currentContact) { updateSubtitle(); }
  renderChatList();
  toast("Added to the group");
}

// Leaving needs a second tap so it is not done by accident.
document.getElementById("leave-group-button").addEventListener("click", function () {
  const btn = this;
  const key = infoTarget;
  if (!groupOf(key)) { return; }
  if (!btn.classList.contains("armed")) {
    btn.classList.add("armed");
    btn.querySelector("span").textContent = "Tap again to leave";
    setTimeout(function () {
      btn.classList.remove("armed");
      btn.querySelector("span").textContent = "Leave group";
    }, 3500);
    return;
  }
  sendHidden(key, "~~gleave~~");
  leftGroups[key] = true;
  saveProfile();
  closeGroupInfo();
  document.getElementById("back-button").click();
  renderChatList();
  toast("You left the group");
});

document.getElementById("mute-button").addEventListener("click", function () {
  toggleMute(infoTarget);
  setTile("mute-button", muted[infoTarget] ? "Unmute" : "Mute", muted[infoTarget], muted[infoTarget] ? "bell" : "bell-off");
});


// ======================================================================
// Hold a chat in the list: preview + quick actions (read, mute, clear, delete)
// ======================================================================

function clearChat(name, quiet) {
  chatLogs[name] = [];
  clearedAt[name] = Date.now();
  unread[name] = 0;
  delete mentioned[name];
  chatPins[name] = null;
  saveProfile();
  if (name === currentContact && !chatScreen.classList.contains("hidden")) { renderMessages(); }
  renderChatList();
  if (!quiet) { toast("Chat cleared"); }
}

// "Delete chat" = clear it and take it off my list. It only comes back if somebody writes again.
function deleteChat(name) {
  clearChat(name, true);
  hiddenChats[name] = true;
  delete pinned[name];
  saveProfile();
  if (name === currentContact && !chatScreen.classList.contains("hidden")) {
    document.getElementById("back-button").click();
  }
  renderChatList();
  toast("Chat deleted");
}

let peekName = "";

function peekText(m) {
  if (m.deleted) { return "\u{1F6AB} This message was deleted"; }
  if (m.image) { return "\u{1F4F7} Photo"; }
  if (m.poll) { return "\u{1F4CA} " + m.poll.q; }
  return snippetOf(m.text || "") || "…";
}

function closePeek() {
  document.getElementById("peek-sheet").classList.add("hidden");
}

function openPeek(name) {
  peekName = name;
  closeMenu();
  const isGroup = !!groupOf(name);
  setAvatar(document.getElementById("peek-avatar"), name);
  document.getElementById("peek-name").textContent = displayName(name);
  const box = document.getElementById("peek-msgs");
  box.innerHTML = "";
  const log = (chatLogs[name] || []).filter(function (m) { return !m.system && !m.vanish; }).slice(-8);
  if (log.length === 0) {
    box.textContent = "No messages yet";
    box.classList.add("empty");
  } else {
    box.classList.remove("empty");
    log.forEach(function (m) {
      const row = document.createElement("div");
      row.className = "peek-msg " + (m.mine ? "mine" : "theirs");
      if (isGroup && !m.mine) {
        const who = document.createElement("b");
        who.textContent = displayName(m.sender, name) + " ";
        row.appendChild(who);
      }
      row.appendChild(document.createTextNode(peekText(m)));
      box.appendChild(row);
    });
    box.scrollTop = box.scrollHeight;
  }
  setPeekButton("peek-read", unread[name] > 0 ? "Mark as read" : "Mark as unread", unread[name] > 0 ? "read" : "unread");
  setPeekButton("peek-mute", muted[name] ? "Unmute" : "Mute", muted[name] ? "bell" : "bell-off");
  setPeekButton("peek-clear", "Clear chat");
  setPeekButton("peek-delete", "Delete chat");
  ["peek-clear", "peek-delete"].forEach(function (id) { document.getElementById(id).classList.remove("armed"); });
  document.getElementById("peek-sheet").classList.remove("hidden");
}

function setPeekButton(id, text, icon) {
  const b = document.getElementById(id);
  b.querySelector("span").textContent = text;
  if (icon) { b.querySelector("use").setAttribute("href", "#i-" + icon); }
}

// destructive buttons need a second tap
function confirmTap(id, askText, action) {
  const b = document.getElementById(id);
  b.addEventListener("click", function () {
    if (!b.classList.contains("armed")) {
      const original = b.querySelector("span").textContent;
      b.classList.add("armed");
      b.querySelector("span").textContent = askText;
      setTimeout(function () {
        if (b.classList.contains("armed")) {
          b.classList.remove("armed");
          b.querySelector("span").textContent = original;
        }
      }, 3500);
      return;
    }
    b.classList.remove("armed");
    closePeek();
    action(peekName);
  });
}

document.getElementById("peek-sheet").addEventListener("click", function (event) {
  if (event.target.id === "peek-sheet") { closePeek(); }
});
document.getElementById("peek-open").addEventListener("click", function () { closePeek(); openChat(peekName); });
document.getElementById("peek-read").addEventListener("click", function () {
  unread[peekName] = unread[peekName] > 0 ? 0 : 1;
  renderChatList();
  closePeek();
});
document.getElementById("peek-mute").addEventListener("click", function () { toggleMute(peekName); closePeek(); });
confirmTap("peek-clear", "Tap again to clear", function (name) { clearChat(name); });
confirmTap("peek-delete", "Tap again to delete", function (name) { deleteChat(name); });

// Phone: hold a row for about half a second (a swipe or a scroll cancels it).
function attachRowLongPress(li, name) {
  let timer = null, startX = 0, startY = 0, fired = false;
  function cancel() { clearTimeout(timer); timer = null; }
  li.addEventListener("touchstart", function (e) {
    fired = false;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    cancel();
    timer = setTimeout(function () {
      fired = true;
      if (navigator.vibrate) { try { navigator.vibrate(12); } catch (err) {} }
      openPeek(name);
    }, 480);
  }, { passive: true });
  li.addEventListener("touchmove", function (e) {
    if (Math.abs(e.touches[0].clientX - startX) > 8 || Math.abs(e.touches[0].clientY - startY) > 8) { cancel(); }
  }, { passive: true });
  li.addEventListener("touchend", function (e) {
    cancel();
    if (fired && e.cancelable) { e.preventDefault(); } // no click after the long-press
  });
  li.addEventListener("touchcancel", cancel, { passive: true });
  li.addEventListener("contextmenu", function (e) { if (fired) { e.preventDefault(); } });
  return {
    consumed: function () {
      const was = fired;
      fired = false;
      return was;
    },
  };
}


// "@everyone" only means something inside a group.
function isGroupChat() {
  const c = contacts.find(function (x) { return x.name === currentContact; });
  return !!(c && c.isGroup);
}

// does this text mention me? (my name, or @everyone in a group)
function mentionsMe(text, key) {
  if (text.includes("@" + myName)) { return true; }
  const c = contacts.find(function (x) { return x.name === key; });
  return !!(c && c.isGroup && /(^|\s)@everyone(?![\w])/.test(text));
}

// ======================================================================
// Translate a message (free MyMemory service; needs internet)
// ======================================================================
const TRANSLATE_LANGS = [
  ["en", "English"], ["ar", "Arabic"], ["fr", "French"], ["de", "German"], ["es", "Spanish"], ["it", "Italian"],
  ["pt", "Portuguese"], ["tr", "Turkish"], ["ru", "Russian"], ["zh-CN", "Chinese"], ["ja", "Japanese"], ["ko", "Korean"],
  ["hi", "Hindi"], ["ur", "Urdu"], ["fa", "Persian"], ["he", "Hebrew"], ["nl", "Dutch"], ["pl", "Polish"],
  ["sv", "Swedish"], ["el", "Greek"], ["id", "Indonesian"], ["uk", "Ukrainian"],
];
let translateText = "";
let translateAnswer = "";
let translateRun = 0;

function translateTarget() {
  try { return localStorage.getItem("chat-translate-lang") || "ar"; } catch (e) { return "ar"; }
}

function runTranslate() {
  const lang = document.getElementById("translate-lang").value;
  try { localStorage.setItem("chat-translate-lang", lang); } catch (e) {}
  const out = document.getElementById("translate-result");
  const copy = document.getElementById("translate-copy");
  copy.classList.add("hidden");
  out.classList.remove("error");
  out.textContent = "Translating…";
  const mine = ++translateRun; // ignore answers that arrive after the person changed language
  const q = translateText.slice(0, 480);
  fetch("https://api.mymemory.translated.net/get?q=" + encodeURIComponent(q) + "&langpair=" + encodeURIComponent("Autodetect|" + lang))
    .then(function (r) { return r.json(); })
    .then(function (data) {
      if (mine !== translateRun) { return; }
      const t = data && data.responseData && data.responseData.translatedText;
      if (!t || (data.responseStatus && Number(data.responseStatus) !== 200)) {
        out.classList.add("error");
        out.textContent = /DISTINCT|SAME/i.test(String(t || "")) ? "It's already in that language." : "Couldn't translate that one.";
        return;
      }
      const el = document.createElement("textarea"); // the service sends things like &#39;
      el.innerHTML = t;
      translateAnswer = el.value;
      out.textContent = translateAnswer + (translateText.length > 480 ? " …" : "");
      copy.classList.remove("hidden");
    })
    .catch(function () {
      if (mine !== translateRun) { return; }
      out.classList.add("error");
      out.textContent = "Couldn't reach the translator. It needs internet.";
    });
}

function openTranslate(message) {
  translateText = message.text || "";
  const sel = document.getElementById("translate-lang");
  if (!sel.options.length) {
    TRANSLATE_LANGS.forEach(function (p) {
      const o = document.createElement("option");
      o.value = p[0];
      o.textContent = p[1];
      sel.appendChild(o);
    });
    sel.addEventListener("change", runTranslate);
  }
  sel.value = translateTarget();
  document.getElementById("translate-original").textContent = translateText;
  document.getElementById("translate-sheet").classList.remove("hidden");
  runTranslate();
}

document.getElementById("action-translate").addEventListener("click", function () {
  const m = actionMessage;
  closeActionSheet();
  openTranslate(m);
});
document.getElementById("translate-close").addEventListener("click", function () {
  document.getElementById("translate-sheet").classList.add("hidden");
});
document.getElementById("translate-sheet").addEventListener("click", function (event) {
  if (event.target.id === "translate-sheet") { event.target.classList.add("hidden"); }
});
document.getElementById("translate-copy").addEventListener("click", function () {
  copyText(translateAnswer);
  toast("Copied");
});


// ----- simple tabs and folding sections (keeps the settings calm) -----
function pickThemeTab(which) {
  document.getElementById("theme-tab-bubbles").classList.toggle("active", which === "bubbles");
  document.getElementById("theme-tab-wall").classList.toggle("active", which === "wall");
  document.getElementById("theme-pane-bubbles").classList.toggle("hidden", which !== "bubbles");
  document.getElementById("theme-pane-wall").classList.toggle("hidden", which !== "wall");
}
document.getElementById("theme-tab-bubbles").addEventListener("click", function () { pickThemeTab("bubbles"); });
document.getElementById("theme-tab-wall").addEventListener("click", function () { pickThemeTab("wall"); });

document.querySelectorAll(".fold-head").forEach(function (head) {
  head.addEventListener("click", function () {
    const body = document.getElementById(head.dataset.fold);
    const open = body.classList.contains("hidden");
    body.classList.toggle("hidden", !open);
    head.classList.toggle("open", open);
  });
});


// ======================================================================
// "is typing…" dots
// A typing signal is a tiny message whose id starts with "typ-". The server passes it on
// (with Student 1's small change it is not even saved). It is never shown as a bubble.
// ======================================================================
const TYPING_ID = "typ-";
const TYPING_EVERY = 4000;  // send at most one signal this often while I type
const TYPING_SHOWN = 6000;  // dots disappear this long after the last signal
let typingSentAt = 0;
const typingNow = {}; // chat -> { name, timer }

function sendTyping() {
  if (!authToken || !currentContact || !socket || socket.readyState !== 1) { return; } // live only, never queued
  const now = Date.now();
  if (now - typingSentAt < TYPING_EVERY) { return; }
  typingSentAt = now;
  const notice = "~~typing~~";
  sendToServer({
    type: "msg",
    id: TYPING_ID + myName + "-" + now.toString(36),
    sender: myName,
    receiver: currentContact,
    timestamp: now,
    body: cryptoKey ? cryptoModule.encrypt(cryptoKey, notice) : notice,
  });
}

document.getElementById("message-input").addEventListener("input", function (event) {
  if (event.target.value.trim() !== "") { sendTyping(); }
});

function typingKey(msg) {
  const c = contacts.find(function (x) { return x.name === msg.receiver; });
  return c && c.isGroup ? msg.receiver : msg.sender;
}

function showTypingFor(chat) {
  const t = typingNow[chat];
  const visible = !!t && chat === currentContact && !chatScreen.classList.contains("hidden");
  setTyping(false);
  if (!visible) { return; }
  if (groupOf(chat)) {
    const label = document.createElement("span");
    label.className = "typing-name";
    label.textContent = displayName(t.name, chat);
    typingIndicator.insertBefore(label, typingIndicator.firstChild);
  }
  setTyping(true);
}

function handleTyping(msg) {
  if (msg.sender === myName) { return; }
  const key = typingKey(msg);
  if (typingNow[key]) { clearTimeout(typingNow[key].timer); }
  typingNow[key] = {
    name: msg.sender,
    timer: setTimeout(function () { delete typingNow[key]; showTypingFor(key); }, TYPING_SHOWN),
  };
  showTypingFor(key);
}

// their real message arrived: the dots go away
function clearTypingFrom(msg) {
  const key = typingKey(msg);
  if (!typingNow[key]) { return; }
  clearTimeout(typingNow[key].timer);
  delete typingNow[key];
  showTypingFor(key);
}


// ----- Do not disturb: one switch in Profile that silences the pop-up banners -----
function syncDnd() {
  document.getElementById("dnd-button").classList.toggle("on", dnd);
  document.getElementById("dnd-button").querySelector("span").textContent = dnd ? "Do not disturb is on" : "Do not disturb";
}
document.getElementById("dnd-button").addEventListener("click", function () {
  dnd = !dnd;
  if (dnd) { document.getElementById("banner").classList.add("hidden"); }
  saveProfile();
  syncDnd();
  toast(dnd ? "Banners are off" : "Banners are back on");
});
