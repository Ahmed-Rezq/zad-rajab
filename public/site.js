"use strict";

async function loadPublicContent() {
  try {
    const response = await fetch("/api/content", {cache:"no-store"});
    if (!response.ok) return;
    const settings = await response.json();
    const {title, greeting, suggestions} = settings;
    document.title = title + " | منظّم العبادات";
    document.querySelector(".brand").setAttribute("aria-label", title + "، صفحة المتابعة اليومية");
    document.querySelector(".brand b").textContent = title;
    document.getElementById("hero-title").textContent = title;
    document.querySelector(".hero-content p").textContent = greeting;
    document.getElementById("footer-name").textContent = title;

    for (const [id,value] of [
      ["brand-label",settings.brand_label],["hero-label",settings.hero_label],["profile-hint",settings.profile_hint],
    ]) {
      const element = document.getElementById(id);
      element.textContent = value;
      if (id === "hero-label") element.parentElement.hidden = !value;
      else element.hidden = !value;
    }
    rajabTheme.setDefault(settings.default_theme);

    const group = document.querySelector(".suggestions");
    const caption = group.querySelector("span");
    group.hidden = suggestions.length === 0;
    group.replaceChildren(caption, ...suggestions.map(name => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = name;
      button.addEventListener("click", () => addTask(name));
      return button;
    }));
  } catch {
    // Keep the bundled content available if loading the owner's settings fails.
  }
}

function recordSharedLink() {
  const match = location.pathname.match(/^\/s\/([a-f0-9]{32})\/?$/);
  if (!match) return;
  document.getElementById("tracking-note").hidden = false;
  const recordWhenVisible = () => {
    if (document.visibilityState !== "visible") return;
    document.removeEventListener("visibilitychange", recordWhenVisible);
    fetch("/api/open/" + match[1], {method:"POST", keepalive:true}).catch(() => {});
  };
  document.addEventListener("visibilitychange", recordWhenVisible);
  recordWhenVisible();
}

loadPublicContent();
recordSharedLink();


