// Outer Mind Mini App. Сторінка публічна: жодних токенів і даних тут немає.
// Дані дає API бота; він пускає лише власника, перевіряючи підпис Telegram.WebApp.initData.
const tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();
// Своя темна тема замість теми Telegram: шапку й тло вікна фарбуємо під неї (кольори — з style.css)
try {
  tg?.setHeaderColor?.("#1b1529");
  tg?.setBackgroundColor?.("#120e1c");
  tg?.setBottomBarColor?.("#1b1529");
} catch { /* старий клієнт */ }
// Прокручується лише main: свайп униз по списку не має згортати застосунок (Bot API 7.7+)
if (tg?.isVersionAtLeast?.("7.7")) tg.disableVerticalSwipes();

// ---------- адреса API ----------
// Хост API бот передає параметром ?api=<base64url> (кнопка «Хаб» у чаті); startapp=<base64url> теж розуміємо.
// Main Mini App з профілю чи списку чатів відкривається без параметра: поле адреси в @BotFather для нього закоротке.
// Тому знайдений параметр застосунок запам'ятовує (CloudStorage Telegram і localStorage) і далі бере звідти.
const API_KEY = "api";

function decodeApi(value) {
  if (!value) return "";
  if (value.startsWith("http")) return value.replace(/\/$/, ""); // локальна розробка
  try {
    const host = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) ? `https://${host}` : "";
  } catch {
    return "";
  }
}

const hasCloud = () => Boolean(tg?.CloudStorage && tg.isVersionAtLeast?.("6.9"));

function cloudGet(key) {
  return new Promise((resolve) => {
    if (!hasCloud()) return resolve("");
    setTimeout(() => resolve(""), 3000); // відповіді може й не бути
    try {
      tg.CloudStorage.getItem(key, (error, value) => resolve(error ? "" : value || ""));
    } catch {
      resolve("");
    }
  });
}

function rememberApi(value) {
  try { localStorage.setItem(API_KEY, value); } catch { /* приватний режим */ }
  try { if (hasCloud()) tg.CloudStorage.setItem(API_KEY, value); } catch { /* старий клієнт */ }
}

let API = "";
const apiReady = (async () => {
  const launched = new URLSearchParams(location.search).get("api") || tg?.initDataUnsafe?.start_param || "";
  if (decodeApi(launched)) {
    if (!launched.startsWith("http")) rememberApi(launched);
    return (API = decodeApi(launched));
  }
  let saved = "";
  try { saved = localStorage.getItem(API_KEY) || ""; } catch { /* приватний режим */ }
  if (!decodeApi(saved)) saved = await cloudGet(API_KEY);
  return (API = decodeApi(saved));
})();

async function api(method, path, body) {
  await apiReady;
  const response = await fetch(API + path, {
    method,
    headers: {
      Authorization: `tma ${tg?.initData || ""}`,
      "Content-Type": "application/json",
      "ngrok-skip-browser-warning": "1", // інакше безкоштовний ngrok віддає сторінку-попередження
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Помилка ${response.status}`);
  return data;
}

// ---------- стан ----------
// filter: urgency — «urgent» / «normal», cats — ключі категорій. Порожній набір — без обмеження;
// типово фільтра немає. Пам'ятаємо на пристрої
const savedFilter = (() => {
  try {
    const f = JSON.parse(localStorage.getItem("tasks:filter")) || {};
    return { urgency: Array.isArray(f.urgency) ? f.urgency : [], cats: Array.isArray(f.cats) ? f.cats : [] };
  } catch { return { urgency: [], cats: [] }; }
})();
const state = {
  tasks: [],
  priorities: [],
  categories: [],
  filter: savedFilter,
  editing: null,
};
const $ = (id) => document.getElementById(id);
const haptic = (type) => tg?.HapticFeedback?.notificationOccurred(type);

function banner(text) {
  $("banner").textContent = text;
  $("banner").hidden = !text;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Порожній екран: великий значок і підпис посередині (екран дістає клас is-empty)
function emptyState(node, iconName, text, hint) {
  node.innerHTML = iconHtml(iconName);
  node.append(el("p", "", text));
  if (hint) node.append(el("p", "muted", hint));
}

// Свій випадний список замість системного <select>: розкривається під полем, у стилі застосунку.
// Замінює select вузлом з тим самим id; .value і подія change — як у select
function fancySelect(select) {
  const wrap = el("div", "dd");
  if (select.id) wrap.id = select.id;
  const button = el("button", "dd-btn");
  button.type = "button";
  const label = el("span");
  button.append(label);
  button.insertAdjacentHTML("beforeend", iconHtml("arrow_d"));
  const list = el("div", "dd-list");
  list.hidden = true;
  const options = [...select.options].map((o) => ({ value: o.value, label: o.textContent }));
  let value = select.value;
  const close = () => { list.hidden = true; wrap.classList.remove("open"); };
  const draw = () => {
    label.textContent = options.find((o) => o.value === value)?.label ?? "";
    list.replaceChildren(...options.map((o) => {
      const item = el("button", o.value === value ? "on" : "", o.label);
      item.type = "button";
      item.onclick = (event) => {
        event.preventDefault();
        const changed = o.value !== value;
        value = o.value;
        close();
        draw();
        tg?.HapticFeedback?.selectionChanged();
        if (changed) wrap.dispatchEvent(new Event("change"));
      };
      return item;
    }));
  };
  button.onclick = (event) => {
    event.preventDefault();
    const opening = list.hidden;
    document.querySelectorAll(".dd.open").forEach((d) => d.ddClose());
    if (!opening) return;
    list.hidden = false;
    wrap.classList.add("open");
    list.querySelector(".on")?.scrollIntoView({ block: "nearest" });
  };
  wrap.ddClose = close;
  Object.defineProperty(wrap, "value", { get: () => value, set: (v) => { value = String(v); draw(); } });
  wrap.append(button, list);
  draw();
  if (select.parentNode) select.replaceWith(wrap);
  return wrap;
}
document.addEventListener("click", (event) => {
  document.querySelectorAll(".dd.open").forEach((d) => { if (!d.contains(event.target)) d.ddClose(); });
});

// Пункт: {key, label, icon?} — icon: ім'я піксельної іконки (icons.js)
function chips(container, items, current, onPick) {
  container.replaceChildren(...items.map(({ key, label, icon: name }) => {
    const button = el("button", key === current ? "on" : "");
    button.append(name ? icon(name, label) : label);
    button.type = "button";
    button.onclick = () => onPick(key);
    return button;
  }));
}

const priorityItems = () => state.priorities.map((p) => ({ key: p.key, label: p.name, icon: `gem_${p.key}` }));
const categoryItems = () => state.categories.map((c) => ({ key: c.key, label: plainLabel(c.label), icon: TASK_CAT_ICON[c.key] }));
const categoryLabel = (key) => plainLabel(state.categories.find((c) => c.key === key)?.label || "");

// Рядок з кількох частин «іконка + текст» через « · »
function metaLine(className, parts) {
  const div = el("div", className);
  parts.forEach(([name, text], i) => {
    if (i) div.append(" · ");
    div.append(name ? icon(name, text) : text);
  });
  return div;
}

// ---------- список ----------
function visibleTasks() {
  const { urgency, cats } = state.filter;
  return state.tasks.filter((t) => (!urgency.length || urgency.includes(t.urgent ? "urgent" : "normal"))
    && (!cats.length || cats.includes(t.category)));
}
const filterOn = () => state.filter.urgency.length > 0 || state.filter.cats.length > 0;

function taskItem(task) {
  const li = el("li", "task");
  const check = el("button", "check");
  check.type = "button";
  check.setAttribute("aria-label", "Виконати");
  check.onclick = (event) => { event.stopPropagation(); complete(task, li); };

  const body = el("div", "body");
  const title = el("div", "title");
  title.append(icon(`gem_${task.priority}`, task.title));
  body.append(title);
  const meta = [];
  if (task.category !== "other") meta.push([TASK_CAT_ICON[task.category], categoryLabel(task.category)]);
  if (task.deadline_label) meta.push([task.overdue ? "warn" : null, task.deadline_label]);
  if (task.recurrence_label) meta.push(["cycle", task.recurrence_label]);
  if (meta.length) body.append(metaLine("meta" + (task.overdue ? " overdue" : ""), meta));
  if (task.comment) {
    const comment = el("div", "comment");
    comment.append(icon("speech", task.comment));
    body.append(comment);
  }

  li.append(check, body);
  li.onclick = () => openEditor(task);
  return li;
}

function render() {
  const tasks = visibleTasks();
  setBadge("tasks", state.tasks.filter((t) => t.urgent).length, state.tasks.some((t) => t.overdue));
  $("task-list").replaceChildren(...tasks.map(taskItem));
  const urgent = state.tasks.filter((t) => t.urgent).length;
  const overdue = state.tasks.filter((t) => t.overdue).length;
  const parts = [["flame", `Термінових: ${urgent}`]];
  if (overdue) parts.push(["warn", `прострочених: ${overdue}`]);
  parts.push([null, `усього: ${state.tasks.length}`]);
  $("summary").replaceChildren(metaLine("", parts));
  // напис кнопки: що відібрано, або просто «Фільтр»
  const { urgency, cats } = state.filter;
  const picked = [
    ...(urgency.length === 1 ? [urgency[0] === "urgent" ? "Термінові" : "Не термінові"] : []),
    ...cats.map(categoryLabel),
  ];
  $("t-filter").replaceChildren(icon("funnel", picked.length ? picked.join(", ") : "Фільтр"));
  $("t-filter").classList.toggle("active", filterOn());

  // порожньо: значок і підпис посередині; без задач узагалі фільтр ні до чого
  $("t-toolbar").hidden = state.tasks.length === 0;
  $("empty").hidden = tasks.length > 0;
  $("tasks").classList.toggle("is-empty", tasks.length === 0);
  if (!state.tasks.length) emptyState($("empty"), "quest", "Задач немає", "Натисни «+», щоб додати першу");
  else if (!tasks.length) emptyState($("empty"), "sparkle", "Під фільтр нічого не підходить", "Зміни або скинь фільтр");
}

// ---------- фільтр ----------
function setFilter(filter) {
  state.filter = filter;
  try { localStorage.setItem("tasks:filter", JSON.stringify(filter)); } catch { /* приватний режим */ }
  tg?.HapticFeedback?.selectionChanged();
  render();
}

// Пункт-чекбокс: квадратик, іконка, підпис і кількість; сітка в два рівні стовпці
function checkItem({ name, label, count, on, onToggle }) {
  const b = el("button", "cb" + (on ? " on" : ""));
  b.type = "button";
  b.setAttribute("role", "checkbox");
  b.setAttribute("aria-checked", String(on));
  const box = el("span", "box");
  if (on) box.innerHTML = iconHtml("check");
  const text = el("span", "cb-label");
  text.append(name ? icon(name, label) : label);
  b.append(box, text, el("span", "cb-count", String(count)));
  b.onclick = onToggle;
  return b;
}

function openFilter() {
  openSheet((form) => {
    const head = el("h2");
    head.append(icon("funnel", "Фільтр"));
    const urgencyBox = el("div", "cb-grid");
    const catBox = el("div", "cb-grid");
    const toggle = (key, value) => {
      const list = state.filter[key];
      setFilter({ ...state.filter, [key]: list.includes(value) ? list.filter((v) => v !== value) : [...list, value] });
      draw();
    };
    const draw = () => {
      const urgent = state.tasks.filter((t) => t.urgent).length;
      urgencyBox.replaceChildren(...[["urgent", "Термінові", urgent], ["normal", "Не термінові", state.tasks.length - urgent]]
        .map(([key, label, count]) => checkItem({
          label, count, on: state.filter.urgency.includes(key), onToggle: () => toggle("urgency", key),
        })));
      catBox.replaceChildren(...categoryItems().map((c) => checkItem({
        name: c.icon, label: c.label, count: state.tasks.filter((t) => t.category === c.key).length,
        on: state.filter.cats.includes(c.key), onToggle: () => toggle("cats", c.key),
      })));
      reset.disabled = !filterOn();
    };
    const row = el("div", "row");
    const reset = el("button", "ghost", "Скинути");
    reset.type = "button";
    reset.onclick = () => { setFilter({ urgency: [], cats: [] }); draw(); };
    const done = el("button", "primary", "Готово");
    done.type = "submit";
    row.append(reset, done);
    form.onsubmit = (event) => { event.preventDefault(); closeSheet(); };
    draw();
    form.append(head, el("span", "label", "Терміновість"), urgencyBox, el("span", "label", "Категорії"), catBox, row);
  });
}
$("t-filter").onclick = openFilter;

// ---------- нова задача ----------
function newTask() {
  const add = { priority: "normal", category: "" };
  openSheet((form) => {
    const head = el("h2");
    head.append(icon("quill", "Нова задача"));
    const title = el("input");
    Object.assign(title, { maxLength: 200, placeholder: "Що зробити?" });
    const priority = el("div", "chips");
    const category = el("div", "chips");
    const draw = () => {
      chips(priority, priorityItems(), add.priority, (key) => { add.priority = key; draw(); });
      chips(category, [{ key: "", label: "Сам визначу", icon: "wand" }, ...categoryItems()], add.category,
        (key) => { add.category = key; draw(); });
    };
    draw();
    const error = el("p", "error");
    error.hidden = true;
    const save = el("button", "primary", "Додати");
    save.type = "submit";
    form.append(head, title, el("span", "label", "Пріоритет"), priority, el("span", "label", "Список"), category, error, save);
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (!title.value.trim()) return title.focus();
      try {
        await api("POST", "/api/tasks", { title: title.value.trim(), priority: add.priority, category: add.category || null });
        haptic("success");
        closeSheet();
        await load();
      } catch (e) {
        haptic("error");
        error.textContent = e instanceof TypeError ? "Бот офлайн" : e.message;
        error.hidden = false;
      }
    };
    setTimeout(() => title.focus(), 50);
  });
}
$("t-new").onclick = () => { if (state.priorities.length) newTask(); };

async function load() {
  if (!(await apiReady)) {
    banner("Відкрий застосунок один раз кнопкою «Хаб» у чаті з ботом: так він дізнається й запам'ятає, де бот.");
    return;
  }
  try {
    const data = await api("GET", "/api/tasks");
    Object.assign(state, { tasks: data.tasks, priorities: data.priorities, categories: data.categories });
    banner("");
    render();
  } catch (error) {
    banner(error instanceof TypeError
      ? "Бот офлайн: сервер не відповідає. Спробуй пізніше."
      : error.message);
  }
}

// ---------- дії ----------
let toastTimer;
// iconName — піксельна іконка перед текстом (icons.js)
function toast(text, onUndo, iconName) {
  $("toast-text").replaceChildren(iconName ? icon(iconName, text) : text);
  $("toast-undo").hidden = !onUndo;
  $("toast-undo").onclick = async () => { $("toast").hidden = true; await onUndo(); };
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $("toast").hidden = true; }, 4000);
}

async function run(action) {
  try {
    await action();
  } catch (error) {
    haptic("error");
    toast(error instanceof TypeError ? "Бот офлайн" : error.message);
  }
}

function complete(task, li) {
  li.classList.add("leaving");
  run(async () => {
    const result = await api("POST", `/api/tasks/${task.id}/done`);
    haptic("success");
    const next = result.next ? ` · наступна ${result.next.deadline.slice(8, 10)}.${result.next.deadline.slice(5, 7)}` : "";
    toast(`${task.title}${next}`, () => run(async () => {
      await api("POST", `/api/tasks/${task.id}/undo`);
      await load();
    }), "check");
    await load();
  }).finally(() => li.classList.remove("leaving"));
}


// ---------- налаштування задачі ----------
function editorChips() {
  const e = state.editing;
  chips($("e-priority"), priorityItems(), e.priority, (key) => { e.priority = key; editorChips(); });
  chips($("e-category"), categoryItems(), e.category, (key) => { e.category = key; editorChips(); });
}

// Пункт списку «Повторення» для правила: weekly/monthly — лише якщо збігаються з днем дедлайну, як їх ставить бот
function recurrenceChoice(task) {
  const rule = task.recurrence;
  if (!rule) return "none";
  if (rule === "daily") return "daily";
  const day = new Date(task.deadline.slice(0, 10) + "T12:00:00");
  if (rule === `weekly:${day.getDay() || 7}`) return "weekly";
  if (rule === `monthly:${day.getDate()}`) return "monthly";
  return "other";
}

function openEditor(task) {
  state.editing = { ...task };
  $("e-title").value = task.title;
  $("e-date").value = task.deadline ? task.deadline.slice(0, 10) : "";
  $("e-time").value = task.deadline && task.deadline.length > 10 ? task.deadline.slice(11, 16) : "";
  $("e-rec").value = recurrenceChoice(task);
  $("e-rec-text").value = $("e-rec").value === "other" ? task.recurrence_label : "";
  $("e-rec-text").hidden = $("e-rec").value !== "other";
  $("e-comment").value = task.comment || "";
  $("e-error").hidden = true;
  editorChips();
  $("sheet").hidden = false;
  tg?.BackButton?.show();
}

function closeEditor() {
  $("sheet").hidden = true;
  state.editing = null;
  tg?.BackButton?.hide();
}

fancySelect($("e-rec"));
$("e-rec").onchange = () => { $("e-rec-text").hidden = $("e-rec").value !== "other"; };
$("e-nodate").onclick = () => { $("e-date").value = ""; $("e-time").value = ""; };
$("sheet").addEventListener("click", (event) => { if (event.target === $("sheet")) closeEditor(); });
tg?.BackButton?.onClick(closeEditor);

$("edit-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const e = state.editing;
  const date = $("e-date").value;
  const deadline = date ? date + ($("e-time").value ? ` ${$("e-time").value}` : "") : null;
  const recChoice = $("e-rec").value;
  const changes = {
    title: $("e-title").value,
    priority: e.priority,
    category: e.category,
    deadline,
    comment: $("e-comment").value,
  };
  // Повторення надсилаємо, лише якщо його змінили: інакше «щотижня (пн, чт)» не перетвориться на «щотижня»
  const original = recurrenceChoice(e);
  const recText = $("e-rec-text").value.trim();
  if (recChoice !== original || (recChoice === "other" && recText !== (e.recurrence_label || ""))) {
    changes.recurrence = recChoice === "other" ? recText : recChoice;
  }
  try {
    await api("PATCH", `/api/tasks/${e.id}`, changes);
    haptic("success");
    closeEditor();
    await load();
  } catch (error) {
    haptic("error");
    $("e-error").textContent = error instanceof TypeError ? "Бот офлайн" : error.message;
    $("e-error").hidden = false;
  }
});

$("e-delete").onclick = () => {
  const task = state.editing;
  const remove = () => run(async () => {
    await api("DELETE", `/api/tasks/${task.id}`);
    haptic("warning");
    closeEditor();
    await load();
  });
  if (tg?.showConfirm) tg.showConfirm(`Видалити «${task.title}»?`, (ok) => ok && remove());
  else if (confirm(`Видалити «${task.title}»?`)) remove();
};

// ---------- лічильники на вкладках ----------
// Бот мовчить і push-сповіщень немає, тож що чекає уваги, видно з вкладок:
// Задачі — термінові (червоне, якщо є прострочені), Кошик — що купити, Фінанси — операції на підтвердження,
// Ачівки й Огляд — нове з часу, коли вкладку відкривали востаннє (на цьому пристрої).
function setBadge(screen, count, alert = false) {
  const badge = document.querySelector(`.tabs [data-screen="${screen}"] .badge`);
  badge.textContent = count > 99 ? "99+" : String(count);
  badge.hidden = !count;
  badge.classList.toggle("alert", alert);
}

const nowSec = () => Math.floor(Date.now() / 1000);
function seenAt(screen) {
  try {
    const saved = Number(localStorage.getItem(`seen:${screen}`));
    if (saved) return saved;
    localStorage.setItem(`seen:${screen}`, nowSec()); // перший запуск: старе не вважаємо новим
  } catch { /* приватний режим */ }
  return nowSec();
}
function markSeen(screen) {
  try { localStorage.setItem(`seen:${screen}`, nowSec()); } catch { /* приватний режим */ }
}

// Скільки моментів (unix s) новіші за останній перегляд; відкрита вкладка — уже переглянута
function newSince(screen, times) {
  if ($(screen).classList.contains("active")) {
    markSeen(screen);
    return 0;
  }
  const seen = seenAt(screen);
  return times.filter((t) => t > seen).length;
}

// Усі вкладки разом: при відкритті й поверненні в застосунок, щоб лічильники були свіжі
function refreshAll() {
  load();
  loadShopping();
  loadFinance();
  loadAchievements();
  loadOverview();
}

// ---------- вкладки ----------
const tabs = document.querySelectorAll(".tabs button");
tabs.forEach((button) => {
  button.addEventListener("click", () => {
    tabs.forEach((b) => b.classList.toggle("on", b === button));
    document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === button.dataset.screen));
    tg?.HapticFeedback?.selectionChanged();
  });
});

// Дані могли змінитись (нові операції з банку, задачі з розкладу), поки застосунок був згорнутий
document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshAll(); });
// Інші модулі оголошують свої load*() у наступних скриптах: запускаємо, коли сторінка дочитана
document.addEventListener("DOMContentLoaded", refreshAll);
