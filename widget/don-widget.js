// Don — widget para a tela de início do iPhone (app gratuito "Scriptable")
// Passo a passo no LEIA-ME. Inspirado no widget do Google Agenda:
//   • data em destaque;
//   • compromissos do dia que ainda não acabaram ("agora" no que está acontecendo);
//   • quando os de hoje terminam, mostra o dia seguinte;
//   • nos tamanhos maiores, também os próximos dias.
//
// Parâmetro do widget (segure o widget → Editar widget → Parameter):
//   (vazio) ou meus → seus compromissos e os eventos juntos
//   outro           → compromissos da outra pessoa e os eventos juntos
//   juntos          → só os eventos juntos
//
// Segurança: sua senha NÃO fica guardada. Só um código de acesso renovável, no Keychain do iPhone.
//
// Atualização automática: de tempos em tempos o widget baixa a versão mais nova do GitHub
// (do repositório do Don) e grava por cima deste script. Não precisa copiar e colar de novo.

// ======== mesmos dados do config.js ========
const SUPABASE_URL = "https://bljvkittglswhdesgedx.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_8dwC5z4cDcVQz8DbsIbR0w_-lF0CC5l";
const APP_URL = "https://erizzatto.github.io/Don/";
// ===========================================

// Ao mudar este arquivo, aumente a VERSAO: é assim que os iPhones sabem que há novidade.
const VERSAO = 3;
const CODIGO_URL = "https://raw.githubusercontent.com/ERizzatto/Don/main/widget/don-widget.js";
const FIM = "// ==== fim do widget Don ====";

const KC = "don.refresh_token";
const COLORS = {
  vermelho: "#D2433A", coral: "#EE6F5D", laranja: "#E8743B", lima: "#7BAA1E", verde: "#3E9B5A", menta: "#2EAF8A",
  turquesa: "#1FA2A6", celeste: "#3BA6DE", azul: "#3B82C4", indigo: "#5563C9", roxo: "#8B6CC9", lilas: "#B07CD8",
  rosa: "#E0607E", magenta: "#C4478F", marrom: "#8A6A4F", grafite: "#5F6670", mel: "#E39A1E",
};
const SLOT = { a: "azul", b: "rosa" };
const TLABEL = { m: "Manhã", t: "Tarde", n: "Noite" };
const TURNO_END = { m: 720, t: 1080, n: 1440 };
const TURNO_START = { m: 360, t: 720, n: 1080 };
const BG = Color.dynamic(new Color("#FFFFFF"), new Color("#1C1C1E"));
const INK = Color.dynamic(new Color("#1F2328"), new Color("#F2F2F7"));
const MUTED = Color.dynamic(new Color("#6B7280"), new Color("#9A9AA3"));

const view = String(args.widgetParameter || "meus").toLowerCase().trim();
const family = config.widgetFamily || "medium";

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
  a.message = "Use o mesmo e-mail e senha do app Don. A senha não fica guardada no iPhone.";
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

/* ---------------- datas e horários ---------------- */
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const parseD = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const toMin = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const WD = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"];
const WDL = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const turnos = (e) => ["m", "t", "n"].filter((k) => (e.turnos || []).includes(k));
// lembrete: sem turno e sem hora de fim (com hora, ocupa 30 min)
const isReminder = (e) => !turnos(e).length && !e.end_time;
function startKey(e) {
  if (e.start_time) return toMin(e.start_time);
  const t = turnos(e);
  if (t.length === 3) return -1;
  return t.length ? TURNO_START[t[0]] : 1e4;
}
function endMin(e) {
  if (e.start_time) {
    const s = toMin(e.start_time);
    if (!e.end_time) return s + (isReminder(e) ? 30 : 60);
    const x = toMin(e.end_time);
    return x <= s ? 1440 : x;
  }
  const t = turnos(e);
  return t.length && t.length < 3 ? TURNO_END[t[t.length - 1]] : 1440;
}
function when(e) {
  if (e.start_time) return e.start_time.slice(0, 5) + (e.end_time ? "–" + e.end_time.slice(0, 5) : "");
  const t = turnos(e);
  if (t.length === 3) return "Dia todo";
  return t.length ? t.map((k) => TLABEL[k]).join(" + ") : "Lembrete";
}
function dayName(s, todayS) {
  const d = parseD(s), t = parseD(todayS);
  const diff = Math.round((d - t) / 864e5);
  if (diff === 0) return "Hoje";
  if (diff === 1) return "Amanhã";
  return `${WDL[d.getDay()]}, ${d.getDate()} ${MES[d.getMonth()]}`;
}

/* ---------------- dados ---------------- */
async function load(s) {
  const me = s.user.id;
  const now = new Date();
  const from = ymd(now);
  const to = new Date(now); to.setDate(to.getDate() + 14);
  const [m, e] = await Promise.all([
    api("/rest/v1/members?select=user_id,nickname,color", { token: s.access_token }),
    api(`/rest/v1/events?select=id,owner_id,together,title,date,turnos,start_time,end_time,color&date=gte.${from}&date=lte.${ymd(to)}&order=date.asc`, { token: s.access_token }),
  ]);
  if (m.status !== 200 || e.status !== 200) throw new Error("sem dados");
  const members = m.json, events = e.json;
  const mine = members.find((x) => x.user_id === me) || { color: "a", nickname: "Você" };
  const other = members.find((x) => x.user_id !== me);
  let list, title, accent;
  if (view.startsWith("ju")) { list = events.filter((x) => x.together); title = "Juntos"; accent = COLORS.mel; }
  else if (view.startsWith("o") || view.startsWith("del") || view === "mo" || view === "mô") {
    list = events.filter((x) => x.together || (other && x.owner_id === other.user_id));
    title = other ? (other.nickname || "Outra pessoa") : "Outra pessoa"; accent = COLORS[SLOT[other ? other.color : "b"]];
  } else { list = events.filter((x) => x.together || x.owner_id === me); title = "Meus"; accent = COLORS[SLOT[mine.color]]; }
  const colorOf = (x) => COLORS[x.color] || (x.together ? COLORS.mel : COLORS[SLOT[(members.find((p) => p.user_id === x.owner_id) || {}).color || "a"]]);

  list.sort((a, b) => a.date.localeCompare(b.date) || startKey(a) - startKey(b));
  const todayS = ymd(now), nowMin = now.getHours() * 60 + now.getMinutes();
  const t1 = new Date(now); t1.setDate(t1.getDate() + 1); const tomorrowS = ymd(t1);
  // dia em foco: hoje, enquanto houver compromisso que não acabou; depois, amanhã
  const todayLeft = list.filter((x) => x.date === todayS && endMin(x) > nowMin);
  const focusS = todayLeft.length ? todayS : tomorrowS;
  const focus = todayLeft.length ? todayLeft : list.filter((x) => x.date === tomorrowS);
  const later = list.filter((x) => x.date > focusS);
  const nowOn = (x) => x.date === todayS && Math.max(0, startKey(x)) <= nowMin && endMin(x) > nowMin;
  // atualiza quando o próximo compromisso de hoje terminar (ou em 15 min)
  let next = 15;
  for (const x of todayLeft) next = Math.min(next, Math.max(1, endMin(x) - nowMin));
  return { title, accent, colorOf, todayS, focusS, focus, later, nowOn, refreshIn: next };
}

/* ---------------- desenho ---------------- */
function text(stack, str, size, weight, color, lines = 1) {
  const t = stack.addText(str);
  t.font = weight === "bold" ? Font.boldSystemFont(size) : weight === "semibold" ? Font.semiboldSystemFont(size)
    : weight === "heavy" ? Font.heavyRoundedSystemFont(size) : weight === "medium" ? Font.mediumSystemFont(size) : Font.systemFont(size);
  t.textColor = color;
  t.lineLimit = lines;
  return t;
}
function dateBlock(stack, d, accent, label, big) {
  const col = stack.addStack(); col.layoutVertically();
  text(col, (label || WD[d.getDay()]), big ? 12 : 11, "bold", new Color(accent));
  text(col, String(d.getDate()), big ? 36 : 30, "heavy", INK);
  if (big) text(col, MES[d.getMonth()] + " " + d.getFullYear(), 11, "medium", MUTED);
  return col;
}
function eventRow(stack, x, data, compact) {
  const r = stack.addStack(); r.layoutHorizontally(); r.centerAlignContent();
  const bar = r.addStack(); bar.size = new Size(4, compact ? 28 : 32); bar.cornerRadius = 2; bar.backgroundColor = new Color(data.colorOf(x));
  r.addSpacer(7);
  const c = r.addStack(); c.layoutVertically();
  text(c, (isReminder(x) ? "🔔 " : "") + x.title, compact ? 12 : 13, "semibold", INK);
  const sub = c.addStack(); sub.layoutHorizontally(); sub.centerAlignContent();
  if (data.nowOn(x)) {
    const b = sub.addStack(); b.backgroundColor = new Color(data.accent); b.cornerRadius = 4; b.setPadding(1, 4, 1, 4);
    text(b, "agora", 9, "bold", Color.white());
    sub.addSpacer(4);
  }
  text(sub, when(x), compact ? 10 : 11, "regular", MUTED);
  r.addSpacer();
}
function sectionLabel(stack, s, data) {
  text(stack, dayName(s, data.todayS).toUpperCase(), 10, "bold", MUTED);
}

function build(data) {
  const w = new ListWidget();
  w.backgroundColor = BG;
  w.url = APP_URL;
  w.refreshAfterDate = new Date(Date.now() + (data && data.refreshIn ? data.refreshIn : 15) * 60 * 1000);
  const now = new Date();

  if (!data || data.error) {
    w.setPadding(14, 14, 14, 14);
    const h = w.addStack(); dateBlock(h, now, COLORS.azul, null, family !== "small");
    w.addSpacer();
    text(w, !data ? "Abra o app Scriptable e toque no script Don para entrar." : "Sem conexão agora. Tento de novo em breve.", 12, "medium", MUTED, 3);
    return w;
  }
  const focusD = parseD(data.focusS);
  const isTomorrow = data.focusS !== data.todayS;

  if (family === "small") {
    w.setPadding(12, 12, 12, 12);
    const h = w.addStack(); h.layoutHorizontally(); h.bottomAlignContent();
    dateBlock(h, focusD, data.accent, isTomorrow ? "AMANHÃ" : null, false);
    h.addSpacer();
    w.addSpacer(6);
    if (!data.focus.length) {
      text(w, isTomorrow ? "Nada amanhã 🐶" : "Nada hoje 🐶", 12, "medium", MUTED);
      if (data.later.length) { w.addSpacer(4); text(w, dayName(data.later[0].date, data.todayS) + ": " + data.later[0].title, 11, "regular", MUTED, 2); }
    } else {
      data.focus.slice(0, 2).forEach((x, i) => { if (i) w.addSpacer(5); eventRow(w, x, data, true); });
      if (data.focus.length > 2) { w.addSpacer(3); text(w, `+${data.focus.length - 2} ${isTomorrow ? "amanhã" : "hoje"}`, 10, "semibold", MUTED); }
    }
    w.addSpacer();
    return w;
  }

  if (family === "medium") {
    w.setPadding(14, 14, 14, 14);
    const row = w.addStack(); row.layoutHorizontally(); row.topAlignContent();
    const left = row.addStack(); left.layoutVertically(); left.size = new Size(74, 0);
    dateBlock(left, focusD, data.accent, isTomorrow ? "AMANHÃ" : null, true);
    left.addSpacer();
    text(left, data.title, 10, "semibold", MUTED);
    row.addSpacer(10);
    const right = row.addStack(); right.layoutVertically();
    let used = 0; const MAX = 3;
    if (!data.focus.length) { text(right, isTomorrow ? "Nada amanhã 🐶" : "Nada hoje 🐶", 13, "medium", MUTED); used++; right.addSpacer(8); }
    for (const x of data.focus.slice(0, MAX)) { if (used) right.addSpacer(6); eventRow(right, x, data, false); used++; }
    if (data.focus.length > MAX) { right.addSpacer(3); text(right, `+${data.focus.length - MAX} mais`, 10, "semibold", MUTED); }
    else if (used < MAX && data.later.length) {
      right.addSpacer(8); sectionLabel(right, data.later[0].date, data); right.addSpacer(3);
      for (const x of data.later.filter((y) => y.date === data.later[0].date).slice(0, MAX - used)) { eventRow(right, x, data, true); right.addSpacer(4); }
    }
    right.addSpacer();
    return w;
  }

  // grande
  w.setPadding(16, 16, 16, 16);
  const h = w.addStack(); h.layoutHorizontally(); h.bottomAlignContent();
  dateBlock(h, focusD, data.accent, isTomorrow ? "AMANHÃ" : null, true);
  h.addSpacer();
  text(h, data.title, 11, "semibold", MUTED);
  w.addSpacer(10);
  // cabe ~6 linhas; o dia em foco tem prioridade
  let rows = 0, labels = 0; const MAXR = 6;
  if (!data.focus.length) { text(w, isTomorrow ? "Nada amanhã 🐶" : "Nada hoje 🐶", 13, "medium", MUTED); rows++; }
  for (const x of data.focus.slice(0, 4)) { if (rows) w.addSpacer(6); eventRow(w, x, data, false); rows++; }
  if (data.focus.length > 4) { w.addSpacer(3); text(w, `+${data.focus.length - 4} ${isTomorrow ? "amanhã" : "hoje"}`, 10, "semibold", MUTED); rows++; }
  let lastDay = null;
  for (const x of data.later) {
    if (rows + labels * 0.6 >= MAXR) break;
    if (x.date !== lastDay) { w.addSpacer(10); sectionLabel(w, x.date, data); w.addSpacer(4); lastDay = x.date; labels++; }
    else w.addSpacer(5);
    eventRow(w, x, data, true); rows++;
  }
  w.addSpacer();
  return w;
}

/* ---------------- atualização automática ---------------- */
// Baixa a versão do GitHub e grava por cima deste script; vale a partir da próxima vez que ele rodar.
// Só troca se: o arquivo veio inteiro (tem a linha final), é mesmo o widget do Don,
// não tem erro de digitação e a VERSAO é maior que a atual. Qualquer problema: fica como está.
const KC_UPD = "don.update_at";
const UPD_CADA = 6 * 60 * 60 * 1000; // na tela de início, confere no máximo a cada 6 horas
async function autoUpdate(force) {
  try {
    const last = Keychain.contains(KC_UPD) ? Number(Keychain.get(KC_UPD)) || 0 : 0;
    if (!force && Date.now() - last < UPD_CADA) return 0;
    Keychain.set(KC_UPD, String(Date.now()));
    const r = new Request(CODIGO_URL);
    r.timeoutInterval = 8;
    const code = await r.loadString();
    if (!r.response || r.response.statusCode !== 200 || typeof code !== "string") return 0;
    const m = code.match(/^const VERSAO = (\d+);$/m);
    const nova = m ? Number(m[1]) : 0;
    if (!code.startsWith("// Don — widget") || !code.trimEnd().endsWith(FIM) || nova <= VERSAO) return 0;
    try { new (Object.getPrototypeOf(async function () {}).constructor)(code); } // só confere a escrita, não roda
    catch (e) { if (e instanceof SyntaxError) return 0; }
    const path = module.filename;
    let fm = FileManager.local();
    try { const ic = FileManager.iCloud(); if (ic.isFileStoredIniCloud(path)) fm = ic; } catch (e) { /* iCloud desligado */ }
    fm.writeString(path, code);
    return nova;
  } catch (e) {
    return 0;
  }
}

/* ---------------- principal ---------------- */
let data = null;
if (!config.runsInWidget) {
  // aberto no app Scriptable: confere atualização na hora
  const nova = await autoUpdate(true);
  if (nova) {
    const a = new Alert();
    a.title = "Widget atualizado";
    a.message = `Agora está na versão ${nova}. A tela de início passa a usar a versão nova na próxima atualização (em até uns 15 minutos).`;
    a.addAction("OK");
    await a.present();
  }
}
const s = await session();
if (s) {
  try { data = await load(s); } catch (e) { data = { error: true }; }
}
const widget = build(data);
if (config.runsInWidget) {
  Script.setWidget(widget);
  await autoUpdate(false);
} else await widget.presentMedium();
Script.complete();
// ==== fim do widget Don ====
