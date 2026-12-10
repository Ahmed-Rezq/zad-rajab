"use strict";

const el = id => document.getElementById(id);
const dateTime = new Intl.DateTimeFormat("ar-EG", {
  dateStyle:"medium", timeStyle:"short", timeZone:"Africa/Cairo",
});
let links = [];
let canDeleteLinks = false;
let linkToDelete;

async function api(path, method = "GET", payload) {
  const response = await fetch(path, {
    method,
    cache:"no-store",
    headers:payload ? {"Content-Type":"application/json"} : undefined,
    body:payload ? JSON.stringify(payload) : undefined,
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw new Error("افتح لوحة التحكم بحسابك أو برابط المشاركة الكامل.");
    const error = await response.json().catch(() => null);
    throw new Error(error?.error ?? "تعذّر تنفيذ الطلب. جرّب مرة تانية.");
  }
  return response.json();
}

function announce(status) {
  el("admin-status").textContent = status;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

function renderLinks() {
  const format = new Intl.NumberFormat("ar-EG");
  const opened = links.filter(link => link.first_opened_at !== null).length;
  el("links-total").textContent = format.format(links.length);
  el("links-opened").textContent = format.format(opened);
  el("links-pending").textContent = format.format(links.length - opened);
  const query = el("link-search").value.trim().toLocaleLowerCase("ar");
  const shown = links.filter(link => link.label.toLocaleLowerCase("ar").includes(query));
  const list = el("share-links");
  if (!shown.length) {
    list.replaceChildren(element("li","empty",query ? "مفيش رابط مطابق للبحث." : "لسّه مفيش روابط. تقدر تنشئ أول رابط."));
    return;
  }
  list.replaceChildren(...shown.map(link => {
    const card = element("li", "share-card");
    const meta = element("div", "share-meta");
    const opened = link.first_opened_at !== null;
    const badge = element("span", "share-state" + (opened ? " opened" : ""), opened ? "اتفتح" : "لسّه ما اتفتحش");
    meta.append(element("h3", "", link.label), badge);
    card.append(meta);
    if (opened) {
      const first = element("p", "share-details", "أول فتح " + dateTime.format(link.first_opened_at));
      card.append(first);
    }
    const actions = element("div", "share-copy");
    const address = element("input", "link-value");
    address.readOnly = true;
    address.dir = "ltr";
    address.value = new URL("/s/" + link.token, location.origin).href;
    address.setAttribute("aria-label", "رابط " + link.label);
    address.addEventListener("focus", () => address.select());
    const copy = element("button", "quiet", "نسخ الرابط");
    copy.type = "button";
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(address.value);
        announce("تم نسخ الرابط.");
      } catch {
        address.focus();
        address.select();
        announce("الرابط متحدد للنسخ.");
      }
    });
    const buttons = element("div","share-buttons");
    buttons.append(copy);
    if (canDeleteLinks) {
      const remove = element("button","quiet delete-share-link","حذف");
      remove.type = "button";
      remove.setAttribute("aria-label","حذف رابط " + link.label);
      remove.addEventListener("click",() => openDeleteDialog(link));
      buttons.append(remove);
    }
    actions.append(address,buttons);
    card.append(actions);
    return card;
  }));
}

async function refreshLinks() {
  const button = el("refresh-links");
  button.disabled = true;
  try {
    const result = await api("/api/admin/links");
    links = result.links;
    canDeleteLinks = result.canDelete;
    renderLinks();
  } catch (error) {
    announce(error.message);
  } finally {
    button.disabled = false;
  }
}

function openDeleteDialog(link) {
  linkToDelete = link;
  el("delete-link-description").textContent = "بعد حذف «" + link.label + "»، أي حد معاه الرابط مش هيقدر يفتحه.";
  el("delete-link-feedback").hidden = true;
  el("delete-link-dialog").showModal();
}

const deleteDialog = el("delete-link-dialog");
const deleteButton = el("confirm-delete-link");
const cancelDelete = el("cancel-delete-link");
cancelDelete.addEventListener("click",() => deleteDialog.close());
deleteDialog.addEventListener("cancel",event => {
  if (deleteButton.disabled) event.preventDefault();
});
deleteDialog.addEventListener("close",() => {linkToDelete = undefined;});
el("delete-link-form").addEventListener("submit",async event => {
  event.preventDefault();
  if (!linkToDelete || deleteButton.disabled) return;
  const token = linkToDelete.token;
  deleteButton.disabled = true;
  cancelDelete.disabled = true;
  try {
    await api("/api/admin/links/" + encodeURIComponent(token),"DELETE");
    links = links.filter(link => link.token !== token);
    deleteDialog.close();
    renderLinks();
    el("link-search").focus();
    announce("تم حذف الرابط.");
  } catch (error) {
    const feedback = el("delete-link-feedback");
    feedback.textContent = error.message;
    feedback.hidden = false;
  } finally {
    deleteButton.disabled = false;
    cancelDelete.disabled = false;
  }
});


el("refresh-links").addEventListener("click", refreshLinks);
el("link-search").addEventListener("input", renderLinks);
el("link-form").addEventListener("submit", async event => {
  event.preventDefault();
  const input = el("link-label");
  const button = event.target.querySelector("button");
  button.disabled = true;
  try {
    const {link} = await api("/api/admin/links", "POST", {label:input.value});
    input.value = "";
    el("link-search").value = "";
    links = [link, ...links.filter(item => item.token !== link.token)];
    renderLinks();
    announce("الرابط جاهز. اضغط «نسخ الرابط» عشان تشاركه.");
  } catch (error) {
    announce(error.message);
  } finally {
    button.disabled = false;
  }
});

const settingsForm = el("settings-form");
const saveButton = settingsForm.querySelector("button");
const fields = {
  title:"site-title",
  greeting:"greeting",
  hero_label:"hero-label",
  brand_label:"brand-label",
  profile_hint:"profile-hint",
  default_theme:"default-theme",
};

function showSettings(settings) {
  for (const [name,id] of Object.entries(fields)) el(id).value = settings[name];
  el("suggestions").value = settings.suggestions.join("\n");
  el("admin-brand").textContent = settings.title;
  rajabTheme.setDefault(settings.default_theme);
}

api("/api/admin/settings").then(settings => {
  showSettings(settings);
  saveButton.disabled = false;
}).catch(error => announce(error.message));

settingsForm.addEventListener("submit", async event => {
  event.preventDefault();
  saveButton.disabled = true;
  try {
    const data = Object.fromEntries(Object.entries(fields).map(([field,id]) => [field,el(id).value]));
    data.suggestions = el("suggestions").value.split(/\r?\n/);
    showSettings(await api("/api/admin/settings","PUT",data));
    announce("تم حفظ التعديلات.");
  } catch (error) {
    announce(error.message);
  } finally {
    saveButton.disabled = false;
  }
});

refreshLinks();


