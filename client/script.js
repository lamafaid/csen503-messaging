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

const contacts = ["Sara", "Omar", "Youssef"];
const chatLogs = {};
let currentContact = "";

function renderChatList() {
  chatList.innerHTML = "";
  contacts.forEach(function (contactName) {
    const li = document.createElement("li");
    li.textContent = contactName;
    li.addEventListener("click", function () {
      openChat(contactName);
    });
    chatList.appendChild(li);
  });
}

function renderMessages() {
  messages.innerHTML = "";
  const log = chatLogs[currentContact] || [];
  log.forEach(function (text) {
    const bubble = document.createElement("div");
    bubble.textContent = text;
    messages.appendChild(bubble);
  });
}

function openChat(contactName) {
  currentContact = contactName;
  chatTitle.textContent = contactName;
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
  welcomeText.textContent = "Welcome, " + name;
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
  chatLogs[currentContact].push(text);
  renderMessages();

  messageInput.value = "";
});