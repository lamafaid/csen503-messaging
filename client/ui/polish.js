// Polish (Student 3): small touches that make the app feel smooth. Nothing here changes how
// messages are sent or received; it only helps the screen look and feel better.

// a drawn icon from the sprite in index.html (used instead of emoji)
function iconSvg(name, extra) {
  return '<svg class="i' + (extra ? " " + extra : "") + '"><use href="#i-' + name + '"/></svg>';
}

function reducedMotion() {
  return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
}

// ----- red shake + a friendly sentence under a field -----
function clearFieldError(input) {
  input.classList.remove("invalid");
  const next = input.nextElementSibling;
  if (next && next.classList.contains("field-error")) { next.remove(); }
}

function shakeField(input) {
  if (!input) { return; }
  input.classList.remove("invalid");
  void input.offsetWidth; // lets the shake start again
  input.classList.add("invalid");
  input.focus();
  const off = function () { clearFieldError(input); input.removeEventListener("input", off); };
  input.addEventListener("input", off);
}

function fieldError(input, message) {
  if (!input) { return; }
  clearFieldError(input);
  const note = document.createElement("div");
  note.className = "field-error";
  note.setAttribute("role", "alert");
  note.textContent = message;
  input.insertAdjacentElement("afterend", note);
  shakeField(input);
}

// ----- unread numbers count up when they appear or grow -----
const badgeSeen = {};
(function () {
  const list = document.getElementById("chat-list");
  if (!list) { return; }
  function tune() {
    list.querySelectorAll("li").forEach(function (li) {
      const chat = li.dataset.chat;
      const badge = li.querySelector(".badge");
      const n = badge ? parseInt(badge.textContent, 10) : 0;
      if (!badge || isNaN(n)) { badgeSeen[chat] = 0; return; }
      const before = badgeSeen[chat] || 0;
      badgeSeen[chat] = n;
      if (n > before && before > 0) { li.classList.add("flash"); } // a new message arrived: the row glows once
      if (n <= before || reducedMotion()) { return; }
      const label = badge.textContent;
      const t0 = performance.now();
      (function step(now) {
        const p = Math.min(1, (now - t0) / 420);
        badge.textContent = p < 1 ? String(Math.round(before + (n - before) * (1 - Math.pow(1 - p, 3)))) : label;
        if (p < 1) { requestAnimationFrame(step); }
      })(t0);
    });
  }
  new MutationObserver(tune).observe(list, { childList: true }); // only the rows, not the numbers inside them
  tune();
})();

// ----- the send button: the paper plane flies off when you send -----
(function () {
  const button = document.getElementById("send-button");
  const input = document.getElementById("message-input");
  if (!button) { return; }
  function fly() {
    if (reducedMotion() || !button.classList.contains("ready")) { return; }
    button.classList.remove("fly");
    void button.offsetWidth;
    button.classList.add("fly");
    setTimeout(function () { button.classList.remove("fly"); }, 560);
  }
  button.addEventListener("click", fly, true);
  if (input) { input.addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.shiftKey) { fly(); } }, true); }
})();

// ----- the top bar says "Back online" for a moment after a reconnect -----
(function () {
  const bar = document.getElementById("connection-status");
  if (!bar) { return; }
  let before = bar.dataset.state, timer = null;
  new MutationObserver(function () {
    const now = bar.dataset.state;
    if (now === "on" && (before === "off" || before === "wait" || before === "other")) {
      bar.classList.add("back");
      clearTimeout(timer);
      timer = setTimeout(function () { bar.classList.remove("back"); }, 2400);
    }
    if (now !== "on") { bar.classList.remove("back"); }
    before = now;
  }).observe(bar, { attributes: true, attributeFilter: ["data-state"] });
})();

// ----- a soft ripple where you tap (only on the buttons listed here) -----
document.addEventListener("pointerdown", function (e) {
  if (reducedMotion()) { return; }
  const b = e.target.closest(".row-btn, .tab, .seg button, #event-post, #notes-add-button, .event-rsvp button, #wb-undo, #wb-clear, #draw-send, .game-card button");
  if (!b || b.disabled) { return; }
  const r = b.getBoundingClientRect();
  const d = Math.max(r.width, r.height) * 1.6;
  const dot = document.createElement("span");
  dot.className = "ripple";
  dot.style.width = dot.style.height = d + "px";
  dot.style.left = (e.clientX - r.left - d / 2) + "px";
  dot.style.top = (e.clientY - r.top - d / 2) + "px";
  b.classList.add("has-ripple");
  b.appendChild(dot);
  setTimeout(function () { dot.remove(); }, 650);
}, true);

// ----- the little x buttons become a drawn close icon -----
document.querySelectorAll("button").forEach(function (b) {
  if (b.textContent.trim() === "\u00D7") { b.innerHTML = iconSvg("close"); b.classList.add("x-btn"); }
});
