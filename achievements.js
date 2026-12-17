// Вкладка «Ачівки»: рівень, власні ачівки (створення, прогрес, значок), останні XP.
// Спільні api(), el(), $, banner(), run(), haptic(), chips() — з app.js; openSheet()/closeSheet(), plural() — з finance.js;
// badgeSvg(), GLYPHS — з badges.js; icon() — з icons.js.

const ach = { data: null, filter: "progress" };
const DEFAULT_XP = 100;
// матеріал рамки за XP — як badges.py tier_of
const tierOf = (xp) => (xp <= 20 ? "bronze" : xp <= 60 ? "silver" : xp <= 150 ? "gold" : "mythic");
const fmtNum = (n) => Number(n).toLocaleString("uk-UA");

async function loadAchievements() {
  if (!(await apiReady)) return;
  try {
    ach.data = await api("GET", "/api/achievements");
    banner("");
    renderAchievements();
  } catch (error) {
    banner(error instanceof TypeError ? "Бот офлайн: сервер не відповідає. Спробуй пізніше." : error.message);
  }
}

function achItem(a) {
  const li = el("li", "ach" + (a.unlocked_at ? "" : " locked"));
  const ico = el("span", "ico badge");
  ico.innerHTML = badgeSvg(a.badge);
  li.append(ico);
  const body = el("div", "body");
  body.append(el("div", "title", a.title));
  if (a.description) body.append(el("div", "desc", a.description));
  if (a.unlocked_at) {
    const when = new Date(a.unlocked_at * 1000).toLocaleDateString("uk-UA", { day: "numeric", month: "long", year: "numeric" });
    body.append(el("div", "meta", `Отримано ${when}`));
  } else if (isBinary(a)) {
    body.append(el("div", "meta", "Ще не виконано"));
  } else {
    const bar = el("div", "bar");
    const fill = document.createElement("i");
    fill.style.width = `${Math.round((100 * a.progress) / a.target)}%`;
    bar.append(fill);
    const unit = a.unit ? ` ${a.unit}` : "";
    body.append(bar, el("div", "meta", `${fmtNum(a.progress)} / ${fmtNum(a.target)}${unit}`));
  }
  li.append(body, el("span", "xp", `+${a.xp} XP`));
  li.onclick = () => achEditor(a);
  return li;
}

function renderAchievements() {
  const d = ach.data;
  setBadge("achievements", newSince("achievements", d.achievements.map((a) => a.unlocked_at || 0)));
  const into = d.xp - d.level_xp;
  const need = d.next_xp - d.level_xp;
  $("a-level").textContent = d.level;
  $("a-xp").textContent = `Рівень ${d.level} · ${d.xp} XP`;
  $("a-next").textContent = `ще ${need - into} XP до ${d.level + 1}-го рівня`;
  $("a-bar").style.width = `${Math.round((100 * into) / need)}%`;
  $("a-count").textContent = d.total ? `Отримано ачівок: ${d.unlocked} з ${d.total}` : "Ачівок поки немає";

  document.querySelectorAll("#a-filter button").forEach((b) => b.classList.toggle("on", b.dataset.filter === ach.filter));
  const list = ach.filter === "done"
    ? d.achievements.filter((a) => a.unlocked_at).sort((a, b) => b.unlocked_at - a.unlocked_at)
    // попереду: спершу ті, що ближче до цілі
    : d.achievements.filter((a) => !a.unlocked_at).sort((a, b) => b.progress / b.target - a.progress / a.target);
  $("a-list").replaceChildren(...list.map(achItem));
  $("a-empty").hidden = list.length > 0;
  $("a-empty").replaceChildren(ach.filter === "done"
    ? icon("trophy", "Ще жодної отриманої")
    : icon("quill", d.total ? "Усе отримано! Створи нову ціль" : "Створи першу ачівку: свою ціль і нагороду"));

  $("a-recent-head").hidden = d.recent.length === 0;
  $("a-recent").replaceChildren(...d.recent.map((r) => {
    const li = el("li");
    const left = el("span", "", r.reason);
    const when = new Date(r.ts * 1000).toLocaleString("uk-UA", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    left.append(document.createElement("br"), el("span", "when", when));
    li.append(left, el("span", "", `+${r.amount}`));
    return li;
  }));
}

// ---------- створення й зміна ----------
const pickableGlyphs = () => Object.keys(GLYPHS).filter((g) => g !== "mystery");

// символ за словами назви, далі опису (словник glyph_words з API, той самий підбір, що badges.py у бота);
// збігу немає — символ лічильника (давні auto), інакше зірка
const wordsOf = (text) => " " + (text.toLowerCase().replace(/[’ʼ`]/g, "'")
  .match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu) || []).join(" ");
function guessGlyph(title, description, kind, metric) {
  const byWords = (text) => {
    const hay = wordsOf(text);
    return Object.keys(ach.data.glyph_words || {}).find((g) => ach.data.glyph_words[g].some((s) => hay.includes(" " + s)));
  };
  const found = byWords(title) || byWords(description);
  if (found && GLYPHS[found]) return found;
  return (kind === "auto" && ach.data.metrics.find((m) => m.key === metric)?.glyph) || "star";
}

// одиниці прогресу ручної ачівки; "" — без прогресу: ціль 1, виконав чи ні
const UNITS = ["разів", "днів", "₴", "сторінок", "книг", "км", "кроків", "годин", "хвилин", "кг", "тренувань", "задач"];
const isBinary = (a) => a.kind === "manual" && !a.unit && a.target === 1;

// a = null — нова ачівка. Нові — лише ручні; давні з лічильником (auto) лишаються, їх можна правити
function achEditor(a) {
  const draft = a ? { ...a } : { kind: "manual", glyph: null, xp: DEFAULT_XP };
  const locked = Boolean(a?.unlocked_at);

  openSheet((form) => {
    const head = el("h2");
    head.append(icon("trophy", a ? a.title : "Нова ачівка"));
    form.append(head);

    if (locked) {
      form.append(el("p", "muted small", "Отриману ачівку змінювати не можна, лише видалити. XP за неї лишиться."));
    } else {
      const field = (label, input) => {
        const wrap = el("label", "", label);
        wrap.append(input);
        return wrap;
      };
      const input = (value, attrs = {}) => {
        const node = el("input");
        Object.assign(node, attrs);
        node.value = value ?? "";
        return node;
      };
      const title = input(a?.title, { maxLength: 60, placeholder: "«Скарбничка», «Книголюб»…" });
      const desc = input(a?.description, { maxLength: 200, placeholder: "Опис (необов'язково)" });
      const progress = input(a?.kind === "manual" ? a.progress : "", { inputMode: "numeric", placeholder: "0" });
      const target = input(a?.target, { inputMode: "numeric", placeholder: "Напр. 20" });
      const xp = input(a?.xp ?? DEFAULT_XP, { inputMode: "numeric" });

      // значок біля назви: показуємо обраний, тиск розгортає всі
      const pick = el("button", "glyph-pick");
      pick.type = "button";
      pick.setAttribute("aria-label", "Значок");
      const glyphBox = el("div", "add-extra");
      glyphBox.hidden = true;
      const glyphs = el("div", "glyphs");
      const glyphHint = el("p", "muted small metric-hint", "Підібрав за назвою, можна обрати інший.");
      glyphBox.append(glyphHint, glyphs);
      // поки власник не обрав сам (draft.glyph порожній), символ іде за назвою
      const defaultGlyph = () => guessGlyph(title.value, desc.value, draft.kind, draft.metric);
      const drawGlyphs = () => {
        const tier = tierOf(Number(xp.value) || 0);
        const current = draft.glyph || defaultGlyph();
        pick.innerHTML = badgeSvg({ glyph: current, tier, rank: 0 });
        pick.classList.toggle("open", !glyphBox.hidden);
        glyphHint.hidden = Boolean(draft.glyph) || !title.value.trim();
        if (glyphBox.hidden) return;
        glyphs.replaceChildren(...pickableGlyphs().map((g) => {
          const b = el("button", g === current ? "on" : "");
          b.type = "button";
          b.setAttribute("aria-label", g);
          b.innerHTML = badgeSvg({ glyph: g, tier, rank: 0 });
          b.onclick = () => { draft.glyph = g; glyphBox.hidden = true; drawGlyphs(); };
          return b;
        }));
      };
      pick.onclick = () => { glyphBox.hidden = !glyphBox.hidden; drawGlyphs(); };
      const titleRow = el("div", "title-row");
      titleRow.append(pick, title);
      const titleField = el("label", "", "Назва");
      titleField.append(titleRow);
      form.append(titleField, glyphBox, field("Опис", desc));

      // прогрес: одиниця або «без прогресу»; у давніх з лічильником — лише ціль
      const pair = el("div", "pair");
      let unit = null;
      if (draft.kind === "manual") {
        const select = el("select");
        const units = a?.unit && !UNITS.includes(a.unit) ? [a.unit, ...UNITS] : UNITS;
        [["", "Без прогресу: виконав чи ні"], ...units.map((u) => [u, u])].forEach(([value, label]) => {
          const o = el("option", "", label);
          o.value = value;
          select.append(o);
        });
        unit = fancySelect(select);
        unit.value = a ? (isBinary(a) ? "" : a.unit) : "разів";
        form.append(field("Одиниця прогресу", unit));
        pair.append(field("Стартовий прогрес", progress), field("Ціль", target));
        const sync = () => { pair.hidden = unit.value === ""; };
        unit.addEventListener("change", sync);
        sync();
      } else {
        const m = ach.data.metrics.find((x) => x.key === draft.metric);
        form.append(el("p", "muted small metric-hint", `Рахує бот: ${m?.label || draft.metric}.`));
        pair.append(field("Ціль", target));
      }
      form.append(pair, field("XP за виконання", xp));
      [xp, title, desc].forEach((node) => node.addEventListener("input", drawGlyphs));
      drawGlyphs();

      const error = el("p", "error");
      error.hidden = true;
      const save = el("button", "primary", a ? "Зберегти" : "Створити");
      save.type = "submit";
      const send = async (body) => {
        try {
          ach.data = a
            ? await api("PATCH", `/api/achievements/${a.id}`, body)
            : await api("POST", "/api/achievements", body);
          haptic("success");
          closeSheet();
          renderAchievements();
        } catch (e) {
          haptic("error");
          error.textContent = e instanceof TypeError ? "Бот офлайн" : e.message;
          error.hidden = false;
        }
      };
      // ачівку без прогресу виконують однією кнопкою
      if (a && isBinary(a)) {
        const done = el("button", "primary ach-done");
        done.type = "button";
        done.append(icon("check", "Виконано!"));
        done.onclick = () => send({ progress: 1 });
        form.append(done);
        save.className = "ghost";
      }
      form.append(error, save);

      form.onsubmit = (event) => {
        event.preventDefault();
        const body = { title: title.value, description: desc.value, xp: xp.value.trim() || DEFAULT_XP,
          glyph: draft.glyph || defaultGlyph() };
        if (!a) body.kind = "manual";
        if (unit && unit.value === "") Object.assign(body, { unit: "", target: 1, progress: 0 });
        else if (unit) Object.assign(body, { unit: unit.value, target: target.value.trim(), progress: progress.value.trim() || 0 });
        else body.target = target.value.trim();
        send(body);
      };
      if (!a) setTimeout(() => title.focus(), 50);
    }

    if (a) {
      const del = el("button", "danger");
      del.type = "button";
      del.append(icon("bin", "Видалити ачівку"));
      del.onclick = () => {
        const go = () => run(async () => {
          ach.data = await api("DELETE", `/api/achievements/${a.id}`);
          haptic("warning");
          closeSheet();
          renderAchievements();
        });
        if (tg?.showConfirm) tg.showConfirm(`Видалити «${a.title}»?`, (ok) => ok && go());
        else if (confirm(`Видалити «${a.title}»?`)) go();
      };
      form.append(del);
    }
  });
}

$("a-new").onclick = () => { if (ach.data) achEditor(null); };
document.querySelectorAll("#a-filter button").forEach((button) => {
  button.onclick = () => { ach.filter = button.dataset.filter; renderAchievements(); };
});
document.querySelector('.tabs [data-screen="achievements"]').addEventListener("click", loadAchievements);
