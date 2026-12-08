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
const VERSAO = 6;
const CODIGO_URL = "https://raw.githubusercontent.com/ERizzatto/Don/main/widget/don-widget.js";
const FIM = "// ==== fim do widget Don ====";

const KC = "don.refresh_token";
// cores dos compromissos (as mesmas do app): 10 fortes + 6 pastel; mel = juntos
const COLORS = {
  vermelho: "#E03131", laranja: "#F76707", amarelo: "#F5C400", verde: "#2F9E44", azul: "#1C7ED6", anil: "#4338CA",
  violeta: "#9333EA", cinza: "#868E96", preto: "#1F2328", branco: "#FFFFFF",
  rosa: "#F7A1C4", pessego: "#FFC09F", baunilha: "#FFE69A", menta: "#9EE6C9", ceu: "#A5D8FF", lavanda: "#D0BFFF",
  mel: "#E39A1E",
};
// cores da paleta antiga (até a v25 do app) → a nova mais parecida
const OLD_COLOR = { coral: "vermelho", lima: "verde", turquesa: "ceu", celeste: "ceu", indigo: "anil", roxo: "violeta", lilas: "lavanda", magenta: "violeta", marrom: "pessego", grafite: "cinza" };
const PALE = new Set(["branco", "rosa", "pessego", "baunilha", "menta", "ceu", "lavanda"].map((k) => COLORS[k]));
const SLOT = { a: "azul", b: "rosa" };
// cor de cada pessoa no bloco da data (azul = quem criou, rosa = quem entrou), como no app
const PERSON = { a: "#3B82C4", b: "#E0607E" };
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
  const evPath = (cols) => `/rest/v1/events?select=${cols}&date=gte.${from}&date=lte.${ymd(to)}&order=date.asc`;
  const COLS = "id,owner_id,together,title,date,turnos,start_time,end_time,color";
  let [m, e] = await Promise.all([
    api("/rest/v1/members?select=user_id,nickname,color", { token: s.access_token }),
    api(evPath(COLS + ",done_at"), { token: s.access_token }),
  ]);
  // banco ainda sem a coluna do ✓: lê sem ela
  if (e.status === 400) e = await api(evPath(COLS), { token: s.access_token });
  if (m.status !== 200 || e.status !== 200) throw new Error("sem dados");
  // lembretes com ✓ (feitos) não aparecem
  const members = m.json, events = e.json.filter((x) => !(x.done_at && isReminder(x)));
  const mine = members.find((x) => x.user_id === me) || { color: "a", nickname: "Você" };
  const other = members.find((x) => x.user_id !== me);
  let list, title, accent;
  if (view.startsWith("ju")) { list = events.filter((x) => x.together); title = "Juntos"; accent = COLORS.mel; }
  else if (view.startsWith("o") || view.startsWith("del") || view === "mo" || view === "mô") {
    list = events.filter((x) => x.together || (other && x.owner_id === other.user_id));
    title = other ? (other.nickname || "Outra pessoa") : "Outra pessoa"; accent = PERSON[other ? other.color : "b"] || PERSON.b;
  } else { list = events.filter((x) => x.together || x.owner_id === me); title = "Meus"; accent = PERSON[mine.color] || PERSON.a; }
  const colorOf = (x) => COLORS[OLD_COLOR[x.color] || x.color] || (x.together ? COLORS.mel : COLORS[SLOT[(members.find((p) => p.user_id === x.owner_id) || {}).color || "a"]]);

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
// Visual "cartões": a data num bloco na cor da pessoa (com a carinha do Don) e cada compromisso num cartãozinho na cor dele.
const WHITE = new Color("#FFFFFF");
const SOFT_WHITE = new Color("#FFFFFF", 0.88);
const EMPTY_BG = Color.dynamic(new Color("#EEF0F3"), new Color("#2C2C2E"));
function text(stack, str, size, weight, color, lines = 1) {
  const t = stack.addText(str);
  const F = {
    bold: Font.boldSystemFont, semibold: Font.semiboldSystemFont, medium: Font.mediumSystemFont, heavy: Font.heavyRoundedSystemFont,
    heavyR: Font.heavyRoundedSystemFont, boldR: Font.boldRoundedSystemFont, semiR: Font.semiboldRoundedSystemFont,
  }[weight] || Font.systemFont;
  t.font = F(size);
  t.textColor = color;
  t.lineLimit = lines;
  return t;
}
// mistura duas cores (f = 0 → a primeira; 1 → a segunda)
function mix(hex, other, f) {
  const a = hex.match(/\w\w/g).map((x) => parseInt(x, 16)), b = other.match(/\w\w/g).map((x) => parseInt(x, 16));
  return "#" + a.map((v, i) => Math.round(v + (b[i] - v) * f).toString(16).padStart(2, "0")).join("");
}
function paint(stack, hex) {
  const g = new LinearGradient();
  g.colors = [new Color(mix(hex, "#FFFFFF", 0.22)), new Color(mix(hex, "#000000", 0.05))];
  g.locations = [0, 1];
  g.startPoint = new Point(0, 0);
  g.endPoint = new Point(0.7, 1);
  stack.backgroundGradient = g;
}
// carinha do Don: baixa uma vez do site do app e guarda no iPhone
async function donIcon() {
  try {
    const fm = FileManager.local();
    const p = fm.joinPath(fm.cacheDirectory(), "don-icone.png");
    if (fm.fileExists(p)) { const img = fm.readImage(p); if (img) return img; }
    const r = new Request(APP_URL + "icons/icon-192.png");
    r.timeoutInterval = 6;
    const img = await r.loadImage();
    if (r.response && r.response.statusCode === 200 && img) { fm.writeImage(p, img); return img; }
  } catch (e) { /* sem a carinha, segue sem ela */ }
  return null;
}
function avatar(stack, icon, size) {
  if (!icon) return false;
  const i = stack.addImage(icon);
  i.imageSize = new Size(size, size);
  i.cornerRadius = size / 2;
  i.borderWidth = 1.5;
  i.borderColor = SOFT_WHITE;
  return true;
}
// texto escuro sobre cores claras (amarelo, pastéis, branco) e branco sobre as escuras
function onColor(hex) {
  const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const [r, g, b] = hex.match(/\w\w/g).map((x) => lin(parseInt(x, 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.25 ? new Color("#1F2328") : WHITE;
}
function eventCard(stack, x, data, small) {
  const c = data.colorOf(x), pale = PALE.has(c), black = c === COLORS.preto;
  const card = stack.addStack(); card.layoutHorizontally(); card.centerAlignContent();
  // cores claras: fundo mais forte no tema claro; branco ganha borda cinza (e o preto, no escuro)
  card.backgroundColor = c === COLORS.branco ? Color.dynamic(new Color("#F4F5F7"), new Color(c, 0.22))
    : pale ? Color.dynamic(new Color(c, 0.55), new Color(c, 0.26)) : Color.dynamic(new Color(c, 0.14), new Color(c, 0.28));
  if (c === COLORS.branco || black) {
    card.borderWidth = 1;
    card.borderColor = black ? Color.dynamic(new Color(c, 0.2), new Color("#8D939C", 0.7)) : Color.dynamic(new Color("#C3C8CF"), new Color(c, 0.35));
  }
  card.cornerRadius = small ? 9 : 10;
  card.setPadding(small ? 3 : 4, 8, small ? 3 : 4, 6);
  const col = card.addStack(); col.layoutVertically();
  text(col, (isReminder(x) ? "🔔 " : "") + x.title, small ? 12 : 13, "semibold", INK);
  const sub = col.addStack(); sub.layoutHorizontally(); sub.centerAlignContent();
  if (data.nowOn(x)) {
    const b = sub.addStack(); b.backgroundColor = black ? Color.dynamic(new Color(c), new Color("#8D939C")) : new Color(c); b.cornerRadius = 4; b.setPadding(1, 4, 1, 4);
    if (c === COLORS.branco) { b.borderWidth = 1; b.borderColor = new Color("#C3C8CF"); }
    text(b, "agora", 9, "bold", onColor(c));
    sub.addSpacer(4);
  }
  // a bolinha das cores claras fica mais escura no tema claro (senão some no cartão)
  const dot = pale ? Color.dynamic(new Color(mix(c, "#000000", 0.3)), new Color(c)) : black ? Color.dynamic(new Color(c), new Color("#8D939C")) : new Color(c);
  text(sub, "●", small ? 8 : 9, "bold", dot);
  sub.addSpacer(3);
  text(sub, when(x), small ? 10 : 11, "medium", MUTED);
  card.addSpacer();
}
function emptyCard(stack, msg) {
  const card = stack.addStack(); card.layoutHorizontally(); card.centerAlignContent();
  card.backgroundColor = EMPTY_BG; card.cornerRadius = 10; card.setPadding(7, 9, 7, 6);
  text(card, msg, 12, "medium", MUTED);
  card.addSpacer();
}
function sectionLabel(stack, s, data) {
  const r = stack.addStack(); r.setPadding(0, 2, 0, 0);
  text(r, dayName(s, data.todayS).toUpperCase(), 9.5, "bold", MUTED);
}
// bloco da data (médio): dia da semana, número, mês e, embaixo, a carinha do Don com de quem é a agenda
function datePanel(row, d, accent, label, icon, who) {
  const p = row.addStack(); p.layoutVertically(); p.size = new Size(88, 0);
  p.cornerRadius = 15; p.setPadding(9, 10, 9, 8); paint(p, accent);
  text(p, label || WD[d.getDay()], 12, "heavyR", SOFT_WHITE);
  const n = text(p, String(d.getDate()), 42, "heavyR", WHITE); n.minimumScaleFactor = 0.7;
  text(p, MES[d.getMonth()], 12, "semiR", SOFT_WHITE);
  p.addSpacer();
  const f = p.addStack(); f.layoutHorizontally(); f.centerAlignContent();
  if (avatar(f, icon, 20)) f.addSpacer(5);
  const t = text(f, who, 11, "boldR", WHITE); t.minimumScaleFactor = 0.7;
  return p;
}
// faixa da data (pequeno e grande): tudo numa linha
function dateBar(stack, d, accent, label, icon, who, big) {
  const b = stack.addStack(); b.layoutHorizontally(); b.centerAlignContent();
  b.cornerRadius = big ? 16 : 12; b.setPadding(big ? 9 : 6, big ? 12 : 9, big ? 9 : 6, big ? 10 : 7); paint(b, accent);
  if (big) {
    const col = b.addStack(); col.layoutVertically();
    text(col, label || WD[d.getDay()], 12, "heavyR", SOFT_WHITE);
    const l = col.addStack(); l.layoutHorizontally(); l.bottomAlignContent();
    text(l, String(d.getDate()), 32, "heavyR", WHITE);
    l.addSpacer(6); const m = l.addStack(); m.setPadding(0, 0, 5, 0); text(m, MES[d.getMonth()] + " " + d.getFullYear(), 13, "semiR", SOFT_WHITE);
  } else {
    const l = b.addStack(); l.layoutHorizontally(); l.bottomAlignContent();
    const m = l.addStack(); m.setPadding(0, 0, 3, 0); text(m, label || WD[d.getDay()], 11, "heavyR", SOFT_WHITE);
    l.addSpacer(5);
    text(l, String(d.getDate()), 22, "heavyR", WHITE);
  }
  b.addSpacer();
  if (big) { text(b, who, 12, "boldR", WHITE); b.addSpacer(6); }
  if (!avatar(b, icon, big ? 30 : 26) && !big) text(b, who, 10, "boldR", WHITE);
  return b;
}

function build(data, icon) {
  const w = new ListWidget();
  w.backgroundColor = BG;
  w.url = APP_URL;
  w.refreshAfterDate = new Date(Date.now() + (data && data.refreshIn ? data.refreshIn : 15) * 60 * 1000);
  const now = new Date();

  if (!data || data.error) {
    const msg = !data ? "Abra o app Scriptable e toque no script Don para entrar." : "Sem conexão agora. Tento de novo em breve.";
    if (family === "medium") {
      w.setPadding(10, 10, 10, 10);
      const row = w.addStack(); row.layoutHorizontally();
      datePanel(row, now, COLORS.azul, null, icon, "Don");
      row.addSpacer(10);
      const right = row.addStack(); right.layoutVertically();
      right.addSpacer(); text(right, msg, 12, "medium", MUTED, 4); right.addSpacer();
    } else {
      w.setPadding(11, 11, 11, 11);
      dateBar(w, now, COLORS.azul, null, icon, "Don", family !== "small");
      w.addSpacer(8);
      text(w, msg, 12, "medium", MUTED, 4);
      w.addSpacer();
    }
    return w;
  }
  const focusD = parseD(data.focusS);
  const isTomorrow = data.focusS !== data.todayS;
  const label = isTomorrow ? "AMANHÃ" : null;
  const nada = isTomorrow ? "Nada amanhã 🐶" : "Nada hoje 🐶";
  const quando = isTomorrow ? "amanhã" : "hoje";

  if (family === "small") {
    w.setPadding(11, 11, 11, 11);
    dateBar(w, focusD, data.accent, label, icon, data.title, false);
    w.addSpacer(6);
    if (!data.focus.length) {
      emptyCard(w, nada);
      if (data.later.length) { w.addSpacer(4); eventCard(w, data.later[0], data, true); }
    } else {
      data.focus.slice(0, 2).forEach((x, i) => { if (i) w.addSpacer(4); eventCard(w, x, data, true); });
      if (data.focus.length > 2) { w.addSpacer(3); const r = w.addStack(); r.setPadding(0, 2, 0, 0); text(r, `+${data.focus.length - 2} ${quando}`, 10, "semibold", MUTED); }
    }
    w.addSpacer();
    return w;
  }

  if (family === "medium") {
    w.setPadding(10, 10, 10, 10);
    const row = w.addStack(); row.layoutHorizontally(); row.topAlignContent();
    datePanel(row, focusD, data.accent, label, icon, data.title);
    row.addSpacer(10);
    const right = row.addStack(); right.layoutVertically();
    const MAX = 3; let used = 0;
    if (!data.focus.length) { emptyCard(right, nada); used++; }
    const show = data.focus.slice(0, MAX);
    for (const x of show) { if (used) right.addSpacer(4); eventCard(right, x, data, false); used++; }
    if (data.focus.length > MAX) {
      right.addSpacer(3); const r = right.addStack(); r.setPadding(0, 2, 0, 0);
      text(r, `+${data.focus.length - show.length} ${quando}`, 10, "semibold", MUTED);
    } else if (used < MAX && data.later.length) {
      right.addSpacer(4); sectionLabel(right, data.later[0].date, data); right.addSpacer(2);
      data.later.filter((y) => y.date === data.later[0].date).slice(0, MAX - used).forEach((x, i) => { if (i) right.addSpacer(4); eventCard(right, x, data, false); });
    }
    right.addSpacer();
    return w;
  }

  // grande: soma a altura aproximada de cada peça para não passar da borda
  w.setPadding(14, 14, 14, 14);
  dateBar(w, focusD, data.accent, label, icon, data.title, true);
  w.addSpacer(8);
  let room = 240;
  const CARD = 37, SMALL = 33, GAP = 5, LABEL = 23, MORE = 16;
  if (!data.focus.length) { emptyCard(w, nada); room -= 32; }
  for (let i = 0; i < data.focus.length; i++) {
    const need = (i ? GAP : 0) + CARD, rest = data.focus.length - i - 1;
    if (need + (rest ? MORE : 0) > room) {
      w.addSpacer(3); const r = w.addStack(); r.setPadding(0, 2, 0, 0);
      text(r, `+${data.focus.length - i} ${quando}`, 10, "semibold", MUTED); room = 0; break;
    }
    if (i) w.addSpacer(GAP);
    eventCard(w, data.focus[i], data, false); room -= need;
  }
  let lastDay = null;
  for (const x of data.later) {
    const need = (x.date !== lastDay ? LABEL : 4) + SMALL;
    if (need > room) break;
    if (x.date !== lastDay) { w.addSpacer(8); sectionLabel(w, x.date, data); w.addSpacer(3); lastDay = x.date; }
    else w.addSpacer(4);
    eventCard(w, x, data, true); room -= need;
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
const icon = await donIcon();
const widget = build(data, icon);
if (config.runsInWidget) {
  Script.setWidget(widget);
  await autoUpdate(false);
} else await widget.presentMedium();
Script.complete();
// ==== fim do widget Don ====
