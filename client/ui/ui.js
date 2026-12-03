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

    const badge = document.createElement("span");
    badge.className = "badge";
    badge.textContent = "2";

    const meta = document.createElement("div");
    meta.className = "meta";
    const time = document.createElement("div");
    time.className = "time";
    time.textContent = "2 min";
    meta.appendChild(time);
    meta.appendChild(badge);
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

function renderMessages() {
  messages.innerHTML = "";

  const log = chatLogs[currentContact] || [];
  log.forEach(function (message, index) {
    const bubble = document.createElement("div");
    bubble.className = message.mine ? "bubble sent" : "bubble received";
    if (index === log.length - 1) {
      bubble.classList.add("pop");
    }
    bubble.textContent = message.text;
    messages.appendChild(bubble);

    if (message.mine) {
      const status = document.createElement("div");
      status.className = "status";
      status.textContent = message.status === "sending" ? "Sending..." : "Delivered";
      messages.appendChild(status);
    }
  });

  messages.appendChild(typingIndicator);
  messages.scrollTop = messages.scrollHeight;
}

function openChat(contactName) {
  currentContact = contactName;
  chatTitle.textContent = contactName;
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

  if (!chatLogs[msg.sender]) {
    chatLogs[msg.sender] = [];
  }
  const already = chatLogs[msg.sender].some(function (m) {
    return m.id === msg.id;
  });
  if (already) {
    return;
  }
  let text = msg.body;
if (cryptoKey) {
  text = cryptoModule.decrypt(cryptoKey, msg.body) || "[could not decrypt]";
}
chatLogs[msg.sender].push({ id: msg.id, text: text, mine: false });
  if (msg.sender === currentContact) {
    renderMessages();
  }
}

button.addEventListener("click", function () {
  const name = nameInput.value;

  if (name === "") {
    alert("Please enter your name");
    return;
  }
  myName = name;
  const pass = document.getElementById("passphrase-input").value;
  cryptoKey = pass ? cryptoModule.deriveKey(pass) : null;
  document.getElementById("encryption-chip").textContent = cryptoKey ? "Encrypted" : "Not encrypted";
  connect();
  welcomeText.textContent = "Messages";
  renderChatList();
  loginScreen.classList.add("hidden");
  chatListScreen.classList.remove("hidden");
});

backButton.addEventListener("click", function () {
  chatScreen.classList.add("hidden");
  chatListScreen.classList.remove("hidden");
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
  chatLogs[currentContact].push({ id: id, text: text, status: "sending", mine: true });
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
  });
});

messageInput.addEventListener("keydown", function (event) {
  if (event.key === "Enter" && !event.shiftKey) {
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

let sentTimes = {};
let latencies = [];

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

const newGroupScreen = document.getElementById("new-group-screen");

document.getElementById("new-group-button").addEventListener("click", function () {
  chatListScreen.classList.add("hidden");
  newGroupScreen.classList.remove("hidden");
});

document.getElementById("cancel-group-button").addEventListener("click", function () {
  newGroupScreen.classList.add("hidden");
  chatListScreen.classList.remove("hidden");
});

document.getElementById("create-group-button").addEventListener("click", function () {
  const groupName = document.getElementById("group-name-input").value.trim();
  const membersText = document.getElementById("group-members-input").value;

  if (groupName === "") {
    alert("Please enter a group name");
    return;
  }

  const members = membersText
    .split(",")
    .map(function (m) { return m.trim(); })
    .filter(function (m) { return m !== ""; });

  contacts.push({ name: groupName, isGroup: true, members: members });

  document.getElementById("group-name-input").value = "";
  document.getElementById("group-members-input").value = "";
  newGroupScreen.classList.add("hidden");
  chatListScreen.classList.remove("hidden");
  renderChatList();
});