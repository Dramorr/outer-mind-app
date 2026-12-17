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
  Object.assign(GLYPHS, d.glyphs || {}); // символи, які намалював Gemini: живуть у базі бота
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
// вшиті символи; намальовані Gemini («ai…») показуємо лише свої — поточний і щойно намальовані
const builtinGlyphs = () => Object.keys(GLYPHS).filter((g) => g !== "mystery" && !g.startsWith("ai"));

// a = null — нова ачівка
function achEditor(a) {
  const metrics = ach.data.metrics;
  const draft = a
    ? { ...a }
    : { kind: "auto", metric: metrics[0].key, glyph: null, xp: DEFAULT_XP };
  const locked = Boolean(a?.unlocked_at);
  const drawn = a?.glyph?.startsWith("ai") ? [a.glyph] : [];
  const defaultGlyph = () => (draft.kind === "auto" ? metrics.find((m) => m.key === draft.metric)?.glyph : "star") || "star";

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
      const title = input(a?.title, { maxLength: 60, placeholder: "Назва: «Скарбничка», «Книголюб»…" });
      const desc = input(a?.description, { maxLength: 200, placeholder: "Опис (необов'язково)" });
      form.append(field("Назва", title), field("Опис", desc));

      // як рахувати прогрес: лише при створенні
      const kindBox = el("div", "segments tight");
      const autoBox = el("div", "add-extra");
      const manualBox = el("div", "add-extra");
      const metricChips = el("div", "chips");
      const metricHint = el("p", "muted small metric-hint");
      const unit = input(a?.unit, { maxLength: 20, placeholder: "₴, сторінок, км…" });
      const progress = input(a?.kind === "manual" ? a.progress : "", { inputMode: "numeric", placeholder: "0" });
      const target = input(a?.target, { inputMode: "numeric", placeholder: "Напр. 20 або 40000" });
      const xp = input(a?.xp ?? DEFAULT_XP, { inputMode: "numeric" });
      const glyphs = el("div", "glyphs");

      const drawGlyphs = () => {
        const tier = tierOf(Number(xp.value) || 0);
        const current = draft.glyph || defaultGlyph();
        glyphs.replaceChildren(...[...drawn, ...builtinGlyphs()].map((g) => {
          const b = el("button", g === current ? "on" : "");
          b.type = "button";
          b.setAttribute("aria-label", g);
          b.innerHTML = badgeSvg({ glyph: g, tier, rank: 0 });
          b.onclick = () => { draft.glyph = g; drawGlyphs(); };
          return b;
        }));
      };
      const drawKind = () => {
        kindBox.replaceChildren(...[["auto", "Рахує сам"], ["manual", "Вписую сам"]].map(([key, label]) => {
          const b = el("button", key === draft.kind ? "on" : "", label);
          b.type = "button";
          b.disabled = Boolean(a);
          b.onclick = () => { draft.kind = key; drawKind(); };
          return b;
        }));
        autoBox.hidden = draft.kind !== "auto";
        manualBox.hidden = draft.kind !== "manual";
        const m = metrics.find((x) => x.key === draft.metric);
        chips(metricChips, metrics.filter((x) => !a || x.key === draft.metric).map((x) => ({ key: x.key, label: x.label })),
          draft.metric, (key) => { if (!a) { draft.metric = key; drawKind(); } });
        metricHint.textContent = m?.streak
          ? "Рахується поточна серія: пропуск дня починає її спочатку."
          : "Рахується лише те, що буде після створення ачівки.";
        target.placeholder = draft.kind === "auto" ? `Скільки ${m?.unit || ""}`.trim() : "Напр. 40000";
        drawGlyphs();
      };

      // Gemini малює символ за назвою й описом: 2 варіанти, 1–2 хвилини
      const paint = el("button", "ghost paint");
      const paintNote = el("p", "muted small metric-hint");
      paintNote.hidden = true;
      paint.type = "button";
      const paintIdle = () => paint.replaceChildren(icon("wand", drawn.length ? "Намалювати ще" : "Намалювати (Gemini)"));
      paintIdle();
      paint.onclick = async () => {
        if (!title.value.trim()) {
          paintNote.textContent = "Спершу дай ачівці назву: за нею Gemini і малює.";
          paintNote.hidden = false;
          return title.focus();
        }
        paint.disabled = true;
        paint.replaceChildren(icon("sparkle", "Малюю… 1–2 хвилини"));
        paintNote.hidden = true;
        try {
          const { variants } = await api("POST", "/api/achievements/draw", { title: title.value, description: desc.value });
          variants.forEach((v) => { GLYPHS[v.glyph] = v.rows; });
          drawn.unshift(...variants.map((v) => v.glyph));
          draft.glyph = variants[0].glyph;
          paintNote.textContent = "Gemini: " + variants.map((v) => v.idea).join(" · ");
          haptic("success");
          drawGlyphs();
        } catch (e) {
          haptic("error");
          paintNote.textContent = e instanceof TypeError ? "Бот офлайн" : e.message;
        }
        paintNote.hidden = false;
        paint.disabled = false;
        paintIdle();
      };

      autoBox.append(metricChips, metricHint);
      manualBox.append(field("Що рахуємо", unit), field("Скільки вже є", progress));
      if (!a) form.append(el("span", "label", "Прогрес"), kindBox);
      form.append(autoBox, manualBox, field("Ціль", target), field("XP за виконання", xp),
        el("span", "label", "Значок"));
      if (ach.data.can_draw) form.append(paint, paintNote);
      form.append(glyphs);
      xp.addEventListener("input", drawGlyphs);
      drawKind();

      const error = el("p", "error");
      error.hidden = true;
      const save = el("button", "primary", a ? "Зберегти" : "Створити");
      save.type = "submit";
      form.append(error, save);

      form.onsubmit = async (event) => {
        event.preventDefault();
        const body = {
          title: title.value, description: desc.value, target: target.value.trim(), xp: xp.value.trim() || DEFAULT_XP,
          glyph: draft.glyph || defaultGlyph(),
        };
        if (!a) Object.assign(body, { kind: draft.kind, metric: draft.metric });
        if (draft.kind === "manual") Object.assign(body, { unit: unit.value, progress: progress.value.trim() || 0 });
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
