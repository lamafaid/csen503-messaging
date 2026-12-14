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
let deletedIds = {}; // ids of messages I deleted "for me"
let fresh = {};      // chat name -> time it appeared (new group / new person): shown at the top, with a "New" tag, until opened
let knownUsers = [];
let groupMeta = {};  // group name -> { title, tT, desc, dT }: the group's shared name and description (and when they were set)
let muted = {};      // chats I muted (no banner, no badge count)
let leftGroups = {}; // groups I left // people I have already seen in the user list (so only really new ones count as new)
let chatWalls = {};  // chat name -> its own wallpaper (overrides the default one)
let wallpaper = { kind: "default", value: "" }; // chat background: default | color | pattern | photo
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

let themeFade = null;
function applyTheme(theme, mode) {
  // everything fades to the new colors instead of jumping
  document.documentElement.classList.add("theming");
  clearTimeout(themeFade);
  themeFade = setTimeout(function () { document.documentElement.classList.remove("theming"); }, 450);
  showTheme(theme, mode);
  writeStore("chat-theme", { theme: theme, mode: mode });
  applyWallpaper(); // patterns use the theme's accent color
  refreshGhosts();  // so do the vanish-mode ghosts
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
  deletedIds = saved.deleted || {};
  wallpaper = saved.wallpaper || { kind: "default", value: "" };
  chatWalls = saved.chatWalls || {};
  fresh = saved.fresh || {};
  knownUsers = saved.known || [];
  groupMeta = saved.groupMeta || {};
  muted = saved.muted || {};
  leftGroups = saved.left || {};
  applyWallpaper();
}

function saveProfile() {
  writeStore("chat-profile:" + myName, { nicknames: nicknames, photos: photos, shared: sharedPhotos, pinned: pinned, starred: starred, deleted: deletedIds, wallpaper: wallpaper, chatWalls: chatWalls, fresh: fresh, known: knownUsers, groupMeta: groupMeta, muted: muted, left: leftGroups });
}

function clearProfile() {
  nicknames = {};
  photos = {};
  sharedPhotos = {};
  pinned = {};
  starred = {};
  deletedIds = {};
  wallpaper = { kind: "default", value: "" };
  chatWalls = {};
  fresh = {};
  knownUsers = [];
  groupMeta = {};
  muted = {};
  leftGroups = {};
  applyWallpaper();
}

// A nickname only exists inside one chat: key = "<chat>|<person>".
// displayName("Farah") = how that person shows in her own chat. displayName("Farah", "Team") = inside the group "Team".
// displayName("Farah", "") = no chat context, the real name.
function nickKey(name, chat) {
  return (chat === undefined ? name : chat) + "|" + name;
}

function displayName(name, chat) {
  return nicknames[nickKey(name, chat)] || (groupMeta[name] && groupMeta[name].title) || name;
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

// Opens the phone's gallery, shrinks the chosen picture to 256x256 and hands it back.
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
      const size = 256;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const side = Math.min(img.width, img.height);
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(url);
      done(canvas.toDataURL("image/jpeg", 0.88));
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      alert("Could not read that picture");
    };
    img.src = url;
  };
  input.click();
}


// ---------- chat wallpaper: colors, patterns, or my own photo ----------

// Solid colors (dark ones first, then light ones).
const WALL_COLORS = [
  "#0f172a", "#111827", "#1f2937", "#3b0764", "#4a044e", "#1e3a8a", "#134e4a", "#064e3b", "#7f1d1d", "#78350f",
  "#fde68a", "#fbcfe8", "#bfdbfe", "#d1fae5", "#e9d5ff", "#fed7aa", "#e5e7eb",
];

// Soft gradients.
const WALL_GRADIENTS = [
  { id: "night", css: "linear-gradient(160deg, #0f2027, #203a43 50%, #2c5364)" },
  { id: "dusk", css: "linear-gradient(160deg, #614385, #516395)" },
  { id: "berry", css: "linear-gradient(160deg, #8e2de2, #4a00e0)" },
  { id: "ember", css: "linear-gradient(160deg, #ff512f, #dd2476)" },
  { id: "sunrise", light: true, css: "linear-gradient(160deg, #ff9a8b, #ff6a88 55%, #ff99ac)" },
  { id: "peach", light: true, css: "linear-gradient(160deg, #ffecd2, #fcb69f)" },
  { id: "rose", light: true, css: "linear-gradient(160deg, #ee9ca7, #ffdde1)" },
  { id: "mint", light: true, css: "linear-gradient(160deg, #d4fc79, #96e6a1)" },
  { id: "lagoon", css: "linear-gradient(160deg, #2b5876, #4e4376)" },
  { id: "graphite", css: "linear-gradient(160deg, #232526, #414345)" },
];

// Patterns are drawn in the theme's accent color, so they fit every theme (dark and light).
function inkColor(alpha) {
  const hex = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  const rgb = m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [200, 200, 200];
  return "rgba(" + rgb.join(",") + "," + alpha + ")";
}

function svgTile(w, h, inner) {
  return 'url("data:image/svg+xml,' + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='" + w + "' height='" + h + "'>" + inner + "</svg>") + '")';
}

const HEART_PATH = "M0 3C-6 -2 -5 -7 -2.5 -7C-1 -7 0 -6 0 -5C0 -6 1 -7 2.5 -7C5 -7 6 -2 0 3Z";
const STAR_PATH = "M0 -5L1.5 -1.5L5 -1.2L2.3 1L3.1 4.6L0 2.7L-3.1 4.6L-2.3 1L-5 -1.2L-1.5 -1.5Z";

const WALL_PATTERNS = [
  { id: "dots", label: "Dots", size: "22px 22px", make: function (ink) { return svgTile(22, 22, "<circle cx='11' cy='11' r='1.8' fill='" + ink(0.3) + "'/>"); } },
  { id: "grid", label: "Grid", size: "26px 26px", make: function (ink) { return svgTile(26, 26, "<path d='M0 0H26M0 0V26' fill='none' stroke='" + ink(0.2) + "' stroke-width='1'/>"); } },
  { id: "stripes", label: "Stripes", size: "18px 18px", make: function (ink) { return svgTile(18, 18, "<path d='M-2 2L2 -2M0 18L18 0M16 20L20 16' fill='none' stroke='" + ink(0.2) + "' stroke-width='1.6'/>"); } },
  { id: "waves", label: "Waves", size: "40px 20px", make: function (ink) { return svgTile(40, 20, "<path d='M0 10Q10 0 20 10T40 10' fill='none' stroke='" + ink(0.26) + "' stroke-width='1.6'/>"); } },
  { id: "zigzag", label: "Zigzag", size: "24px 14px", make: function (ink) { return svgTile(24, 14, "<path d='M0 10L6 4L12 10L18 4L24 10' fill='none' stroke='" + ink(0.26) + "' stroke-width='1.5' stroke-linejoin='round'/>"); } },
  { id: "checker", label: "Checks", size: "40px 40px", make: function (ink) { return svgTile(40, 40, "<rect width='20' height='20' fill='" + ink(0.1) + "'/><rect x='20' y='20' width='20' height='20' fill='" + ink(0.1) + "'/>"); } },
  { id: "hearts", label: "Hearts", size: "52px 52px", make: function (ink) { return svgTile(52, 52, "<g fill='" + ink(0.26) + "'><path transform='translate(13 14)' d='" + HEART_PATH + "'/><path transform='translate(39 40) scale(.8)' d='" + HEART_PATH + "'/></g>"); } },
  { id: "stars", label: "Stars", size: "54px 54px", make: function (ink) { return svgTile(54, 54, "<g fill='" + ink(0.26) + "'><path transform='translate(13 14)' d='" + STAR_PATH + "'/><path transform='translate(40 40) scale(.75)' d='" + STAR_PATH + "'/></g>"); } },
  { id: "bubbles", label: "Bubbles", size: "64px 64px", make: function (ink) { return svgTile(64, 64, "<g fill='none' stroke='" + ink(0.26) + "' stroke-width='1.5'><circle cx='16' cy='16' r='8'/><circle cx='44' cy='40' r='5'/><circle cx='50' cy='12' r='3'/><circle cx='14' cy='50' r='3'/></g>"); } },
  { id: "triangles", label: "Triangles", size: "40px 40px", make: function (ink) { return svgTile(40, 40, "<path d='M20 9L30 27H10Z' fill='none' stroke='" + ink(0.24) + "' stroke-width='1.5' stroke-linejoin='round'/>"); } },
  { id: "plus", label: "Plus", size: "30px 30px", make: function (ink) { return svgTile(30, 30, "<path d='M15 10v10M10 15h10' stroke='" + ink(0.28) + "' stroke-width='1.6' stroke-linecap='round'/>"); } },
  { id: "diamonds", label: "Diamonds", size: "32px 32px", make: function (ink) { return svgTile(32, 32, "<path d='M16 4L28 16L16 28L4 16Z' fill='none' stroke='" + ink(0.22) + "' stroke-width='1.4'/>"); } },
  { id: "rain", label: "Rain", size: "30px 30px", make: function (ink) { return svgTile(30, 30, "<path d='M7 4l-3 9M21 17l-3 9' stroke='" + ink(0.28) + "' stroke-width='1.6' stroke-linecap='round'/>"); } },
  { id: "hatch", label: "Hatch", size: "16px 16px", make: function (ink) { return svgTile(16, 16, "<path d='M0 0L16 16M16 0L0 16' stroke='" + ink(0.14) + "' stroke-width='1'/>"); } },
];

// Vanish mode: lots of little ghosts, drawn in the theme's color (the chat refreshes it whenever the theme changes).
function ghostTile() {
  const body = "<path d='M5 21V11a7 7 0 0 1 14 0v10l-2.5-2-2 2-2.5-2-2.5 2-2-2z' fill='" + inkColor(0.1) + "' stroke='" + inkColor(0.4) + "' stroke-width='1.2' stroke-linejoin='round'/>" +
    "<circle cx='9.6' cy='11' r='1.1' fill='" + inkColor(0.5) + "'/><circle cx='14.4' cy='11' r='1.1' fill='" + inkColor(0.5) + "'/>";
  function ghost(x, y, scale, turn, alpha) {
    return "<g opacity='" + alpha + "' transform='translate(" + x + " " + y + ") rotate(" + turn + ") scale(" + scale + ") translate(-12 -12)'>" + body + "</g>";
  }
  return svgTile(300, 300,
    ghost(34, 40, 1.3, -12, 1) + ghost(120, 26, 0.7, 10, 0.75) + ghost(205, 62, 1.1, 14, 0.95) + ghost(268, 30, 0.8, -8, 0.8) +
    ghost(70, 112, 0.75, -9, 0.75) + ghost(150, 96, 1.4, 12, 1) + ghost(250, 130, 0.9, -14, 0.85) +
    ghost(28, 186, 1.1, 10, 0.9) + ghost(104, 176, 0.7, -12, 0.7) + ghost(190, 214, 1.5, -10, 1) +
    ghost(272, 250, 0.8, 8, 0.8) + ghost(76, 258, 1.25, 14, 0.95) + ghost(140, 282, 0.65, -6, 0.65));
}

function refreshGhosts() {
  const el = document.getElementById("messages");
  if (el) {
    el.style.setProperty("--ghost-tile", ghostTile());
  }
}

// A wallpaper is { kind: default | color | gradient | photo, value, pattern }: one base plus one optional pattern on top.
function normWall(w) {
  w = w || {};
  if (w.kind === "pattern") { // older saved format: the pattern was the whole wallpaper
    return { kind: "default", value: "", pattern: w.value || "" };
  }
  return { kind: w.kind || "default", value: w.value || "", pattern: w.pattern || "" };
}

function isLightHex(hex) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || "");
  if (!m) { return false; }
  return (0.299 * parseInt(m[1], 16) + 0.587 * parseInt(m[2], 16) + 0.114 * parseInt(m[3], 16)) / 255 > 0.6;
}

// Pattern color: readable on whatever base is under it.
function inkFor(w) {
  let light = null;
  if (w.kind === "color") {
    light = isLightHex(w.value);
  } else if (w.kind === "gradient") {
    const g = WALL_GRADIENTS.find(function (x) { return x.id === w.value; });
    light = !!(g && g.light);
  }
  if (light === null) {
    return inkColor; // default base: the theme's accent
  }
  return function (alpha) { return light ? "rgba(20,20,30," + (alpha * 0.9) + ")" : "rgba(255,255,255," + (alpha * 0.9) + ")"; };
}

// Paints a wallpaper description onto any element (the chat, or a small preview tile).
function paintWallpaper(el, w) {
  w = normWall(w);
  el.style.backgroundImage = "";
  el.style.backgroundColor = "";
  el.style.backgroundSize = "";
  el.style.backgroundPosition = "";
  el.style.backgroundRepeat = "";
  if (w.kind === "photo") {
    if (w.value) {
      el.style.backgroundImage = 'linear-gradient(rgba(0,0,0,0.35), rgba(0,0,0,0.35)), url("' + w.value + '")';
      el.style.backgroundSize = "cover";
      el.style.backgroundPosition = "center";
      el.style.backgroundRepeat = "no-repeat";
    }
    return;
  }
  const layers = [];
  const sizes = [];
  const pat = w.pattern ? WALL_PATTERNS.find(function (x) { return x.id === w.pattern; }) : null;
  if (pat) {
    layers.push(pat.make(inkFor(w)));
    sizes.push(pat.size);
  }
  if (w.kind === "color") {
    el.style.backgroundColor = w.value;
  } else if (w.kind === "gradient") {
    const g = WALL_GRADIENTS.find(function (x) { return x.id === w.value; });
    if (g) {
      layers.push(g.css);
      sizes.push("100% 100%");
    }
    el.style.backgroundColor = "var(--bg)";
  } else if (pat) {
    el.style.backgroundColor = "var(--bg)";
  }
  if (layers.length) {
    el.style.backgroundImage = layers.join(", ");
    el.style.backgroundSize = sizes.join(", ");
    el.style.backgroundRepeat = "repeat";
  } else if (w.kind === "color") {
    el.style.backgroundImage = "none";
  }
}

// The wallpaper of the open chat: its own one if I chose one for it, otherwise my default.
function applyWallpaper() {
  const el = document.getElementById("messages");
  if (el) {
    paintWallpaper(el, (typeof currentContact === "string" && chatWalls[currentContact]) || wallpaper);
  }
}

// Changes one part of a wallpaper: kind "pattern" only changes the pattern on top, anything else changes the base.
function mixWall(old, kind, value, pattern) {
  old = normWall(old);
  if (kind === "pattern") {
    return old.kind === "photo" ? { kind: "default", value: "", pattern: value || "" } : { kind: old.kind, value: old.value, pattern: value || "" };
  }
  return { kind: kind, value: value || "", pattern: kind === "photo" ? "" : (pattern !== undefined ? pattern : old.pattern) };
}

function setChatWallpaper(chat, kind, value, pattern) {
  if (kind === "default" && !value && pattern === undefined) {
    delete chatWalls[chat]; // back to my default wallpaper
  } else {
    chatWalls[chat] = mixWall(chatWalls[chat] || wallpaper, kind, value, pattern);
  }
  saveProfile();
  applyWallpaper();
}

function setWallpaper(kind, value, pattern) {
  wallpaper = mixWall(wallpaper, kind, value, pattern);
  saveProfile();
  applyWallpaper();
}

// Opens the gallery and hands back one picture (max 1000 px on the long side) to use as a wallpaper.
function pickWallpaperPhoto(done) {
  const input = document.getElementById("photo-input");
  input.value = "";
  input.onchange = function () {
    const file = input.files[0];
    if (!file) { return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = function () {
      const scale = Math.min(1, 1000 / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      done(canvas.toDataURL("image/jpeg", 0.72));
    };
    img.onerror = function () { URL.revokeObjectURL(url); alert("Could not read that picture"); };
    img.src = url;
  };
  input.click();
}
