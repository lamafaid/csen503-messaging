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
    const preview = document.createElement("div");
    preview.className = "preview";
    preview.textContent = "Tap to open the chat";
    info.appendChild(nameEl);
    info.appendChild(preview);
    li.appendChild(info);

    const log = chatLogs[contactName] || [];
    const last = log[log.length - 1];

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
  messages.innerHTML = "";

  const log = chatLogs[currentContact] || [];
  const inGroup = contacts.some(function (c) {
    return c.isGroup && c.name === currentContact;
  });

  log.forEach(function (message, index) {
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

    if (message.mine) {
      const status = document.createElement("div");
      status.className = "status";
            if (message.status === "sending") {
        status.textContent = "Sending...";
      } else if (message.status === "failed") {
        status.textContent = "Failed: " + message.error;
      } else {
        status.textContent = "Delivered";
      }
      messages.appendChild(status);
    }
  });

  messages.appendChild(typingIndicator);
  messages.scrollTop = messages.scrollHeight;
}

function openChat(contactName) {
  currentContact = contactName;
  unread[contactName] = 0;
  chatTitle.textContent = contactName;

  const contact = contacts.find(function (c) { return c.name === contactName; });
  const subtitle = document.getElementById("chat-subtitle");
  if (contact && contact.isGroup && contact.members) {
    subtitle.textContent = contact.members.concat("You").join(", ");
  } else {
    subtitle.textContent = "";
  }

  chatAvatar.textContent = contactName[0];
  renderMessages();
  chatListScreen.classList.add("hidden");
  chatScreen.classList.remove("hidden");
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
  chatLogs[key].push({ id: msg.id, text: text, mine: false, sender: msg.sender, time: Date.now() });

  if (key === currentContact && !chatScreen.classList.contains("hidden")) {
    renderMessages();
  } else {
    unread[key] = (unread[key] || 0) + 1;
    renderChatList();
  }
}

function showLoginError(text) {
  document.getElementById("login-error").textContent = text;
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
  connect();
  welcomeText.textContent = "Messages";
  renderChatList();
  loginScreen.classList.add("hidden");
  chatListScreen.classList.remove("hidden");
}

button.addEventListener("click", function () {
  startSession(false);
});

document.getElementById("register-button").addEventListener("click", function () {
  startSession(true);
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
  renderMessages();

  messageInput.value = "";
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
    sendToServer({
      type: "msg",
      id: id,
      sender: myName,
      receiver: currentContact,
      timestamp: Date.now(),
      body: cryptoKey ? cryptoModule.encrypt(cryptoKey, text) : text,
    });
  }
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
  if (members.length === 0) {
    alert("Pick at least one member");
    return;
  }

  contacts.push({ name: groupName, isGroup: true, members: members });
    joinGroup(groupName, members);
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
  renderMessages();
}

function handleError(msg) {
  removeFromOutbox(msg.id);
  const found = findLogged(msg.id);
  if (found) {
    found.status = "failed";
    found.error = msg.body;
  }
  renderMessages();
}

backButton.addEventListener("click", function () {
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