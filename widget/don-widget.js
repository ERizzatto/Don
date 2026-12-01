// Don — widget para a tela de início do iPhone
// Funciona com o app gratuito "Scriptable" (App Store). Passo a passo no LEIA-ME.
//
// Parâmetro do widget (segure o widget → Editar widget → Parameter):
//   meus    → seus compromissos (padrão)
//   outro   → compromissos da outra pessoa
//   juntos  → eventos juntos
//
// Segurança: sua senha NÃO fica guardada. Só um código de acesso renovável, no Keychain do iPhone.

// ======== preencha com os mesmos dados do config.js ========
const SUPABASE_URL = "https://bljvkittglswhdesgedx.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_8dwC5z4cDcVQz8DbsIbR0w_-lF0CC5l";
const APP_URL = "https://erizzatto.github.io/Don/";
// ===========================================================

const KC = "don.refresh_token";
const COLORS = {
  vermelho: "#D2433A", coral: "#EE6F5D", laranja: "#E8743B", lima: "#7BAA1E", verde: "#3E9B5A", menta: "#2EAF8A",
  turquesa: "#1FA2A6", celeste: "#3BA6DE", azul: "#3B82C4", indigo: "#5563C9", roxo: "#8B6CC9", lilas: "#B07CD8",
  rosa: "#E0607E", magenta: "#C4478F", marrom: "#8A6A4F", grafite: "#5F6670", mel: "#E39A1E",
};
const SLOT = { a: "azul", b: "rosa" };
const TLABEL = { m: "manhã", t: "tarde", n: "noite" };
const BG = Color.dynamic(new Color("#F4F5F7"), new Color("#141518"));
const INK = Color.dynamic(new Color("#1F2328"), new Color("#ECEEF1"));
const MUTED = Color.dynamic(new Color("#667085"), new Color("#9AA0AA"));

const view = String(args.widgetParameter || "meus").toLowerCase().trim();

/* ---------------- acesso ao Supabase ---------------- */
async function api(path, opts = {}) {
  const r = new Request(SUPABASE_URL + path);
  r.method = opts.method || "GET";
  r.headers = { apikey: SUPABASE_ANON_KEY, Authorization: "Bearer " + (opts.token || SUPABASE_ANON_KEY), "Content-Type": "application/json" };
  if (opts.body) r.body = JSON.stringify(opts.body);
  let json = null;
  try { json = await r.loadJSON(); } catch (e) { json = null; }
  return { status: r.response ? r.response.statusCode : 0, json };
}

async function login() {
  const a = new Alert();
  a.title = "Entrar no Don";
  a.message = "Use o mesmo e-mail e senha do app. A senha não fica guardada no iPhone.";
  a.addTextField("e-mail");
  a.addSecureTextField("senha");
  a.addAction("Entrar");
  a.addCancelAction("Cancelar");
  if ((await a.present()) === -1) return null;
  const { status, json } = await api("/auth/v1/token?grant_type=password", {
    method: "POST", body: { email: a.textFieldValue(0).trim(), password: a.textFieldValue(1) },
  });
  if (status !== 200 || !json || !json.refresh_token) {
    const e = new Alert(); e.title = "Não deu certo"; e.message = "E-mail ou senha incorretos, ou sem internet."; e.addAction("OK"); await e.present();
    return null;
  }
  Keychain.set(KC, json.refresh_token);
  return json;
}

async function session() {
  if (Keychain.contains(KC)) {
    const { status, json } = await api("/auth/v1/token?grant_type=refresh_token", { method: "POST", body: { refresh_token: Keychain.get(KC) } });
    if (status === 200 && json && json.refresh_token) { Keychain.set(KC, json.refresh_token); return json; }
    if (status === 400 || status === 401) Keychain.remove(KC);
  }
  return config.runsInWidget ? null : await login();
}

/* ---------------- datas ---------------- */
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
function dayLabel(s) {
  const t = new Date(); const today = ymd(t);
  const tm = new Date(t); tm.setDate(t.getDate() + 1);
  if (s === today) return "Hoje";
  if (s === ymd(tm)) return "Amanhã";
  const [y, m, d] = s.split("-").map(Number);
  const wd = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"][new Date(y, m - 1, d).getDay()];
  return `${wd} ${pad(d)}/${pad(m)}`;
}
function when(e) {
  if (e.start_time) return e.start_time.slice(0, 5) + (e.end_time ? "–" + e.end_time.slice(0, 5) : "");
  const t = e.turnos || [];
  return t.length === 3 ? "dia todo" : t.map((k) => TLABEL[k]).join(" + ");
}

/* ---------------- dados ---------------- */
async function load(s) {
  const me = s.user.id;
  const from = ymd(new Date());
  const to = new Date(); to.setDate(to.getDate() + 14);
  const [m, e] = await Promise.all([
    api("/rest/v1/members?select=user_id,nickname,color", { token: s.access_token }),
    api(`/rest/v1/events?select=id,owner_id,together,title,date,turnos,start_time,end_time,color&date=gte.${from}&date=lte.${ymd(to)}&order=date.asc,start_time.asc.nullsfirst`, { token: s.access_token }),
  ]);
  if (m.status !== 200 || e.status !== 200) throw new Error("sem dados");
  const members = m.json, events = e.json;
  const mine = members.find((x) => x.user_id === me) || { color: "a", nickname: "Você" };
  const other = members.find((x) => x.user_id !== me);
  let list, title, accent;
  if (view.startsWith("ju")) { list = events.filter((x) => x.together); title = "Juntos"; accent = COLORS.mel; }
  else if (view.startsWith("o") || view.startsWith("del") || view === "mo" || view === "mô") {
    list = other ? events.filter((x) => !x.together && x.owner_id === other.user_id) : [];
    title = other ? (other.nickname || "Outra pessoa") : "Outra pessoa"; accent = COLORS[SLOT[other ? other.color : "b"]];
  } else { list = events.filter((x) => !x.together && x.owner_id === me); title = "Meus"; accent = COLORS[SLOT[mine.color]]; }
  const colorOf = (x) => COLORS[x.color] || (x.together ? COLORS.mel : COLORS[SLOT[(members.find((p) => p.user_id === x.owner_id) || {}).color || "a"]]);
  return { list, title, accent, colorOf };
}

/* ---------------- desenho ---------------- */
function header(w, title, accent) {
  const h = w.addStack(); h.centerAlignContent();
  const dot = h.addText("●"); dot.font = Font.systemFont(11); dot.textColor = new Color(accent);
  h.addSpacer(5);
  const t = h.addText("Don · " + title); t.font = Font.boldRoundedSystemFont(13); t.textColor = INK;
  h.addSpacer();
}
function message(w, text) {
  w.addSpacer();
  const t = w.addText(text); t.font = Font.mediumSystemFont(13); t.textColor = MUTED;
  w.addSpacer();
}

function build(data) {
  const w = new ListWidget();
  w.backgroundColor = BG;
  w.url = APP_URL;
  w.setPadding(14, 14, 12, 14);
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
  if (!data) { header(w, "Calendário", COLORS.azul); message(w, "Abra o app Scriptable e toque no script Don para entrar."); return w; }
  if (data.error) { header(w, "Calendário", COLORS.azul); message(w, "Sem conexão agora. Tento de novo em breve."); return w; }

  header(w, data.title, data.accent);
  w.addSpacer(8);
  const family = config.widgetFamily || "medium";
  const max = family === "small" ? 3 : family === "large" ? 11 : 4;
  if (!data.list.length) { message(w, "Nada marcado nos próximos 14 dias 🐶"); return w; }

  let lastDay = null, rows = 0;
  for (const e of data.list) {
    if (rows >= max) break;
    if (e.date !== lastDay && family !== "small") {
      const d = w.addText(dayLabel(e.date).toUpperCase());
      d.font = Font.semiboldSystemFont(10); d.textColor = MUTED;
      w.addSpacer(2);
      lastDay = e.date;
    }
    const r = w.addStack(); r.centerAlignContent();
    const bar = r.addStack(); bar.size = new Size(4, family === "small" ? 26 : 16); bar.cornerRadius = 2; bar.backgroundColor = new Color(data.colorOf(e));
    r.addSpacer(6);
    const col = r.addStack(); col.layoutVertically();
    const t = col.addText(e.title); t.font = Font.semiboldSystemFont(13); t.textColor = INK; t.lineLimit = 1;
    const sub = family === "small" ? `${dayLabel(e.date)} · ${when(e)}` : when(e);
    if (sub) { const s = col.addText(sub); s.font = Font.systemFont(11); s.textColor = MUTED; s.lineLimit = 1; }
    w.addSpacer(family === "small" ? 6 : 5);
    rows++;
  }
  w.addSpacer();
  return w;
}

/* ---------------- principal ---------------- */
let data = null;
const s = await session();
if (s) {
  try { data = await load(s); } catch (e) { data = { error: true }; }
}
const widget = build(data);
if (config.runsInWidget) Script.setWidget(widget);
else await widget.presentMedium();
Script.complete();
