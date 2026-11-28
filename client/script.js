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

const contacts = ["Lama", "Abdelrahman", "Farah", "Habiba", "Project Team"];
const chatLogs = {};
let currentContact = "";
let currentProtocol = 1;

function renderChatList() {
  chatList.innerHTML = "";
  contacts.forEach(function (contactName) {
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

  // Temporary demo message, to be removed once the real server works
  const demo = document.createElement("div");
  demo.className = "bubble received";
  demo.textContent = "Hey! This is a demo received message.";
  messages.appendChild(demo);

  const log = chatLogs[currentContact] || [];
  log.forEach(function (message, index) {
    const bubble = document.createElement("div");
    bubble.className = "bubble sent";
    if (index === log.length - 1) {
      bubble.classList.add("pop");
    }
    bubble.textContent = message.text;
    messages.appendChild(bubble);

    const status = document.createElement("div");
    status.className = "status";
    status.textContent = message.status === "sending" ? "Sending..." : "Delivered";
    messages.appendChild(status);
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

button.addEventListener("click", function () {
  const name = nameInput.value;

  if (name === "") {
    alert("Please enter your name");
    return;
  }
  welcomeText.textContent = "Messages";
  renderChatList();
  loginScreen.classList.add("hidden");
  chatListScreen.classList.remove("hidden");
});

backButton.addEventListener("click", function () {
  chatScreen.classList.add("hidden");
  chatListScreen.classList.remove("hidden");
});

function setTyping(on) {
  typingIndicator.classList.toggle("hidden", !on);
  messages.scrollTop = messages.scrollHeight;
}

sendButton.addEventListener("click", function () {
  const text = messageInput.value;
  if (text === "") {
    return;
  }

  if (!chatLogs[currentContact]) {
    chatLogs[currentContact] = [];
  }
  const message = { text: text, status: "sending" };
  chatLogs[currentContact].push(message);
  setTimeout(function () {
    message.status = "delivered";
    renderMessages();
    setTyping(true);
    setTimeout(function () {
      setTyping(false);
    }, 1500);
  }, 1000);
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