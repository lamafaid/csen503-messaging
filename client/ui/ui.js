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

// Hidden "group created" message: carries the member list so every member's page
// can create the group (with all names) right away. It is never shown as a bubble.
const GROUP_PREFIX = "~~group~~";

function applyGroupNotice(groupName, text) {
  const names = text.slice(GROUP_PREFIX.length).split(",").filter(Boolean);
  let group = contacts.find(function (c) { return c.isGroup && c.name === groupName; });
  if (!group) {
    group = { name: groupName, isGroup: true, members: [] };
    contacts.push(group);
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

  const visible = contacts.filter(function (contact) {
    const matchesSearch = contact.name.toLowerCase().startsWith(searchText.toLowerCase());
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
  visible.sort(function (a, b) {
    return lastTime(b) - lastTime(a);
  });

  visible.forEach(function (contact) {
    const contactName = contact.name;
    const li = document.createElement("li");

    const info = document.createElement("div");
    info.className = "info";
    const nameEl = document.createElement("div");
    nameEl.className = "name";
    nameEl.textContent = contactName;
    const log = chatLogs[contactName] || [];
    const last = log[log.length - 1];

    const preview = document.createElement("div");
    preview.className = "preview";
    if (last) {
      let who = "";
      if (last.mine) {
        who = "You: ";
      } else if (contact.isGroup) {
        who = last.sender + ": ";
      }
      preview.textContent = who + last.text.replace(/\s+/g, " ");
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

    if (unread[contactName] > 0) {
      const badge = document.createElement("span");
      badge.className = "badge";
      badge.textContent = unread[contactName];
      meta.appendChild(badge);
    }

    li.appendChild(meta);

    const avatar = document.createElement("div");
    avatar.className = "avatar";
    avatar.textContent = contactName[0];
    li.prepend(avatar);

    li.addEventListener("click", function () {
      openChat(contactName);
    });
    chatList.appendChild(li);
  });

  const empty = document.getElementById("empty-state");
  if (visible.length === 0) {
    if (searchText !== "") {
      empty.textContent = "No chats match your search";
    } else if (currentTab === "Groups") {
      empty.textContent = "No groups yet. Tap New group to create one.";
    } else {
      empty.textContent = "No chats yet. Type a username above to start one.";
    }
    empty.classList.remove("hidden");
  } else {
    empty.classList.add("hidden");
  }
}

const nameColors = ["#e8b4b8", "#cfc3c4", "#d9a79a", "#b8c4d9", "#c9b8d9", "#a8d0b8"];

function senderColor(name) {
  let h = 0;
  for (let i = 0; i < name.length; i++) {
    h = (h * 31 + name.charCodeAt(i)) % nameColors.length;
  }
  return nameColors[h];
}

function renderMessages() {
  updateSubtitle();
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

    const bubble = document.createElement("div");
    bubble.className = message.mine ? "bubble sent" : "bubble received";
    if (index === log.length - 1) {
      bubble.classList.add("pop");
    }

    const showSender = !message.mine && inGroup;
    if (showSender) {
      const who = document.createElement("div");
      who.className = "sender-name";
      who.textContent = message.sender;
      who.style.color = senderColor(message.sender);
      bubble.appendChild(who);
    }

    const body = document.createElement("div");
    body.textContent = message.text;
    bubble.appendChild(body);

    const meta = document.createElement("div");
    meta.className = "msg-meta";
    const timeEl = document.createElement("span");
    timeEl.textContent = clockTime(when);
    meta.appendChild(timeEl);
    if (message.mine) {
      const state = message.status === "sending" || message.status === "failed" ? message.status : "delivered";
      const tickEl = document.createElement("span");
      tickEl.className = "tick " + state;
      tickEl.innerHTML = TICKS[state];
      meta.appendChild(tickEl);
    }
    bubble.appendChild(meta);

    if (showSender) {
      const row = document.createElement("div");
      row.className = "msg-row";
      const avatar = document.createElement("div");
      avatar.className = "mini-avatar";
      avatar.textContent = message.sender[0];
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

  if (stickNext || wasNear) {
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
}

function openChat(contactName) {
  currentContact = contactName;
  const log = chatLogs[contactName] || [];
  newLineCount = Math.min(unread[contactName] || 0, log.length);
  newLineIndex = newLineCount > 0 ? log.length - newLineCount : -1;
  unread[contactName] = 0;
  stickNext = true;
  jumpToLine = true;
  lastCount = log.length;
  awayCount = 0;
  closeGroupInfo();
  chatTitle.textContent = contactName;
  chatAvatar.textContent = contactName[0];

  chatListScreen.classList.add("hidden");
  chatScreen.classList.remove("hidden");
  messageInput.value = drafts[contactName] || "";
  autosizeInput();
  renderMessages();
}

function setTyping(on) {
  typingIndicator.classList.toggle("hidden", !on);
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
  if (text.startsWith(GROUP_PREFIX)) {
    applyGroupNotice(msg.receiver, text);
    return;
  }
  chatLogs[key].push({ id: msg.id, text: text, mine: false, sender: msg.sender, time: Date.now() });
  if (navigator.vibrate) {
    navigator.vibrate(60); // short buzz on phones that support it (Android; iPhone ignores it)
  }

  if (key === currentContact && !chatScreen.classList.contains("hidden")) {
    renderMessages();
  } else {
    unread[key] = (unread[key] || 0) + 1;
    renderChatList();
  }
}

function showLoginError(text) {
  const el = document.getElementById("login-error");
  el.textContent = text;
  el.classList.remove("ok");
}

async function startSession(isRegister) {
  const name = nameInput.value.trim();
  const password = document.getElementById("password-input").value;

  if (name === "" || password === "") {
    showLoginError("Please enter a username and password");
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
  authToken = result.token;
  const pass = document.getElementById("passphrase-input").value;
  cryptoKey = pass ? cryptoModule.deriveKey(pass) : null;
  document.getElementById("encryption-chip").textContent = cryptoKey ? "Encrypted" : "Not encrypted";
  document.getElementById("encryption-chip").classList.toggle("off", !cryptoKey);
  connect();
  welcomeText.textContent = "Messages";
  renderChatList();
  loginScreen.classList.add("hidden");
  chatListScreen.classList.remove("hidden");
}

button.addEventListener("click", function () {
  startSession(false);
});

function showRegisterError(text) {
  document.getElementById("register-error").textContent = text;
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
  const old = socket;
  socket = null; // so the close handler does not try to reconnect
  if (old) {
    old.close();
  }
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

  if (!chatLogs[currentContact]) {
    chatLogs[currentContact] = [];
  }
  const id = myName + "-" + Date.now();
  chatLogs[currentContact].push({ id: id, text: text, status: "sending", mine: true, time: Date.now() });
  sendToServer({
    type: "msg",
    id: id,
    sender: myName,
    receiver: currentContact,
    timestamp: Date.now(),
    body: cryptoKey ? cryptoModule.encrypt(cryptoKey, text) : text,
  });
  stickNext = true;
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
      chip.textContent = c.name;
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
  newGroupScreen.classList.add("hidden");
  chatListScreen.classList.remove("hidden");
});

document.getElementById("create-group-button").addEventListener("click", function () {
  const groupName = document.getElementById("group-name-input").value.trim();
  const members = Array.from(memberPicker.querySelectorAll(".member-chip.selected"))
    .map(function (el) { return el.textContent; });

  if (groupName === "") {
    alert("Please enter a group name");
    return;
  }
  if (groupName.includes("|")) {
    alert("Group name cannot contain |");
    return;
  }
  if (members.length === 0) {
    alert("Pick at least one member");
    return;
  }

  contacts.push({ name: groupName, isGroup: true, members: members });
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
  renderChatList();
  chatScreen.classList.add("hidden");
  chatListScreen.classList.remove("hidden");
});

function joinGroup(name, members) {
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
    subtitle.textContent = contact.members.concat("You").join(", ");
  } else {
    subtitle.textContent = "";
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

function openGroupInfo() {
  const contact = contacts.find(function (c) { return c.name === currentContact; });
  if (!contact || !contact.isGroup) {
    return;
  }
  const people = [{ name: myName, you: true }].concat(
    (contact.members || []).map(function (n) { return { name: n, you: false }; })
  );
  document.getElementById("group-info-avatar").textContent = contact.name[0];
  document.getElementById("group-info-name").textContent = contact.name;
  document.getElementById("group-info-count").textContent =
    people.length + (people.length === 1 ? " member" : " members");
  const list = document.getElementById("group-info-members");
  list.innerHTML = "";
  people.forEach(function (p) {
    const li = document.createElement("li");
    li.className = "member-row";
    const av = document.createElement("div");
    av.className = "avatar";
    av.textContent = p.name[0];
    const nm = document.createElement("div");
    nm.className = "name";
    nm.textContent = p.you ? p.name + " (you)" : p.name;
    li.appendChild(av);
    li.appendChild(nm);
    list.appendChild(li);
  });
  document.getElementById("group-info").classList.remove("hidden");
}

document.getElementById("chat-title-box").addEventListener("click", openGroupInfo);
document.getElementById("group-info-close").addEventListener("click", closeGroupInfo);

// Adds every registered user (except me) to the chat list.
// Runs on every connect and every 10 s, so people who register later show up too.
async function loadUsers() {
  if (!authToken) {
    return;
  }
  try {
    const res = await fetch(apiBase() + "/api/users?token=" + encodeURIComponent(authToken));
    if (!res.ok) {
      return;
    }
    const data = await res.json();
    let added = false;
    (data.users || []).forEach(function (name) {
      if (name !== myName && !contacts.some(function (c) { return c.name === name; })) {
        contacts.push({ name: name, isGroup: false });
        added = true;
      }
    });
    if (added) {
      renderChatList();
    }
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
      if (text.startsWith(GROUP_PREFIX)) {
        applyGroupNotice(m.receiver, text);
        return;
      }
      chatLogs[key].push({ id: m.id, text: text, mine: mine, sender: m.sender, time: m.timestamp, status: "delivered" });
      if (!contacts.some(function (c) { return c.name === key; })) {
        contacts.push({ name: key, isGroup: !!m.isGroup, members: [] });
      }
    });
    renderChatList();
    renderMessages();
  } catch (e) {
    console.log("No history yet");
  }
}