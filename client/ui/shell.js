// ---------- shell: screens, tab bar, new-chat sheet, menus, loading skeleton ----------
// Small helpers around the main screens. The chat logic itself lives in ui.js and extras.js.

function isShown(id) {
  return !document.getElementById(id).classList.contains("hidden");
}

// ----- which screen is showing (CSS reads body[data-screen]) -----

function updateShellState() {
  const auth = isShown("login-screen") || isShown("register-screen");
  let screen = "auth";
  if (!auth) {
    screen = isShown("chat-screen") ? "chat" : isShown("new-group-screen") ? "group" : "list";
  }
  document.body.dataset.screen = screen;
  document.body.classList.toggle("authed", !auth);

  const starredOpen = isShown("starred-sheet");
  const profileOpen = isShown("profile-sheet");
  document.getElementById("tab-chats").classList.toggle("active", !starredOpen && !profileOpen);
  document.getElementById("tab-starred").classList.toggle("active", starredOpen && !profileOpen);
  document.getElementById("tab-profile").classList.toggle("active", profileOpen);
}

(function () {
  const watcher = new MutationObserver(updateShellState);
  ["login-screen", "register-screen", "chat-list-screen", "new-group-screen", "chat-screen", "starred-sheet", "profile-sheet"]
    .forEach(function (id) {
      watcher.observe(document.getElementById(id), { attributes: true, attributeFilter: ["class"] });
    });
  updateShellState();
})();

// ----- login / register extras -----

function shakeCard(screenId) {
  const card = document.querySelector("#" + screenId + " .auth-card");
  if (!card) { return; }
  card.classList.remove("shake");
  void card.offsetWidth;
  card.classList.add("shake");
}

(function () {
  const input = document.getElementById("reg-password-input");
  const meter = document.getElementById("pw-strength");
  const label = document.getElementById("pw-strength-text");
  const words = ["", "Weak", "Okay", "Good", "Strong"];
  input.addEventListener("input", function () {
    const p = input.value;
    let score = 0;
    if (p.length >= 4) { score++; }
    if (p.length >= 8) { score++; }
    if (/[A-Z]/.test(p) && /[a-z]/.test(p)) { score++; }
    if (/[0-9]/.test(p) && /[^A-Za-z0-9]/.test(p)) { score++; }
    if (p === "") { score = 0; }
    meter.dataset.level = String(score);
    meter.classList.toggle("on", p !== "");
    label.textContent = words[score];
  });
  // Enter key submits the forms
  [["name-input", "join-button"], ["password-input", "join-button"], ["passphrase-input", "join-button"],
   ["reg-name-input", "create-account-button"], ["reg-password-input", "create-account-button"], ["reg-confirm-input", "create-account-button"],
   ["new-chat-input", "new-chat-button"]].forEach(function (pair) {
    document.getElementById(pair[0]).addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        document.getElementById(pair[1]).click();
      }
    });
  });
})();

// ----- skeleton rows while the chat list loads -----

let skeletonTimer = null;
let skeletonSince = 0;

function showSkeleton() {
  document.getElementById("chat-skeleton").classList.remove("hidden");
  skeletonSince = Date.now();
  clearTimeout(skeletonTimer);
  skeletonTimer = setTimeout(hideSkeleton, 4000); // never stay on forever (for example without a server)
}

function hideSkeleton(force) {
  const sk = document.getElementById("chat-skeleton");
  if (sk.classList.contains("hidden")) { return; }
  const shown = Date.now() - skeletonSince;
  if (force !== true && shown < 500) { // show the shimmer for at least a moment so it does not flash
    clearTimeout(skeletonTimer);
    skeletonTimer = setTimeout(function () { hideSkeleton(true); }, 500 - shown);
    return;
  }
  clearTimeout(skeletonTimer);
  sk.classList.add("hidden");
  if (typeof myName === "string" && myName !== "") {
    listEnter = true; // the real rows fade in one after the other
    renderChatList();
  }
}

// ----- sheets -----

const ALL_SHEETS = ["profile-sheet", "starred-sheet", "new-chat-sheet", "group-info", "action-sheet",
  "forward-sheet", "theme-sheet", "peek-sheet", "translate-sheet", "poll-sheet", "draw-sheet", "game-sheet", "event-new", "notes-sheet", "wb-sheet", "story-viewer", "story-new", "emoji-panel", "gif-panel", "ctx-menu", "image-viewer"];

function closeAllSheets() {
  ALL_SHEETS.forEach(function (id) {
    const el = document.getElementById(id);
    if (el) { el.classList.add("hidden"); }
  });
  closeChatTheme();
  closeChatTools();
  closeAttachMenu();
}

function closeNewChatSheet() {
  document.getElementById("new-chat-sheet").classList.add("hidden");
}

function openNewChatSheet() {
  document.getElementById("new-chat-sheet").classList.remove("hidden");
  if (FINE_POINTER) { document.getElementById("new-chat-input").focus(); }
}

(function () {
  document.getElementById("fab").addEventListener("click", openNewChatSheet);
  document.getElementById("header-new-chat").addEventListener("click", openNewChatSheet);
  document.getElementById("header-starred").addEventListener("click", function () {
    document.getElementById("starred-button").click();
  });
  document.getElementById("new-chat-sheet").addEventListener("click", function (event) {
    if (event.target.id === "new-chat-sheet") { closeNewChatSheet(); }
  });
  // runs before the real handler in ui.js: close the sheet only when a chat will really open
  document.getElementById("new-chat-button").addEventListener("click", function () {
    const name = document.getElementById("new-chat-input").value.trim();
    if (name !== "" && name !== myName) { setTimeout(closeNewChatSheet, 0); }
  });
  document.getElementById("new-group-button").addEventListener("click", closeNewChatSheet);

  // bottom tab bar (phone)
  document.getElementById("tab-chats").addEventListener("click", function () {
    ["profile-sheet", "starred-sheet", "new-chat-sheet"].forEach(function (id) {
      document.getElementById(id).classList.add("hidden");
    });
  });
  document.getElementById("tab-starred").addEventListener("click", function () {
    document.getElementById("profile-sheet").classList.add("hidden");
    document.getElementById("starred-button").click();
  });
  document.getElementById("tab-profile").addEventListener("click", function () {
    document.getElementById("starred-sheet").classList.add("hidden");
    document.getElementById("me-avatar").click();
  });
})();

// ----- chat header buttons -----

function closeChatTools() {
  document.getElementById("chat-tools").classList.add("hidden");
  document.getElementById("header-tools").classList.remove("on");
}

(function () {
  document.getElementById("header-vanish").addEventListener("click", function () {
    if (currentContact) { toggleVanish(currentContact); }
  });
  document.getElementById("header-info").addEventListener("click", function () {
    if (currentContact) { openInfo(currentContact); }
  });
  const tools = document.getElementById("header-tools");
  const badge = document.createElement("span");
  badge.className = "proto-badge";
  badge.textContent = "P" + currentProtocol;
  tools.appendChild(badge);
  tools.addEventListener("click", function (event) {
    event.stopPropagation();
    const panel = document.getElementById("chat-tools");
    const show = panel.classList.contains("hidden");
    panel.classList.toggle("hidden", !show);
    tools.classList.toggle("on", show);
  });
  document.querySelectorAll(".protocol").forEach(function (btn) {
    btn.addEventListener("click", function () { badge.textContent = "P" + btn.dataset.protocol; });
  });
  document.getElementById("chat-tools").addEventListener("click", function (event) { event.stopPropagation(); });
  document.addEventListener("click", function () { closeChatTools(); closeAttachMenu(); });
})();

// ----- the "+" menu next to the message box -----

function closeAttachMenu() {
  document.getElementById("attach-menu").classList.add("hidden");
  document.getElementById("plus-button").classList.remove("open");
}

(function () {
  const plus = document.getElementById("plus-button");
  const menu = document.getElementById("attach-menu");
  plus.addEventListener("click", function (event) {
    event.stopPropagation();
    const show = menu.classList.contains("hidden");
    menu.classList.toggle("hidden", !show);
    plus.classList.toggle("open", show);
  });
  menu.addEventListener("click", function (event) {
    if (event.target.closest("button")) { closeAttachMenu(); }
  });
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") { closeChatTools(); closeAttachMenu(); closeNewChatSheet(); }
  });
})();

// ----- pop-up menu at the mouse (right-click) -----

const ctxMenu = document.getElementById("ctx-menu");

function closeMenu() {
  ctxMenu.classList.add("hidden");
  ctxMenu.innerHTML = "";
}

function menuIcon(name) {
  return '<svg class="i" viewBox="0 0 24 24"><use href="#i-' + name + '"/></svg>';
}

function addMenuItem(menu, icon, label, fn, danger) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "ctx-item" + (danger ? " danger" : "");
  b.innerHTML = menuIcon(icon) + "<span></span>";
  b.querySelector("span").textContent = label;
  b.addEventListener("click", function (event) {
    event.stopPropagation();
    closeMenu();
    fn();
  });
  menu.appendChild(b);
}

// a red item that needs a second click before it does anything
function addConfirmItem(menu, icon, label, fn) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "ctx-item danger";
  b.innerHTML = menuIcon(icon) + "<span></span>";
  const span = b.querySelector("span");
  span.textContent = label;
  let armed = false;
  b.addEventListener("click", function (event) {
    event.stopPropagation();
    if (!armed) {
      armed = true;
      span.textContent = "Click again to confirm";
      return;
    }
    closeMenu();
    fn();
  });
  menu.appendChild(b);
}

function addMenuLine(menu) {
  const line = document.createElement("div");
  line.className = "ctx-line";
  menu.appendChild(line);
}

function showMenuAt(x, y) {
  ctxMenu.classList.remove("hidden");
  ctxMenu.style.left = "0px";
  ctxMenu.style.top = "0px";
  const r = ctxMenu.getBoundingClientRect();
  let left = x;
  let top = y;
  let flipX = false;
  let flipY = false;
  if (left + r.width > window.innerWidth - 8) { left = Math.max(8, x - r.width); flipX = true; }
  if (top + r.height > window.innerHeight - 8) { top = Math.max(8, y - r.height); flipY = true; }
  ctxMenu.style.left = left + "px";
  ctxMenu.style.top = top + "px";
  ctxMenu.style.transformOrigin = (flipX ? "right" : "left") + " " + (flipY ? "bottom" : "top");
  ctxMenu.classList.remove("pop-in");
  void ctxMenu.offsetWidth;
  ctxMenu.classList.add("pop-in");
}

// Runs the action-sheet button for this message (the code for each action is in extras.js).
function runAction(message, buttonId) {
  actionMessage = message;
  document.getElementById(buttonId).click();
}

function openMessageMenu(message, x, y) {
  closeMenu();
  if (message.deleted) { // nothing left to react to: only remove it from my own view
    addMenuItem(ctxMenu, "trash", "Delete for me", function () { runAction(message, "action-delete"); }, true);
    showMenuAt(x, y);
    return;
  }
  const row = document.createElement("div");
  row.className = "ctx-emojis";
  MENU_EMOJIS.forEach(function (e) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = e;
    if (message.reactions && message.reactions[myName] === e) { b.classList.add("mine"); }
    b.addEventListener("click", function (event) {
      event.stopPropagation();
      closeMenu();
      toggleReaction(message, e);
    });
    row.appendChild(b);
  });
  const more = document.createElement("button");
  more.type = "button";
  more.className = "more";
  more.innerHTML = menuIcon("plus");
  more.setAttribute("aria-label", "More emoji");
  more.addEventListener("click", function (event) {
    event.stopPropagation();
    closeMenu();
    openEmojiPanel(message);
  });
  row.appendChild(more);
  ctxMenu.appendChild(row);

  addMenuItem(ctxMenu, "reply", "Reply", function () { startReply(message); });
  if (!message.vanish && !message.poll) {
    addMenuItem(ctxMenu, "forward", "Forward", function () { runAction(message, "action-forward"); });
  }
  if (!message.vanish) {
    addMenuItem(ctxMenu, "star", starred[message.id] ? "Unstar" : "Star", function () { runAction(message, "action-star"); });
  }
  if (!message.image && !message.poll) {
    addMenuItem(ctxMenu, "copy", "Copy text", function () { runAction(message, "action-copy"); });
  }
  if (!message.image && !message.poll) {
    addMenuItem(ctxMenu, "globe", "Translate", function () { runAction(message, "action-translate"); });
  }
  if (message.mine && !message.image && !message.poll && message.status !== "sending" && message.status !== "failed") {
    addMenuItem(ctxMenu, "pencil", "Edit", function () { runAction(message, "action-edit"); });
  }
  if (canPinMessage(message)) {
    const isPinned = chatPins[currentContact] && chatPins[currentContact].id === message.id;
    addMenuItem(ctxMenu, "pin", isPinned ? "Unpin message" : "Pin message", function () { runAction(message, "action-pin"); });
  }
  addMenuItem(ctxMenu, "info", "Message info", function () {
    openActions(message);
    document.getElementById("action-info-button").click();
  });
  addMenuLine(ctxMenu);
  addMenuItem(ctxMenu, "trash", "Delete for me", function () { runAction(message, "action-delete"); }, true);
  if (canDeleteForAll(message)) {
    addMenuItem(ctxMenu, "trash", "Delete for everyone", function () { runAction(message, "action-delete-all"); }, true);
  }
  showMenuAt(x, y);
}

function openRowMenu(name, x, y) {
  closeMenu();
  addMenuItem(ctxMenu, "chat", "Open chat", function () { openChat(name); });
  addMenuItem(ctxMenu, "search", "Preview and manage", function () { openPeek(name); });
  addMenuItem(ctxMenu, pinned[name] ? "unpin" : "pin", pinned[name] ? "Unpin chat" : "Pin chat", function () {
    togglePin(name);
    renderChatList();
  });
  addMenuItem(ctxMenu, unread[name] > 0 ? "read" : "unread", unread[name] > 0 ? "Mark as read" : "Mark as unread", function () {
    unread[name] = unread[name] > 0 ? 0 : 1;
    renderChatList();
  });
  addMenuItem(ctxMenu, "palette", "Chat theme", function () { openChatTheme(name); });
  addMenuItem(ctxMenu, muted[name] ? "bell" : "bell-off", muted[name] ? "Unmute chat" : "Mute chat", function () { toggleMute(name); });
  addMenuItem(ctxMenu, "ghost", vanishOn[name] ? "Turn off vanish mode" : "Turn on vanish mode", function () { toggleVanish(name); });
  addMenuItem(ctxMenu, "info", "Chat info", function () {
    openChat(name);
    openInfo(name);
  });
  addMenuLine(ctxMenu);
  addConfirmItem(ctxMenu, "close", "Clear chat", function () { clearChat(name); });
  addConfirmItem(ctxMenu, "trash", "Delete chat", function () { deleteChat(name); });
  showMenuAt(x, y);
}

// Laptop: little pin / unread buttons on a chat row when the mouse is over it, and a right-click menu.
function addRowExtras(li, name) {
  if (!FINE_POINTER) { return; }
  const holder = li.querySelector(".row-inner") || li;
  const quick = document.createElement("div");
  quick.className = "row-quick";

  const pinBtn = document.createElement("button");
  pinBtn.type = "button";
  pinBtn.title = pinned[name] ? "Unpin chat" : "Pin chat";
  pinBtn.innerHTML = menuIcon(pinned[name] ? "unpin" : "pin");
  pinBtn.addEventListener("click", function (event) {
    event.stopPropagation();
    togglePin(name);
    renderChatList();
  });
  const readBtn = document.createElement("button");
  readBtn.type = "button";
  readBtn.title = unread[name] > 0 ? "Mark as read" : "Mark as unread";
  readBtn.innerHTML = menuIcon(unread[name] > 0 ? "read" : "unread");
  readBtn.addEventListener("click", function (event) {
    event.stopPropagation();
    unread[name] = unread[name] > 0 ? 0 : 1;
    renderChatList();
  });
  quick.appendChild(pinBtn);
  quick.appendChild(readBtn);
  holder.appendChild(quick);

  li.addEventListener("contextmenu", function (event) {
    event.preventDefault();
    openRowMenu(name, event.clientX, event.clientY);
  });
}

document.addEventListener("mousedown", function (event) {
  if (!ctxMenu.classList.contains("hidden") && !ctxMenu.contains(event.target)) { closeMenu(); }
});
window.addEventListener("resize", closeMenu);
window.addEventListener("blur", closeMenu);
document.addEventListener("scroll", closeMenu, true);

// Laptop: a dialog (profile, starred, new group) closes when you click on the dark area outside it.
document.addEventListener("mousedown", function (event) {
  if (window.innerWidth < 900) { return; }
  if (event.target.closest("#profile-sheet, #starred-sheet, #new-group-screen, #action-sheet, #forward-sheet, #poll-sheet, #translate-sheet, #emoji-panel, #gif-panel, #ctx-menu, #new-chat-sheet, #image-viewer, #banner, #toast")) { return; }
  ["profile-sheet", "starred-sheet"].forEach(function (id) {
    document.getElementById(id).classList.add("hidden");
  });
  if (isShown("new-group-screen")) { document.getElementById("cancel-group-button").click(); }
});

// Total unread messages: a badge on the Chats tab and a number in the browser tab title.
const BASE_TITLE = document.title;
function updateTabBadge() {
  let total = 0;
  Object.keys(unread).forEach(function (k) { if (!muted[k]) { total += unread[k] || 0; } });
  const tab = document.getElementById("tab-chats");
  if (total > 0) {
    tab.dataset.badge = total > 99 ? "99+" : String(total);
  } else {
    delete tab.dataset.badge;
  }
  document.title = total > 0 ? "(" + total + ") " + BASE_TITLE : BASE_TITLE;
}


// ---------- connection bar ----------
// network.js only writes a text into #connection-status; here the text is turned into a state (colour + dot).
(function () {
  const bar = document.getElementById("connection-status");
  function readState() {
    const t = bar.textContent.trim();
    let state = "off";
    if (t === "Connected") { state = "on"; }
    else if (t.startsWith("Reconnecting")) { state = "wait"; }
    else if (t.startsWith("Logged in")) { state = "other"; }
    if (bar.dataset.state !== state) { bar.dataset.state = state; }
  }
  new MutationObserver(readState).observe(bar, { childList: true, characterData: true, subtree: true });
  readState();
})();
