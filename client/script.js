const loginScreen = document.getElementById("login-screen");
const chatListScreen = document.getElementById("chat-list-screen");
const nameInput = document.getElementById("name-input");
const button = document.getElementById("join-button");
const welcomeText = document.getElementById("welcome-text");
const contacts = ["Sara", "Omar", "Youssef"];
const chatList = document.getElementById("chat-list");

function renderChatList() { 
    chatList.intterHTML = "";
    contacts.forEach(function (contantname) {
        const li = document.createElement("li");
        li.textContent = contantname;
        chatList.appendChild(li);

    });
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