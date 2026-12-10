"use strict";

const RAJAB_IMPORT_KEY = "zad-rajab-1448-imported-v1";
let activeWorshipProfile;
let worshipEntryBusy = false;

async function profileRequest(path,method="GET",payload) {
  const response = await fetch("/api/worship" + path,{
    method,cache:"no-store",
    headers:payload ? {"Content-Type":"application/json"} : undefined,
    body:payload ? JSON.stringify(payload) : undefined,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(data?.error ?? "تعذّر تنفيذ الطلب. جرّب مرة تانية.");
    error.status = response.status;
    throw error;
  }
  return data;
}

function showWorshipCode(code) {
  byId("issued-code").value = code;
  byId("code-actions").hidden = !code;
  if (code) byId("code-panel").open = true;
}

function legacyRows() {
  if (!activeWorshipProfile) return [];
  try {
    const imported = JSON.parse(localStorage.getItem(RAJAB_IMPORT_KEY) ?? "[]");
    if (Array.isArray(imported) && imported.includes(activeWorshipProfile.id)) return [];
  } catch {}
  return Object.entries(loadTasks()).flatMap(([day,tasks]) => tasks.map(task => ({...task,day:Number(day)})));
}

function showWorshipGate(message="") {
  activeWorshipProfile = undefined;
  state.tasks = {};
  byId("profile-gate").hidden = false;
  byId("profile-loading").hidden = true;
  byId("profile-entry").hidden = false;
  byId("profile-feedback").textContent = message;
  byId("profile-bar").hidden = true;
  byId("navigation").hidden = true;
  byId("daily-view").hidden = true;
  byId("reports-view").hidden = true;
  byId("legacy-panel").hidden = true;
  byId("code-panel").open = false;
  byId("delete-profile").open = false;
  byId("delete-confirm").value = "";
  showWorshipCode("");
}

function showWorshipProfile(data) {
  activeWorshipProfile = data.profile;
  state.tasks = Object.create(null);
  for (const task of data.tasks) (state.tasks[task.day] ??= []).push(task);
  byId("profile-gate").hidden = true;
  byId("profile-bar").hidden = false;
  byId("navigation").hidden = false;
  byId("active-name").textContent = data.profile.name;
  byId("legacy-panel").hidden = !legacyRows().length;
  render();
}

function entryMode(returning) {
  byId("profile-title").textContent = returning ? "ادخل بكود ملفك" : "ابدأ باسمك";
  byId("new-entry").setAttribute("aria-pressed",String(!returning));
  byId("returning-entry").setAttribute("aria-pressed",String(returning));
  byId("profile-form").hidden = returning;
  byId("login-form").hidden = !returning;
  byId("profile-feedback").textContent = "";
}

async function requestEntry(event,path,payload) {
  event.preventDefault();
  if (worshipEntryBusy) return;
  worshipEntryBusy = true;
  const button = event.currentTarget.querySelector("button");
  button.disabled = true;
  byId("profile-feedback").textContent = "";
  try {
    const enter = () => profileRequest(path,"POST",payload);
    const data = navigator.locks
      ? await navigator.locks.request("zad-rajab-profile-entry",enter)
      : await enter();
    showWorshipProfile(data);
    if (data.loginCode) showWorshipCode(data.loginCode);
    byId("visitor-code").value = "";
  } catch (error) {
    byId("profile-feedback").textContent = error.message;
  } finally {
    worshipEntryBusy = false;
    button.disabled = false;
  }
}

byId("new-entry").addEventListener("click", () => {
  if (worshipEntryBusy) return;
  entryMode(false);
  byId("visitor-name").focus();
});
byId("returning-entry").addEventListener("click", () => {
  if (worshipEntryBusy) return;
  entryMode(true);
  byId("visitor-code").focus();
});
byId("profile-form").addEventListener("submit", event => requestEntry(event,"/profile",{name:byId("visitor-name").value}));
byId("login-form").addEventListener("submit", event => requestEntry(event,"/login",{code:byId("visitor-code").value}));

byId("show-code").addEventListener("click", async event => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    showWorshipCode((await profileRequest("/code","POST",{})).loginCode);
  } catch (error) {
    if (error.status === 401) showWorshipGate(error.message);
    else announce(error.message);
  } finally { button.disabled = false; }
});

byId("copy-code").addEventListener("click", async () => {
  const input = byId("issued-code");
  try {
    await navigator.clipboard.writeText(input.value);
    announce("تم نسخ الكود.");
  } catch {
    input.focus();
    input.select();
    announce("الكود متحدد للنسخ.");
  }
});

byId("import-worship").addEventListener("click", async event => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    const tasks = legacyRows();
    for (let index=0; index<tasks.length; index+=10) {
      await profileRequest("/import","POST",{tasks:tasks.slice(index,index+10)});
    }
    const data = await profileRequest("/me");
    try {
      const previous = JSON.parse(localStorage.getItem(RAJAB_IMPORT_KEY) ?? "[]");
      localStorage.setItem(RAJAB_IMPORT_KEY,JSON.stringify([...(Array.isArray(previous) ? previous : []),data.profile.id]));
    } catch {}
    showWorshipProfile(data);
    byId("legacy-panel").hidden = true;
    announce("تم نقل عباداتك وتقدّمك للملف.");
  } catch (error) {
    if (error.status === 401) showWorshipGate(error.message);
    else announce(error.message);
  } finally { button.disabled = false; }
});

byId("delete-profile-form").addEventListener("submit", async event => {
  event.preventDefault();
  const button = event.currentTarget.querySelector("button");
  button.disabled = true;
  try {
    await profileRequest("/profile","DELETE",{confirm:byId("delete-confirm").value.trim()});
    byId("visitor-name").value = "";
    entryMode(false);
    showWorshipGate("تم حذف الملف.");
  } catch (error) {
    if (error.status === 401) showWorshipGate(error.message);
    else announce(error.message);
  } finally { button.disabled = false; }
});

profileRequest("/me").then(showWorshipProfile).catch(error => {
  showWorshipGate(error.status === 401 ? "" : error.message);
});

