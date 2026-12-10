"use strict";

const DAY_MS = 86_400_000;
const START = Date.UTC(2026, 11, 10);
const DAYS = 30;
const STORAGE_KEY = "zad-rajab-1448-worship-v1";
const number = new Intl.NumberFormat("ar-EG");
const dateLabel = new Intl.DateTimeFormat("ar-EG", {
  weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
});
const cairoDate = new Intl.DateTimeFormat("en-CA", {
  year: "numeric", month: "numeric", day: "numeric", timeZone: "Africa/Cairo",
});
const weeks = ["الأول", "الثاني", "الثالث", "الرابع", "الخامس"];
const icons = {
  moon: '<path d="M20.8 13.3A8.4 8.4 0 0 1 10.7 3.2 8.7 8.7 0 1 0 20.8 13.3Z"/><path d="M17 3v5m-2.5-2.5h5"/>',
  spark: '<path d="M12 2.5c.8 6.5 3 8.7 9.5 9.5-6.5.8-8.7 3-9.5 9.5-.8-6.5-3-8.7-9.5-9.5 6.5-.8 8.7-3 9.5-9.5Z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-14 4h2m3 0h2m3 0h1m-11 3h2m3 0h2"/>',
  chart: '<path d="M4 4v16h16M8 16v-4m5 4V8m5 8V5"/>',
  book: '<path d="M12 6.5C9 4.5 6 4 3.5 5v13c3-1 6-.5 8.5 1.5 2.5-2 5.5-2.5 8.5-1.5V5C18 4 15 4.5 12 6.5Zm0 0v13"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  circle: '<circle cx="12" cy="12" r="8"/>',
  checked: '<circle cx="12" cy="12" r="9"/><path d="m8 12 2.5 2.5L16 9"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  list: '<path d="M9 7h10M9 12h10M9 17h10M5 7h.01M5 12h.01M5 17h.01"/>',
  trash: '<path d="M4 7h16m-10-3h4m-8 3 1 13h10l1-13m-8 4v5m4-5v5"/>',
};
const byId = id => document.getElementById(id);
const digit = value => number.format(value);
const percent = value => digit(value) + "٪";

function iconMarkup(name) {
  return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">' + icons[name] + "</svg>";
}

function todayDay() {
  const parts = Object.fromEntries(cairoDate.formatToParts(new Date()).map(part => [part.type, part.value]));
  return (Date.UTC(+parts.year, +parts.month - 1, +parts.day) - START) / DAY_MS + 1;
}

function loadTasks() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    const entries = [];
    for (let day = 1; day <= DAYS; day++) {
      if (Array.isArray(raw?.[day])) {
        entries.push([day, raw[day].filter(task =>
          typeof task?.id === "string" && typeof task.name === "string" && typeof task.done === "boolean")]);
      }
    }
    return Object.fromEntries(entries);
  } catch {
    return {};
  }
}

const state = {
  day: Math.min(DAYS, Math.max(1, todayDay())),
  tasks: {},
  period: "week",
};
const days = Array.from({length:DAYS}, (_, index) => index + 1);
const tasksFor = day => state.tasks[day] ?? [];
const hijri = day => digit(day) + " رجب";
const weekFor = day => Math.floor((day - 1) / 7);
let rangeIndex = weekFor(state.day);
let savingWorship = false;
let feedbackTimer;

function announce(message) {
  const feedback = byId("feedback");
  feedback.textContent = message;
  clearTimeout(feedbackTimer);
  feedbackTimer = setTimeout(() => { feedback.textContent = ""; }, 2800);
}

async function changeTasks(payload,day) {
  if (!activeWorshipProfile || savingWorship) return false;
  savingWorship = true;
  try {
    const result = await profileRequest("/entries","POST",{...payload,day});
    if (!activeWorshipProfile) return false;
    state.tasks[result.day] = result.tasks;
    render();
    return true;
  } catch (error) {
    if (error.status === 401) showWorshipGate(error.message);
    else {
      render();
      announce(error.message);
    }
    return false;
  } finally { savingWorship = false; }
}

async function addTask(name) {
  const cleanName = name.trim().replace(/\s+/g," ");
  if (!cleanName) {
    byId("task-name").setCustomValidity("اكتب اسم العبادة أولًا.");
    byId("task-name").reportValidity();
    return false;
  }
  if (!await changeTasks({action:"add",id:crypto.randomUUID(),name:cleanName},state.day)) return false;
  announce("اتضافت إلى عبادات اليوم.");
  return true;
}
function totals(tasks) {
  const completed = tasks.filter(task => task.done).length;
  return {
    total: tasks.length,
    completed,
    pending: tasks.length - completed,
    ratio: tasks.length ? Math.round(completed * 100 / tasks.length) : 0,
  };
}

function renderMetrics(container, values) {
  const metrics = [
    ["المخطّط", digit(values.total)],
    ["تمّ الإنجاز", digit(values.completed)],
    ["المتبقّي", digit(values.pending)],
    ["نسبة الإنجاز", percent(values.ratio)],
  ];
  container.replaceChildren(...metrics.map(([label, value]) => {
    const metric = document.createElement("div");
    metric.className = "metric";
    const amount = document.createElement("strong");
    amount.textContent = value;
    const caption = document.createElement("span");
    caption.textContent = label;
    metric.append(amount, caption);
    return metric;
  }));
}

function taskRow(task) {
  const row = document.createElement("li");
  row.className = "task-row" + (task.done ? " completed" : "");
  const label = document.createElement("label");
  const check = document.createElement("input");
  check.type = "checkbox";
  check.checked = task.done;
  check.dataset.task = task.id;
  const name = document.createElement("span");
  name.textContent = task.name;
  check.addEventListener("change", async () => {
    if (savingWorship) { check.checked = task.done; return; }
    const done = check.checked;
    const day = state.day;
    check.disabled = true;
    if (!await changeTasks({action:"set",id:task.id,done},day)) return;
    if (day === state.day) {
      [...document.querySelectorAll("[data-task]")].find(input => input.dataset.task === task.id)?.focus();
    }
    announce(done ? "تم تسجيل الإنجاز." : "رجعت العبادة إلى قائمة قيد الإنجاز.");
  });
  label.append(check, name);
  const remove = document.createElement("button");
  remove.className = "delete-task";
  remove.type = "button";
  remove.innerHTML = '<span data-icon>' + iconMarkup("trash") + "</span>";
  remove.setAttribute("aria-label", "حذف عبادة " + task.name);
  remove.addEventListener("click", async () => {
    if (savingWorship) return;
    const day = state.day;
    remove.disabled = true;
    if (!await changeTasks({action:"delete",id:task.id},day)) return;
    if (day === state.day) byId("task-name").focus();
    announce("اتحذفت العبادة من اليوم.");
  });
  row.append(label, remove);
  return row;
}

function renderTaskList(prefix, tasks) {
  byId(prefix + "-count").textContent = digit(tasks.length);
  byId(prefix + "-empty").hidden = tasks.length > 0;
  byId(prefix + "-list").replaceChildren(...tasks.map(taskRow));
}

function selectDay(day) {
  state.day = day;
  byId("task-name").value = "";
  byId("task-name").setCustomValidity("");
  if (location.hash === "#reports") location.hash = "daily";
  render();
}

const calendar = byId("calendar");
const calendarOffset = (new Date(START).getUTCDay() + 1) % 7;
for (let index = 0; index < calendarOffset; index++) {
  const space = document.createElement("span");
  space.setAttribute("aria-hidden", "true");
  calendar.append(space);
}
const calendarDays = days.map(day => {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = digit(day);
  button.addEventListener("click", () => selectDay(day));
  calendar.append(button);
  return button;
});

function renderDaily() {
  const day = state.day;
  const today = todayDay();
  const tasks = tasksFor(day);
  const date = dateLabel.format(START + (day - 1) * DAY_MS);
  byId("day-title").textContent = "اليوم " + digit(day) + " من رجب";
  byId("day-date").textContent = date;
  byId("today").hidden = today < 1 || today > DAYS;
  renderTaskList("todo", tasks.filter(task => !task.done));
  renderTaskList("done", tasks.filter(task => task.done));
  renderMetrics(byId("daily-totals"), totals(tasks));

  calendarDays.forEach((button, index) => {
    const calendarDay = index + 1;
    const hasDone = tasksFor(calendarDay).some(task => task.done);
    button.setAttribute("aria-pressed", String(calendarDay === day));
    if (calendarDay === today) button.setAttribute("aria-current", "date");
    else button.removeAttribute("aria-current");
    button.setAttribute("aria-label", hijri(calendarDay) + (hasDone ? "، فيه إنجاز" : ""));
    button.classList.toggle("has-done", hasDone);
  });

  const month = totals(days.flatMap(tasksFor));
  byId("month-progress-copy").textContent = digit(month.completed) + " من " + digit(month.total) + " عبادة مخطّطة";
  byId("month-percent").textContent = percent(month.ratio);
  byId("month-progress").value = month.ratio;
}

function periodRanges(period) {
  if (period === "month") return [{first:1, last:DAYS, title:"رجب ١٤٤٨ هـ"}];
  if (period === "day") return days.map(day => ({first:day, last:day, title:hijri(day)}));
  return weeks.map((label, index) => {
    const first = index * 7 + 1;
    const last = Math.min(first + 6, DAYS);
    return {first, last, title:"الأسبوع " + label + " (" + digit(first) + "–" + digit(last) + " رجب)"};
  });
}

function reportRow(name, count, day) {
  const item = document.createElement("li");
  const label = document.createElement("span");
  label.textContent = name;
  const badge = document.createElement("span");
  badge.className = "report-badge";
  badge.textContent = count;
  if (day !== undefined) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "day-jump";
    button.append(label, badge);
    button.addEventListener("click", () => selectDay(day));
    item.append(button);
  } else {
    item.className = "report-row";
    item.append(label, badge);
  }
  return item;
}

function renderReports() {
  const ranges = periodRanges(state.period);
  const range = ranges[rangeIndex];
  const rangePicker = byId("report-range");
  rangePicker.replaceChildren(...ranges.map((option, index) => new Option(option.title, index)));
  rangePicker.value = rangeIndex;
  rangePicker.closest(".range-picker").hidden = ranges.length === 1;
  document.querySelectorAll("[data-period]").forEach(button => {
    button.setAttribute("aria-pressed", String(button.dataset.period === state.period));
  });
  byId("range-title").textContent = range.title;

  const included = days.slice(range.first - 1, range.last);
  const tasks = included.flatMap(tasksFor);
  renderMetrics(byId("report-totals"), totals(tasks));
  const grouped = new Map();
  for (const task of tasks) {
    if (!task.done) continue;
    const key = task.name.normalize("NFC").toLocaleLowerCase("ar");
    const item = grouped.get(key) ?? {name:task.name, count:0};
    item.count++;
    grouped.set(key, item);
  }
  const groupedRows = [...grouped.values()]
    .sort((first, second) => second.count - first.count || first.name.localeCompare(second.name, "ar"))
    .map(item => reportRow(item.name, digit(item.count)));
  if (!groupedRows.length) {
    const empty = document.createElement("li");
    empty.className = "empty";
    empty.textContent = "لسّه مفيش عبادات مكتملة في الفترة دي.";
    groupedRows.push(empty);
  }
  byId("report-groups").replaceChildren(...groupedRows);
  byId("report-days").replaceChildren(...included.map(day => {
    const values = totals(tasksFor(day));
    const count = "تمّ " + digit(values.completed) + " من " + digit(values.total);
    return reportRow(hijri(day), count, day);
  }));
}

function render() {
  if (!activeWorshipProfile) return;
  const reports = location.hash === "#reports";
  byId("daily-view").hidden = reports;
  byId("reports-view").hidden = !reports;
  document.querySelectorAll(".nav-link").forEach(link => {
    if (link.hash === (reports ? "#reports" : "#daily")) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  if (reports) renderReports();
  else renderDaily();
}

document.querySelectorAll("[data-icon]").forEach(element => {
  element.innerHTML = iconMarkup(element.dataset.icon);
});
byId("today").addEventListener("click", () => {
  const today = todayDay();
  if (today >= 1 && today <= DAYS) selectDay(today);
});
byId("task-form").addEventListener("submit", async event => {
  event.preventDefault();
  const input = byId("task-name");
  if (!input.value.trim()) {
    input.setCustomValidity("اكتب اسم العبادة أولًا.");
    input.reportValidity();
    return;
  }
  if (!await addTask(input.value)) return;
  input.value = "";
  input.focus();
});
byId("task-name").addEventListener("input", event => event.target.setCustomValidity(""));
document.querySelectorAll("[data-suggestion]").forEach(button => {
  button.addEventListener("click", () => addTask(button.dataset.suggestion));
});
document.querySelectorAll("[data-period]").forEach(button => {
  button.addEventListener("click", () => {
    if (state.period === button.dataset.period) return;
    state.period = button.dataset.period;
    rangeIndex = state.period === "day" ? state.day - 1 : state.period === "week" ? weekFor(state.day) : 0;
    renderReports();
  });
});
byId("report-range").addEventListener("change", event => {
  rangeIndex = Number(event.target.value);
  renderReports();
});
window.addEventListener("hashchange", () => {
  if (location.hash === "#reports") {
    rangeIndex = state.period === "day" ? state.day - 1 : state.period === "week" ? weekFor(state.day) : 0;
  }
  render();
  byId(location.hash === "#reports" ? "report-title" : "day-title").focus({preventScroll:true});
});

