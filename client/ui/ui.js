const loginScreen = document.getElementById("login-screen");
const chatListScreen = document.getElementById("chat-list-screen");
const nameInput = document.getElementById("name-input");
const button = document.getElementById("join-button");
const welcomeText = document.getElementById("welcome-text");
const chatList = document.getElementById("chat-list");
const chatScreen = document.getElementById("chat-screen");
const chatTitle = document.getElementById("chat-title");
const backButton = document.getElementById("back-button");
const messages = document.getElementById("messages");
const messageInput = document.getElementById("message-input");
const sendButton = document.getElementById("send-button");
const chatAvatar = document.getElementById("chat-avatar");
const typingIndicator = document.getElementById("typing-indicator");
const newGroupScreen = document.getElementById("new-group-screen");
const memberPicker = document.getElementById("member-picker");
const registerScreen = document.getElementById("register-screen");

const drafts = {};      // half-typed message per chat
let stickNext = false;  // scroll to the bottom on the next render
let jumpToLine = false; // only when a chat is opened: start at the "new messages" line
let newLineIndex = -1;  // where the "new messages" line goes (index in the chat log)
let newLineCount = 0;
let awayCount = 0;      // messages that arrived while you were scrolled up
let lastCount = 0;
let listEnter = false;  // rows of the chat list fade in one after the other (first draw, tab change)
let seenIds = {};       // message ids already drawn in the open chat (only new ones pop in)
let renderedFor = "";   // the chat that seenIds belongs to
const shownUnread = {}; // unread count last drawn per chat (a badge bounces when it grows)

// Hidden "group created" message: carries the member list so every member's page
// can create the group (with all names) right away. It is never shown as a bubble.
const GROUP_PREFIX = "~~group~~";

function isAddingMe(text) {
  const m = GADD_RE.exec(text);
  return !!m && m[1].split(",").includes(myName);
}

function markFresh(name) {
  fresh[name] = Date.now();
  saveProfile();
}

function applyGroupNotice(groupName, text, live) {
  const names = text.slice(GROUP_PREFIX.length).split(",").filter(Boolean);
  let group = contacts.find(function (c) { return c.isGroup && c.name === groupName; });
  if (!group) {
    group = { name: groupName, isGroup: true, members: [] };
    contacts.push(group);
    if (live) {
      markFresh(groupName); // somebody just added me to a new group
    }
  }
  if (!group.members) {
    group.members = [];
  }
  names.forEach(function (n) {
    if (n !== myName && !group.members.includes(n)) {
      group.members.push(n);
    }
  });
  renderChatList();
  if (currentContact === groupName && !chatScreen.classList.contains("hidden")) {
    updateSubtitle();
  }
}

function sendGroupNotice(groupName, members) {
  const notice = GROUP_PREFIX + [myName].concat(members).join(",");
  sendToServer({
    type: "msg",
    id: myName + "-grp-" + groupName + "-" + Date.now(),
    sender: myName,
    receiver: groupName,
    timestamp: Date.now(),
    body: cryptoKey ? cryptoModule.encrypt(cryptoKey, notice) : notice,
  });
}

// Hidden "my picture" message: a normal message whose text is PFP_PREFIX + the small picture.
// Other pages save it and show it as my avatar. It is never shown as a bubble.
// The message id is fixed for each (me, receiver, picture), so the server never stores the same one twice.
const PFP_PREFIX = "~~pfp~~";
const JPEG_HEAD = "data:image/jpeg;base64,";
let photoSentTo = {}; // receiver -> picture already sent this session
let photoStamp = "0"; // changes whenever I pick/remove a picture, so a re-sent older picture is not mistaken for a duplicate

function pictureHash(text) {
  let h = 0;
  for (let i = 0; i < text.length; i++) {
    h = (h * 31 + text.charCodeAt(i)) | 0;
  }
  return (h >>> 0).toString(36);
}

// Sends my picture to every chat that has not got this version yet (call it again any time).
function sendMyPhoto() {
  if (!authToken || !myName) {
    return;
  }
  const picture = photos[myName] || "";
  const payload = picture.startsWith(JPEG_HEAD) ? picture.slice(JPEG_HEAD.length) : "";
  if (payload === "" && !photoSentTo.removed) {
    return; // never had one: nothing to tell anybody
  }
  const version = pictureHash(payload);
  contacts.forEach(function (c) {
    if (photoSentTo[c.name] === version) {
      return;
    }
    photoSentTo[c.name] = version;
    const notice = PFP_PREFIX + payload;
    sendToServer({
      type: "msg",
      id: myName + "-pfp-" + c.name + "-" + version + "-" + photoStamp,
      sender: myName,
      receiver: c.name,
      timestamp: Date.now(),
      body: cryptoKey ? cryptoModule.encrypt(cryptoKey, notice) : notice,
    });
  });
}

// Someone's picture arrived (live or from history).
function applyPhotoNotice(sender, text, when) {
  const payload = text.slice(PFP_PREFIX.length);
  const picture = payload ? JPEG_HEAD + payload : "";
  if (sender === myName) {
    // my own picture (history, or another device of mine): only the NEWEST change counts,
    // so a removed picture stays removed and an old one never comes back
    if (when && when < (picAt[myName] || 0)) {
      return;
    }
    picAt[myName] = when || Date.now();
    if (picture) {
      photos[myName] = picture;
    } else {
      delete photos[myName];
    }
    saveProfile();
    return;
  }
  setSharedPhoto(sender, picture, when);
}

// A group's picture: sent to the whole group as a hidden message, so every member sees the same one.
// (empty picture = the picture was removed). The newest one wins, also when it comes back from history.
const GPIC_PREFIX = "~~gpic~~";

function sendGroupPhoto(groupName) {
  const picture = photos[groupName] || "";
  const payload = picture.startsWith(JPEG_HEAD) ? picture.slice(JPEG_HEAD.length) : "";
  const notice = GPIC_PREFIX + payload;
  sendToServer({
    type: "msg",
    id: myName + "-gpic-" + groupName + "-" + Date.now().toString(36),
    sender: myName,
    receiver: groupName,
    timestamp: Date.now(),
    body: cryptoKey ? cryptoModule.encrypt(cryptoKey, notice) : notice,
  });
}

function applyGroupPhotoNotice(groupName, text, when) {
  const payload = text.slice(GPIC_PREFIX.length);
  if (when && when < (picAt[groupName] || 0)) {
    return; // older than the picture I already have
  }
  delete photos[groupName]; // the group's shared picture replaces any local one
  setSharedPhoto(groupName, payload ? JPEG_HEAD + payload : "", when);
}

// Acks can arrive hundreds at a time (test button), so redraw at most once per moment.
let renderQueued = false;
function scheduleRender() {
  if (renderQueued) {
    return;
  }
  renderQueued = true;
  setTimeout(function () {
    renderQueued = false;
    renderMessages();
  }, 30);
}

function isNearBottom() {
  return messages.scrollHeight - messages.scrollTop - messages.clientHeight < 120;
}

function updateScrollButton() {
  const away = !isNearBottom();
  document.getElementById("scroll-down").classList.toggle("hidden", !away);
  const badge = document.getElementById("scroll-badge");
  badge.textContent = awayCount;
  badge.classList.toggle("hidden", !away || awayCount === 0);
}

function autosizeInput() {
  sendButton.classList.toggle("ready", messageInput.value.trim() !== ""); // the send button lights up when there is text
  messageInput.style.height = "auto";
  if (messageInput.value !== "" && messageInput.offsetParent !== null) {
    messageInput.style.height = Math.min(messageInput.scrollHeight + 2, 120) + "px";
  }
}

// A copy of the starting contacts, so Log out can put them back.
const initialContacts = JSON.parse(JSON.stringify(contacts));

function clockTime(ts) {
  return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

const TICKS = {
  sending: '<svg viewBox="0 0 18 12"><path d="M2 6.5 5.5 10 14 2"/></svg>',
  delivered: '<svg viewBox="0 0 18 12"><path d="M1.5 6.5 5 10 12.5 2"/><path d="M8 9.2 9 10 16.5 2"/></svg>',
  seen: '<svg viewBox="0 0 18 12"><path d="M1.5 6.5 5 10 12.5 2"/><path d="M8 9.2 9 10 16.5 2"/></svg>',
  failed: '<svg viewBox="0 0 18 12"><circle cx="9" cy="6" r="5"/><path d="M9 3.5v3M9 8.6v.1"/></svg>',
};

function dayLabel(ts) {
  const d = new Date(ts);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) {
    return "Today";
  }
  if (d.toDateString() === yesterday.toDateString()) {
    return "Yesterday";
  }
  return d.toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
}

let sentTimes = {};
let latencies = [];

function renderChatList() {
  chatList.innerHTML = "";
  if (typeof renderStoryBar === "function") { renderStoryBar(); }

  const visible = contacts.filter(function (contact) {
    if (leftGroups[contact.name]) {
      return false; // groups I left are gone from the list
    }
    if (hiddenChats[contact.name]) {
      if ((chatLogs[contact.name] || []).length > 0 || fresh[contact.name]) {
        delete hiddenChats[contact.name]; // something new came in: the chat is back
      } else {
        return false; // a chat I deleted stays out of the list
      }
    }
    const wanted = searchText.toLowerCase();
    const matchesSearch =
      contact.name.toLowerCase().startsWith(wanted) ||
      displayName(contact.name).toLowerCase().startsWith(wanted);
    const matchesTab =
      currentTab === "All" ||
      (currentTab === "Direct" && !contact.isGroup) ||
      (currentTab === "Groups" && contact.isGroup);
    return matchesSearch && matchesTab;
  });
  
    function lastTime(contact) {
    const log = chatLogs[contact.name] || [];
    return log.length ? log[log.length - 1].time : 0;
  }
  // newest first: a chat counts as new from the moment it appeared (new group / new person) until its last message is newer
  function sortTime(contact) {
    return Math.max(lastTime(contact), fresh[contact.name] || 0);
  }
  visible.sort(function (a, b) {
    if (!!pinned[a.name] !== !!pinned[b.name]) {
      return pinned[a.name] ? -1 : 1; // pinned chats stay on top
    }
    return sortTime(b) - sortTime(a);
  });

  visible.forEach(function (contact, rowIndex) {
    const contactName = contact.name;
    const li = document.createElement("li");
    li.dataset.chat = contactName;
    if (listEnter) {
      li.classList.add("enter");
      li.style.setProperty("--i", Math.min(rowIndex, 12));
    }

    const info = document.createElement("div");
    info.className = "info";
    const nameEl = document.createElement("div");
    nameEl.className = "name";
    nameEl.textContent = displayName(contactName);
    if (pinned[contactName]) {
      nameEl.prepend(pinIcon());
    }
    if (vanishOn[contactName]) {
      nameEl.appendChild(vanishRing());
    }
    if (muted[contactName]) {
      const bell = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      bell.setAttribute("class", "i mute-icon");
      bell.innerHTML = '<use href="#i-bell-off"/>';
      nameEl.appendChild(bell);
    }
    if (fresh[contactName]) {
      const tag = document.createElement("span");
      tag.className = "new-tag";
      tag.textContent = "New";
      nameEl.appendChild(tag);
    }
    const log = chatLogs[contactName] || [];
    const last = lastReal(log);

    const preview = document.createElement("div");
    preview.className = "preview";
    if (last) {
      let who = "";
      if (last.mine) {
        who = "You: ";
      } else if (contact.isGroup) {
        who = displayName(last.sender, contactName) + ": ";
      }
      preview.textContent = last.vanish ? who + "Vanish message" : who + last.text.replace(/\s+/g, " ");
    } else {
      preview.textContent = "No messages yet";
    }
    if (drafts[contactName] && drafts[contactName].trim() !== "") {
      preview.textContent = "Draft: " + drafts[contactName].replace(/\s+/g, " ");
      preview.classList.add("draft");
    }
    info.appendChild(nameEl);
    info.appendChild(preview);
    li.appendChild(info);

    const meta = document.createElement("div");
    meta.className = "meta";

    if (last) {
      const time = document.createElement("div");
      time.className = "time";
      time.textContent = new Date(last.time).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
      meta.appendChild(time);
    }

    if (mentioned[contactName]) {
      const at = document.createElement("span");
      at.className = "badge mention-badge";
      at.textContent = "@";
      meta.appendChild(at);
    }
    if (unread[contactName] > 0) {
      const badge = document.createElement("span");
      badge.className = "badge";
      badge.textContent = unread[contactName];
      if (muted[contactName]) { badge.classList.add("muted"); }
      if (unread[contactName] > (shownUnread[contactName] || 0) && !listEnter) {
        badge.classList.add("bump");
      }
      meta.appendChild(badge);
    }
    shownUnread[contactName] = unread[contactName] || 0;

    li.appendChild(meta);

    const avatar = document.createElement("div");
    avatar.className = "avatar";
    setAvatar(avatar, contactName);
    if (!contact.isGroup && isActive(contactName)) {
      avatar.classList.add("active-dot"); // online now
    }
    li.prepend(avatar);
    if (!contact.isGroup && storyState(contactName)) {
      avatar.classList.add("has-story", storyState(contactName)); // a ring: "new" or "seen"
      avatar.addEventListener("click", function (event) {
        event.stopPropagation(); // tapping a ringed avatar opens the story, not the chat
        openStories(contactName);
      });
    }

    const swipe = makeSwipeable(li, contactName);
    if (contactName === currentContact && !chatScreen.classList.contains("hidden")) {
      li.classList.add("active-chat");
    }
    const press = attachRowLongPress(li, contactName);
    li.addEventListener("click", function () {
      if (press.consumed()) { return; } // the tap that ended a long-press
      if (swipe.allowClick()) {
        openChat(contactName);
      }
    });
    addRowExtras(li, contactName);
    chatList.appendChild(li);
  });
  listEnter = false;
  updateTabBadge();

  // search across all chats: also list messages that contain the search text
  const hits = findMessageHits(searchText);
  if (hits.length > 0) {
    const head = document.createElement("li");
    head.className = "list-heading";
    head.textContent = "Messages";
    chatList.appendChild(head);
    hits.forEach(function (hit) {
      const li = document.createElement("li");
      li.className = "hit";
      const info = document.createElement("div");
      info.className = "info";
      const nameEl = document.createElement("div");
      nameEl.className = "name";
      nameEl.textContent = displayName(hit.key);
      const preview = document.createElement("div");
      preview.className = "preview";
      preview.textContent =
        (hit.message.mine ? "You" : displayName(hit.message.sender || hit.key, hit.key)) + ": " +
        hit.message.text.replace(/\s+/g, " ");
      info.appendChild(nameEl);
      info.appendChild(preview);
      const avatar = document.createElement("div");
      avatar.className = "avatar";
      setAvatar(avatar, hit.key);
      li.appendChild(avatar);
      li.appendChild(info);
      li.addEventListener("click", function () {
        openChatAtSearch(hit.key, searchText);
      });
      chatList.appendChild(li);
    });
  }

  const empty = document.getElementById("empty-state");
  if (visible.length === 0 && hits.length === 0) {
    if (searchText !== "") {
      empty.dataset.kind = "search";
      empty.textContent = "No chats match your search";
    } else if (currentTab === "Groups") {
      empty.textContent = "No groups yet. Tap the pencil button, then New group.";
    } else {
      empty.textContent = "No chats yet. Tap the pencil button to start one.";
    }
    empty.classList.remove("hidden");
  } else {
    empty.classList.add("hidden");
  }
}

const nameColors = ["#e8b4b8", "#cfc3c4", "#d9a79a", "#b8c4d9", "#c9b8d9", "#a8d0b8"];

const nameColorsLight = ["#b3365a", "#6b5557", "#b0502f", "#2f5f9e", "#7a45a8", "#2d8052"];

function senderColor(name) {
  let h = 0;
  for (let i = 0; i < name.length; i++) {
    h = (h * 31 + name.charCodeAt(i)) % nameColors.length;
  }
  return document.documentElement.dataset.mode === "light" ? nameColorsLight[h] : nameColors[h];
}

function renderMessages() {
  updateSubtitle();
  updatePinBar();
  const animateNew = renderedFor === currentContact; // opening a chat does not pop every bubble
  if (!animateNew) {
    seenIds = {};
    renderedFor = currentContact;
  }
  const wasNear = isNearBottom();
  const keepScroll = messages.scrollTop;
  messages.innerHTML = "";

  const log = chatLogs[currentContact] || [];
  const inGroup = contacts.some(function (c) {
    return c.isGroup && c.name === currentContact;
  });

  let lastDay = "";
  log.forEach(function (message, index) {
    const when = message.time || Date.now();
    const day = dayLabel(when);
    if (day !== lastDay) {
      const sep = document.createElement("div");
      sep.className = "day-sep";
      sep.textContent = day;
      messages.appendChild(sep);
      lastDay = day;
    }

    if (index === newLineIndex) {
      const line = document.createElement("div");
      line.className = "new-line";
      line.textContent = newLineCount === 1 ? "1 new message" : newLineCount + " new messages";
      messages.appendChild(line);
    }

    if (message.system) {
      const note = document.createElement("div");
      note.className = "system-line";
      note.textContent = message.text;
      if (message.onTap) {
        note.classList.add("tappable");
        note.addEventListener("click", message.onTap);
      }
      messages.appendChild(note);
      return;
    }

    if (message.gameId || message.cardKind) {
      const card = buildCard(message); // a card in the chat: game, whiteboard or event (fun.js)
      if (animateNew && !seenIds[message.id]) { card.classList.add("card-pop"); }
      seenIds[message.id] = true;
      messages.appendChild(card);
      return;
    }

    const bubble = document.createElement("div");
    bubble.className = message.mine ? "bubble sent" : "bubble received";
    bubble.dataset.id = message.id;
    if (message.deleted) {
      bubble.classList.add("deleted"); // "This message was deleted"
    }
    attachBubbleActions(bubble, message);
    if (animateNew && !seenIds[message.id]) {
      bubble.classList.add("pop");
    }
    seenIds[message.id] = true;

    const showSender = !message.mine && inGroup;
    if (showSender) {
      const who = document.createElement("div");
      who.className = "sender-name";
      who.textContent = displayName(message.sender, currentContact);
      who.style.color = senderColor(message.sender);
      bubble.appendChild(who);
    }

    if (message.forwarded) {
      const fw = document.createElement("div");
      fw.className = "forwarded";
      fw.textContent = "\u21AA Forwarded";
      bubble.appendChild(fw);
    }
    const quote = buildQuote(message);
    if (quote) {
      bubble.appendChild(quote);
    }
    const picture = buildImage(message);
    const pollCard = buildPoll(message);
    if (picture || pollCard) {
      bubble.appendChild(picture || pollCard);
    } else {
      const body = document.createElement("div");
      body.className = "body-text";
      renderBodyText(body, message);
      bubble.appendChild(body);
    }

    const card = buildLinkCard(message);
    if (card) {
      bubble.appendChild(card);
    }
    const meta = document.createElement("div");
    meta.className = "msg-meta";
    const timeEl = document.createElement("span");
    if (starred[message.id]) { timeEl.innerHTML = iconSvg("star", "star-mark"); }
    timeEl.appendChild(document.createTextNode((message.edited ? "edited " : "") + clockTime(when)));
    meta.appendChild(timeEl);
    if (message.mine) {
      const state = message.status === "sending" || message.status === "failed" ? message.status : (message.seen ? "seen" : "delivered");
      const tickEl = document.createElement("span");
      tickEl.className = "tick " + state;
      tickEl.innerHTML = TICKS[state];
      meta.appendChild(tickEl);
    }
    bubble.appendChild(meta);
    const reactionRow = buildReactions(message);
    if (reactionRow) {
      bubble.appendChild(reactionRow);
    }

    if (showSender) {
      const row = document.createElement("div");
      row.className = "msg-row";
      const avatar = document.createElement("div");
      avatar.className = "mini-avatar";
      setAvatar(avatar, message.sender);
      avatar.style.color = senderColor(message.sender);
      avatar.style.borderColor = senderColor(message.sender);
      row.appendChild(avatar);
      row.appendChild(bubble);
      messages.appendChild(row);
    } else {
      messages.appendChild(bubble);
    }

    if (message.mine && message.status === "failed") {
      const status = document.createElement("div");
      status.className = "status";
      status.textContent = "Failed: " + message.error;
      messages.appendChild(status);
    }
  });

  messages.appendChild(typingIndicator);

  if (stickNext || wasNear || Date.now() < pinBottomUntil) {
    awayCount = 0;
    messages.scrollTop = messages.scrollHeight;
    const line = messages.querySelector(".new-line");
    if (jumpToLine && line) {
      // opening a chat with unread messages: start at the "new messages" line
      messages.scrollTop =
        line.getBoundingClientRect().top - messages.getBoundingClientRect().top + messages.scrollTop - 40;
    }
  } else {
    messages.scrollTop = keepScroll;
    awayCount += Math.max(0, log.length - lastCount);
  }
  lastCount = log.length;
  stickNext = false;
  jumpToLine = false;
  updateScrollButton();
  highlightMatches();
}

function openChat(contactName) {
  if (currentContact && currentContact !== contactName) {
    purgeVanish(currentContact);
  }
  currentContact = contactName;
  const log = chatLogs[contactName] || [];
  newLineCount = Math.min(unread[contactName] || 0, log.length);
  newLineIndex = newLineCount > 0 ? log.length - newLineCount : -1;
  unread[contactName] = 0;
  delete mentioned[contactName];
  if (fresh[contactName] || hiddenChats[contactName]) {
    delete fresh[contactName]; // seen now: no longer "New"
    delete hiddenChats[contactName];
    saveProfile();
  }
  hideMentionList();
  stickNext = true;
  jumpToLine = true;
  lastCount = log.length;
  awayCount = 0;
  closeGroupInfo();
  closeChatSearch();
  composeMode = null;
  showComposeBar();
  closeActionSheet();
  updateVanishUI();
  chatTitle.textContent = displayName(contactName);
  setAvatar(chatAvatar, contactName);
  applyWallpaper(); // this chat's own wallpaper, or my default one
  closeChatTools();

  chatListScreen.classList.add("hidden");
  chatScreen.classList.remove("hidden");
  messageInput.value = drafts[contactName] || "";
  autosizeInput();
  renderMessages();
  renderChatList(); // highlights the open chat on a laptop
  sendSeen(contactName);
  showTypingFor(contactName);
}

function setTyping(on) {
  typingIndicator.classList.toggle("hidden", !on);
  if (!on) {
    const old = typingIndicator.querySelector(".typing-name");
    if (old) { old.remove(); }
  }
  messages.scrollTop = messages.scrollHeight;
}

function handleIncoming(msg) {
    if (msg.type === "ack") {
    handleAck(msg);
    return;
  }
  if (msg.type === "error") {
    handleError(msg);
    return;
  }
  if (typeof msg.id === "string" && msg.id.startsWith(TYPING_ID)) {
    handleTyping(msg); // "someone is typing": shown as dots, never stored as a message
    return;
  }
  if (msg.sender !== myName) {
    lastActive[msg.sender] = Date.now();
    clearTypingFrom(msg);
  }
  if (msg.sender === myName) {
    if (sentTimes[msg.id] !== undefined) {
      latencies.push(performance.now() - sentTimes[msg.id]);
      delete sentTimes[msg.id];
      const avg = latencies.reduce(function (a, b) { return a + b; }, 0) / latencies.length;
      document.getElementById("test-result").textContent =
        latencies.length + " done, avg " + avg.toFixed(1) + " ms";
    }
    const pos = outbox.findIndex(function (m) {
      return m.id === msg.id;
    });
    if (pos !== -1) {
      outbox.splice(pos, 1);
    }
    const log = chatLogs[msg.receiver] || [];
    const found = log.find(function (m) {
      return m.id === msg.id;
    });
    if (found) {
      found.status = "delivered";
    }
    if (msg.receiver === currentContact) {
      renderMessages();
    }
    return;
  }
    sendAck(msg);
  let group = contacts.find(function (c) {
    return c.isGroup && c.name === msg.receiver;
  });
  if (!group && msg.receiver !== myName) {
    group = { name: msg.receiver, isGroup: true, members: [] };
    contacts.push(group);
    markFresh(msg.receiver); // a group I did not know about yet: show it on top as "New"
    delete chatWalls[msg.receiver]; // a new group starts with my default wallpaper
    delete chatStyle[msg.receiver];
  }
  if (group && !group.members.includes(msg.sender)) {
    group.members.push(msg.sender);
  }
  const key = group ? msg.receiver : msg.sender;
  if (!group && !contacts.some(function (c) { return c.name === key; })) {
    contacts.push({ name: key, isGroup: false }); // someone new wrote to me: add them to my list
  }

  if (!chatLogs[key]) {
    chatLogs[key] = [];
  }
  const already = chatLogs[key].some(function (m) {
    return m.id === msg.id;
  });
  if (already) {
    return;
  }
  let text = msg.body;
  if (cryptoKey) {
    text = cryptoModule.decrypt(cryptoKey, msg.body) || "[could not decrypt]";
  }
  if (leftGroups[key] && !isAddingMe(text)) {
    return; // I left this group: ignore everything except being added back
  }
  if (text.startsWith(GROUP_PREFIX)) {
    applyGroupNotice(msg.receiver, text, true);
    return;
  }
  if (text.startsWith(GPIC_PREFIX)) {
    applyGroupPhotoNotice(msg.receiver, text, msg.timestamp);
    refreshProfileViews();
    return;
  }
  if (text.startsWith(PFP_PREFIX)) {
    applyPhotoNotice(msg.sender, text, msg.timestamp);
    refreshProfileViews();
    return;
  }
  if (applyHidden(key, msg.sender, text, false, msg.timestamp)) {
    return;
  }
  const parsed = splitReply(text);
  if (deletedIds[msg.id]) {
    return;
  }
  if (hiddenChats[key]) {
    delete hiddenChats[key]; // a deleted chat comes back with its next message
    saveProfile();
  }
  chatLogs[key].push({ id: msg.id, text: parsed.text, image: parsed.image, poll: parsed.poll, votes: parsed.poll ? {} : undefined, forwarded: parsed.forwarded, vanish: parsed.vanish, reply: parsed.reply, mine: false, sender: msg.sender, time: Date.now() });
  flagIfDeleted(chatLogs[key][chatLogs[key].length - 1]); // the delete may have arrived first

  if (key === currentContact && !chatScreen.classList.contains("hidden")) {
    renderMessages();
  } else {
    unread[key] = (unread[key] || 0) + 1;
    if (mentionsMe(parsed.text, key)) {
      mentioned[key] = true;
    }
    renderChatList();
    if (!muted[key]) {
      showBanner(key, msg.sender, parsed.text);
    }
  }
  if (key === currentContact) {
    sendSeen(key); // she is looking at the chat: tell the other person it was read
  }
}

function showLoginError(text) {
  const el = document.getElementById("login-error");
  el.textContent = text;
  el.classList.remove("ok");
  if (text) { shakeCard("login-screen"); }
}

async function startSession(isRegister) {
  const name = nameInput.value.trim();
  const password = document.getElementById("password-input").value;

  if (name === "" || password === "") {
    showLoginError("Please enter a username and password");
    return;
  }
  if (document.getElementById("passphrase-input").value === "") {
    showLoginError("Enter the encryption passphrase (the same on every phone)");
    return;
  }
  showLoginError("");

  if (isRegister) {
    const reg = await authRequest("/api/register", name, password);
    if (reg.error) {
      showLoginError(reg.error);
      return;
    }
  }

  const result = await authRequest("/api/login", name, password);
  if (result.error) {
    showLoginError(result.error);
    return;
  }

  myName = name;
  loadProfile(myName);
  setAvatar(document.getElementById("me-avatar"), myName);
  authToken = result.token;
  const pass = document.getElementById("passphrase-input").value;
  cryptoKey = pass ? cryptoModule.deriveKey(pass) : null;
  document.getElementById("encryption-chip").textContent = cryptoKey ? "Encrypted" : "Not encrypted";
  document.getElementById("encryption-chip").classList.toggle("off", !cryptoKey);
  connect();
  welcomeText.textContent = "Chats";
  showSkeleton();
  listEnter = true;
  renderChatList();
  loginScreen.classList.add("hidden");
  chatListScreen.classList.remove("hidden");
}

button.addEventListener("click", function () {
  startSession(false);
});

function showRegisterError(text) {
  document.getElementById("register-error").textContent = text;
  if (text) { shakeCard("register-screen"); }
}

document.getElementById("register-button").addEventListener("click", function () {
  showLoginError("");
  showRegisterError("");
  loginScreen.classList.add("hidden");
  registerScreen.classList.remove("hidden");
});

document.getElementById("back-to-login-button").addEventListener("click", function () {
  registerScreen.classList.add("hidden");
  loginScreen.classList.remove("hidden");
});

document.getElementById("create-account-button").addEventListener("click", async function () {
  const name = document.getElementById("reg-name-input").value.trim();
  const password = document.getElementById("reg-password-input").value;
  const confirm = document.getElementById("reg-confirm-input").value;

  if (name === "" || password === "") {
    showRegisterError("Please enter a username and password");
    return;
  }
  if (password !== confirm) {
    showRegisterError("Passwords do not match");
    return;
  }
  showRegisterError("");

  const reg = await authRequest("/api/register", name, password);
  if (reg.error) {
    showRegisterError(reg.error);
    return;
  }

  document.getElementById("reg-name-input").value = "";
  document.getElementById("reg-password-input").value = "";
  document.getElementById("reg-confirm-input").value = "";
  nameInput.value = name;
  registerScreen.classList.add("hidden");
  loginScreen.classList.remove("hidden");
  const note = document.getElementById("login-error");
  note.textContent = "Account created. Please log in.";
  note.classList.add("ok");
});

// Eye button: show or hide the password in the field next to it.
document.querySelectorAll(".eye").forEach(function (eye) {
  eye.addEventListener("click", function () {
    const input = eye.previousElementSibling;
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    eye.classList.toggle("on", show);
  });
});

// Log out: close the connection for good and clear everything about this user.
document.getElementById("logout-button").addEventListener("click", function () {
  closeAllSheets();
  hideSkeleton(true);
  const old = socket;
  socket = null; // so the close handler does not try to reconnect
  if (old) {
    old.close();
  }
  clearProfile();
  photoSentTo = {};
  photoStamp = "0";
  resetPresence();
  Object.keys(chatPins).forEach(function (k) { delete chatPins[k]; });
  Object.keys(seenSent).forEach(function (k) { delete seenSent[k]; });
  endAddMode();
  Object.keys(lastActive).forEach(function (k) { delete lastActive[k]; });
  Object.keys(deletedAll).forEach(function (k) { delete deletedAll[k]; });
  myName = "";
  authToken = "";
  cryptoKey = null;
  currentContact = "";
  outbox.length = 0;
  Object.keys(chatLogs).forEach(function (k) { delete chatLogs[k]; });
  Object.keys(unread).forEach(function (k) { delete unread[k]; });
  contacts.splice(0, contacts.length, ...JSON.parse(JSON.stringify(initialContacts)));
  Object.keys(drafts).forEach(function (k) { delete drafts[k]; });
  messageInput.value = "";
  newLineIndex = -1;
  closeGroupInfo();
  searchText = "";
  document.getElementById("search-input").value = "";
  document.getElementById("password-input").value = "";
  document.getElementById("passphrase-input").value = "";
  chatList.innerHTML = "";
  messages.innerHTML = "";
  setStatus(false, "Offline");
  chatScreen.classList.add("hidden");
  newGroupScreen.classList.add("hidden");
  chatListScreen.classList.add("hidden");
  loginScreen.classList.remove("hidden");
  showLoginError("");
});

sendButton.addEventListener("click", function () {
  const text = messageInput.value;
  if (text === "") {
    return;
  }

  if (composeMode && composeMode.kind === "edit") {
    // editing an old message: send a hidden "edit" message and change my copy
    const target = findInChat(currentContact, composeMode.id);
    if (target && text.trim() !== "" && text !== target.text) {
      target.text = text;
      target.edited = true;
      sendHidden(currentContact, "~~ed~~" + target.id + "~~" + text);
    }
    composeMode = null;
    showComposeBar();
    messageInput.value = "";
    drafts[currentContact] = "";
    autosizeInput();
    renderMessages();
    renderChatList();
    return;
  }

  if (!chatLogs[currentContact]) {
    chatLogs[currentContact] = [];
  }
  const id = myName + "-" + Date.now();
  const reply = composeMode && composeMode.kind === "reply"
    ? { id: composeMode.id, snippet: composeMode.snippet }
    : null;
  const plain = wrapOut(reply ? "~~re~~" + reply.id + "~~" + reply.snippet + "~~" + text : text, currentContact);
  chatLogs[currentContact].push({ id: id, text: text, reply: reply, vanish: !!vanishOn[currentContact], status: "sending", mine: true, sender: myName, time: Date.now() });
  composeMode = null;
  showComposeBar();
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

  messageInput.value = "";
  drafts[currentContact] = "";
  autosizeInput();
});

document.querySelectorAll(".protocol").forEach(function (btn) {
  btn.addEventListener("click", function () {
    currentProtocol = Number(btn.dataset.protocol);
    document.querySelectorAll(".protocol").forEach(function (b) {
      b.classList.remove("active");
    });
    btn.classList.add("active");
        if (socket) {
      socket.close();
    }
  });
});

messageInput.addEventListener("keydown", function (event) {
  const isPhone = window.matchMedia("(pointer: coarse)").matches;
  if (event.key === "Enter" && !event.shiftKey && !isPhone) {
    event.preventDefault();
    sendButton.click();
  }
});

document.getElementById("search-input").addEventListener("input", function (event) {
  searchText = event.target.value;
  renderChatList();
});

document.querySelectorAll(".tab").forEach(function (tab) {
  tab.addEventListener("click", function () {
    currentTab = tab.textContent;
    document.querySelectorAll(".tab").forEach(function (t) {
      t.classList.remove("active");
    });
    tab.classList.add("active");
    listEnter = true;
    renderChatList();
  });
});

document.getElementById("test-button").addEventListener("click", function () {
  const n = Number(document.getElementById("test-count").value);
  sentTimes = {};
  latencies = [];
  for (let i = 1; i <= n; i++) {
    const id = myName + "-test-" + i + "-" + Date.now();
    sentTimes[id] = performance.now();
    const text = "test " + i;
    if (!chatLogs[currentContact]) {
      chatLogs[currentContact] = [];
    }
    chatLogs[currentContact].push({ id: id, text: text, status: "sending", mine: true, time: Date.now() });
    sendToServer({
      type: "msg",
      id: id,
      sender: myName,
      receiver: currentContact,
      timestamp: Date.now(),
      body: cryptoKey ? cryptoModule.encrypt(cryptoKey, text) : text,
    });
  }
  stickNext = true;
  renderMessages();
});

function buildMemberPicker() {
  memberPicker.innerHTML = "";
  contacts
    .filter(function (c) { return !c.isGroup && c.name !== myName; })
    .forEach(function (c) {
      const chip = document.createElement("button");
      chip.className = "member-chip";
      chip.textContent = displayName(c.name, "");
      chip.dataset.name = c.name;
      chip.addEventListener("click", function () {
        chip.classList.toggle("selected");
      });
      memberPicker.appendChild(chip);
    });
}

document.getElementById("new-group-button").addEventListener("click", function () {
  buildMemberPicker();
  chatListScreen.classList.add("hidden");
  newGroupScreen.classList.remove("hidden");
});

document.getElementById("cancel-group-button").addEventListener("click", function () {
  const wasAdding = !!addingTo;
  endAddMode();
  newGroupScreen.classList.add("hidden");
  if (!wasAdding) {
    chatListScreen.classList.remove("hidden");
  }
});

document.getElementById("create-group-button").addEventListener("click", function () {
  if (addingTo) {
    const picked = Array.from(memberPicker.querySelectorAll(".member-chip.selected")).map(function (el) { return el.dataset.name; });
    if (picked.length === 0) {
      toast("Pick at least one person");
      return;
    }
    const target = addingTo;
    endAddMode();
    newGroupScreen.classList.add("hidden");
    addMembersToGroup(target, picked);
    openInfo(target);
    return;
  }
  const groupName = document.getElementById("group-name-input").value.trim();
  const members = Array.from(memberPicker.querySelectorAll(".member-chip.selected"))
    .map(function (el) { return el.dataset.name; });

  if (groupName === "") {
    fieldError(document.getElementById("group-name-input"), "Give the group a name");
    return;
  }
  if (groupName.includes("|")) {
    fieldError(document.getElementById("group-name-input"), "The name cannot contain the | sign");
    return;
  }
  if (members.length === 0) {
    toast("Pick at least one member");
    return;
  }

  contacts.push({ name: groupName, isGroup: true, members: members });
  delete chatWalls[groupName]; // a new group starts with my default wallpaper
  delete chatStyle[groupName];
  delete leftGroups[groupName];
  markFresh(groupName);
  joinGroup(groupName, members);
  sendGroupNotice(groupName, members);
  document.getElementById("group-name-input").value = "";
  newGroupScreen.classList.add("hidden");
  chatListScreen.classList.remove("hidden");
  renderChatList();
});

function fitChatToScreen() {
  const vv = window.visualViewport;
  const keyboardOpen = vv.height < window.innerHeight * 0.75;
  document.body.classList.toggle("typing", keyboardOpen);
  if (keyboardOpen) {
    chatScreen.style.top = vv.offsetTop + "px";
    chatScreen.style.height = vv.height + "px";
    messages.scrollTop = messages.scrollHeight;
  } else {
    chatScreen.style.top = "";
    chatScreen.style.height = "";
  }
}

if (window.visualViewport) {
  window.visualViewport.addEventListener("resize", fitChatToScreen);
  window.visualViewport.addEventListener("scroll", fitChatToScreen);
}

function backToLogin() {
  chatScreen.classList.add("hidden");
  chatListScreen.classList.add("hidden");
  newGroupScreen.classList.add("hidden");
  loginScreen.classList.remove("hidden");
  showLoginError("Please log in again");
}

function findLogged(id) {
  for (const key in chatLogs) {
    const found = chatLogs[key].find(function (m) {
      return m.id === id;
    });
    if (found) {
      return found;
    }
  }
  return null;
}

function removeFromOutbox(id) {
  const pos = outbox.findIndex(function (m) {
    return m.id === id;
  });
  if (pos !== -1) {
    outbox.splice(pos, 1);
  }
}

function handleAck(msg) {
  removeFromOutbox(msg.id);

  if (sentTimes[msg.id] !== undefined) {
    latencies.push(performance.now() - sentTimes[msg.id]);
    delete sentTimes[msg.id];
    const avg = latencies.reduce(function (a, b) { return a + b; }, 0) / latencies.length;
    document.getElementById("test-result").textContent =
      latencies.length + " done, avg " + avg.toFixed(1) + " ms";
  }

  const found = findLogged(msg.id);
  if (found) {
    found.status = "delivered";
  }
  scheduleRender();
}

function handleError(msg) {
  removeFromOutbox(msg.id);
  const found = findLogged(msg.id);
  if (found) {
    found.status = "failed";
    found.error = msg.body;
  }
  scheduleRender();
}

backButton.addEventListener("click", function () {
  newLineIndex = -1;
  closeGroupInfo();
  closeChatSearch();
  composeMode = null;
  showComposeBar();
  closeActionSheet();
  purgeVanish(currentContact);
  renderChatList();
  chatScreen.classList.add("hidden");
  chatListScreen.classList.remove("hidden");
});

function joinGroup(name, members) {
  if (leftGroups[name]) {
    return; // I left this group: do not join it again
  }
  sendToServer({
    type: "join",
    id: myName + "-join-" + name + "-" + Date.now(),
    sender: myName,
    receiver: name,
    timestamp: Date.now(),
    body: (members || []).join(","),
  });
}

function updateSubtitle() {
  const contact = contacts.find(function (c) {
    return c.name === currentContact;
  });
  const subtitle = document.getElementById("chat-subtitle");
  if (contact && contact.isGroup && contact.members) {
    subtitle.textContent = contact.members.map(function (n) { return displayName(n, currentContact); }).concat("You").join(", ");
    subtitle.classList.remove("is-online");
  } else {
    const text = contact ? presenceText(currentContact) : "";
    subtitle.textContent = text;
    subtitle.classList.toggle("is-online", text === "Online");
  }
}

document.getElementById("new-chat-button").addEventListener("click", function () {
  const input = document.getElementById("new-chat-input");
  const name = input.value.trim();
  if (name === "" || name === myName) {
    return;
  }
  if (!contacts.some(function (c) { return c.name === name; })) {
    contacts.push({ name: name, isGroup: false });
  }
  input.value = "";
  openChat(name);
});

messageInput.addEventListener("input", function () {
  drafts[currentContact] = messageInput.value;
  autosizeInput();
});

messages.addEventListener("scroll", function () {
  if (isNearBottom()) {
    awayCount = 0;
  }
  updateScrollButton();
});

document.getElementById("scroll-down").addEventListener("click", function () {
  awayCount = 0;
  messages.scrollTo({ top: messages.scrollHeight, behavior: "smooth" });
});

function closeGroupInfo() {
  document.getElementById("group-info").classList.add("hidden");
}

let infoChat = ""; // the chat the info sheet belongs to (nicknames only live inside one chat)
let infoTarget = ""; // whose info sheet is open: the chat itself, or a member picked from its list

// Redraw everything that shows names or pictures after a nickname / picture / theme change.
function refreshProfileViews() {
  renderChatList();
  setAvatar(document.getElementById("me-avatar"), myName);
  if (currentContact !== "" && !chatScreen.classList.contains("hidden")) {
    chatTitle.textContent = displayName(currentContact);
    setAvatar(chatAvatar, currentContact);
    renderMessages();
  }
}

function openInfo(name, chat) {
  if (!name) {
    return;
  }
  infoTarget = name;
  infoChat = chat === undefined ? name : chat;
  const contact = contacts.find(function (c) { return c.name === name; });
  const isGroup = !!(contact && contact.isGroup);
  setAvatar(document.getElementById("group-info-avatar"), name);
  document.getElementById("group-info-name").textContent = displayName(name, infoChat);
  document.getElementById("nickname-input").value = nicknames[nickKey(name, infoChat)] || "";
  setTile("pin-button", pinned[name] ? "Pinned" : "Pin chat", pinned[name], pinned[name] ? "unpin" : "pin");
  setTile("vanish-button", "Disappearing messages", vanishOn[name]);
  const nickVal = nicknames[nickKey(name, infoChat)] || "";
  document.getElementById("nickname-value").textContent = nickVal || "Not set";
  document.getElementById("nickname-editor").classList.add("hidden");
  document.getElementById("pin-button").classList.toggle("hidden", !contacts.some(function (c) { return c.name === name; }));
  const list = document.getElementById("group-info-members");
  list.innerHTML = "";
  const count = document.getElementById("group-info-count");

  if (isGroup) {
    const people = [{ name: myName, you: true }].concat(
      (contact.members || []).map(function (n) { return { name: n, you: false }; })
    );
    count.textContent = people.length + (people.length === 1 ? " member" : " members");
    people.forEach(function (p) {
      const li = document.createElement("li");
      li.className = "member-row";
      const av = document.createElement("div");
      av.className = "avatar";
      setAvatar(av, p.name);
      const nm = document.createElement("div");
      nm.className = "name";
      nm.textContent = p.you ? displayName(p.name, "") + " (you)" : displayName(p.name, contact.name);
      li.appendChild(av);
      li.appendChild(nm);
      if (!p.you) {
        li.classList.add("tappable");
        li.addEventListener("click", function () { openInfo(p.name, contact.name); }); // tap a member to give a nickname
      }
      list.appendChild(li);
    });
  } else {
    count.textContent = "@" + name;
  }
  setTile("mute-button", muted[name] ? "Unmute" : "Mute", muted[name], muted[name] ? "bell" : "bell-off");
  document.getElementById("info-photo-hint").textContent = isGroup ? "A new group picture is shown to everyone in the group." : "Only you see this picture.";
  const own = infoChat === name; // the chat's own sheet (not a member picked from a group)
  ["info-tiles", "privacy-card", "privacy-heading", "chat-theme-button"].forEach(function (id) {
    document.getElementById(id).classList.toggle("hidden", !own);
  });
  document.getElementById("group-info-members").classList.toggle("hidden", !isGroup);
  if (own) {
    fillMedia(name);
  } else {
    document.getElementById("media-section").classList.add("hidden");
  }
  refreshGroupDetails(name, own && isGroup);
  document.getElementById("group-info").classList.remove("hidden");
}

document.getElementById("chat-title-box").addEventListener("click", function () {
  openInfo(currentContact);
});
document.getElementById("group-info-close").addEventListener("click", closeGroupInfo);

document.getElementById("nickname-toggle").addEventListener("click", function () {
  const ed = document.getElementById("nickname-editor");
  ed.classList.toggle("hidden");
  if (!ed.classList.contains("hidden")) { document.getElementById("nickname-input").focus(); }
});

// "Search" on the info page: go back to the chat and open its search bar
document.getElementById("search-info-button").addEventListener("click", function () {
  closeGroupInfo();
  document.getElementById("chat-search-button").click();
});

document.getElementById("nickname-save").addEventListener("click", function () {
  setNickname(infoTarget, document.getElementById("nickname-input").value, infoChat);
  refreshProfileViews();
  const keepTarget = infoTarget;
  const keepChat = infoChat;
  openInfo(keepTarget, keepChat);
  const btn = document.getElementById("nickname-save");
  btn.textContent = "Saved";
  setTimeout(function () { btn.textContent = "Save"; }, 1200);
});

document.getElementById("pin-button").addEventListener("click", function () {
  togglePin(infoTarget);
  setTile("pin-button", pinned[infoTarget] ? "Pinned" : "Pin chat", pinned[infoTarget], pinned[infoTarget] ? "unpin" : "pin");
  renderChatList();
});

// The four quick buttons on the info page: label, icon and an "on" highlight.
function setTile(id, text, on, icon) {
  const b = document.getElementById(id);
  if (!b) { return; }
  b.querySelector("span").textContent = text;
  b.classList.toggle("on", !!on);
  if (icon) { b.querySelector("use").setAttribute("href", "#i-" + icon); }
}

function isGroupName(name) {
  return contacts.some(function (c) { return c.name === name && c.isGroup; });
}

// Changing a group's picture changes it for every member; for a person it is only my own view of them.
function changeInfoPhoto(picture) {
  if (isGroupName(infoTarget)) {
    delete sharedPhotos[infoTarget];
    setPhoto(infoTarget, picture);
    sendGroupPhoto(infoTarget);
    toast(picture ? "Group picture changed for everyone" : "Group picture removed for everyone");
  } else {
    setPhoto(infoTarget, picture);
  }
  refreshProfileViews();
  openInfo(infoTarget, infoChat);
}

document.getElementById("info-photo-button").addEventListener("click", function () {
  pickPhoto(changeInfoPhoto);
});

document.getElementById("info-photo-remove").addEventListener("click", function () {
  if (isGroupName(infoTarget)) {
    delete sharedPhotos[infoTarget];
  }
  changeInfoPhoto(null);
});

// ---------- my profile: picture and color theme ----------

function drawProfileSheet() {
  syncDnd();
  drawWallpaperOptions();
  setAvatar(document.getElementById("profile-avatar"), myName);
  document.getElementById("profile-name").textContent = myName;
  const now = currentTheme();
  const box = document.getElementById("theme-swatches");
  box.innerHTML = "";
  THEMES.forEach(function (t) {
    const sw = document.createElement("button");
    sw.className = "swatch" + (t.id === now.theme ? " selected" : "");
    sw.style.background = t.color;
    sw.setAttribute("aria-label", t.label);
    const label = document.createElement("span");
    label.textContent = t.label;
    sw.appendChild(label);
    sw.addEventListener("click", function () {
      applyTheme(t.id, currentTheme().mode);
      drawProfileSheet();
      refreshProfileViews();
    });
    box.appendChild(sw);
  });
  // lots more colors: the whole app is re-colored from the one you pick
  const grid = document.getElementById("theme-grid");
  grid.innerHTML = "";
  MORE_COLORS.forEach(function (hex) {
    const dot = document.createElement("button");
    dot.type = "button";
    dot.className = "theme-dot" + (now.theme === "custom" && (now.color || "").toLowerCase() === hex ? " selected" : "");
    dot.style.background = hex;
    dot.setAttribute("aria-label", hex);
    dot.addEventListener("click", function () {
      applyTheme("custom", currentTheme().mode, hex);
      drawProfileSheet();
      refreshProfileViews();
    });
    grid.appendChild(dot);
  });

  document.getElementById("mode-dark").classList.toggle("active", now.mode === "dark");
  document.getElementById("mode-light").classList.toggle("active", now.mode === "light");
}

document.getElementById("me-avatar").addEventListener("click", function () {
  drawProfileSheet();
  document.getElementById("profile-sheet").classList.remove("hidden");
});

document.getElementById("profile-close").addEventListener("click", function () {
  document.getElementById("profile-sheet").classList.add("hidden");
});

["dark", "light"].forEach(function (mode) {
  document.getElementById("mode-" + mode).addEventListener("click", function () {
    applyTheme(currentTheme().theme, mode, currentTheme().color);
    drawProfileSheet();
    refreshProfileViews();
  });
});

document.getElementById("profile-photo-button").addEventListener("click", function () {
  pickPhoto(function (picture) {
    setPhoto(myName, picture);
    photoSentTo = {};
    photoStamp = Date.now().toString(36);
    sendMyPhoto();
    refreshProfileViews();
    drawProfileSheet();
  });
});

document.getElementById("profile-photo-remove").addEventListener("click", function () {
  setPhoto(myName, null);
  photoSentTo = { removed: true };
  photoStamp = Date.now().toString(36);
  sendMyPhoto();
  refreshProfileViews();
  drawProfileSheet();
});

// ---------- search inside a chat ----------

const chatSearch = { open: false, query: "", index: 0 };

function updateSearchCount() {
  const total = messages.querySelectorAll("mark").length;
  const label = document.getElementById("chat-search-count");
  if (!chatSearch.open || chatSearch.query.trim() === "") {
    label.textContent = "";
  } else {
    label.textContent = total === 0 ? "0" : chatSearch.index + 1 + "/" + total;
  }
}

// Wraps every match in <mark>. Called after each redraw of the messages.
function highlightMatches() {
  const q = chatSearch.query.trim().toLowerCase();
  if (!chatSearch.open || q === "") {
    updateSearchCount();
    return;
  }
  messages.querySelectorAll(".body-text").forEach(function (div) {
    const text = div.textContent;
    const lower = text.toLowerCase();
    if (!lower.includes(q)) {
      return;
    }
    div.textContent = "";
    let from = 0;
    let at = lower.indexOf(q, from);
    while (at !== -1) {
      div.append(text.slice(from, at));
      const mark = document.createElement("mark");
      mark.textContent = text.slice(at, at + q.length);
      div.appendChild(mark);
      from = at + q.length;
      at = lower.indexOf(q, from);
    }
    div.append(text.slice(from));
  });
  const marks = messages.querySelectorAll("mark");
  if (chatSearch.index >= marks.length) {
    chatSearch.index = Math.max(0, marks.length - 1);
  }
  marks.forEach(function (m, i) {
    m.classList.toggle("current", i === chatSearch.index);
  });
  updateSearchCount();
}

// Moves to the next (+1) or previous (-1) match and scrolls it into the middle.
function jumpToMatch(step) {
  const marks = messages.querySelectorAll("mark");
  if (marks.length === 0) {
    updateSearchCount();
    return;
  }
  chatSearch.index = (chatSearch.index + step + marks.length) % marks.length;
  marks.forEach(function (m, i) {
    m.classList.toggle("current", i === chatSearch.index);
  });
  const here = marks[chatSearch.index];
  messages.scrollTop =
    here.getBoundingClientRect().top - messages.getBoundingClientRect().top +
    messages.scrollTop - messages.clientHeight / 2;
  updateScrollButton();
  updateSearchCount();
}

function closeChatSearch() {
  chatSearch.open = false;
  chatSearch.query = "";
  chatSearch.index = 0;
  document.getElementById("chat-search-bar").classList.add("hidden");
  document.getElementById("chat-search-input").value = "";
  document.getElementById("chat-search-count").textContent = "";
}

document.getElementById("chat-search-button").addEventListener("click", function () {
  chatSearch.open = true;
  document.getElementById("chat-search-bar").classList.remove("hidden");
  document.getElementById("chat-search-input").focus();
});

document.getElementById("chat-search-input").addEventListener("input", function (event) {
  chatSearch.query = event.target.value;
  chatSearch.index = 0;
  renderMessages();
  jumpToMatch(0);
});

document.getElementById("chat-search-input").addEventListener("keydown", function (event) {
  if (event.key === "Enter") {
    event.preventDefault();
    jumpToMatch(event.shiftKey ? -1 : 1);
  }
});

document.getElementById("chat-search-next").addEventListener("click", function () { jumpToMatch(1); });
document.getElementById("chat-search-prev").addEventListener("click", function () { jumpToMatch(-1); });

document.getElementById("chat-search-close").addEventListener("click", function () {
  closeChatSearch();
  renderMessages();
});

// Adds every registered user (except me) to the chat list.
// Runs on every connect and every 10 s, so people who register later show up too.
async function loadUsers() {
  if (!authToken) {
    return;
  }
  loadOnline(); // who is connected right now (see extras.js)
  try {
    const res = await fetch(apiBase() + "/api/users?token=" + encodeURIComponent(authToken));
    if (!res.ok) {
      return;
    }
    const data = await res.json();
    let added = false;
    const firstTime = knownUsers.length === 0; // the very first list is just the starting point: nobody in it is "new"
    let learned = false;
    (data.users || []).forEach(function (name) {
      if (name === myName) {
        return;
      }
      if (!knownUsers.includes(name)) {
        knownUsers.push(name);
        learned = true;
        if (!firstTime && !chatLogs[name]) {
          fresh[name] = Date.now(); // somebody who registered after I last looked
        }
      }
      if (!contacts.some(function (c) { return c.name === name; })) {
        contacts.push({ name: name, isGroup: false });
        added = true;
      }
    });
    if (learned) {
      saveProfile();
    }
    if (added || learned) {
      renderChatList();
    }
    sendMyPhoto();
  } catch (e) {
    console.log("Could not load users");
  }
}
setInterval(loadUsers, 10000);

async function loadHistory() {
  try {
    const res = await fetch(
      apiBase() + "/api/history?user=" + encodeURIComponent(myName) +
      "&token=" + encodeURIComponent(authToken)
    );
    if (!res.ok) {
      return;
    }
    const data = await res.json();
    (data.messages || []).forEach(function (m) {
      if (String(m.id).startsWith(TYPING_ID)) {
        return; // old typing signals saved by the server: not messages
      }
      const mine = m.sender === myName;
      const key = (mine || m.isGroup) ? m.receiver : m.sender;
      if (!chatLogs[key]) {
        chatLogs[key] = [];
      }
      if (chatLogs[key].some(function (x) { return x.id === m.id; })) {
        return;
      }
      let text = m.body;
      if (cryptoKey) {
        text = cryptoModule.decrypt(cryptoKey, m.body) || "[could not decrypt]";
      }
      if (leftGroups[key] && !isAddingMe(text)) {
        return;
      }
      if (text.startsWith(GROUP_PREFIX)) {
        applyGroupNotice(m.receiver, text);
        return;
      }
      if (text.startsWith(GPIC_PREFIX)) {
        applyGroupPhotoNotice(m.receiver, text, m.timestamp);
        return;
      }
      if (text.startsWith(PFP_PREFIX)) {
        applyPhotoNotice(m.sender, text, m.timestamp);
        return;
      }
      if (text.startsWith(VAN_PREFIX)) {
        return; // vanish messages never come back from history
      }
      if (applyHidden(key, m.sender, text, true, m.timestamp)) {
        return;
      }
      const parsed = splitReply(text);
      if (m.timestamp <= (clearedAt[key] || 0)) {
        return; // I cleared this chat after that message
      }
      if (deletedIds[m.id]) {
        return;
      }
      chatLogs[key].push({ id: m.id, text: parsed.text, image: parsed.image, poll: parsed.poll, votes: parsed.poll ? {} : undefined, forwarded: parsed.forwarded, vanish: parsed.vanish, reply: parsed.reply, mine: mine, sender: m.sender, time: m.timestamp, status: "delivered" });
      flagIfDeleted(chatLogs[key][chatLogs[key].length - 1]);
      if (!contacts.some(function (c) { return c.name === key; })) {
        contacts.push({ name: key, isGroup: !!m.isGroup, members: [] });
      }
    });
    renderChatList();
    renderMessages();
  } catch (e) {
    console.log("No history yet");
  } finally {
    hideSkeleton();
  }
}