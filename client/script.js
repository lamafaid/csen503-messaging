const loginScreen = document.getElementById("login-screen");
const chatListScreen = document.getElementById("chat-list-screen");
const nameInput = document.getElementById("name-input");
const button = document.getElementById("join-button");
const welcomeText = document.getElementById("welcome-text");
const contacts = ["Sara", "Omar", "Youssef"];
const chatList = document.getElementById("chat-list");
const chatScreen = document.getElementById("chat-screen");
const chatTitle = document.getElementById("chat-title");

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

function openChat(contactName) {
  chatTitle.textContent = contactName;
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

const backButton = document.getElementById("back-button");

backButton.addEventListener("click", function () {
  chatScreen.classList.add("hidden");
  chatListScreen.classList.remove("hidden");
});