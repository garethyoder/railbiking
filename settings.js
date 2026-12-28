"use strict";
// The version that people see. It is the same as the newest one in CHANGELOG.md, and a test checks that.
window.VERSION = "0.3.0";
// Sharing, the menu in the upper right, the terms and the privacy policy. What the switches do is in app.js.
{
  const { map, phone, byId, plain, state } = window.app, h = window.el, $ = (id) => document.getElementById(id), menu = $("settings"), opener = $("settings-open");
  function show(open) {
    menu.hidden = !open;
    opener.setAttribute("aria-expanded", open);
  }
  opener.addEventListener("click", () => show(menu.hidden));
  // On a computer the menu can stay open beside the map. On a phone it covers most of it, so a tap on the map closes it.
  map.on("click", () => { if (phone.matches) show(false); });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !menu.hidden && !document.querySelector("dialog[open]")) { show(false); opener.focus(); } });

  for (const v of document.querySelectorAll(".version")) v.textContent = `Version ${window.VERSION}`;
  for (const b of document.querySelectorAll("[data-opens]")) b.addEventListener("click", () => { $(b.dataset.opens).showModal(); $(b.dataset.opens).scrollTop = 0; });
  for (const d of document.querySelectorAll("dialog")) d.addEventListener("click", (e) => { if (e.target === d || e.target.classList.contains("shut")) d.close(); });

  // A short message that goes away by itself, unless it asks something.
  let quiet = 0;
  function say(words, ask = null, what = null) {
    const away = () => { $("toast").hidden = true; }, button = (text, then, className) => { const b = h("button", { type: "button", className }, text); b.addEventListener("click", () => { away(); then?.(); }); return b; };
    clearTimeout(quiet);
    $("toast").replaceChildren(h("span", {}, words), ...(ask ? [button(ask, what, "main"), button("Not now")] : []));
    $("toast").hidden = false;
    if (!ask) quiet = setTimeout(away, 5000);
  }

  // ---------- sharing ----------
  // A link opens the map, or one line on it, or a plan for that line. Nothing else goes along.
  const HOME = location.href.split("#")[0], local = /^(file:|https?:\/\/(localhost|127\.|\[::1\]))/.test(HOME);
  const box = $("share"), said = $("share-said");
  async function open(line, { url = HOME + (line ? plain(line.id) : ""), title = line ? `${line.name} - Railbike Mapper` : "Railbike Mapper", tip = `Point a phone’s camera at this code to open ${line ? `the ${line.name}` : "the map"}, or copy the link.` } = {}) {
    if (phone.matches && navigator.share) {
      try { await navigator.share({ title, url }); return; } catch (error) { if (error.name === "AbortError") return; }
    }
    const code = window.qr.svg(url);
    $("share-what").textContent = tip;
    $("share-code").replaceChildren(...(code ? [code] : []));
    $("share-link").href = url;
    $("share-link").textContent = url.replace(/^https?:\/\//, "").slice(0, 160);
    $("share-local").hidden = !local;
    said.textContent = "";
    box.showModal();
  }
  $("share-map").addEventListener("click", () => open(state.selected && !$("line").hidden ? byId.get(state.selected) : null));
  $("share-copy").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText($("share-link").href); said.textContent = "Copied."; } catch { said.textContent = "This browser did not allow copying. Copy the link above by hand."; }
  });
  window.share = { open, HOME, local };
  window.app.say = say;
}
