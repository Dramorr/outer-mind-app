// Вкладка «Кошик»: список покупок. Спільні api(), el(), $, toast(), run(), haptic(), banner() — з app.js;
// openSheet()/closeSheet() — з finance.js; icon() — з icons.js.

const shop = { need: [], bought: [] };

async function loadShopping() {
  if (!(await apiReady)) return;
  try {
    Object.assign(shop, await api("GET", "/api/shopping"));
    banner("");
    renderShopping();
  } catch (error) {
    banner(error instanceof TypeError ? "Бот офлайн: сервер не відповідає. Спробуй пізніше." : error.message);
  }
}

// Кожна дія API повертає весь список
async function shopAction(method, path, body) {
  Object.assign(shop, await api(method, path, body));
  renderShopping();
}

function shopItem(item) {
  const li = el("li", "task shop-item" + (item.bought ? " done" : ""));
  const check = el("button", "check");
  check.type = "button";
  check.setAttribute("aria-label", item.bought ? "Повернути в список" : "Куплено");
  if (item.bought) check.innerHTML = iconHtml("check");
  check.onclick = (event) => {
    event.stopPropagation();
    item.bought ? unbuy(item) : buy(item, li);
  };
  const body = el("div", "body");
  body.append(el("div", "title", item.title));
  li.append(check, body);
  li.onclick = () => editItem(item);
  return li;
}

function renderShopping() {
  setBadge("shopping", shop.need.length);
  $("s-need").replaceChildren(...shop.need.map(shopItem));
  $("s-bought").replaceChildren(...shop.bought.map(shopItem));
  $("s-bought-box").hidden = shop.bought.length === 0;
  // зовсім порожньо — значок посередині; усе куплено — коротко над купленим
  const empty = !shop.need.length && !shop.bought.length;
  $("shopping").classList.toggle("is-empty", empty);
  $("s-empty").hidden = !empty;
  if (empty) emptyState($("s-empty"), "basket", "Кошик порожній", "Натисни «+» і впиши, що треба купити");
  $("s-done").hidden = shop.need.length > 0 || empty;
  $("s-done").replaceChildren(icon("sparkle", "Усе куплено!"));
  $("s-summary").replaceChildren(...(shop.need.length || shop.bought.length
    ? [metaLine("", [["basket", `Купити: ${shop.need.length}`], ["check", `куплено: ${shop.bought.length}`]])]
    : []));
}

function buy(item, li) {
  li.classList.add("leaving");
  run(async () => {
    await shopAction("POST", `/api/shopping/${item.id}/buy`);
    haptic("success");
    toast(item.title, () => run(() => shopAction("POST", `/api/shopping/${item.id}/unbuy`)), "check");
  }).finally(() => li.classList.remove("leaving"));
}

function unbuy(item) {
  run(async () => {
    await shopAction("POST", `/api/shopping/${item.id}/unbuy`);
    tg?.HapticFeedback?.selectionChanged();
  });
}

function editItem(item) {
  openSheet((form) => {
    const head = el("h2");
    head.append(icon("quill", "Продукт"));
    const input = el("input");
    input.maxLength = 100;
    input.value = item.title;
    const error = el("p", "error");
    error.hidden = true;
    const row = el("div", "row");
    const del = el("button", "danger");
    del.type = "button";
    del.append(icon("bin", "Видалити"));
    const save = el("button", "primary", "Зберегти");
    save.type = "submit";
    row.append(del, save);
    form.append(head, input, error, row);

    form.onsubmit = async (event) => {
      event.preventDefault();
      try {
        await shopAction("PATCH", `/api/shopping/${item.id}`, { title: input.value });
        closeSheet();
      } catch (e) {
        haptic("error");
        error.textContent = e instanceof TypeError ? "Бот офлайн" : e.message;
        error.hidden = false;
      }
    };
    del.onclick = () => run(async () => {
      await shopAction("DELETE", `/api/shopping/${item.id}`);
      haptic("warning");
      closeSheet();
    });
  });
}

// ---------- додавання ----------
function newShopping() {
  openSheet((form) => {
    const head = el("h2");
    head.append(icon("basket", "Додати в кошик"));
    const text = el("textarea", "grow");
    Object.assign(text, { rows: 2, maxLength: 3000, placeholder: "Молоко, хліб — через кому або з нового рядка" });
    const fit = () => {
      text.style.height = "auto";
      text.style.height = `${text.scrollHeight + 2}px`;
    };
    text.addEventListener("input", fit);
    const error = el("p", "error");
    error.hidden = true;
    const save = el("button", "primary");
    save.type = "submit";
    save.append(icon("basket", "Додати"));
    form.append(head, text, error, save);
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (!text.value.trim()) return text.focus();
      try {
        await shopAction("POST", "/api/shopping", { text: text.value });
        const added = shop.added?.length || 0;
        haptic("success");
        closeSheet();
        toast(added ? `Додано: ${added}` : "Це вже є в списку", null, "basket");
      } catch (e) {
        haptic("error");
        error.textContent = e instanceof TypeError ? "Бот офлайн" : e.message;
        error.hidden = false;
      }
    };
    setTimeout(() => text.focus(), 50);
  });
}
$("s-new").onclick = newShopping;

$("s-clear").onclick = () => {
  const go = () => run(async () => {
    await shopAction("POST", "/api/shopping/clear");
    haptic("warning");
  });
  const question = "Прибрати все куплене зі списку?";
  if (tg?.showConfirm) tg.showConfirm(question, (ok) => ok && go());
  else if (confirm(question)) go();
};

document.querySelector('.tabs [data-screen="shopping"]').addEventListener("click", loadShopping);
