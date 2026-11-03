const loginScreen = document.getElementById("login-screen");
const chatListScreen = document.getElementById("chat-list-screen");
const nameInput = document.getElementById("name-input");
const button = document.getElementById("join-button");

button.addEventListener("click", function () {
  const name = nameInput.value;

  if (name === "") {
    alert("Please enter your name");
    return;
  }

  loginScreen.classList.add("hidden");
  chatListScreen.classList.remove("hidden");
});