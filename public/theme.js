"use strict";

const rajabTheme = (() => {
  const key = "zad-rajab-theme-v1";
  const media = matchMedia("(prefers-color-scheme: dark)");
  const buttons = document.querySelectorAll("[data-theme-toggle]");
  let siteDefault = "system";
  let personal;
  try { personal = localStorage.getItem(key); } catch {}
  const valid = value => value === "light" || value === "dark";

  function apply() {
    const value = valid(personal) ? personal : valid(siteDefault) ? siteDefault : media.matches ? "dark" : "light";
    document.documentElement.dataset.theme = value;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content",value === "dark" ? "#102922" : "#0f392b");
    for (const button of buttons) {
      button.setAttribute("aria-pressed",String(value === "dark"));
      button.title = value === "dark" ? "فعّل الوضع الفاتح" : "فعّل الوضع الليلي";
    }
  }

  for (const button of buttons) {
    button.addEventListener("click",() => {
      personal = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      try { localStorage.setItem(key,personal); } catch {}
      apply();
    });
  }
  media.addEventListener("change",apply);
  window.addEventListener("storage",event => {
    if (event.key !== key) return;
    personal = event.newValue;
    apply();
  });
  apply();
  return {setDefault(value) {siteDefault = value; apply();}};
})();

