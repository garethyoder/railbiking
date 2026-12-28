"use strict";
// The version that people see. It is the same as the newest one in CHANGELOG.md, and a test checks that.
window.VERSION = "0.1.0";
// Sharing, the menu in the upper right, the terms and the privacy policy. What the switches do is in app.js.
{
  const { map, phone, byId, plain, state } = window.app, $ = (id) => document.getElementById(id), menu = $("settings"), opener = $("settings-open");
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

  let quiet = 0;
  function say(words) {
    clearTimeout(quiet);
    $("toast").textContent = words;
    $("toast").hidden = false;
    quiet = setTimeout(() => { $("toast").hidden = true; }, 5000);
  }

  // ---------- sharing ----------
  // A link opens the map, or one line on it. Nothing else goes along.
  const HOME = location.href.split("#")[0], local = /^(file:|https?:\/\/(localhost|127\.|\[::1\]))/.test(HOME);
  const box = $("share"), said = $("share-said");
  async function open(line, url = HOME + (line ? plain(line.id) : ""), what = line ? line.name : "Railbike Mapper", tip = null) {
    if (phone.matches && navigator.share && !tip) {
      try { await navigator.share({ title: `${what}${line ? " - Railbike Mapper" : ""}`, url }); return; } catch (error) { if (error.name === "AbortError") return; }
    }
    const code = window.qr.svg(url);
    $("share-what").textContent = tip ?? `Point a phone’s camera at this code to open ${line ? `the ${what}` : "the map"}, or copy the link.`;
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
