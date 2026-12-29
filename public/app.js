import { applyTheme, telegramSeed, DEFAULT_SEED } from "./vendor/material.js";
import { shapeMask, shapeSvg } from "./shapes.js";
import { applyStaticI18n, detectLang, LANGUAGES, setLang, t } from "./i18n/index.js";

/* ---------------------------------------------------------------- 基础环境 */

const tg = window.Telegram?.WebApp;
const params = new URLSearchParams(location.search);
const TG_LANG = window.Telegram?.WebApp?.initDataUnsafe?.user?.language_code;
const GITHUB_SSH_DOC =
  "https://docs.github.com/zh/authentication/connecting-to-github-with-ssh/generating-a-new-ssh-key-and-adding-it-to-the-ssh-agent";

const ICONS = {
  dark: '<path d="M12 21q-3.75 0-6.375-2.625T3 12q0-3.75 2.625-6.375T12 3q.35 0 .688.025t.662.075q-1.025.725-1.638 1.887T11.1 7.5q0 2.25 1.575 3.825T16.5 12.9q1.375 0 2.537-.613T20.925 10.65q.05.325.062.662Q21 11.65 21 12q0 3.75-2.625 6.375T12 21Z"/>',
  light:
    '<path d="M12 17q-2.075 0-3.537-1.463T7 12q0-2.075 1.463-3.537T12 7q2.075 0 3.537 1.463T17 12q0 2.075-1.463 3.537T12 17Zm0-2q1.25 0 2.125-.875T15 12q0-1.25-.875-2.125T12 9q-1.25 0-2.125.875T9 12q0 1.25.875 2.125T12 15Zm0-10v-2m0 18v-2M5 12H3m18 0h-2M6.4 6.4 5 5m14 14-1.4-1.4M6.4 17.6 5 19M19 5l-1.4 1.4"/>',
  check: '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-1.2 14.6-4.6-4.6L7.6 10.6l3.2 3.2 6-6L18.2 9.2l-7.4 7.4Z"/>',
  tick: '<path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2Z"/>',
  shield:
    '<path d="M12 2 4 5v6c0 5 3.4 9.7 8 11 4.6-1.3 8-6 8-11V5l-8-3Zm0 2.2 6 2.2V11c0 3.9-2.5 7.6-6 8.8-3.5-1.2-6-4.9-6-8.8V6.4l6-2.2Z"/>',
  list: '<path d="M4 6h2v2H4V6Zm4 0h12v2H8V6ZM4 11h2v2H4v-2Zm4 0h12v2H8v-2ZM4 16h2v2H4v-2Zm4 0h12v2H8v-2Z"/>',
  inbox:
    '<path d="M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2Zm0 12h-4a3 3 0 0 1-6 0H5V5h14v10Z"/>',
  mail: '<path d="M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2Zm0 4-8 5-8-5V6l8 5 8-5v2Z"/>',
  block:
    '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 2a8 8 0 0 1 4.9 1.7L5.7 16.9A8 8 0 0 1 12 4Zm0 16a8 8 0 0 1-4.9-1.7l11.2-11.2A8 8 0 0 1 12 20Z"/>',
  copy: '<path d="M16 1H4a2 2 0 0 0-2 2v14h2V3h12V1Zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2Zm0 16H8V7h11v14Z"/>',
  error: '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm1 15h-2v-2h2v2Zm0-4h-2V7h2v6Z"/>',
  clock: '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16Zm1-13h-2v6l5 3 1-1.7-4-2.3V7Z"/>',
  stack: '<path d="M12 3 2 8l10 5 10-5-10-5Zm0 7.8L4.5 7 12 3.2 19.5 7 12 10.8ZM2 16l10 5 10-5-1.8-.9L12 18.8 3.8 15.1 2 16Zm0-4 10 5 10-5-1.8-.9L12 14.8 3.8 11.1 2 12Z"/>',
  chevron: '<path d="M12 15.4 5.6 9 7 7.6l5 5 5-5L18.4 9 12 15.4Z"/>',
};

function svgIcon(name, size = 20) {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="currentColor" aria-hidden="true">${ICONS[name] ?? ""}</svg>`;
}

const $ = (id) => document.getElementById(id);
const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);

/* ---------------------------------------------------------------- 主题 */

const THEME_KEY = "dm-assistant.theme";
const seed = params.get("seed") || telegramSeed() || DEFAULT_SEED;
const storedTheme = localStorage.getItem(THEME_KEY);
const themeParam = params.get("theme");
let dark = themeParam
  ? themeParam === "dark"
  : storedTheme
    ? storedTheme === "dark"
    : tg?.colorScheme
      ? tg.colorScheme === "dark"
      : window.matchMedia("(prefers-color-scheme: dark)").matches;

function paintTheme() {
  applyTheme({ seed, dark });
  $("theme-icon").innerHTML = svgIcon(dark ? "light" : "dark", 22);
  $("theme-toggle").setAttribute("aria-label", t("nav.theme"));
}
paintTheme();

$("theme-toggle").addEventListener("click", () => {
  dark = !dark;
  localStorage.setItem(THEME_KEY, dark ? "dark" : "light");
  paintTheme();
});

if (tg) {
  tg.ready();
  tg.expand();
  try {
    tg.setHeaderColor?.("#00000000");
    tg.setBackgroundColor?.("bg_color");
  } catch {}
  tg.onEvent?.("themeChanged", () => {
    if (localStorage.getItem(THEME_KEY)) return;
    dark = tg.colorScheme === "dark";
    paintTheme();
  });
}

/* ---------------------------------------------------------------- 状态 */

const state = {
  session: null,
  superAdmin: false,
  verification: null,
  timer: 0,
  countdownText: "",
  captchaTimer: null,
  oauthTimer: 0,
  githubLogin: "",
  oauthEnabled: false,
  captchaEnabled: false,
  challenge: "",
  shell: "bash",
  gate: false,
  dialogOnClose: null,
  auditLoaded: false,
  auditView: {
    causes: [],
    verify: { page: 1, status: "", cause: "", q: "" },
    log: { page: 1, action: "", q: "" },
  },
  settingsState: { fields: [], cleared: new Set(), busy: false },
  inbox: {
    allConversations: [],
    conversations: [],
    stats: null,
    statsKey: "",
    avatarCache: new Map(),
    avatarUrls: new Map(),
    filter: "all",
    query: "",
    selectedUserId: null,
    contact: null,
    messages: [],
    replyTo: null,
    pollTimer: null,
    polling: false,
    mediaCache: new Map(),
  },
};

/* ---------------------------------------------------------------- 通用 */

function authHeaders(extra = {}) {
  const headers = { ...extra };
  if (tg?.initData) headers["X-Telegram-Init-Data"] = tg.initData;
  return headers;
}

async function api(path, options = {}) {
  const headers = { "content-type": "application/json", ...authHeaders(options.headers || {}) };
  const init = { ...options, headers };
  if (init.body && typeof init.body === "object") init.body = JSON.stringify(init.body);
  const res = await fetch(path, init);
  let data = {};
  try {
    data = await res.json();
  } catch {
    data = { ok: false, error: t("err.nonJson", { status: res.status }) };
  }
  if (!res.ok || data.ok === false) {
    const error = new Error(data.error || `HTTP ${res.status}`);
    error.status = res.status;
    error.errorKey = data.errorKey;
    throw error;
  }
  return data;
}

async function fetchBlob(path) {
  const res = await fetch(path, { headers: authHeaders() });
  if (!res.ok) throw new Error(t("inbox.mediaFailed"));
  return res;
}

let toastTimer = 0;
function toast(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.add("hidden"), 4200);
}

function setHero({ eyebrow, title, sub, chips = null }) {
  if (eyebrow !== undefined) $("hero-eyebrow").textContent = eyebrow;
  if (title !== undefined) $("hero-title").textContent = title;
  if (sub !== undefined) $("hero-sub").textContent = sub;
  if (chips !== null) {
    const box = $("hero-chips");
    box.innerHTML = "";
    for (const chip of chips) {
      const el = document.createElement("span");
      el.className = chip.strong ? "chip chip--strong" : "chip";
      if (chip.id) el.id = chip.id;
      el.textContent = chip.text;
      box.appendChild(el);
    }
  }
}

function showState(name) {
  $("state-loading").classList.toggle("hidden", name !== "loading");
  $("state-empty").classList.toggle("hidden", name !== "empty");
  $("pending").classList.toggle("hidden", name !== "pending");
  $("hero-progress").classList.toggle("hidden", name !== "pending");
}

/* ---------------------------------------------------------------- 主题装饰 */

function renderHeroArt() {
  const art = $("hero-art");
  if (!art) return;
  const shape = (name, size, color, cls) =>
    `<div class="hero-shape ${cls}">${shapeSvg(name, { size, color })}</div>`;
  art.innerHTML = [
    shape("cookie9", 186, "color-mix(in srgb, var(--md-sys-color-primary) 88%, transparent)", "hero-shape--a"),
    shape("flower", 128, "var(--md-sys-color-tertiary-container)", "hero-shape--b"),
    shape("heart", 72, "color-mix(in srgb, var(--md-sys-color-primary) 55%, transparent)", "hero-shape--c"),
    shape("sunny", 62, "color-mix(in srgb, var(--md-sys-color-on-primary-container) 32%, transparent)", "hero-shape--d"),
  ].join("");
  if (!("IntersectionObserver" in window)) {
    art.classList.add("is-visible");
    return;
  }
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) art.classList.toggle("is-visible", entry.isIntersecting);
    },
    { threshold: 0.15 },
  );
  observer.observe(art);
}

function wavePath(width = 100, height = 10, amplitude = 2.6, wavelength = 10) {
  const mid = height / 2;
  const start = -wavelength;
  const end = width + wavelength;
  let d = `M${start} ${mid}`;
  for (let x = start; x < end; x += wavelength / 2) {
    const up = Math.round((x - start) / (wavelength / 2)) % 2 === 0;
    d += ` Q${x + wavelength / 4} ${mid + (up ? -amplitude : amplitude)} ${x + wavelength / 2} ${mid}`;
  }
  return d;
}

function initWave() {
  const d = wavePath();
  $("wavy-track").setAttribute("d", d);
  $("wavy-bar").setAttribute("d", d);
}

/* ---------------------------------------------------------------- 轮询 */

function startPoll(fn, { first = 2000, max = 10000, limit = 45 } = {}) {
  let timer = 0;
  let attempts = 0;
  let delay = first;
  let stopped = false;

  const stop = () => {
    stopped = true;
    if (timer) {
      clearTimeout(timer);
      timer = 0;
    }
  };

  const schedule = () => {
    if (!stopped) timer = window.setTimeout(tick, delay);
  };

  const tick = async () => {
    if (stopped) return;
    if (document.hidden) {
      schedule();
      return;
    }
    attempts += 1;
    let done = false;
    try {
      done = Boolean(await fn());
    } catch {
      /* 网络抖动继续轮询 */
    }
    if (done || attempts >= limit) {
      stop();
      return;
    }
    delay = Math.min(max, Math.round(delay * 1.5));
    schedule();
  };

  const onVisible = () => {
    if (stopped || document.hidden) return;
    if (timer) clearTimeout(timer);
    delay = first;
    schedule();
  };
  document.addEventListener("visibilitychange", onVisible);
  schedule();
  return {
    stop: () => {
      stop();
      document.removeEventListener("visibilitychange", onVisible);
    },
  };
}

function stopCaptchaPolling() {
  if (state.captchaTimer) {
    if (typeof state.captchaTimer === "object") state.captchaTimer.stop?.();
    else clearInterval(state.captchaTimer);
    state.captchaTimer = null;
  }
}

function stopOAuthPolling() {
  if (state.oauthTimer) {
    if (typeof state.oauthTimer === "object") state.oauthTimer.stop?.();
    else clearInterval(state.oauthTimer);
    state.oauthTimer = 0;
  }
}

function loadScriptOnce(src) {
  if ([...document.scripts].some((s) => s.src === src)) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const el = document.createElement("script");
    el.src = src;
    el.async = true;
    const timer = setTimeout(() => reject(new Error(`脚本加载超时：${src}`)), 12_000);
    el.onload = () => {
      clearTimeout(timer);
      resolve();
    };
    el.onerror = () => {
      clearTimeout(timer);
      reject(new Error(`脚本加载失败：${src}`));
    };
    document.head.appendChild(el);
  });
}

/* ---------------------------------------------------------------- 会话与验证 */

function applyNavVisibility() {
  const nav = $("nav");
  nav.classList.toggle("hidden", !state.superAdmin);
  for (const button of nav.querySelectorAll("button")) {
    const view = button.dataset.view;
    if (state.superAdmin) button.classList.toggle("hidden", view === "verify");
    else button.classList.toggle("hidden", view !== "verify");
  }
}

function switchTab(name) {
  $("view-verify").classList.toggle("hidden", name !== "verify");
  $("view-inbox").classList.toggle("hidden", name !== "inbox");
  $("view-audit").classList.toggle("hidden", name !== "audit");
  $("view-bindings").classList.toggle("hidden", name !== "bindings");
  $("view-settings").classList.toggle("hidden", name !== "settings");
  for (const button of $("nav").querySelectorAll("button")) {
    button.setAttribute("aria-selected", String(button.dataset.view === name));
  }
  const active = $("nav").querySelector('button[aria-selected="true"]');
  active?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });

  if (name !== "inbox") stopInboxPolling();
  if (name === "inbox") {
    void loadInbox();
    if (state.inbox.selectedUserId) startInboxPolling();
  }
  if (name === "audit" && !state.auditLoaded) {
    state.auditLoaded = true;
    void loadAudit();
  }
  if (name === "bindings") {
    void loadBindings();
  }
  if (name === "settings" && state.settingsState.fields.length === 0) {
    void loadSettings();
  }
}

async function loadSession() {
  try {
    const data = await api("/api/session");
    state.session = data;
    state.superAdmin = Boolean(data.superAdmin);
    state.verification = data.verification;
    state.githubLogin = data.github?.login || "";
    state.oauthEnabled = Boolean(data.oauth?.enabled);
    state.captchaEnabled = (data.methods ?? []).some((m) => m.id === "captcha");
    state.gate = false;
    applyNavVisibility();

    if (state.superAdmin) {
      switchTab("inbox");
      return;
    }

    switchTab("verify");
    if (data.dmVerified?.verified) {
      renderVerifiedState(data.dmVerified);
    } else if (data.quotaExceeded) {
      renderVerifyError(t("verify.quotaExceeded"));
    } else if (state.verification) {
      renderVerification();
    } else {
      renderVerifyError(t("verify.noVerification"));
    }
  } catch (err) {
    if (err.status === 401 && !tg?.initData) {
      await enterBrowserGate();
    } else {
      switchTab("verify");
      renderVerifyError(err.message);
    }
  }
}

function closeMiniAppOrOpenBot() {
  if (tg?.close) {
    try {
      tg.close();
      return;
    } catch {}
  }
  const bot = state.session?.botUsername;
  if (bot) window.open(`https://t.me/${bot}`, "_blank", "noopener");
}

function renderVerifiedState(info) {
  showState("empty");
  $("empty-title").textContent = t("verify.verifiedTitle");
  const until = info.expiresAt ? `\n${t("verify.verifiedUntil", { time: fmtTimeFull(info.expiresAt) })}` : "";
  $("empty-text").textContent = `${t("verify.verifiedText")}${until}`;
  $("empty-actions").innerHTML = `<md-filled-button id="back-chat">${esc(t("verify.backToChat"))}</md-filled-button>`;
  $("back-chat").addEventListener("click", closeMiniAppOrOpenBot);
  setHero({
    eyebrow: t("hero.eyebrow"),
    title: t("hero.verifiedTitle"),
    sub: t("hero.verifiedSub"),
    chips: [],
  });
}

function renderVerifyError(message) {
  showState("empty");
  $("empty-title").textContent = t("verify.loadFail");
  $("empty-text").textContent = message;
  $("empty-actions").innerHTML = `
    <md-filled-tonal-button id="verify-retry">${esc(t("verify.backToChat"))}</md-filled-tonal-button>`;
  const btn = $("verify-retry");
  if (btn) {
    btn.textContent = t("verify.openBot");
    btn.addEventListener("click", () => {
      if (tg?.initData) void loadSession();
      else closeMiniAppOrOpenBot();
    });
  }
  setHero({
    eyebrow: t("hero.eyebrow"),
    title: t("hero.verifyTitle"),
    sub: message,
    chips: [],
  });
}

function renderVerification() {
  showState("pending");
  setHero({
    eyebrow: t("hero.eyebrow"),
    title: t("hero.verifyTitle"),
    sub: t("hero.verifySub"),
    chips: [{ text: t("hero.remaining", { time: "10:00" }), id: "hero-countdown", strong: true }],
  });
  startCountdown(state.verification.expiresAt, state.verification.createdAt);
  void loadPanel();
}

function startCountdown(expiresAt, startedAt = null) {
  clearInterval(state.timer);
  const totalMs = Math.max(1, startedAt ? expiresAt - startedAt : expiresAt - Date.now());
  const tick = () => {
    const left = Math.max(0, expiresAt - Date.now());
    const total = Math.floor(left / 1000);
    const time = `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
    const text = left > 0 ? t("hero.remaining", { time }) : t("hero.expired");
    state.countdownText = time;
    const chip = $("hero-countdown");
    if (chip) chip.textContent = text;
    const mask = $("wavy-mask");
    if (mask) {
      const pct = Math.max(0, Math.min(1, left / totalMs)) * 100;
      // 剩余时间比例按验证创建时间计算，避免打开 MiniApp 较晚时进度条从满格重新开始
      mask.style.setProperty("--pct", `${pct}%`);
    }
    if (left === 0) {
      clearInterval(state.timer);
      $("method-panel").innerHTML = `<p class="md-typescale-body-medium muted">${esc(t("panel.expiredVerify"))}</p>`;
    }
  };
  tick();
  state.timer = window.setInterval(tick, 1000);
}

async function loadPanel() {
  const panel = $("method-panel");
  panel.innerHTML = `<p class="md-typescale-body-medium muted">${esc(t("panel.loading"))}</p>`;

  const methods = state.session?.methods ?? [];
  const tabs = [];
  if (state.captchaEnabled) tabs.push({ id: "captcha", label: t("method.captcha") });
  if (methods.some((m) => m.id === "github")) tabs.push({ id: "github", label: t("method.ssh") });
  if (state.oauthEnabled) tabs.push({ id: "oauth", label: t("method.oauth") });

  if (tabs.length === 0) {
    panel.innerHTML = `<p class="md-typescale-body-medium" style="color:var(--md-sys-color-error)">${esc(t("verify.noVerification"))}</p>`;
    return;
  }

  if (tabs.length === 1) {
    await renderMethod(panel, tabs[0].id);
    return;
  }

  panel.innerHTML = `
    <div class="segmented segmented--sm panel__switch" role="tablist" aria-label="${esc(t("panel.methods"))}" id="pm-switch">
      ${tabs
        .map(
          (tab, i) =>
            `<button type="button" role="tab" data-method="${tab.id}" aria-selected="${i === 0}">${methodIcon(tab.id)}<span>${esc(tab.label)}</span></button>`,
        )
        .join("")}
    </div>
    <div id="pm-body"></div>`;

  const body = $("pm-body");
  const switchTo = async (method) => {
    for (const b of $("pm-switch").querySelectorAll("button")) {
      b.setAttribute("aria-selected", String(b.dataset.method === method));
    }
    stopOAuthPolling();
    stopCaptchaPolling();
    await renderMethod(body, method);
  };
  for (const b of $("pm-switch").querySelectorAll("button")) {
    b.addEventListener("click", () => void switchTo(b.dataset.method));
  }
  await switchTo(tabs[0].id);
}

const METHOD_ICONS = {
  ssh: '<svg viewBox="0 0 1024 1024" aria-hidden="true"><path fill="currentColor" d="M418.133333 499.2c-21.333333-34.133333-29.866667-72.533333-29.866666-115.2 0-119.466667 93.866667-213.333333 213.333333-213.333333s213.333333 93.866667 213.333333 213.333333-93.866667 213.333333-213.333333 213.333333c-46.933333 0-85.333333-12.8-123.733333-38.4l-98.133334 98.133334 46.933334 46.933333-59.733334 59.733333-46.933333-46.933333-29.866667 29.866667 46.933334 46.933333L277.333333 853.333333 170.666667 746.666667l247.466666-247.466667zM601.6 256c-72.533333 0-128 55.466667-128 128s55.466667 128 128 128 128-55.466667 128-128-59.733333-128-128-128z"/></svg>',
  oauth: '<svg viewBox="0 0 98 96" aria-hidden="true"><path fill="currentColor" d="M41.4395 69.3848C28.8066 67.8535 19.9062 58.7617 19.9062 46.9902C19.9062 42.2051 21.6289 37.0371 24.5 33.5918C23.2559 30.4336 23.4473 23.7344 24.8828 20.959C28.7109 20.4805 33.8789 22.4902 36.9414 25.2656C40.5781 24.1172 44.4062 23.543 49.0957 23.543C53.7852 23.543 57.6133 24.1172 61.0586 25.1699C64.0254 22.4902 69.2891 20.4805 73.1172 20.959C74.457 23.543 74.6484 30.2422 73.4043 33.4961C76.4668 37.1328 78.0937 42.0137 78.0937 46.9902C78.0937 58.7617 69.1934 67.6621 56.3691 69.2891C59.623 71.3945 61.8242 75.9883 61.8242 81.252L61.8242 91.2051C61.8242 94.0762 64.2168 95.7031 67.0879 94.5547C84.4102 87.9512 98 70.6289 98 49.1914C98 22.1074 75.9883 6.69539e-07 48.9043 4.309e-07C21.8203 1.92261e-07 -1.9479e-07 22.1074 -4.3343e-07 49.1914C-6.20631e-07 70.4375 13.4941 88.0469 31.6777 94.6504C34.2617 95.6074 36.75 93.8848 36.75 91.3008L36.75 83.6445C35.4102 84.2188 33.6875 84.6016 32.1562 84.6016C25.8398 84.6016 22.1074 81.1563 19.4277 74.7441C18.375 72.1602 17.2266 70.6289 15.0254 70.3418C13.877 70.2461 13.4941 69.7676 13.4941 69.1934C13.4941 68.0449 15.4082 67.1836 17.3223 67.1836C20.0977 67.1836 22.4902 68.9063 24.9785 72.4473C26.8926 75.2227 28.9023 76.4668 31.2949 76.4668C33.6875 76.4668 35.2187 75.6055 37.4199 73.4043C39.0469 71.7773 40.291 70.3418 41.4395 69.3848Z"/></svg>',
  captcha: '<svg viewBox="0 0 1024 1024" aria-hidden="true"><path fill="currentColor" d="M941.639344 146.360656l-25.180328-0.52459c-1.04918 0-101.245902-2.098361-205.639344-43.016394-105.967213-40.918033-175.213115-89.180328-175.737705-89.704918L519.868852 2.622951c-2.098361-1.57377-5.245902-2.622951-8.393442-2.622951-3.147541 0-5.770492 1.04918-7.868853 2.622951l-15.213114 10.491803c-2.622951 2.098361-70.295082 48.786885-175.737705 90.229508-104.393443 40.918033-204.590164 43.016393-205.639345 43.016394l-25.180327 0.52459C74.491803 146.360656 68.721311 152.131148 68.721311 158.95082v419.147541c0 97.04918 59.803279 207.737705 163.672132 303.737705 93.377049 86.032787 203.016393 142.163934 279.081967 142.163934 76.590164 0 186.229508-55.606557 279.606557-142.163934 103.868852-96 163.672131-206.688525 163.672131-304.262296V158.95082c0-6.819672-5.770492-12.590164-13.114754-12.590164z m-209.311475 256l-268.590164 268.065574c-6.295082 6.295082-15.213115 9.967213-24.131148 9.967213s-17.836066-3.672131-24.131147-9.967213l-123.803279-123.803279c-13.114754-13.114754-13.114754-35.147541 0-48.262295 6.295082-6.295082 15.213115-9.967213 24.131148-9.967213 8.918033 0 17.836066 3.672131 24.131147 9.967213l99.672131 99.672131 243.934427-243.934426c6.295082-6.295082 15.213115-9.967213 24.131147-9.967213 9.442623 0 17.836066 3.672131 24.655738 9.967213 6.295082 6.295082 9.967213 15.213115 9.967213 24.131147 0 8.918033-3.147541 17.311475-9.967213 24.131148z"/></svg>',
};

function methodIcon(id) {
  return METHOD_ICONS[id === "github" ? "ssh" : id] ?? "";
}

async function renderMethod(body, method) {
  body.innerHTML = `<p class="md-typescale-body-medium muted">${esc(t("panel.loading"))}</p>`;
  if (method === "oauth") {
    renderOAuthPanel(body);
    return;
  }
  try {
    const data = await api(
      `/api/verify/start?method=${encodeURIComponent(method)}&verificationId=${encodeURIComponent(state.verification.id)}`,
    );
    state.challenge = data.challenge || "";
    if (method === "captcha") renderCaptchaPanel(body, data);
    else if (method === "github") renderGithubPanel(body, data);
    else body.innerHTML = `<p class="md-typescale-body-medium">${esc(t("method.other"))}</p>`;
  } catch (err) {
    body.innerHTML = `<p class="md-typescale-body-medium" style="color:var(--md-sys-color-error)">${esc(err.message)}</p>`;
  }
}

function onDmVerified(result) {
  clearInterval(state.timer);
  stopCaptchaPolling();
  stopOAuthPolling();
  const verifiedUntil = result?.verifiedUntil ?? null;
  state.verification = null;
  if (state.session) {
    state.session.dmVerified = { verified: true, expiresAt: verifiedUntil, method: "captcha" };
  }
  renderVerifiedState({ verified: true, expiresAt: verifiedUntil });
  showResultDialog({
    title: t("dialog.approved.title"),
    text: t("dialog.approved.text"),
    tone: "success",
    closeText: t("verify.backToChat"),
    onClose: closeMiniAppOrOpenBot,
  });
}

/* ---------------------------------------------------------------- 人机验证 */

function renderCaptchaPanel(body, start) {
  const req = start.requirements ?? {};
  if (req.provider === "turnstile") {
    void renderTurnstilePanel(body, req);
    return;
  }
  void renderCapPanel(body, req);
}

async function renderCapPanel(body, req) {
  try {
    if (req.widget) await loadScriptOnce(req.widget);
  } catch (err) {
    body.innerHTML = `<p class="md-typescale-body-medium captcha__err">${esc(err?.message ?? t("panel.captcha.failed"))}</p>`;
    return;
  }

  body.innerHTML = `
    <div class="panel__head panel__head--center">
      <h2 class="md-typescale-headline-medium">${esc(t("panel.captcha.title"))}</h2>
      <p class="md-typescale-body-medium muted">${esc(t("panel.captcha.desc"))}</p>
    </div>
    <div class="captcha" data-endpoint="${esc(req.endpoint ?? "")}"></div>
    <div class="captcha__actions">
      <md-filled-button id="cap-go" disabled>${esc(t("panel.captcha.submit"))}</md-filled-button>
    </div>
    <p id="cap-err" class="md-typescale-body-small captcha__err"></p>`;

  const mount = body.querySelector(".captcha");
  const widget = document.createElement("cap-widget");
  widget.setAttribute("data-cap-api-endpoint", String(req.endpoint ?? ""));
  const capCopy = {
    "data-cap-i18n-initial-state": "点击开始验证",
    "data-cap-i18n-verifying-label": "正在计算…",
    "data-cap-i18n-solved-label": "计算完成",
    "data-cap-i18n-error-label": "验证失败，重试一次",
    "data-cap-i18n-verify-aria-label": "点击开始验证",
    "data-cap-i18n-verifying-aria-label": "正在计算，请稍候",
    "data-cap-i18n-verified-aria-label": "计算完成，请点下方按钮",
    "data-cap-i18n-error-aria-label": "验证出错，请重试",
  };
  for (const [k, v] of Object.entries(capCopy)) widget.setAttribute(k, v);
  mount.appendChild(widget);

  const go = $("cap-go");
  const errBox = $("cap-err");
  let submitting = false;

  const submit = async () => {
    if (submitting) return;
    submitting = true;
    go.disabled = true;
    errBox.textContent = "";
    try {
      const result = await api("/api/verify/submit", {
        method: "POST",
        body: { method: "captcha", verificationId: state.verification.id },
      });
      onDmVerified(result);
    } catch (err) {
      submitting = false;
      go.disabled = false;
      errBox.textContent = err?.message ?? t("panel.captcha.failed");
    }
  };

  widget.addEventListener("solve", () => {
    go.removeAttribute("disabled");
    go.disabled = false;
    window.setTimeout(() => void submit(), 250);
  });
  go.addEventListener("click", () => void submit());

  const verificationId = state.verification?.id;
  if (!verificationId) return;
  stopCaptchaPolling();
  state.captchaTimer = startPoll(
    async () => {
      const fresh = await api(`/api/verify/status?id=${encodeURIComponent(verificationId)}`);
      if (fresh.status !== "pending") return true;
      if (fresh.captchaSolved) {
        go.removeAttribute("disabled");
        go.disabled = false;
      }
      return false;
    },
    { first: 2500, max: 15000, limit: 40 },
  );
}

async function renderTurnstilePanel(body, req) {
  if (!req.siteKey) {
    body.innerHTML = `<p class="md-typescale-body-medium" style="color:var(--md-sys-color-error)">${esc(t("panel.captcha.failed"))}</p>`;
    return;
  }
  try {
    await loadScriptOnce("https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit");
  } catch (err) {
    body.innerHTML = `<p class="md-typescale-body-medium captcha__err">${esc(err?.message ?? t("panel.captcha.failed"))}</p>`;
    return;
  }

  body.innerHTML = `
    <div class="panel__head panel__head--center">
      <h2 class="md-typescale-headline-medium">${esc(t("panel.captcha.title"))}</h2>
      <p class="md-typescale-body-medium muted">${esc(t("panel.captcha.desc"))}</p>
    </div>
    <div id="ts-slot" class="captcha"></div>
    <div class="captcha__actions">
      <md-filled-button id="cap-go" disabled>${esc(t("panel.captcha.submit"))}</md-filled-button>
    </div>
    <p id="cap-err" class="md-typescale-body-small captcha__err"></p>`;

  let turnstileToken = "";
  let submitting = false;
  const go = $("cap-go");
  const errBox = $("cap-err");

  const submit = async () => {
    if (submitting) return;
    if (!turnstileToken) turnstileToken = window.turnstile?.getResponse?.("#ts-slot") || "";
    if (!turnstileToken) return;
    submitting = true;
    go.disabled = true;
    errBox.textContent = "";
    try {
      const result = await api("/api/verify/submit", {
        method: "POST",
        body: { method: "captcha", turnstileToken, verificationId: state.verification.id },
      });
      onDmVerified(result);
    } catch (err) {
      submitting = false;
      go.disabled = false;
      turnstileToken = "";
      window.turnstile?.reset?.("#ts-slot");
      errBox.textContent = err?.message ?? t("panel.captcha.failed");
    }
  };

  go.addEventListener("click", () => void submit());
  window.turnstile?.render("#ts-slot", {
    sitekey: String(req.siteKey),
    appearance: "always",
    theme: document.documentElement.dataset.theme === "dark" ? "dark" : "light",
    callback: (token) => {
      turnstileToken = token;
      go.removeAttribute("disabled");
      go.disabled = false;
      window.setTimeout(() => void submit(), 80);
    },
    "expired-callback": () => {
      turnstileToken = "";
      go.disabled = true;
    },
  });
}

/* ---------------------------------------------------------------- GitHub SSH */

function githubCommand(shell) {
  return shell === "pwsh"
    ? `"${state.challenge}" | ssh-keygen -Y sign -f $HOME/.ssh/id_ed25519 -n file -`
    : `echo "${state.challenge}" | ssh-keygen -Y sign -f ~/.ssh/id_ed25519 -n file -`;
}

function renderGithubPanel(panel, data) {
  const requirements = data.requirements || {};
  const notes = [];
  if (requirements.minAccountAgeDays > 0) notes.push(t("panel.ssh.noteAge", { days: requirements.minAccountAgeDays }));
  if (requirements.requiredOrg) notes.push(t("panel.ssh.noteOrg", { org: requirements.requiredOrg }));

  panel.innerHTML = `
    <div class="panel__head">
      <h2 class="md-typescale-headline-medium">${esc(t("panel.ssh.title"))}</h2>
      <p class="md-typescale-body-medium muted">
        ${esc(t("panel.ssh.desc"))}
        <a href="${GITHUB_SSH_DOC}" target="_blank" rel="noreferrer">${esc(t("panel.ssh.doc"))}</a>
      </p>
      ${notes.length ? `<p class="md-typescale-body-small muted">${esc(t("panel.ssh.extra", { notes: notes.join("；") }))}</p>` : ""}
    </div>
    <ol class="steps">
      <li class="step">
        <div class="step__avatar tone-primary">1</div>
        <div class="step__body">
          <h3 class="md-typescale-title-medium">${esc(t("panel.ssh.step1.title"))}</h3>
          <p class="md-typescale-body-medium muted">${esc(t("panel.ssh.step1.sub"))}</p>
          <md-outlined-text-field id="gh-username" label="${esc(t("panel.ssh.step1.label"))}"></md-outlined-text-field>
        </div>
      </li>
      <li class="step">
        <div class="step__avatar tone-secondary">2</div>
        <div class="step__body">
          <h3 class="md-typescale-title-medium">${esc(t("panel.ssh.step2.title"))}</h3>
          <p class="md-typescale-body-medium muted">${esc(t("panel.ssh.step2.sub"))}</p>
          <div class="code">
            <div class="code__head">
              <div class="segmented segmented--sm" role="tablist" aria-label="${esc(t("panel.shell"))}" id="gh-shells"></div>
            </div>
            <pre id="gh-cmd"></pre>
            <div class="code__foot">
              <md-text-button id="gh-copy">${svgIcon("copy", 18)}<span>${esc(t("panel.ssh.copy"))}</span></md-text-button>
            </div>
          </div>
        </div>
      </li>
      <li class="step">
        <div class="step__avatar tone-tertiary">3</div>
        <div class="step__body">
          <h3 class="md-typescale-title-medium">${esc(t("panel.ssh.step3.title"))}</h3>
          <md-outlined-text-field id="gh-signature" type="textarea" rows="5" label="${esc(t("panel.ssh.step3.label"))}"></md-outlined-text-field>
        </div>
      </li>
    </ol>
    <div class="panel__actions">
      <md-filled-button id="gh-submit" disabled>${esc(t("panel.ssh.submit"))}</md-filled-button>
    </div>
    <p class="md-typescale-body-small hidden" id="gh-error" style="color:var(--md-sys-color-error);margin-top:12px"></p>`;

  const shells = $("gh-shells");
  const syncShells = () => {
    for (const button of shells.querySelectorAll("button")) {
      button.setAttribute("aria-selected", String(button.dataset.shell === state.shell));
    }
  };
  for (const [id, label] of [
    ["bash", "Bash"],
    ["pwsh", "PowerShell"],
  ]) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.shell = id;
    button.textContent = label;
    button.setAttribute("role", "tab");
    button.addEventListener("click", () => {
      state.shell = id;
      syncShells();
      $("gh-cmd").textContent = githubCommand(id);
    });
    shells.appendChild(button);
  }
  syncShells();
  $("gh-cmd").textContent = githubCommand(state.shell);

  $("gh-copy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(githubCommand(state.shell));
      toast(t("panel.ssh.copied"));
    } catch {
      toast(t("panel.ssh.copyFail"));
    }
  });

  const username = $("gh-username");
  const signature = $("gh-signature");
  const submit = $("gh-submit");
  const refresh = () => {
    const name = username.value.trim().replace(/^@/, "");
    const nameOk = /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(name.replace(/^@+/, ""));
    const sigOk = signature.value.includes("BEGIN SSH SIGNATURE");
    username.error = name.length > 0 && !nameOk;
    signature.error = signature.value.trim().length > 0 && !sigOk;
    submit.disabled = !(nameOk && sigOk);
  };
  username.addEventListener("input", refresh);
  signature.addEventListener("input", refresh);

  submit.addEventListener("click", async () => {
    submit.disabled = true;
    submit.textContent = t("panel.submitting");
    $("gh-error").classList.add("hidden");
    try {
      const result = await api("/api/verify/submit", {
        method: "POST",
        body: {
          method: "github",
          verificationId: state.verification.id,
          username: username.value.trim(),
          signature: signature.value.trim(),
        },
      });
      onDmVerified(result);
    } catch (err) {
      $("gh-error").textContent = err.message;
      $("gh-error").classList.remove("hidden");
      showResultDialog({ title: t("dialog.error.title"), text: err.message, tone: "error" });
      submit.disabled = false;
      submit.textContent = t("panel.ssh.submit");
    }
  });
}

/* ---------------------------------------------------------------- GitHub OAuth */

function renderOAuthPanel(panel) {
  panel.innerHTML = `
    <div class="panel__head">
      <h2 class="md-typescale-headline-medium">${esc(t("panel.oauth.title"))}</h2>
      <p class="md-typescale-body-medium muted">
        ${esc(t("panel.oauth.desc"))}
        ${
          state.githubLogin
            ? `<span class="bound bound--inline">${esc(t("panel.oauth.bound", { login: state.githubLogin }))}</span>`
            : ""
        }
      </p>
    </div>
    <div class="actions">
      <md-filled-button id="oauth-start">${esc(t("panel.oauth.start"))}</md-filled-button>
    </div>
    <p class="md-typescale-body-small muted" id="oauth-status" style="margin-top:16px"></p>`;

  $("oauth-start").addEventListener("click", async () => {
    const button = $("oauth-start");
    button.disabled = true;
    $("oauth-status").textContent = t("panel.oauth.opening");
    try {
      const data = await api(
        `/api/oauth/github/start?verificationId=${encodeURIComponent(state.verification.id)}`,
      );
      const url = data.url;
      if (tg?.openLink) tg.openLink(url);
      else window.open(url, "_blank", "noopener");
      $("oauth-status").textContent = t("panel.oauth.opened");
      stopOAuthPolling();
      state.oauthTimer = startPoll(
        async () => {
          const status = await api("/api/oauth/github/status");
          if (!status.bound) return false;
          state.githubLogin = status.bound.login;
          $("oauth-status").textContent = t("panel.oauth.done", { login: status.bound.login });
          if (status.verified) {
            onDmVerified({ verifiedUntil: status.verifiedUntil });
          } else {
            const fresh = await api("/api/session").catch(() => null);
            if (fresh?.dmVerified?.verified) onDmVerified({ verifiedUntil: fresh.dmVerified.expiresAt });
          }
          return true;
        },
        { first: 2000, max: 15000, limit: 40 },
      );
    } catch (err) {
      $("oauth-status").textContent = err.message;
      button.disabled = false;
    }
  });
}

/* ---------------------------------------------------------------- 浏览器门禁 */

async function enterBrowserGate() {
  state.gate = true;
  state.superAdmin = false;
  applyNavVisibility();
  switchTab("verify");
  showState("pending");
  $("hero-progress").classList.add("hidden");

  const adminPath = location.pathname === "/admin";
  const expired = new URLSearchParams(location.search).get("expired") === "1";

  let bot = "";
  let loggedIn = false;
  try {
    const meta = await api("/api/meta");
    bot = meta.botUsername ?? "";
    loggedIn = Boolean(meta.admin);
  } catch {
    /* ignore */
  }

  if (loggedIn && !expired) {
    location.replace("/admin");
    return;
  }

  const panel = $("method-panel");
  panel.innerHTML = adminPath
    ? `<div class="panel__head panel__head--center">
        <h2 class="md-typescale-headline-medium">${esc(t("gate.admin.title"))}</h2>
        <p class="md-typescale-body-medium muted" id="gate-desc">${esc(expired ? t("gate.admin.expired") : t("gate.admin.text"))}</p>
      </div>
      <div class="panel__actions panel__actions--center">
        <md-filled-button id="gate-login">${esc(t("gate.admin.button"))}</md-filled-button>
      </div>`
    : `<div class="panel__head panel__head--center">
        <h2 class="md-typescale-headline-medium">${esc(t("gate.bot.title"))}</h2>
        <p class="md-typescale-body-medium muted" id="gate-desc">${esc(t("gate.bot.text"))}</p>
      </div>
      <div class="panel__actions panel__actions--center">
        <md-filled-button id="gate-bot">${esc(t("gate.bot.button"))}</md-filled-button>
      </div>`;

  setHero({
    eyebrow: t("app.name"),
    title: adminPath ? t("gate.admin.hero") : t("gate.bot.hero"),
    sub: "",
    chips: [],
  });

  if (!adminPath) {
    $("gate-bot")?.addEventListener("click", () => {
      if (bot) window.open(`https://t.me/${bot}`, "_blank", "noopener");
      else $("gate-desc").textContent = t("gate.bot.missing");
    });
    return;
  }

  $("gate-login").addEventListener("click", async () => {
    const button = $("gate-login");
    const label = button.textContent;
    button.setAttribute("disabled", "");
    button.textContent = t("gate.admin.opening");
    try {
      const data = await api("/api/admin/login/start", { method: "POST", body: {} });
      if (!data.url) throw new Error(t("gate.bot.missing"));
      location.href = data.url;
    } catch (err) {
      $("gate-desc").textContent = err.message;
      button.removeAttribute("disabled");
      button.textContent = label;
    }
  });
}

/* ---------------------------------------------------------------- 收件箱 */

function fmtTime(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, "0");
  const now = new Date();
  const sameYear = d.getFullYear() === now.getFullYear();
  return `${sameYear ? "" : `${d.getFullYear()}-`}${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function fmtTimeFull(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  const base = d.toLocaleString(undefined, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const zone =
    new Intl.DateTimeFormat(undefined, { timeZoneName: "short" })
      .formatToParts(d)
      .find((part) => part.type === "timeZoneName")?.value ?? "";
  return zone ? `${base} ${zone}` : base;
}

function fmtSize(bytes) {
  if (typeof bytes !== "number" || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function estimateAccountCreated(userId) {
  const tiers = [
    [1e7, "2013"], [5e7, "2014"], [1e8, "2015"], [1.5e8, "2016"],
    [2e8, "2017"], [3e8, "2018"], [4.5e8, "2019"], [6e8, "2020"],
    [8e8, "2021"], [1.2e9, "2022"], [1.9e9, "2023"], [3e9, "2024"],
    [5e9, "2024"], [6.5e9, "2025"], [7.5e9, "2025"], [9e9, "2026"],
  ];
  for (const [limit, year] of tiers) if (userId < limit) return year;
  return null;
}

function initialOf(name) {
  return String(name ?? "").trim().slice(0, 1).toUpperCase() || "?";
}

function stopInboxPolling() {
  if (state.inbox.pollTimer) {
    clearInterval(state.inbox.pollTimer);
    state.inbox.pollTimer = null;
  }
}

function clearMediaCache() {
  for (const item of state.inbox.mediaCache.values()) {
    try {
      URL.revokeObjectURL(item.url);
    } catch {}
  }
  state.inbox.mediaCache.clear();
}

function startInboxPolling() {
  stopInboxPolling();
  state.inbox.pollTimer = setInterval(async () => {
    if (document.hidden) return;
    if ($("view-inbox").classList.contains("hidden")) return;
    if (state.inbox.polling) return;
    state.inbox.polling = true;
    try {
      const query = new URLSearchParams({ filter: "all", limit: "100" });
      if (state.inbox.query) query.set("q", state.inbox.query);
      const data = await api(`/api/dm/conversations?${query.toString()}`);
      const list = $("inbox-list");
      const scrollTop = list?.scrollTop ?? 0;
      state.inbox.allConversations = data.conversations ?? [];
      state.inbox.stats = data.stats ?? null;
      renderInboxStats();
      applyInboxData();
      if (list) list.scrollTop = scrollTop;

      const uid = state.inbox.selectedUserId;
      if (!uid) return;
      const thread = await api(`/api/dm/conversations/${uid}/messages?limit=50`);
      const prev = state.inbox.messages;
      const next = thread.messages ?? [];
      const changed =
        prev.length !== next.length ||
        (prev.length > 0 && next.length > 0 && prev[prev.length - 1].id !== next[next.length - 1].id);
      if (changed) {
        const box = $("inbox-messages");
        const atBottom = box ? box.scrollHeight - box.scrollTop - box.clientHeight < 100 : true;
        state.inbox.contact = thread.contact;
        state.inbox.messages = next;
        renderThread();
        if (atBottom && box) box.scrollTop = box.scrollHeight;
        await api(`/api/dm/conversations/${uid}/read`, { method: "POST", body: {} }).catch(() => undefined);
      } else if (thread.contact && state.inbox.contact) {
        const changedStatus =
          thread.contact.blocked !== state.inbox.contact.blocked ||
          thread.contact.verified !== state.inbox.contact.verified;
        if (changedStatus) {
          state.inbox.contact = thread.contact;
          renderThread();
        }
      }
    } catch {
      /* ignore poll errors */
    } finally {
      state.inbox.polling = false;
    }
  }, 8000);
}

function conversationMatchesQuery(conv, query) {
  if (!query) return true;
  const needle = query.toLowerCase();
  return [conv.displayName, conv.username, conv.lastMessagePreview, String(conv.userId)]
    .some((value) => String(value ?? "").toLowerCase().includes(needle));
}

function filterConversations(list) {
  const filter = state.inbox.filter;
  const query = state.inbox.query;
  return list.filter((conv) => {
    if (!conversationMatchesQuery(conv, query)) return false;
    if (filter === "unread") return conv.unread > 0;
    if (filter === "verified") return Boolean(conv.verified);
    if (filter === "unverified") return !conv.verified;
    if (filter === "blocked") return Boolean(conv.blocked);
    return true;
  });
}

function applyInboxData() {
  state.inbox.conversations = filterConversations(state.inbox.allConversations);
  renderConversationList();
}

async function loadInbox() {
  const query = new URLSearchParams({ filter: "all", limit: "100" });
  if (state.inbox.query) query.set("q", state.inbox.query);
  try {
    const data = await api(`/api/dm/conversations?${query.toString()}`);
    state.inbox.allConversations = data.conversations ?? [];
    state.inbox.stats = data.stats ?? null;
    renderInboxStats();
    applyInboxData();
  } catch (err) {
    $("inbox-list").innerHTML = `<p class="inbox__empty-text">${esc(t("audit.loadFail", { error: err.message }))}</p>`;
  }
}

function renderInboxStats(force = false) {
  const s = state.inbox.stats;
  if (!s) {
    state.inbox.statsKey = "";
    $("inbox-stats").innerHTML = "";
    return;
  }
  const key = `${Number(s.total || 0)}|${Number(s.unread || 0)}|${Number(s.verified || 0)}|${Number(s.blocked || 0)}`;
  if (!force && state.inbox.statsKey === key) return;
  state.inbox.statsKey = key;
  $("inbox-stats").innerHTML = `
    <div class="card">
      <div class="stats">
        <div class="stat tone-primary">${svgIcon("inbox", 18)}<b>${Number(s.total || 0)}</b><span>${esc(t("inbox.stats.total"))}</span></div>
        <div class="stat tone-secondary">${svgIcon("mail", 18)}<b>${Number(s.unread || 0)}</b><span>${esc(t("inbox.stats.unread"))}</span></div>
        <div class="stat tone-tertiary">${svgIcon("check", 18)}<b>${Number(s.verified || 0)}</b><span>${esc(t("inbox.stats.verified"))}</span></div>
        <div class="stat tone-error">${svgIcon("block", 18)}<b>${Number(s.blocked || 0)}</b><span>${esc(t("inbox.stats.blocked"))}</span></div>
      </div>
    </div>`;
}

function statusBadge(conv) {
  if (conv.blocked) return `<span class="conv__badge conv__badge--error">${esc(t("inbox.blocked"))}</span>`;
  if (conv.verified) return `<span class="conv__badge conv__badge--ok">${esc(t("inbox.verified"))}</span>`;
  return `<span class="conv__badge">${esc(t("inbox.unverified"))}</span>`;
}

async function fetchAvatarUrl(userId) {
  const cache = state.inbox.avatarCache;
  if (cache.has(userId)) return cache.get(userId);
  const promise = (async () => {
    try {
      const res = await fetch(`/api/dm/avatar/${userId}`, { headers: authHeaders() });
      if (!res.ok) return null;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      state.inbox.avatarUrls.set(userId, url);
      return url;
    } catch {
      return null;
    }
  })();
  cache.set(userId, promise);
  return promise;
}

function avatarContent(userId, name) {
  const url = state.inbox.avatarUrls.get(userId);
  if (url) return `<img class="avatar-img" src="${url}" alt="" loading="lazy" />`;
  return esc(initialOf(name));
}

const avatarQueue = [];
let avatarActive = 0;
const AVATAR_CONCURRENCY = 2;
let avatarObserver = null;

function drainAvatarQueue() {
  while (avatarActive < AVATAR_CONCURRENCY && avatarQueue.length) {
    const el = avatarQueue.shift();
    if (!el || !el.isConnected) continue;
    const userId = Number(el.dataset.avatarUserId);
    if (!Number.isSafeInteger(userId) || userId <= 0) continue;
    avatarActive += 1;
    fetchAvatarUrl(userId)
      .then((url) => {
        if (!url || !el.isConnected || el.dataset.avatarUserId !== String(userId)) return;
        el.innerHTML = `<img class="avatar-img" src="${url}" alt="" loading="lazy" />`;
      })
      .finally(() => {
        avatarActive -= 1;
        window.setTimeout(drainAvatarQueue, 60);
      });
  }
}

function enqueueAvatar(el) {
  if (!el || el.querySelector("img.avatar-img")) return;
  if (el.dataset.avatarQueued === "1") return;
  el.dataset.avatarQueued = "1";
  avatarQueue.push(el);
  drainAvatarQueue();
}

function hydrateAvatar(el) {
  if (!el) return;
  if (el.querySelector("img.avatar-img")) return;
  const userId = Number(el.dataset.avatarUserId);
  if (!Number.isSafeInteger(userId) || userId <= 0) return;
  if (state.inbox.avatarUrls.has(userId)) {
    enqueueAvatar(el);
    return;
  }
  if (!("IntersectionObserver" in window)) {
    enqueueAvatar(el);
    return;
  }
  if (!avatarObserver) {
    avatarObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          avatarObserver?.unobserve(entry.target);
          enqueueAvatar(entry.target);
        }
      },
      { rootMargin: "120px" },
    );
  }
  if (el.dataset.avatarObserved === "1") return;
  el.dataset.avatarObserved = "1";
  avatarObserver.observe(el);
}

function hydrateAvatars(root) {
  for (const el of root.querySelectorAll("[data-avatar-user-id]")) {
    hydrateAvatar(el);
  }
}

function renderConversationList() {
  const box = $("inbox-list");
  if (!box) return;
  const rows = state.inbox.conversations;
  if (rows.length === 0) {
    box.innerHTML = `<p class="inbox__empty-text">${esc(t("inbox.empty"))}</p>`;
    return;
  }
  box.innerHTML = rows
    .map((conv) => {
      const active = conv.userId === state.inbox.selectedUserId ? " is-active" : "";
      const preview = conv.lastMessagePreview
        ? `${conv.lastMessageDirection === "out" ? `${t("inbox.you")}: ` : ""}${conv.lastMessagePreview}`
        : t("inbox.none");
      const time = fmtTime(conv.lastMessageAt || conv.firstSeenAt);
      return `<button type="button" class="conv${active}" data-user-id="${conv.userId}">
        <span class="conv__avatar" data-avatar-user-id="${conv.userId}">${avatarContent(conv.userId, conv.displayName)}</span>
        <span class="conv__body">
          <span class="conv__top">
            <span class="conv__name">${esc(conv.displayName)}</span>
            <span class="conv__time">${esc(time)}</span>
          </span>
          <span class="conv__preview">${esc(preview)}</span>
          <span class="conv__meta">
            ${conv.username ? `@${esc(conv.username)} · ` : ""}${statusBadge(conv)}
          </span>
        </span>
        ${conv.unread > 0 ? `<span class="conv__unread">${conv.unread}</span>` : ""}
      </button>`;
    })
    .join("");
  hydrateAvatars(box);
}

async function selectConversation(userId) {
  state.inbox.selectedUserId = userId;
  state.inbox.replyTo = null;
  state.inbox.contact = null;
  state.inbox.messages = [];
  clearMediaCache();
  $("inbox")?.classList.add("thread-open");
  renderConversationList();
  await loadThread();
  startInboxPolling();
}

function clearSelection() {
  state.inbox.selectedUserId = null;
  state.inbox.contact = null;
  state.inbox.messages = [];
  state.inbox.replyTo = null;
  clearMediaCache();
  stopInboxPolling();
  $("inbox")?.classList.remove("thread-open");
  renderConversationList();
  renderThread();
}

async function loadThread() {
  const uid = state.inbox.selectedUserId;
  if (!uid) return;
  try {
    const data = await api(`/api/dm/conversations/${uid}/messages?limit=50`);
    state.inbox.contact = data.contact;
    state.inbox.messages = data.messages ?? [];
    renderThread();
    const box = $("inbox-messages");
    if (box) box.scrollTop = box.scrollHeight;
    await api(`/api/dm/conversations/${uid}/read`, { method: "POST", body: {} }).catch(() => undefined);
    const conv =
      state.inbox.allConversations.find((c) => c.userId === uid) ??
      state.inbox.conversations.find((c) => c.userId === uid);
    if (conv && conv.unread > 0) {
      conv.unread = 0;
      if (state.inbox.stats) {
        state.inbox.stats.unread = Math.max(0, Number(state.inbox.stats.unread || 0) - 1);
      }
      renderInboxStats();
      applyInboxData();
    }
  } catch (err) {
    toast(err.message);
  }
}

function messageById(id) {
  return state.inbox.messages.find((m) => m.id === id) ?? null;
}

function messageContentHtml(msg) {
  const meta = msg.meta ?? {};
  const caption = msg.text ? `<div class="msg__text">${esc(msg.text).replace(/\n/g, "<br>")}</div>` : "";
  switch (msg.contentType) {
    case "text":
      return `<div class="msg__text">${esc(msg.text ?? "").replace(/\n/g, "<br>")}</div>`;
    case "photo":
      return `<div class="msg__media" data-media-id="${msg.id}" data-media-kind="image"></div>${caption}`;
    case "sticker": {
      if (meta.is_animated) {
        return `<div class="msg__sticker">${esc(meta.emoji || "🎨")} 动态贴纸</div>`;
      }
      const kind = meta.is_video ? "video-sticker" : "image-sticker";
      return `<div class="msg__media msg__media--sticker" data-media-id="${msg.id}" data-media-kind="${kind}"></div>`;
    }
    case "animation":
    case "video":
      return `<div class="msg__media" data-media-id="${msg.id}" data-media-kind="video"></div>${caption}`;
    case "video_note":
      return `<div class="msg__media msg__media--round" data-media-id="${msg.id}" data-media-kind="video"></div>`;
    case "voice":
    case "audio":
      return `<div class="msg__media" data-media-id="${msg.id}" data-media-kind="audio"></div>${caption}`;
    case "document": {
      const name = meta.file_name || "文件";
      const size = fmtSize(meta.file_size);
      return `<button type="button" class="msg__file" data-media-id="${msg.id}" data-media-kind="document" data-filename="${esc(name)}">📎 ${esc(name)}${size ? ` (${esc(size)})` : ""}</button>${caption}`;
    }
    case "location":
      return `<div class="msg__text">📍 ${esc(msg.text ?? "")}</div>`;
    case "contact":
      return `<div class="msg__text">👤 ${esc(msg.text ?? "")}</div>`;
    case "poll":
      return `<div class="msg__text">📊 ${esc(msg.text ?? "")}</div>`;
    case "dice":
      return `<div class="msg__text">${esc(msg.text ?? "🎲")}</div>`;
    default:
      return `<div class="msg__text">${esc(msg.text || `[${msg.contentType}]`).replace(/\n/g, "<br>")}</div>`;
  }
}

function messageHtml(msg) {
  let quote = "";
  if (msg.replyToId) {
    const target = messageById(msg.replyToId);
    const text = target ? target.text || `[${target.contentType}]` : t("inbox.reply");
    quote = `<div class="msg__quote">${esc(text.slice(0, 80))}</div>`;
  }
  const time = fmtTime(msg.createdAt);
  const source = msg.source === "miniapp" ? " · MiniApp" : "";
  const preTag =
    msg.direction === "in" && msg.preVerification
      ? `<span class="msg__tag">${esc(t("inbox.preVerification"))}</span>`
      : "";
  return `<div class="msg msg--${msg.direction}" data-message-id="${msg.id}">
    <div class="msg__bubble">
      ${preTag}
      ${quote}
      ${messageContentHtml(msg)}
      <div class="msg__foot">
        <span class="msg__meta" title="${esc(fmtTimeFull(msg.createdAt))}">${esc(time)}${esc(source)}</span>
        <button type="button" class="msg__reply" data-reply-id="${msg.id}">${esc(t("inbox.reply"))}</button>
      </div>
    </div>
  </div>`;
}

function renderThread() {
  const contact = state.inbox.contact;
  const threadBody = $("inbox-thread-body");
  const empty = $("inbox-thread-empty");
  if (!contact) {
    threadBody?.classList.add("hidden");
    empty?.classList.remove("hidden");
    return;
  }
  empty?.classList.add("hidden");
  threadBody?.classList.remove("hidden");

  const avatar = $("thread-avatar");
  avatar.dataset.avatarUserId = String(contact.userId);
  avatar.innerHTML = avatarContent(contact.userId, contact.displayName);
  enqueueAvatar(avatar);
  $("thread-name").textContent = contact.displayName;
  $("thread-sub").textContent = contact.username
    ? `@${contact.username} · ID ${contact.userId}`
    : `ID ${contact.userId}`;
  const chip = $("thread-status");
  if (contact.blocked) {
    chip.textContent = t("inbox.blocked");
    chip.className = "status-chip tone-error";
  } else if (contact.verified) {
    chip.textContent = t("inbox.verified");
    chip.className = "status-chip tone-primary";
  } else {
    chip.textContent = t("inbox.unverified");
    chip.className = "status-chip tone-secondary";
  }
  if (contact.verified && contact.verifiedUntil) {
    chip.title = t("verify.verifiedUntil", { time: fmtTimeFull(contact.verifiedUntil) });
  } else {
    chip.removeAttribute("title");
  }
  $("thread-block").textContent = contact.blocked ? t("inbox.unblock") : t("inbox.block");

  const messagesBox = $("inbox-messages");
  if (state.inbox.messages.length === 0) {
    messagesBox.innerHTML = `<p class="inbox__empty-text">${esc(t("inbox.none"))}</p>`;
  } else {
    messagesBox.innerHTML = state.inbox.messages.map(messageHtml).join("");
    hydrateMedia(messagesBox);
  }

  const quoteBox = $("reply-quote");
  if (state.inbox.replyTo) {
    const target = messageById(state.inbox.replyTo.id);
    const text = target ? target.text || `[${target.contentType}]` : "";
    $("reply-quote-text").textContent = t("inbox.replyQuote", { text: text.slice(0, 60) });
    quoteBox.classList.remove("hidden");
  } else {
    quoteBox.classList.add("hidden");
  }
}

async function getMedia(id) {
  const cache = state.inbox.mediaCache;
  if (cache.has(id)) return cache.get(id);
  const res = await fetchBlob(`/api/dm/media/${id}`);
  const blob = await res.blob();
  const item = {
    url: URL.createObjectURL(blob),
    type: res.headers.get("content-type") || blob.type || "application/octet-stream",
  };
  cache.set(id, item);
  return item;
}

const mediaQueue = [];
let mediaActive = 0;
const MEDIA_CONCURRENCY = 2;
let mediaObserver = null;

function renderMediaElement(el, item) {
  const kind = el.dataset.mediaKind;
  el.classList.add("is-loaded");
  if (kind === "image" || kind === "image-sticker") {
    const img = document.createElement("img");
    img.className = kind === "image-sticker" ? "msg__sticker-img" : "msg__img";
    img.src = item.url;
    img.alt = "";
    img.loading = "lazy";
    img.addEventListener("error", () => {
      el.innerHTML = `<span class="muted">${esc(t("inbox.mediaFailed"))}</span>`;
    });
    el.replaceChildren(img);
    return;
  }
  if (kind === "video" || kind === "video-sticker") {
    const video = document.createElement("video");
    video.src = item.url;
    video.playsInline = true;
    video.className = kind === "video-sticker" ? "msg__sticker-video" : "msg__video";
    if (kind === "video-sticker") {
      video.autoplay = true;
      video.loop = true;
      video.muted = true;
    } else {
      video.controls = true;
    }
    el.replaceChildren(video);
    return;
  }
  if (kind === "audio") {
    const audio = document.createElement("audio");
    audio.src = item.url;
    audio.controls = true;
    audio.className = "msg__audio";
    el.replaceChildren(audio);
  }
}

function drainMediaQueue() {
  while (mediaActive < MEDIA_CONCURRENCY && mediaQueue.length) {
    const el = mediaQueue.shift();
    if (!el || !el.isConnected) continue;
    const kind = el.dataset.mediaKind;
    if (kind === "document" || el.classList.contains("is-loaded")) continue;
    const id = Number(el.dataset.mediaId);
    if (!Number.isSafeInteger(id) || id <= 0) continue;
    mediaActive += 1;
    getMedia(id)
      .then((item) => {
        if (!el.isConnected || el.dataset.mediaId !== String(id)) return;
        renderMediaElement(el, item);
      })
      .catch(() => {
        if (!el.isConnected) return;
        el.classList.add("is-loaded");
        el.innerHTML = `<span class="muted">${esc(t("inbox.mediaFailed"))}</span>`;
      })
      .finally(() => {
        mediaActive -= 1;
        window.setTimeout(drainMediaQueue, 60);
      });
  }
}

function enqueueMedia(el) {
  if (!el || el.classList.contains("is-loaded") || el.dataset.mediaQueued === "1") return;
  el.dataset.mediaQueued = "1";
  mediaQueue.push(el);
  drainMediaQueue();
}

function hydrateMedia(root) {
  for (const el of root.querySelectorAll("[data-media-id][data-media-kind]")) {
    const kind = el.dataset.mediaKind;
    if (kind === "document" || el.dataset.mediaQueued === "1" || el.classList.contains("is-loaded")) continue;
    if (!("IntersectionObserver" in window)) {
      enqueueMedia(el);
      continue;
    }
    if (!mediaObserver) {
      mediaObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            mediaObserver?.unobserve(entry.target);
            enqueueMedia(entry.target);
          }
        },
        { rootMargin: "200px" },
      );
    }
    if (el.dataset.mediaObserved === "1") continue;
    el.dataset.mediaObserved = "1";
    mediaObserver.observe(el);
  }
}
async function sendReply() {
  const input = $("inbox-input");
  const button = $("inbox-send");
  const text = input.value.trim();
  if (!text) {
    toast(t("inbox.sendEmpty"));
    return;
  }
  const uid = state.inbox.selectedUserId;
  if (!uid) return;
  button.disabled = true;
  try {
    await api(`/api/dm/conversations/${uid}/reply`, {
      method: "POST",
      body: { text, replyToId: state.inbox.replyTo?.id ?? undefined },
    });
    input.value = "";
    autoResizeInput();
    state.inbox.replyTo = null;
    $("reply-quote").classList.add("hidden");
    await loadThread();
    await loadInbox();
  } catch (err) {
    toast(t("inbox.sendFail", { error: err.message }));
  } finally {
    button.disabled = false;
  }
}

async function markAllRead() {
  const button = $("inbox-read-all");
  if (button) button.disabled = true;
  try {
    await api("/api/dm/read-all", { method: "POST", body: {} });
    for (const conv of state.inbox.allConversations) conv.unread = 0;
    for (const conv of state.inbox.conversations) conv.unread = 0;
    if (state.inbox.stats) state.inbox.stats.unread = 0;
    renderInboxStats();
    applyInboxData();
    toast(t("inbox.readAllToast"));
  } catch (err) {
    toast(err.message);
  } finally {
    if (button) button.disabled = false;
  }
}

async function reverifyContact() {
  const contact = state.inbox.contact;
  if (!contact) return;
  const uid = contact.userId;
  try {
    await api(`/api/dm/conversations/${uid}/reverify`, { method: "POST", body: {} });
    toast(t("inbox.reverifiedToast"));
    await loadThread();
    await loadInbox();
  } catch (err) {
    toast(err.message);
  }
}

function openUserProfile() {
  const contact = state.inbox.contact;
  if (!contact) return;
  const year = estimateAccountCreated(contact.userId);
  const created = year
    ? t("inbox.profile.created", { year })
    : t("inbox.profile.createdUnknown");
  const handle = contact.username
    ? `@${esc(contact.username)} (${contact.userId})`
    : `(${contact.userId})`;
  const statusChip = contact.blocked
    ? `<span class="status-chip tone-error">${esc(t("inbox.blocked"))}</span>`
    : contact.verified
      ? `<span class="status-chip tone-primary">${esc(t("inbox.verified"))}</span>`
      : `<span class="status-chip tone-secondary">${esc(t("inbox.unverified"))}</span>`;
  const verifiedUntil =
    contact.verified && contact.verifiedUntil
      ? `<p class="profile__meta">${esc(t("inbox.profile.verifiedUntil", { time: fmtTimeFull(contact.verifiedUntil) }))}</p>`
      : "";
  $("user-dialog-body").innerHTML = `
    <div class="profile">
      <div class="profile__avatar" id="profile-avatar">${avatarContent(contact.userId, contact.displayName)}</div>
      <h2 class="profile__name">${esc(contact.displayName)}</h2>
      <p class="profile__handle">${handle}</p>
      <p class="profile__meta">${esc(created)}</p>
      <div class="profile__badges">${statusChip}</div>
      ${verifiedUntil}
      <div class="profile__stats">
        <div class="profile__stat"><span>${esc(t("inbox.profile.firstSeen"))}</span><b>${esc(fmtTimeFull(contact.firstSeenAt))}</b></div>
        <div class="profile__stat"><span>${esc(t("inbox.profile.lastMessage"))}</span><b>${esc(fmtTimeFull(contact.lastMessageAt))}</b></div>
        <div class="profile__stat"><span>${esc(t("inbox.profile.messageCount"))}</span><b>${esc(contact.messageCount ?? 0)}</b></div>
      </div>
    </div>`;
  const avatar = $("profile-avatar");
  if (avatar && !avatar.querySelector("img")) {
    fetchAvatarUrl(contact.userId).then((url) => {
      if (url) avatar.innerHTML = `<img src="${url}" alt="" />`;
    });
  }
  $("user-dialog").show();
}

async function toggleBlock() {
  const contact = state.inbox.contact;
  if (!contact) return;
  const uid = contact.userId;
  const action = contact.blocked ? "unblock" : "block";
  try {
    await api(`/api/dm/conversations/${uid}/${action}`, { method: "POST", body: {} });
    toast(contact.blocked ? t("inbox.unblockedToast") : t("inbox.blockedToast"));
    await loadThread();
    await loadInbox();
  } catch (err) {
    toast(err.message);
  }
}

function autoResizeInput() {
  const input = $("inbox-input");
  if (!input) return;
  input.style.height = "auto";
  input.style.height = `${Math.min(120, input.scrollHeight)}px`;
}

/* ---------------------------------------------------------------- 审计 */

const ACTION_KEYS = {
  "verification.created": "action.created",
  "verification.approved": "action.approved",
  "verification.declined": "action.declined",
  "verification.timeout": "action.timeout",
  "verification.banned": "action.banned",
  "verification.blocked": "action.blocked",
  "verification.failed": "action.failed",
  "dm.reply_sent": "action.replySent",
  "dm.blocked": "action.blockedUser",
  "dm.unblocked": "action.unblockedUser",
  "dm.reverify": "action.reverified",
  "admin.login_issued": "action.adminLogin",
  "settings.updated": "action.settingsUpdated",
  "settings.reset": "action.settingsReset",
};

function actionLabel(action) {
  const key = ACTION_KEYS[action];
  return key ? t(key) : action;
}

const ACTOR_KEYS = { user: "actor.user", system: "actor.system", super_admin: "actor.superAdmin", admin: "actor.admin" };
const actorLabel = (type) => (ACTOR_KEYS[type] ? t(ACTOR_KEYS[type]) : type);

const METHOD_KEYS = {
  github: "method.github",
  github_oauth: "method.githubOauth",
  captcha: "method.captcha",
  admin_pass: "method.adminPass",
  admin_reject: "method.adminReject",
  admin_ban: "method.adminBan",
  timeout: "method.timeout",
  other: "method.other",
};

const REASON_KEYS = {
  expired: "reason.expired",
  blocked: "reason.blocked",
  banned: "reason.banned",
  admin_pass: "reason.adminPass",
  admin_reject: "reason.adminReject",
  admin_ban: "reason.adminBan",
  timeout: "reason.timeout",
  ok: "reason.ok",
  manual: "reason.manual",
};

function describeDetail(detail) {
  if (!detail || typeof detail !== "object") return "";
  const parts = [];
  if (detail.method) parts.push(METHOD_KEYS[detail.method] ? t(METHOD_KEYS[detail.method]) : detail.method);
  if (detail.reason) parts.push(REASON_KEYS[detail.reason] ? t(REASON_KEYS[detail.reason]) : detail.reason);
  if (detail.source) {
    const SOURCE_KEYS = {
      dm: "detail.source.dm",
      admin: "detail.source.admin",
      telegram: "Telegram",
      miniapp: "MiniApp",
    };
    const rawSource = String(detail.source);
    const sourceKey = SOURCE_KEYS[rawSource];
    const source = sourceKey ? (sourceKey.includes(".") ? t(sourceKey) : sourceKey) : rawSource;
    parts.push(t("detail.source", { source }));
  }
  if (detail.messageId) parts.push(t("detail.messageId", { id: detail.messageId }));
  if (typeof detail.error === "string") parts.push(t("detail.error", { error: detail.error }));
  if (Array.isArray(detail.keys)) parts.push(detail.keys.join(", "));
  if (detail.verificationId) parts.push(t("detail.verification", { id: detail.verificationId }));
  return parts.join(" · ");
}

const STATUS_TONE = {
  approved: "tone-primary",
  pending: "tone-secondary",
  timeout: "tone-tertiary",
  declined: "tone-tertiary",
  banned: "tone-error",
  blocked: "tone-error",
};

function statusMeta(status) {
  const key = `status.${status}`;
  const label = t(key);
  return { label: label === key ? status : label, tone: STATUS_TONE[status] ?? "" };
}

function methodNote(row) {
  const method = row.method;
  if (!method || method === row.status) return "";
  const label = METHOD_KEYS[method] ? t(METHOD_KEYS[method]) : "";
  return label ? `<span class="cell-sub">${esc(label)}</span>` : "";
}

function causeLabel(cause) {
  if (!cause) return "";
  if (METHOD_KEYS[cause]) return t(METHOD_KEYS[cause]);
  if (REASON_KEYS[cause]) return t(REASON_KEYS[cause]);
  return cause;
}

const CAUSE_PRESETS = { approved: ["captcha", "github", "github_oauth"] };

function causeOptions(status) {
  const seen = new Set();
  const options = [["", t("audit.cause.all")]];
  const add = (cause) => {
    if (!cause || seen.has(cause)) return;
    seen.add(cause);
    options.push([cause, causeLabel(cause)]);
  };
  if (status) for (const cause of CAUSE_PRESETS[status] ?? []) add(cause);
  for (const row of state.auditView.causes ?? []) {
    if (status && row.status !== status) continue;
    add(row.cause);
  }
  return options;
}

function statusOptions() {
  return [
    ["", t("status.all")],
    ["pending", t("status.pending")],
    ["approved", t("status.approved")],
    ["timeout", t("status.timeout")],
    ["declined", t("status.declined")],
    ["banned", t("status.banned")],
    ["blocked", t("status.blocked")],
  ];
}

function actionOptions() {
  return [
    ["", t("action.all")],
    ["verification.created", t("action.created")],
    ["verification.approved", t("action.approved")],
    ["verification.timeout", t("action.timeout")],
    ["verification.failed", t("action.failed")],
    ["dm.reply_sent", t("action.replySent")],
    ["dm.blocked", t("action.blockedUser")],
    ["dm.unblocked", t("action.unblockedUser")],
    ["dm.reverify", t("action.reverified")],
    ["admin.login_issued", t("action.adminLogin")],
    ["settings.updated", t("action.settingsUpdated")],
  ];
}

function ddItemsHtml(options) {
  return options
    .map(([value, label]) => `<button type="button" class="dd__item" role="option" data-value="${esc(value)}">${esc(label)}</button>`)
    .join("");
}

function selectHtml(id, options) {
  return `<div class="dd">
    <button type="button" class="dd__btn" id="${id}" aria-haspopup="listbox" aria-expanded="false"><span class="dd__label">${esc(options[0]?.[1] ?? "")}</span>${svgIcon("chevron", 18)}</button>
    <div class="dd__menu" role="listbox" hidden>${ddItemsHtml(options)}</div>
  </div>`;
}

function ddValue(id) {
  const el = $(id);
  return el?.value ?? "";
}

function setDdValue(idOrEl, value) {
  const btn = typeof idOrEl === "string" ? $(idOrEl) : idOrEl;
  if (!btn) return;
  const menu = btn._menu ?? btn.nextElementSibling;
  const item = menu?.querySelector(`.dd__item[data-value="${value}"]`) ?? menu?.querySelector(".dd__item");
  btn.value = item?.dataset.value ?? "";
  const label = btn.querySelector(".dd__label");
  if (label) label.textContent = item?.textContent ?? "";
  menu?.querySelectorAll(".dd__item").forEach((el) => el.setAttribute("aria-selected", String(el === item)));
  if (menu) menu.hidden = true;
  btn.setAttribute("aria-expanded", "false");
}

function fillDd(id, options, value) {
  const btn = $(id);
  if (!btn) return;
  const menu = btn._menu ?? btn.nextElementSibling;
  if (menu) {
    btn._menu = menu;
    menu.innerHTML = ddItemsHtml(options);
  }
  setDdValue(btn, options.some(([v]) => v === value) ? value : (options[0]?.[0] ?? ""));
}

let openDd = null;

function closeDd() {
  if (!openDd) return;
  const { menu, btn } = openDd;
  menu.hidden = true;
  btn.setAttribute("aria-expanded", "false");
  if (menu.parentElement === document.body) btn.parentElement.appendChild(menu);
  openDd = null;
}

function openDdMenu(btn) {
  const menu = btn._menu ?? btn.nextElementSibling;
  if (!menu) return;
  btn._menu = menu;
  if (openDd?.menu === menu) {
    closeDd();
    return;
  }
  closeDd();
  document.body.appendChild(menu);
  menu.hidden = false;
  const rect = btn.getBoundingClientRect();
  menu.style.left = `${Math.round(rect.left)}px`;
  menu.style.minWidth = `${Math.round(rect.width)}px`;
  const height = menu.offsetHeight;
  const openUp = btn.closest(".foot") !== null || rect.bottom + 6 + height > window.innerHeight - 8;
  menu.style.top = `${Math.round(openUp ? Math.max(8, rect.top - height - 6) : rect.bottom + 6)}px`;
  menu._owner = btn;
  btn.setAttribute("aria-expanded", "true");
  openDd = { btn, menu };
}

document.addEventListener("click", (event) => {
  const btn = event.target.closest?.(".dd__btn");
  const item = event.target.closest?.(".dd__item");
  if (item) {
    const menu = item.parentElement;
    const owner = menu?._owner;
    if (owner) {
      setDdValue(owner, item.dataset.value);
      owner.dispatchEvent(new Event("change", { bubbles: true }));
      closeDd();
    }
    return;
  }
  if (btn) {
    openDdMenu(btn);
    return;
  }
  if (openDd && !event.target.closest?.(".dd__menu")) closeDd();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeDd();
});
window.addEventListener("scroll", closeDd, { passive: true });

function pagerHtml(prefix, page, total, pageSize) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return `<button type="button" class="pager__btn" id="${prefix}-prev" ${page <= 1 ? "disabled" : ""}>${esc(t("pager.prev"))}</button>
    <span class="pager__info">${esc(t("pager.info", { page, pages, total }))}</span>
    <button type="button" class="pager__btn" id="${prefix}-next" ${page >= pages ? "disabled" : ""}>${esc(t("pager.next"))}</button>`;
}

function verifyRowHtml(row) {
  const meta = statusMeta(row.status);
  const reason = REASON_KEYS[row.reason] ? t(REASON_KEYS[row.reason]) : (row.reason ?? "");
  return `<tr>
    <td data-label="${esc(t("table.time"))}"><div class="cell mono" title="${esc(fmtTimeFull(row.createdAt))}">${fmtTime(row.createdAt)}</div></td>
    <td data-label="${esc(t("table.user"))}"><div class="cell">${esc(row.userName || row.userId)}<span class="cell-sub mono">${esc(row.userId)}</span></div></td>
    <td data-label="${esc(t("table.status"))}"><div class="cell"><span class="status-chip ${meta.tone}">${esc(meta.label)}</span></div></td>
    <td data-label="${esc(t("table.note"))}" class="muted"><div class="cell">${esc(reason)}${methodNote(row)}${
      row.operatorId ? `<span class="cell-sub">${esc(t("table.operator", { id: row.operatorId }))}</span>` : ""
    }</div></td>
  </tr>`;
}

function auditRowHtml(row) {
  return `<tr>
    <td data-label="${esc(t("table.time"))}"><div class="cell mono" title="${esc(fmtTimeFull(row.ts))}">${fmtTime(row.ts)}</div></td>
    <td data-label="${esc(t("table.actor"))}"><div class="cell">${esc(actorLabel(row.actorType))}${
      row.actorId ? `<span class="cell-sub mono">${esc(row.actorId)}</span>` : ""
    }</div></td>
    <td data-label="${esc(t("table.action"))}"><div class="cell">${esc(actionLabel(row.action))}</div></td>
    <td data-label="${esc(t("table.detail"))}" class="muted"><div class="cell">${
      esc(describeDetail(row.detail)) || "—"
    }${row.targetUserId ? `<span class="cell-sub mono">${esc(t("table.target", { id: row.targetUserId }))}</span>` : ""}</div></td>
  </tr>`;
}

async function loadAudit() {
  $("audit-hint").textContent = t("audit.loading");
  try {
    const data = await api("/api/audit/overview");
    $("audit-hint").textContent = t("audit.summary", {
      verifications: data.verificationsTotal,
      logs: data.auditTotal,
    });
    renderAudit(data);
  } catch (err) {
    $("audit-hint").textContent = t("audit.loadFail", { error: err.message });
  }
}

async function loadVerifyPage() {
  const view = state.auditView.verify;
  const params = new URLSearchParams({ page: String(view.page), pageSize: "20" });
  if (view.status) params.set("status", view.status);
  if (view.cause) params.set("cause", view.cause);
  if (view.q) params.set("q", view.q);
  const tbody = $("v-rows");
  if (!tbody) return;
  tbody.innerHTML = `<tr><td colspan="4" class="muted">${esc(t("audit.loading"))}</td></tr>`;
  try {
    const data = await api(`/api/audit/verifications?${params.toString()}`);
    tbody.innerHTML = data.rows.map(verifyRowHtml).join("") || `<tr><td colspan="4" class="muted">${esc(t("audit.none"))}</td></tr>`;
    $("v-count").textContent = t("audit.rowCount", { total: data.total });
    $("v-pager").innerHTML = pagerHtml("v", data.page, data.total, data.pageSize);
    bindPager("v", "verify", loadVerifyPage);
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="4" class="muted">${esc(t("audit.loadFail", { error: err.message }))}</td></tr>`;
  }
}

async function loadLogPage() {
  const view = state.auditView.log;
  const params = new URLSearchParams({ page: String(view.page), pageSize: "20" });
  if (view.action) params.set("action", view.action);
  if (view.q) params.set("q", view.q);
  const tbody = $("a-rows");
  if (!tbody) return;
  tbody.innerHTML = `<tr><td colspan="4" class="muted">${esc(t("audit.loading"))}</td></tr>`;
  try {
    const data = await api(`/api/audit/log?${params.toString()}`);
    tbody.innerHTML = data.rows.map(auditRowHtml).join("") || `<tr><td colspan="4" class="muted">${esc(t("audit.none"))}</td></tr>`;
    $("a-count").textContent = t("audit.rowCount", { total: data.total });
    $("a-pager").innerHTML = pagerHtml("a", data.page, data.total, data.pageSize);
    bindPager("a", "log", loadLogPage);
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="4" class="muted">${esc(t("audit.loadFail", { error: err.message }))}</td></tr>`;
  }
}

function bindPager(prefix, key, reload) {
  const view = state.auditView[key];
  $(`${prefix}-prev`)?.addEventListener("click", () => {
    if (view.page > 1) {
      view.page -= 1;
      reload();
    }
  });
  $(`${prefix}-next`)?.addEventListener("click", () => {
    view.page += 1;
    reload();
  });
}

function bindSearch(id, apply, reload) {
  const el = $(id);
  if (!el) return;
  let timer = 0;
  el.addEventListener("input", () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      apply(el.value.trim());
      reload();
    }, 300);
  });
}

function renderAudit(data) {
  const stats = data.stats || {};
  state.auditView.causes = data.causes ?? [];
  state.auditView.verify = { page: 1, status: "", cause: "", q: "" };
  state.auditView.log = { page: 1, action: "", q: "" };

  $("audit-stats").innerHTML = `
    <div class="card">
      <div class="stats">
        <div class="stat tone-primary">${svgIcon("check", 18)}<b>${Number(stats.approved || 0)}</b><span>${esc(t("stats.approved"))}</span></div>
        <div class="stat tone-secondary">${svgIcon("clock", 18)}<b>${Number(stats.pending || 0)}</b><span>${esc(t("stats.pending"))}</span></div>
        <div class="stat tone-tertiary">${svgIcon("stack", 18)}<b>${Number(stats.timeout || 0) + Number(stats.declined || 0) + Number(stats.blocked || 0)}</b><span>${esc(t("stats.failed"))}</span></div>
      </div>
    </div>`;

  $("audit-body").innerHTML = `
    <div class="card">
      <div class="table-head">
        <h2 class="md-typescale-title-medium">${esc(t("audit.verifyTitle"))}</h2>
        <span class="md-typescale-body-small muted" id="v-count"></span>
      </div>
      <div class="toolbar">
        <md-outlined-text-field id="v-q" label="${esc(t("audit.searchVerify"))}"></md-outlined-text-field>
        ${selectHtml("v-status", statusOptions())}
        ${selectHtml("v-cause", causeOptions(""))}
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>${esc(t("table.time"))}</th><th>${esc(t("table.user"))}</th><th>${esc(t("table.status"))}</th><th>${esc(t("table.note"))}</th></tr></thead>
          <tbody id="v-rows"></tbody>
        </table>
      </div>
      <div class="pager" id="v-pager"></div>
    </div>
    <div class="card">
      <div class="table-head">
        <h2 class="md-typescale-title-medium">${esc(t("audit.logTitle"))}</h2>
        <span class="md-typescale-body-small muted" id="a-count"></span>
      </div>
      <div class="toolbar">
        <md-outlined-text-field id="a-q" label="${esc(t("audit.searchLog"))}"></md-outlined-text-field>
        ${selectHtml("a-action", actionOptions())}
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>${esc(t("table.time"))}</th><th>${esc(t("table.actor"))}</th><th>${esc(t("table.action"))}</th><th>${esc(t("table.detail"))}</th></tr></thead>
          <tbody id="a-rows"></tbody>
        </table>
      </div>
      <div class="pager" id="a-pager"></div>
    </div>`;

  const statusSelect = $("v-status");
  statusSelect?.addEventListener("change", () => {
    state.auditView.verify.status = statusSelect.value ?? "";
    state.auditView.verify.cause = "";
    state.auditView.verify.page = 1;
    fillDd("v-cause", causeOptions(state.auditView.verify.status), "");
    void loadVerifyPage();
  });
  const causeSelect = $("v-cause");
  causeSelect?.addEventListener("change", () => {
    state.auditView.verify.cause = causeSelect.value ?? "";
    state.auditView.verify.page = 1;
    void loadVerifyPage();
  });
  const actionSelect = $("a-action");
  actionSelect?.addEventListener("change", () => {
    state.auditView.log.action = actionSelect.value ?? "";
    state.auditView.log.page = 1;
    void loadLogPage();
  });
  bindSearch("v-q", (value) => (state.auditView.verify.q = value), () => {
    state.auditView.verify.page = 1;
    void loadVerifyPage();
  });
  bindSearch("a-q", (value) => (state.auditView.log.q = value), () => {
    state.auditView.log.page = 1;
    void loadLogPage();
  });

  void loadVerifyPage();
  void loadLogPage();
}

async function downloadCsv() {
  try {
    const res = await fetch("/api/audit/export.csv", { headers: authHeaders() });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `dm-verifications-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(t("audit.csvStarted"));
  } catch (err) {
    $("audit-hint").textContent = t("audit.exportFail", { error: err.message });
  }
}

/* ---------------------------------------------------------------- 用户绑定 */

const BINDING_METHOD_LABEL = {
  captcha: "bindings.method.captcha",
  github: "bindings.method.github",
  github_oauth: "bindings.method.oauth",
  admin_pass: "bindings.method.admin",
  admin: "bindings.method.admin",
};

async function loadBindings() {
  const body = $("bindings-body");
  if (!body) return;
  body.innerHTML = `<p class="md-typescale-body-medium muted">${esc(t("bindings.loading"))}</p>`;
  try {
    const data = await api("/api/admin/bindings?limit=200");
    renderBindings(data);
  } catch (err) {
    body.innerHTML = `<div class="card"><p class="captcha__err">${esc(err.message)}</p></div>`;
  }
}

function renderBindings(data) {
  const body = $("bindings-body");
  const rows = data.rows ?? [];
  $("bindings-hint").textContent = t("bindings.count", { count: data.total ?? rows.length });

  if (rows.length === 0) {
    body.innerHTML = `<div class="card"><p class="md-typescale-body-medium muted">${esc(t("bindings.empty"))}</p></div>`;
    return;
  }

  const items = rows.map((row) => {
    const methodKey = row.viaCaptcha
      ? "bindings.method.captcha"
      : (BINDING_METHOD_LABEL[row.method ?? ""] ?? "bindings.method.other");
    const gh = row.github
      ? `<a class="bind__gh" href="https://github.com/${encodeURIComponent(row.github.login)}" target="_blank" rel="noreferrer">
           <img class="bind__avatar" src="/api/github/avatar/${encodeURIComponent(row.github.login)}" alt="" loading="lazy" onerror="this.remove()" />
           <span class="bind__gh-name">${esc(row.github.login)}</span>
           <span class="bind__gh-id">${esc(row.github.id ?? "-")}</span>
         </a>`
      : `<span class="bind__gh-empty">${esc(t("bindings.notBound"))}</span>`;
    const verifiedAt = row.decidedAt ? ` · ${fmtTime(row.decidedAt)}` : "";
    return `<div class="bind">
      <div class="bind__top">
        <a class="bind__name" href="tg://user?id=${row.userId}">${esc(row.displayName)}</a>
        <span class="bind__method ${row.viaCaptcha ? "is-captcha" : ""}">${esc(t(methodKey))}</span>
      </div>
      <div class="bind__sub">${row.username ? `@${esc(row.username)}` : `#${row.userId}`}</div>
      <div class="bind__group">${esc(t("bindings.viaDm"))}${esc(verifiedAt)}</div>
      <div class="bind__github">${gh}</div>
    </div>`;
  });

  const header = `<div class="bind bind--head">
      <span>${esc(t("bindings.col.user"))}</span>
      <span>${esc(t("bindings.col.method"))}</span>
    </div>`;
  body.innerHTML = `<div class="card bind-card">${header}${items.join("")}</div>`;
}

async function downloadBindingsCsv() {
  const button = $("btn-bindings-csv");
  if (button) button.setAttribute("disabled", "");
  try {
    const res = await fetch("/api/admin/bindings.csv", { headers: authHeaders() });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `dm-bindings-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(t("audit.csvStarted"));
  } catch (err) {
    $("bindings-hint").textContent = t("audit.exportFail", { error: err.message });
  } finally {
    if (button) button.removeAttribute("disabled");
  }
}

/* ---------------------------------------------------------------- 运行配置 */

const SETTINGS_GROUPS = ["basic", "verify", "captcha", "github"];

async function loadSettings() {
  const form = $("settings-form");
  form.innerHTML = `<p class="md-typescale-body-medium muted">${esc(t("settings.saving"))}</p>`;
  try {
    const data = await api("/api/admin/settings");
    state.settingsState.fields = data.fields ?? [];
    state.settingsState.cleared = new Set();
    renderSettings();
  } catch (err) {
    form.innerHTML = `<p class="captcha__err">${esc(err.message)}</p>`;
  }
}

function settingsFieldHtml(field) {
  const key = esc(field.key);
  const hint = field.hintKey ? `<p class="settings__hint">${esc(t(field.hintKey))}</p>` : "";

  if (field.type === "bool") {
    const on = (field.value || field.effective) === "true";
    return `<div class="settings__row settings__row--switch">
      <span class="settings__label">${key}</span>
      <md-switch data-key="${key}" data-type="bool" ${on ? "selected" : ""} aria-label="${key}"></md-switch>
      ${hint}
    </div>`;
  }

  if (field.type === "enum") {
    const options = field.options ?? [];
    const buttons = options
      .map(
        (opt) =>
          `<button type="button" data-val="${esc(opt)}" aria-selected="${opt === (field.value || field.effective)}">${esc(opt || t("settings.auto"))}</button>`,
      )
      .join("");
    return `<div class="settings__row">
      <span class="settings__label">${key}</span>
      <div class="segmented segmented--sm settings__enum" data-key="${key}" data-type="enum">${buttons}</div>
      ${hint}
    </div>`;
  }

  if (field.secret) {
    return `<div class="settings__row">
      <span class="settings__label">${key}</span>
      <input class="settings__input" type="password" data-key="${key}" data-type="secret" data-secret="1"
        placeholder="${esc(field.hasValue ? t("settings.secretSet") : "")}" value="" autocomplete="new-password" />
      ${field.hasValue ? `<button type="button" class="settings__clear" data-clear="${key}">${esc(t("settings.clear"))}</button>` : ""}
      ${hint}
    </div>`;
  }

  if (field.readOnly) {
    return `<div class="settings__row">
      <span class="settings__label">${key}</span>
      <div class="settings__readonly">
        <input class="settings__input" type="text" readonly value="${esc(field.value ?? "")}" data-key="${key}" />
        <button type="button" class="settings__round" data-copy="${esc(field.value ?? "")}" title="${esc(t("settings.copy"))}">⧉</button>
      </div>
      ${hint}
    </div>`;
  }

  if (field.type === "intList" || field.type === "list") {
    const values = String(field.value || field.effective || "")
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
    const rows = (values.length > 0 ? values : [""]).map((v, i) => listRowHtml(v, i, field.type)).join("");
    return `<div class="settings__row">
      <span class="settings__label">${key}</span>
      <div class="settings__list" data-key="${key}" data-type="${esc(field.type)}">${rows}</div>
      ${hint}
    </div>`;
  }

  const inputType = field.type === "int" ? "number" : field.type === "url" ? "url" : "text";
  const range = field.type === "int" ? ` min="${field.min ?? ""}" max="${field.max ?? ""}"` : "";
  return `<div class="settings__row">
    <span class="settings__label">${key}</span>
    <input class="settings__input" type="${inputType}"${range} data-key="${key}" data-type="${esc(field.type)}"
      value="${esc(field.value ?? "")}"
      placeholder="${esc(field.value || !field.effective ? "" : t("settings.default", { value: field.effective }))}" />
    ${hint}
  </div>`;
}

function listRowHtml(value, index, type) {
  const mode = type === "intList" ? "numeric" : "text";
  const remove =
    index > 0
      ? `<button type="button" class="settings__round settings__round--minus" data-del title="${esc(t("settings.remove"))}">−</button>`
      : `<span class="settings__round settings__round--ghost" aria-hidden="true"></span>`;
  return `<div class="settings__list-row">
    <input class="settings__input" type="text" inputmode="${mode}" data-list-input value="${esc(value ?? "")}" />
    <button type="button" class="settings__round" data-add title="${esc(t("settings.add"))}">+</button>
    ${remove}
  </div>`;
}

function renderIntList(list, values, focusIndex) {
  list.querySelectorAll(".settings__list-row").forEach((row) => row.remove());
  const type = list.dataset.type ?? "intList";
  const rows = (values.length > 0 ? values : [""]).map((v, i) => listRowHtml(v, i, type)).join("");
  list.insertAdjacentHTML("beforeend", rows);
  if (focusIndex !== undefined) {
    const input = list.querySelectorAll("input[data-list-input]")[focusIndex];
    input?.focus();
    input?.setSelectionRange?.(input.value.length, input.value.length);
  }
}

function wireIntLists(form) {
  for (const list of form.querySelectorAll(".settings__list")) {
    const read = () => [...list.querySelectorAll("input[data-list-input]")].map((el) => el.value.trim());
    list.addEventListener("click", (event) => {
      const add = event.target.closest("[data-add]");
      const del = event.target.closest("[data-del]");
      if (!add && !del) return;
      const row = (add ?? del).closest(".settings__list-row");
      const index = [...list.querySelectorAll(".settings__list-row")].indexOf(row);
      const values = read();
      if (add) {
        values.splice(index + 1, 0, "");
        renderIntList(list, values, index + 1);
        return;
      }
      if (values.length <= 1) return;
      values.splice(index, 1);
      renderIntList(list, values, Math.max(0, index - 1));
    });
  }
}

function renderSettings() {
  const form = $("settings-form");
  let html = "";
  for (const group of SETTINGS_GROUPS) {
    const fields = state.settingsState.fields.filter((f) => f.group === group);
    if (fields.length === 0) continue;
    html += `<h3 class="settings__group">${esc(t(`settings.group.${group}`))}</h3>`;
    html += fields.map(settingsFieldHtml).join("");
  }
  form.innerHTML = html;

  for (const en of form.querySelectorAll(".settings__enum")) {
    for (const button of en.querySelectorAll("button")) {
      button.addEventListener("click", () => {
        for (const other of en.querySelectorAll("button")) {
          other.setAttribute("aria-selected", String(other === button));
        }
      });
    }
  }
  wireIntLists(form);

  for (const button of form.querySelectorAll("[data-copy]")) {
    button.addEventListener("click", async () => {
      const text = button.dataset.copy ?? "";
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        const input = button.closest(".settings__readonly")?.querySelector("input");
        input?.select();
        document.execCommand?.("copy");
      }
      window.getSelection?.()?.removeAllRanges();
      button.textContent = "✓";
      setTimeout(() => {
        button.textContent = "⧉";
      }, 1200);
    });
  }

  for (const button of form.querySelectorAll("[data-clear]")) {
    button.addEventListener("click", () => {
      const key = button.dataset.clear;
      state.settingsState.cleared.add(key);
      const input = form.querySelector(`input[data-key="${key}"]`);
      if (input) {
        input.value = "";
        input.placeholder = "";
      }
      $("settings-hint").textContent = "";
    });
  }
  $("settings-save").removeAttribute("disabled");
}

function collectSettings() {
  const values = {};
  for (const field of state.settingsState.fields) {
    if (field.readOnly) continue;
    if (field.type === "bool") {
      const el = document.querySelector(`md-switch[data-key="${field.key}"]`);
      values[field.key] = el?.selected ? "true" : "false";
      continue;
    }
    if (field.type === "enum") {
      const active = document.querySelector(`.settings__enum[data-key="${field.key}"] button[aria-selected="true"]`);
      values[field.key] = active?.dataset.val ?? "";
      continue;
    }
    if (field.type === "intList" || field.type === "list") {
      const list = document.querySelector(`.settings__list[data-key="${field.key}"]`);
      const ids = [...(list?.querySelectorAll("input[data-list-input]") ?? [])]
        .map((el) => el.value.trim())
        .filter(Boolean);
      values[field.key] = ids.join(",");
      continue;
    }
    const el = document.querySelector(`input[data-key="${field.key}"]`);
    const raw = (el?.value ?? "").trim();
    if (field.secret) {
      if (raw === "" && !state.settingsState.cleared.has(field.key)) continue;
      values[field.key] = raw;
      continue;
    }
    values[field.key] = raw;
  }
  return values;
}

function checkSettings(values) {
  for (const field of state.settingsState.fields) {
    if (!(field.key in values)) continue;
    const raw = values[field.key];
    if (field.key === "ADMIN_IDS" && raw.split(/[,\s]+/).filter(Boolean).length === 0) {
      return t("settings.needAdmin");
    }
    if (field.type === "int" && raw !== "") {
      if (!/^\d+$/.test(raw)) return `${field.key}: ${t("settings.invalid")}`;
      const n = Number.parseInt(raw, 10);
      if (field.min !== null && n < field.min) return `${field.key} ≥ ${field.min}`;
      if (field.max !== null && n > field.max) return `${field.key} ≤ ${field.max}`;
    }
    if (field.type === "intList" && raw !== "" && !raw.split(/[,\s]+/).every((v) => /^\d+$/.test(v))) {
      return `${field.key}: ${t("settings.invalid")}`;
    }
    if (field.type === "url" && raw !== "" && !/^https?:\/\//i.test(raw)) {
      return `${field.key}: ${t("settings.invalid")}`;
    }
  }
  const enabled =
    values.CAPTCHA_ENABLED ??
    (state.settingsState.fields.find((f) => f.key === "CAPTCHA_ENABLED")?.effective ?? "false");
  if (enabled === "true") {
    const provider = values.CAPTCHA_PROVIDER ?? "";
    if (!provider) return t("settings.error.captchaProvider");
    const empty = (key) => {
      const value = values[key];
      if (value !== undefined) return value.trim() === "";
      return !state.settingsState.fields.find((f) => f.key === key)?.hasValue;
    };
    if (provider === "cap" && empty("CAPTCHA_CAPJS_URL")) return t("settings.error.captchaConfig");
    if (provider === "turnstile" && (empty("TURNSTILE_SITE_KEY") || empty("TURNSTILE_SECRET"))) {
      return t("settings.error.captchaConfig");
    }
  }
  return "";
}

async function saveSettings() {
  if (state.settingsState.busy) return;
  const values = collectSettings();
  const problem = checkSettings(values);
  if (problem) {
    $("settings-hint").textContent = problem;
    return;
  }
  state.settingsState.busy = true;
  $("settings-save").setAttribute("disabled", "");
  $("settings-hint").textContent = t("settings.saving");
  try {
    await api("/api/admin/settings", { method: "PUT", body: { values } });
    $("settings-hint").textContent = t("settings.saved");
    await loadSettings();
  } catch (err) {
    $("settings-hint").textContent = err.errorKey ? t(err.errorKey) : err.message;
  } finally {
    state.settingsState.busy = false;
    $("settings-save").removeAttribute("disabled");
  }
}

/* ---------------------------------------------------------------- 弹窗 */

function showResultDialog({ title, text, tone = "success", closeText, onClose }) {
  $("dialog-title").textContent = title;
  $("dialog-icon").innerHTML = svgIcon(tone === "error" ? "error" : "check", 30);
  $("dialog-icon-wrap").className = tone === "error" ? "dialog-icon is-error" : "dialog-icon";
  $("dialog-text").textContent = text;
  $("dialog-close").textContent = closeText || (tone === "error" ? t("dialog.closeKnown") : t("dialog.closeDone"));
  state.dialogOnClose = onClose ?? null;
  $("success-dialog").show();
  try {
    tg?.HapticFeedback?.notificationOccurred(tone === "error" ? "error" : "success");
  } catch {}
}

/* ---------------------------------------------------------------- 初始化 */

function renderFooter() {
  const START_YEAR = 2026;
  const year = new Date().getFullYear();
  const range = year > START_YEAR ? `${START_YEAR} - ${year}` : `${START_YEAR}`;
  $("foot").innerHTML =
    `©️ ${range} <a href="https://bili33.top" target="_blank" rel="noreferrer">GamerNoTitle</a>` +
    ` · <a href="https://github.com/GamerNoTitle/TelegramDMAssistant" target="_blank" rel="noreferrer">${esc(t("app.name"))}</a>`;
}

function initI18n() {
  const lang = setLang(detectLang(TG_LANG));
  applyStaticI18n();
  renderFooter();
  document.title = t("page.title");
  const select = $("lang");
  if (!select) return;
  fillDd("lang", LANGUAGES.map(([code, label]) => [code, label]), lang);
  select.addEventListener("change", () => {
    setLang(select.value);
    retranslate();
  });
}

function retranslate() {
  document.title = t("page.title");
  applyStaticI18n();
  renderFooter();
  paintTheme();
  if (state.gate) {
    void enterBrowserGate();
    return;
  }
  if (state.superAdmin) {
    if (!$("view-inbox").classList.contains("hidden")) {
      renderInboxStats(true);
      renderConversationList();
      renderThread();
    }
    if (!$("view-audit").classList.contains("hidden")) void loadAudit();
    if (!$("view-bindings").classList.contains("hidden")) void loadBindings();
    if (!$("view-settings").classList.contains("hidden") && state.settingsState.fields.length > 0) renderSettings();
    return;
  }
  if (state.verification) renderVerification();
  else if (state.session?.dmVerified?.verified) renderVerifiedState(state.session.dmVerified);
}

renderHeroArt();
initWave();
const root = document.documentElement;
root.style.setProperty("--shape-empty", shapeMask("cookie9"));
root.style.setProperty("--shape-success", shapeMask("flower"));
$("empty-icon").innerHTML = svgIcon("inbox", 34);
$("inbox-empty-icon").innerHTML = svgIcon("inbox", 28);

for (const button of $("nav").querySelectorAll("button")) {
  button.addEventListener("click", () => switchTab(button.dataset.view));
}

$("dialog-close").addEventListener("click", () => {
  $("success-dialog").close();
  const cb = state.dialogOnClose;
  state.dialogOnClose = null;
  if (cb) cb();
});

$("btn-audit-csv").addEventListener("click", () => void downloadCsv());
$("btn-bindings-csv").addEventListener("click", () => void downloadBindingsCsv());
$("settings-save").addEventListener("click", () => void saveSettings());

// 收件箱事件
let inboxSearchTimer = 0;
$("inbox-search").addEventListener("input", (event) => {
  const value = event.target.value ?? "";
  state.inbox.query = value.trim();
  applyInboxData();
  clearTimeout(inboxSearchTimer);
  inboxSearchTimer = window.setTimeout(() => {
    void loadInbox();
  }, 300);
});

$("inbox-filter").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-filter]");
  if (!button) return;
  state.inbox.filter = button.dataset.filter;
  for (const b of $("inbox-filter").querySelectorAll("button")) {
    b.setAttribute("aria-selected", String(b === button));
  }
  applyInboxData();
});

$("inbox-list").addEventListener("click", (event) => {
  const button = event.target.closest(".conv");
  if (!button) return;
  const userId = Number(button.dataset.userId);
  if (Number.isSafeInteger(userId)) void selectConversation(userId);
});

$("inbox-back").addEventListener("click", () => {
  $("inbox").classList.remove("thread-open");
});
$("inbox-read-all").addEventListener("click", () => void markAllRead());

$("inbox-send").addEventListener("click", () => void sendReply());
$("inbox-input").addEventListener("input", autoResizeInput);
$("inbox-input").addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing && window.innerWidth >= 900) {
    event.preventDefault();
    void sendReply();
  }
});
$("reply-quote-cancel").addEventListener("click", () => {
  state.inbox.replyTo = null;
  $("reply-quote").classList.add("hidden");
});
$("thread-block").addEventListener("click", () => void toggleBlock());
$("thread-reverify").addEventListener("click", () => void reverifyContact());
$("thread-who").addEventListener("click", openUserProfile);
$("thread-who").addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    openUserProfile();
  }
});
$("thread-avatar").addEventListener("click", openUserProfile);
$("user-dialog-close").addEventListener("click", () => $("user-dialog").close());

$("inbox-messages").addEventListener("click", async (event) => {
  const replyButton = event.target.closest(".msg__reply");
  if (replyButton) {
    const id = Number(replyButton.dataset.replyId);
    const msg = messageById(id);
    if (msg) {
      state.inbox.replyTo = msg;
      renderThread();
      $("inbox-input").focus();
    }
    return;
  }
  const fileButton = event.target.closest(".msg__file");
  if (fileButton) {
    const id = Number(fileButton.dataset.mediaId);
    const filename = fileButton.dataset.filename || "file";
    try {
      const item = await getMedia(id);
      const link = document.createElement("a");
      link.href = item.url;
      link.download = filename;
      link.click();
    } catch (err) {
      toast(err.message);
    }
  }
});

document.querySelectorAll(".dd__btn").forEach((btn) => {
  if (!btn.querySelector("svg")) btn.insertAdjacentHTML("beforeend", svgIcon("chevron", 18));
});

initI18n();
void loadSession();
