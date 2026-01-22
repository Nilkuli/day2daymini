const LOGIN_VIEW = "#view-login";
const DASH_VIEW = "#view-dashboard";

// ----- DEMO USERS (hardcoded) -----
const USERS = {
  alina: { password: "iloveudear" },
  neil: { password: "1234" },
};

// ----- STATE -----
let currentUser = null;
let selectedDay = null; // "YYYY-MM-DD" или null (режим "Всё")
let calYear = null;
let calMonth = null; // 0..11

// ----- HELPERS -----
const qs = (sel) => document.querySelector(sel);

function money(n) {
  const x = Number.isFinite(n) ? n : 0;
  return `${Math.round(x)} ₽`;
}

function show(el) { el?.classList.remove("hidden"); }
function hide(el) { el?.classList.add("hidden"); }

function setError(el, msg) {
  if (!el) return;
  if (!msg) { hide(el); el.textContent = ""; return; }
  el.textContent = msg;
  show(el);
}

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function storageKey(username) {
  return `day2day_lite__${username}`;
}

function loadUserData(username) {
  const raw = localStorage.getItem(storageKey(username));
  if (!raw) return { events: [], expenses: [], incomes: [] };

  try {
    const parsed = JSON.parse(raw);
    return {
      events: Array.isArray(parsed.events) ? parsed.events : [],
      expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
      incomes: Array.isArray(parsed.incomes) ? parsed.incomes : [],
    };
  } catch {
    return { events: [], expenses: [], incomes: [] };
  }
}

function saveUserData(username, data) {
  localStorage.setItem(storageKey(username), JSON.stringify(data));
}

// ----- TIME / WORK INCOME -----
function diffHoursRounded(startHHMM, endHHMM) {
  const [sh, sm] = startHHMM.split(":").map(Number);
  const [eh, em] = endHHMM.split(":").map(Number);
  const startM = sh * 60 + sm;
  const endM = eh * 60 + em;

  if (endM <= startM) return { ok: false, hours: 0 };

  const minutes = endM - startM;
  const hoursRaw = minutes / 60;

  // Сейчас round. Если хочешь всегда округлять вверх — Math.ceil(hoursRaw)
  const hoursRounded = Math.max(1, Math.round(hoursRaw));
  return { ok: true, hours: hoursRounded };
}

// ----- DATE UTILS -----
function yyyyMmDd(d) {
  return new Date(d).toISOString().slice(0, 10);
}

function parseLocalDate(yyyy_mm_dd) {
  const [y, m, d] = yyyy_mm_dd.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function monthNameRu(m) {
  const names = ["Январь","Февраль","Март","Апрель","Май","Июнь","Июль","Август","Сентябрь","Октябрь","Ноябрь","Декабрь"];
  return names[m];
}

// ----- ROUTING -----
function showLogin() {
  // 1) прячем дашборд, показываем логин
  hide(qs(DASH_VIEW));
  show(qs(LOGIN_VIEW));

  // 2) закрываем модалки
  closeModal("#modal-event");
  closeModal("#modal-expense");
  closeModal("#modal-income");

  // 3) чистим поля логина и ошибки
  if (qs("#login-username")) qs("#login-username").value = "";
  if (qs("#login-password")) qs("#login-password").value = "";
  setError(qs("#login-error"), "");

  // 4) чистим видимые данные (чтобы ничего не “светилось”)
  if (qs("#current-user")) qs("#current-user").textContent = "";
  if (qs("#selected-day-label")) qs("#selected-day-label").textContent = "";

  if (qs("#stat-earned")) qs("#stat-earned").textContent = "0 ₽";
  if (qs("#stat-spent")) qs("#stat-spent").textContent = "0 ₽";
  if (qs("#stat-balance")) qs("#stat-balance").textContent = "0 ₽";

  if (qs("#events-list")) qs("#events-list").innerHTML = "";
  if (qs("#expenses-list")) qs("#expenses-list").innerHTML = "";
  if (qs("#incomes-list")) qs("#incomes-list").innerHTML = "";

  show(qs("#events-empty"));
  show(qs("#expenses-empty"));
  show(qs("#incomes-empty"));

  qs("#login-username")?.focus();
}


function showDashboard() {
  // если нет юзера — в логин
  if (!currentUser) { showLogin(); return; }

  // прячем логин, показываем дашборд
  hide(qs(LOGIN_VIEW));
  show(qs(DASH_VIEW));

  qs("#current-user").textContent = currentUser;

  migrateDates(currentUser);

  const t = new Date();
  calYear = t.getFullYear();
  calMonth = t.getMonth();

  setSelectedDay(yyyyMmDd(t)); // renderAll + renderCalendar
}

function login(username, password) {
  const u = USERS[username];
  if (!u || u.password !== password) return false;
  currentUser = username;
  sessionStorage.setItem("day2day_lite__session_user", username);
  return true;
}

function logout() {
  currentUser = null;
  selectedDay = null;
  sessionStorage.removeItem("day2day_lite__session_user");
  showLogin();
}

function requireAuth() {
  const sessionUser = sessionStorage.getItem("day2day_lite__session_user");
  if (!currentUser || !sessionUser || sessionUser !== currentUser) {
    currentUser = null;
    selectedDay = null;
    showLogin();
    return false;
  }
  return true;
}




// ----- MIGRATION -----
function migrateDates(username) {
  const data = loadUserData(username);
  let changed = false;

  for (const x of data.expenses) {
    if (!x.date) {
      x.date = x.createdAt ? yyyyMmDd(x.createdAt) : yyyyMmDd(Date.now());
      changed = true;
    }
  }
  for (const x of data.incomes) {
    if (!x.date) {
      x.date = x.createdAt ? yyyyMmDd(x.createdAt) : yyyyMmDd(Date.now());
      changed = true;
    }
  }

  if (changed) saveUserData(username, data);
}

// ----- FILTERING -----
function filterBySelectedDay(data) {
  if (!selectedDay) return data;

  return {
    ...data,
    events: data.events.filter(e => e.date === selectedDay),
    expenses: data.expenses.filter(x => x.date === selectedDay),
    incomes: data.incomes.filter(x => x.date === selectedDay),
  };
}

function setSelectedDay(dayStrOrNull) {
  selectedDay = dayStrOrNull; // null = всё время
  const label = qs("#selected-day-label");
  if (label) label.textContent = selectedDay ? selectedDay : "всё время";
  renderAll();
  renderCalendar();
}

// ----- RENDER TOTALS -----
function calcTotals(data) {
  const workIncome = data.events
    .filter(e => e.tag === "работа" && Number.isFinite(e.income))
    .reduce((sum, e) => sum + e.income, 0);

  const otherIncome = data.incomes
    .filter(i => Number.isFinite(i.amount))
    .reduce((sum, i) => sum + i.amount, 0);

  const spent = data.expenses
    .filter(x => Number.isFinite(x.amount))
    .reduce((sum, x) => sum + x.amount, 0);

  const earned = workIncome + otherIncome;
  const balance = earned - spent;
  return { earned, spent, balance };
}

function renderAll() {
  if (!currentUser) return; // чтобы после logout ничего не перерисовывалось

  const full = loadUserData(currentUser);
  const data = filterBySelectedDay(full);
  const totals = calcTotals(data);

  qs("#stat-earned").textContent = money(totals.earned);
  qs("#stat-spent").textContent = money(totals.spent);
  qs("#stat-balance").textContent = money(totals.balance);

  renderEvents(data.events);
  renderExpenses(data.expenses);
  renderIncomes(data.incomes);
}

// ----- LIST RENDERERS -----
function renderEvents(events) {
  const list = qs("#events-list");
  list.innerHTML = "";

  if (!events.length) show(qs("#events-empty"));
  else hide(qs("#events-empty"));

  const sorted = [...events].sort((a,b) => (b.createdAt || 0) - (a.createdAt || 0));

  for (const e of sorted) {
    const wrap = document.createElement("div");
    wrap.className = "item";

    const head = document.createElement("div");
    head.className = "item-head";
    head.innerHTML = `
      <div>
        <div><b>${escapeHtml(e.title)}</b></div>
        <div class="muted small">${escapeHtml(e.date)} • ${escapeHtml(e.start)}–${escapeHtml(e.end)}</div>
      </div>
      <div class="badge">${escapeHtml(e.tag)}</div>
    `;

    const details = document.createElement("div");
    details.className = "details hidden";
    details.innerHTML = `
      <div><b>Название:</b> ${escapeHtml(e.title)}</div>
      <div><b>Дата:</b> ${escapeHtml(e.date)}</div>
      <div><b>Время:</b> ${escapeHtml(e.start)}–${escapeHtml(e.end)}</div>
      <div><b>Тэг:</b> ${escapeHtml(e.tag)}</div>
      ${
        e.tag === "работа"
          ? `<div><b>Ставка:</b> ${money(e.rate)}</div>
             <div><b>Часы (окр.):</b> ${escapeHtml(String(e.hoursRounded))}</div>
             <div><b>Доход:</b> ${money(e.income)}</div>`
          : ""
      }
    `;

    wrap.appendChild(head);
    wrap.appendChild(details);

    wrap.addEventListener("click", () => {
      details.classList.toggle("hidden");
    });

    list.appendChild(wrap);
  }
}

function renderExpenses(expenses) {
  const list = qs("#expenses-list");
  list.innerHTML = "";

  if (!expenses.length) show(qs("#expenses-empty"));
  else hide(qs("#expenses-empty"));

  const sorted = [...expenses].sort((a,b) => (b.createdAt || 0) - (a.createdAt || 0));

  for (const x of sorted) {
    const wrap = document.createElement("div");
    wrap.className = "item";

    const head = document.createElement("div");
    head.className = "item-head";
    head.innerHTML = `
      <div>
        <div><b>${escapeHtml(x.title)}</b></div>
        <div class="muted small">${money(x.amount)}</div>
      </div>
      <div class="badge">${escapeHtml(x.category)}</div>
    `;

    const details = document.createElement("div");
    details.className = "details hidden";
    details.innerHTML = `
      <div><b>Название:</b> ${escapeHtml(x.title)}</div>
      <div><b>Категория:</b> ${escapeHtml(x.category)}</div>
      <div><b>Стоимость:</b> ${money(x.amount)}</div>
      <div><b>Дата:</b> ${escapeHtml(x.date || "")}</div>
    `;

    wrap.appendChild(head);
    wrap.appendChild(details);

    wrap.addEventListener("click", () => {
      details.classList.toggle("hidden");
    });

    list.appendChild(wrap);
  }
}

function renderIncomes(incomes) {
  const list = qs("#incomes-list");
  list.innerHTML = "";

  if (!incomes.length) show(qs("#incomes-empty"));
  else hide(qs("#incomes-empty"));

  const sorted = [...incomes].sort((a,b) => (b.createdAt || 0) - (a.createdAt || 0));

  for (const x of sorted) {
    const wrap = document.createElement("div");
    wrap.className = "item";

    const head = document.createElement("div");
    head.className = "item-head";
    head.innerHTML = `
      <div>
        <div><b>${escapeHtml(x.title)}</b></div>
        <div class="muted small">${money(x.amount)}</div>
      </div>
      <div class="badge">${escapeHtml(x.category)}</div>
    `;

    const details = document.createElement("div");
    details.className = "details hidden";
    details.innerHTML = `
      <div><b>Название:</b> ${escapeHtml(x.title)}</div>
      <div><b>Категория:</b> ${escapeHtml(x.category)}</div>
      <div><b>Стоимость:</b> ${money(x.amount)}</div>
      <div><b>Дата:</b> ${escapeHtml(x.date || "")}</div>
    `;

    wrap.appendChild(head);
    wrap.appendChild(details);

    wrap.addEventListener("click", () => {
      details.classList.toggle("hidden");
    });

    list.appendChild(wrap);
  }
}

// ----- MODALS -----
function openModal(id) { show(qs(id)); }
function closeModal(id) { hide(qs(id)); }

// ----- CALENDAR RENDER -----
function renderCalendar() {
  const grid = qs("#cal-grid");
  const title = qs("#cal-title");
  if (!grid || !title || calYear == null || calMonth == null) return;

  const today = yyyyMmDd(Date.now());
  title.textContent = `${monthNameRu(calMonth)} ${calYear}`;
  grid.innerHTML = "";

  const firstDowJs = new Date(calYear, calMonth, 1).getDay(); // 0..6
  const firstDowMon0 = (firstDowJs + 6) % 7;

  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const prevMonthDays = new Date(calYear, calMonth, 0).getDate();

  for (let i = 0; i < 42; i++) {
    const cell = document.createElement("button");
    cell.type = "button";
    cell.className = "cal-day";

    const dayNum = i - firstDowMon0 + 1;

    let cellDate;
    let displayNum;
    let isMuted = false;

    if (dayNum <= 0) {
      displayNum = prevMonthDays + dayNum;
      cellDate = yyyyMmDd(new Date(calYear, calMonth - 1, displayNum));
      isMuted = true;
    } else if (dayNum > daysInMonth) {
      displayNum = dayNum - daysInMonth;
      cellDate = yyyyMmDd(new Date(calYear, calMonth + 1, displayNum));
      isMuted = true;
    } else {
      displayNum = dayNum;
      cellDate = yyyyMmDd(new Date(calYear, calMonth, displayNum));
    }

    cell.textContent = String(displayNum);
    if (isMuted) cell.classList.add("muted");
    if (cellDate === today) cell.classList.add("today");
    if (selectedDay && cellDate === selectedDay) cell.classList.add("selected");

    cell.addEventListener("click", () => {
      setSelectedDay(cellDate);
      const d = parseLocalDate(cellDate);
      calYear = d.getFullYear();
      calMonth = d.getMonth();
      renderCalendar();
    });

    grid.appendChild(cell);
  }
}

// ----- INIT -----
function init() {
  // restore session
  const sessionUser = sessionStorage.getItem("day2day_lite__session_user");
  if (sessionUser && USERS[sessionUser]) {
    currentUser = sessionUser;
    showDashboard();
  } else {
    showLogin();
    // на всякий случай очищаем списки и статы (чтобы не светить данные)
qs("#stat-earned") && (qs("#stat-earned").textContent = "0 ₽");
qs("#stat-spent") && (qs("#stat-spent").textContent = "0 ₽");
qs("#stat-balance") && (qs("#stat-balance").textContent = "0 ₽");

qs("#events-list") && (qs("#events-list").innerHTML = "");
qs("#expenses-list") && (qs("#expenses-list").innerHTML = "");
qs("#incomes-list") && (qs("#incomes-list").innerHTML = "");
  }

  // login
  qs("#login-form")?.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const username = qs("#login-username").value.trim();
    const password = qs("#login-password").value;

    const ok = login(username, password);
    if (!ok) {
      setError(qs("#login-error"), "Неверный логин или пароль");
      return;
    }
    setError(qs("#login-error"), "");
    qs("#login-password").value = "";
    showDashboard();
  });

  // logout
 qs("#btn-logout")?.addEventListener("click", () => {
  logout();
});

  // calendar nav
  qs("#cal-prev")?.addEventListener("click", () => {
    calMonth -= 1;
    if (calMonth < 0) { calMonth = 11; calYear -= 1; }
    renderCalendar();
  });

  qs("#cal-next")?.addEventListener("click", () => {
    calMonth += 1;
    if (calMonth > 11) { calMonth = 0; calYear += 1; }
    renderCalendar();
  });

  qs("#cal-today")?.addEventListener("click", () => {
    const t = new Date();
    calYear = t.getFullYear();
    calMonth = t.getMonth();
    setSelectedDay(yyyyMmDd(t));
  });

  qs("#cal-all")?.addEventListener("click", () => {
    setSelectedDay(null);
  });

  // open modals
 qs("#btn-open-add-event")?.addEventListener("click", () => {
  if (!requireAuth()) return;
  openModal("#modal-event");
});
  qs("#btn-open-add-expense")?.addEventListener("click", () => {
  if (!requireAuth()) return;
  openModal("#modal-expense");
});
 qs("#btn-open-add-income")?.addEventListener("click", () => {
  if (!requireAuth()) return;
  openModal("#modal-income");
});

  // close/cancel modals
  qs("#btn-close-event")?.addEventListener("click", () => closeModal("#modal-event"));
  qs("#btn-cancel-event")?.addEventListener("click", () => closeModal("#modal-event"));
  qs("#btn-close-expense")?.addEventListener("click", () => closeModal("#modal-expense"));
  qs("#btn-cancel-expense")?.addEventListener("click", () => closeModal("#modal-expense"));
  qs("#btn-close-income")?.addEventListener("click", () => closeModal("#modal-income"));
  qs("#btn-cancel-income")?.addEventListener("click", () => closeModal("#modal-income"));

  // event tag -> show/hide rate
  const tagSel = qs("#event-tag");
  const rateWrap = qs("#work-rate-wrap");
  tagSel?.addEventListener("change", () => {
    if (tagSel.value === "работа") show(rateWrap);
    else hide(rateWrap);
  });
  if (tagSel?.value === "работа") show(rateWrap);

  // submit event
  qs("#event-form")?.addEventListener("submit", (ev) => {
    ev.preventDefault();
 if (!requireAuth()) return;
    const errEl = qs("#event-error");

    const title = qs("#event-title").value.trim();
    const date = qs("#event-date").value;
    const start = qs("#event-start").value;
    const end = qs("#event-end").value;
    const tag = qs("#event-tag").value;

    if (!title || !date || !start || !end || !tag) {
      setError(errEl, "Заполни все поля");
      return;
    }

    const dur = diffHoursRounded(start, end);
    if (!dur.ok) {
      setError(errEl, "Время конца должно быть позже времени начала (без перехода через полночь)");
      return;
    }

    let rate = null;
    let income = 0;
    let hoursRounded = dur.hours;

    if (tag === "работа") {
      const rateVal = Number(qs("#event-rate").value);
      if (!Number.isFinite(rateVal) || rateVal < 0) {
        setError(errEl, "Для работы укажи корректную ставку (₽/час)");
        return;
      }
      rate = Math.round(rateVal);
      income = rate * hoursRounded;
    }

    const data = loadUserData(currentUser);
    data.events.push({
      id: crypto.randomUUID(),
      title,
      date,
      start,
      end,
      tag,
      rate,
      hoursRounded,
      income,
      createdAt: Date.now(),
    });
    saveUserData(currentUser, data);

    setError(errEl, "");
    qs("#event-form").reset();
    qs("#event-tag").value = "работа";
    show(rateWrap);

    closeModal("#modal-event");
    renderAll();
  });

  // submit expense
  qs("#expense-form")?.addEventListener("submit", (ev) => {
    ev.preventDefault();
     if (!requireAuth()) return;
    const errEl = qs("#expense-error");

    const title = qs("#expense-title").value.trim();
    const amountVal = Number(qs("#expense-amount").value);
    const category = qs("#expense-category").value;

    if (!title || !category) {
      setError(errEl, "Заполни все поля");
      return;
    }
    if (!Number.isFinite(amountVal) || amountVal < 0) {
      setError(errEl, "Укажи корректную стоимость");
      return;
    }

    const data = loadUserData(currentUser);
    data.expenses.push({
      id: crypto.randomUUID(),
      title,
      amount: Math.round(amountVal),
      category,
      date: selectedDay || yyyyMmDd(Date.now()),
      createdAt: Date.now(),
    });
    saveUserData(currentUser, data);

    setError(errEl, "");
    qs("#expense-form").reset();

    closeModal("#modal-expense");
    renderAll();
  });

  // submit income
  qs("#income-form")?.addEventListener("submit", (ev) => {
    ev.preventDefault();
     if (!requireAuth()) return;
    const errEl = qs("#income-error");

    const title = qs("#income-title").value.trim();
    const amountVal = Number(qs("#income-amount").value);
    const category = qs("#income-category").value;

    if (!title || !category) {
      setError(errEl, "Заполни все поля");
      return;
    }
    if (!Number.isFinite(amountVal) || amountVal < 0) {
      setError(errEl, "Укажи корректную сумму");
      return;
    }

    const data = loadUserData(currentUser);
    data.incomes.push({
      id: crypto.randomUUID(),
      title,
      amount: Math.round(amountVal),
      category,
      date: selectedDay || yyyyMmDd(Date.now()),
      createdAt: Date.now(),
    });
    saveUserData(currentUser, data);

    setError(errEl, "");
    qs("#income-form").reset();

    closeModal("#modal-income");
    renderAll();
  });
}

window.addEventListener("DOMContentLoaded", init);

