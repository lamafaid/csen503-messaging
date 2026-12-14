// Personal settings: color theme, nicknames and profile pictures.
// Everything here is saved only in THIS browser (localStorage) and is never sent to the server,
// so nobody else sees your nicknames or pictures, and the network code is not involved.

const THEMES = [
  { id: "wine", label: "Wine", color: "#962a47" },
  { id: "ocean", label: "Ocean", color: "#1b6aa0" },
  { id: "forest", label: "Forest", color: "#2c7a52" },
  { id: "sunset", label: "Sunset", color: "#b34f12" },
  { id: "violet", label: "Violet", color: "#6a3fb8" },
];

let nicknames = {}; // username -> nickname I gave them
let photos = {};    // username -> picture I chose on this device (my own one is shared with others)
let starred = {};   // message id -> {chat, text, sender, time} (messages I starred)
let pinned = {};    // chat name -> true (chats I pinned to the top)
let sharedPhotos = {}; // username -> picture that person shared with me

function readStore(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch (e) {
    return null;
  }
}

function writeStore(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.log("Could not save", key);
  }
}

// ---------- theme ----------

function currentTheme() {
  const saved = readStore("chat-theme");
  const known = saved && THEMES.some(function (t) { return t.id === saved.theme; });
  if (known && (saved.mode === "dark" || saved.mode === "light")) {
    return saved;
  }
  return { theme: "wine", mode: "dark" };
}

function showTheme(theme, mode) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.mode = mode;
}

function applyTheme(theme, mode) {
  showTheme(theme, mode);
  writeStore("chat-theme", { theme: theme, mode: mode });
}

// Apply the saved theme immediately, before the page is drawn.
showTheme(currentTheme().theme, currentTheme().mode);

// ---------- nicknames and pictures (per logged-in user) ----------

function loadProfile(user) {
  const saved = readStore("chat-profile:" + user) || {};
  nicknames = saved.nicknames || {};
  Object.keys(nicknames).forEach(function (k) {
    if (!k.includes("|")) { // older saves: a nickname belonged to that person's own chat
      nicknames[k + "|" + k] = nicknames[k];
      delete nicknames[k];
    }
  });
  photos = saved.photos || {};
  sharedPhotos = saved.shared || {};
  pinned = saved.pinned || {};
  starred = saved.starred || {};
}

function saveProfile() {
  writeStore("chat-profile:" + myName, { nicknames: nicknames, photos: photos, shared: sharedPhotos, pinned: pinned, starred: starred });
}

function clearProfile() {
  nicknames = {};
  photos = {};
  sharedPhotos = {};
  pinned = {};
  starred = {};
}

// A nickname only exists inside one chat: key = "<chat>|<person>".
// displayName("Farah") = how that person shows in her own chat. displayName("Farah", "Team") = inside the group "Team".
// displayName("Farah", "") = no chat context, the real name.
function nickKey(name, chat) {
  return (chat === undefined ? name : chat) + "|" + name;
}

function displayName(name, chat) {
  return nicknames[nickKey(name, chat)] || name;
}

function toggleStar(message, chat) {
  if (starred[message.id]) {
    delete starred[message.id];
  } else {
    starred[message.id] = { chat: chat, text: message.text, sender: message.sender || "", mine: !!message.mine, time: message.time || Date.now() };
  }
  saveProfile();
}

function togglePin(name) {
  if (pinned[name]) {
    delete pinned[name];
  } else {
    pinned[name] = true;
  }
  saveProfile();
}

function setNickname(name, nick, chat) {
  const clean = nick.trim();
  const key = nickKey(name, chat);
  if (clean === "" || clean === name) {
    delete nicknames[key];
  } else {
    nicknames[key] = clean;
  }
  saveProfile();
}

function setPhoto(name, picture) {
  if (picture) {
    photos[name] = picture;
  } else {
    delete photos[name];
  }
  saveProfile();
}

// Fills a round avatar: the picture if there is one, otherwise the first letter.
function photoOf(name) {
  return photos[name] || sharedPhotos[name] || "";
}

// A picture another person sent me (empty text = they removed it).
function setSharedPhoto(name, picture) {
  if (picture) {
    sharedPhotos[name] = picture;
  } else {
    delete sharedPhotos[name];
  }
  saveProfile();
}

function setAvatar(el, name) {
  if (photoOf(name)) {
    el.style.backgroundImage = 'url("' + photoOf(name) + '")';
    el.classList.add("has-photo");
    el.textContent = "";
  } else {
    el.style.backgroundImage = "";
    el.classList.remove("has-photo");
    el.textContent = (displayName(name)[0] || "?").toUpperCase();
  }
}

// Opens the phone's gallery, shrinks the chosen picture to 96x96 and hands it back.
function pickPhoto(done) {
  const input = document.getElementById("photo-input");
  input.value = "";
  input.onchange = function () {
    const file = input.files[0];
    if (!file) {
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = function () {
      const size = 96;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const side = Math.min(img.width, img.height);
      canvas.getContext("2d").drawImage(
        img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size
      );
      URL.revokeObjectURL(url);
      done(canvas.toDataURL("image/jpeg", 0.75));
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      alert("Could not read that picture");
    };
    img.src = url;
  };
  input.click();
}
