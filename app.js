(() => {
"use strict";
const $ = (id) => document.getElementById(id);
const TURNOS = [["m", "Manhã"], ["t", "Tarde"], ["n", "Noite"]];
const TLABEL = { m: "Manhã", t: "Tarde", n: "Noite" };
// 10 cores fortes e 6 tons pastel; o "mel" (dourado) é exclusivo dos eventos juntos, por isso não aparece aqui
const COLORS = [["vermelho","Vermelho"],["laranja","Laranja"],["amarelo","Amarelo"],["verde","Verde"],["azul","Azul"],["anil","Anil"],["violeta","Violeta"],["cinza","Cinza"],
  ["preto","Preto"],["branco","Branco"],["rosa","Rosa"],["pessego","Pêssego"],["baunilha","Baunilha"],["menta","Menta"],["ceu","Céu"],["lavanda","Lavanda"]];
// cores claras: no tema claro o fundo delas fica mais forte, para não sumir no branco
const PALE = new Set(["branco", "rosa", "pessego", "baunilha", "menta", "ceu", "lavanda"]);
// cores da paleta antiga (até a v25) → a nova mais parecida (o schema.sql também converte no banco)
const OLD_COLOR = { coral: "vermelho", lima: "verde", turquesa: "ceu", celeste: "ceu", indigo: "anil", roxo: "violeta", lilas: "lavanda", magenta: "violeta", marrom: "pessego", grafite: "cinza" };
const SLOT_COLOR = { a: "azul", b: "rosa" };
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const parse = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// Todo texto vindo do banco entra via textContent — nunca como HTML.
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

const S = {
  sb: null, me: null, email: "",
  couple: null, invite: null,
  members: [],   // {user_id, nickname, color}
  events: [],    // normalizados
  fin: {},       // valores dos MEUS plantões: event_id -> { amount, place, paid, payDate, payDay }
  hiddenPlaces: new Set(), // locais que a pessoa tirou da lista de sugestões (em minúsculas)
  view: "mine",
  period: (() => { try { return localStorage.getItem("don.period") || "month"; } catch { return "month"; } })(),
  cursor: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  sel: ymd(new Date()),
  editing: null,
  channel: null,
};

function show(screen) {
  for (const id of ["s-setup", "s-auth", "s-onboard", "s-app"]) $(id).hidden = id !== screen;
}
function msg(id, text, isErr) {
  const m = $(id); m.textContent = text || ""; m.hidden = !text; m.classList.toggle("err", !!isErr);
}

/* ================= início ================= */
const cfg = window.APP_CONFIG || {};
if (!cfg.SUPABASE_URL || cfg.SUPABASE_URL.includes("SEU-PROJETO") || !cfg.SUPABASE_ANON_KEY || cfg.SUPABASE_ANON_KEY.startsWith("COLE")) {
  show("s-setup");
  return;
}
S.sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

const APP_VERSION = "v33";
// Atualização automática: ao abrir/voltar ao app, procura versão nova; quando ela assume, recarrega uma vez.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((reg) => {
    document.addEventListener("visibilitychange", () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});
  let reloaded = false;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || reloaded) return;
    reloaded = true; location.reload();
  });
}

S.sb.auth.onAuthStateChange((_ev, session) => {
  S.token = session?.access_token || null; // usado pelo apagar de último instante (flushDeletes)
  S.hiddenPlaces = hiddenOf(session?.user);
  const uid = session?.user?.id || null;
  if (uid === S.me) return;
  S.me = uid; S.email = session?.user?.email || "";
  if (uid) setTimeout(afterLogin, 0); else { teardown(); show("s-auth"); }
});
S.sb.auth.getSession().then(({ data }) => { if (!data.session) show("s-auth"); });

/* ================= login ================= */
let signUpMode = false;
function setAuthMode(up) {
  signUpMode = up;
  $("a-submit").textContent = up ? "Criar conta" : "Entrar";
  $("a-toggle").textContent = up ? "Já tenho conta — entrar" : "Não tenho conta — criar agora";
  $("auth-sub").textContent = up ? "Crie sua conta. A senha precisa ter pelo menos 8 caracteres." : "Entre com sua conta.";
  $("a-pass").autocomplete = up ? "new-password" : "current-password";
  msg("a-msg", "");
}
$("a-toggle").onclick = () => setAuthMode(!signUpMode);

function authError(e) {
  const m = (e?.message || "").toLowerCase();
  if (m.includes("invalid login")) return "E-mail ou senha incorretos.";
  if (m.includes("not confirmed")) return "Confirme seu e-mail pelo link que enviamos e depois entre.";
  if (m.includes("already registered")) return "Esse e-mail já tem conta. Toque em “Já tenho conta”.";
  if (m.includes("password")) return "Senha fraca: use pelo menos 8 caracteres.";
  if (m.includes("rate") || m.includes("too many")) return "Muitas tentativas. Espere alguns minutos e tente de novo.";
  if (m.includes("fetch") || m.includes("network")) return "Sem conexão. Verifique a internet.";
  return "Não foi possível continuar: " + (e?.message || "erro desconhecido");
}

$("auth-form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const email = $("a-email").value.trim();
  const password = $("a-pass").value;
  if (!email || !password) return msg("a-msg", "Preencha e-mail e senha.", true);
  if (signUpMode && password.length < 8) return msg("a-msg", "A senha precisa ter pelo menos 8 caracteres.", true);
  $("a-submit").disabled = true;
  try {
    if (signUpMode) {
      const { data, error } = await S.sb.auth.signUp({
        email, password, options: { emailRedirectTo: location.origin + location.pathname },
      });
      if (error) throw error;
      if (!data.session) { setAuthMode(false); msg("a-msg", "Conta criada! Abra o link que enviamos para " + email + " e depois entre aqui."); }
    } else {
      const { error } = await S.sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
    }
  } catch (e) { msg("a-msg", authError(e), true); }
  finally { $("a-submit").disabled = false; }
});

/* ================= casal ================= */
async function afterLogin() {
  const { data, error } = await S.sb.from("members").select("user_id, couple_id, nickname, color").eq("user_id", S.me).maybeSingle();
  if (error) { show("s-onboard"); msg("o-msg", "Não foi possível carregar sua conta. Verifique a conexão.", true); return; }
  if (!data) { show("s-onboard"); msg("o-msg", ""); return; }
  S.couple = data.couple_id;
  show("s-app");
  await loadAll();
  subscribe();
}

function rpcError(e) {
  const m = e?.message || "";
  if (m.includes("invalid_code")) return "Código não encontrado. Confira as letras e números.";
  if (m.includes("couple_full")) return "Esse calendário já tem duas pessoas.";
  if (m.includes("already_in_couple")) return "Sua conta já faz parte de um calendário.";
  return "Não foi possível continuar. Tente de novo.";
}
let oColor = "a";
document.querySelectorAll("#o-color button").forEach((b) => (b.onclick = () => {
  oColor = b.dataset.c;
  document.querySelectorAll("#o-color button").forEach((x) => x.setAttribute("aria-checked", x === b));
}));
$("o-create").onclick = async () => {
  $("o-create").disabled = true;
  const { error } = await S.sb.rpc("create_couple", { p_nickname: $("o-nick").value.trim(), p_color: oColor });
  $("o-create").disabled = false;
  if (error) return msg("o-msg", rpcError(error), true);
  await afterLogin();
  openSettings();
};
$("o-join").onclick = async () => {
  const code = $("o-code").value.trim().toUpperCase();
  if (code.length < 10) return msg("o-msg", "O código tem 10 caracteres.", true);
  $("o-join").disabled = true;
  const { error } = await S.sb.rpc("join_couple", { p_code: code, p_nickname: $("o-nick").value.trim() });
  $("o-join").disabled = false;
  if (error) return msg("o-msg", rpcError(error), true);
  await afterLogin();
};
$("o-logout").onclick = () => S.sb.auth.signOut();

/* ================= dados ================= */
function norm(r) {
  return {
    id: r.id, owner: r.owner_id, together: r.together, title: r.title, date: r.date,
    turnos: r.turnos || [], start: (r.start_time || "").slice(0, 5), end: (r.end_time || "").slice(0, 5), notes: r.notes || "",
    color: r.color || null,
    series: r.series_id || null,
    rule: r.repeat_rule || null,
    done: r.done_at || null,
  };
}
let loading = null, reloadAgain = false;
async function loadAll() {
  // já carregando: os dados que estão vindo podem ser de antes de uma mudança; carrega de novo ao terminar
  if (loading) { reloadAgain = true; return loading; }
  loading = (async () => {
    const [m, c, e, f] = await Promise.all([
      S.sb.from("members").select("user_id, nickname, color, remind_minutes, morning_summary, notify_juntos").order("color"),
      S.sb.from("couples").select("invite_code").maybeSingle(),
      S.sb.from("events").select("*").order("date"),
      S.sb.from("event_finance").select("event_id, amount, place, paid, pay_date, pay_day"),
    ]);
    // banco sem as colunas de pagamento (schema.sql antigo): carrega sem elas; sem a tabela, só não mostra
    let fr = f;
    if (f.error && missingColumn(f.error)) fr = await S.sb.from("event_finance").select("event_id, amount, place, paid");
    if (!fr.error) S.fin = Object.fromEntries(fr.data.map((r) => [r.event_id, {
      amount: Number(r.amount) || 0, place: r.place || "", paid: !!r.paid, payDate: r.pay_date || "", payDay: r.pay_day || null,
    }]));
    if (m.error || e.error) notice("Sem conexão com os dados. Os compromissos aparecem quando a internet voltar.");
    else notice("");
    if (!m.error) S.members = m.data;
    if (!c.error) S.invite = c.data?.invite_code || null;
    if (!e.error) S.events = e.data.map(norm).filter((x) => !pendingDel.has(x.id));
    render();
  })().finally(() => {
    loading = null;
    if (reloadAgain) { reloadAgain = false; loadAll(); }
  });
  return loading;
}
let reloadTimer = null;
function scheduleReload() { clearTimeout(reloadTimer); reloadTimer = setTimeout(loadAll, 250); }
function subscribe() {
  if (S.channel) return;
  S.channel = S.sb.channel("casal-" + S.couple)
    .on("postgres_changes", { event: "*", schema: "public", table: "events", filter: "couple_id=eq." + S.couple }, scheduleReload)
    .on("postgres_changes", { event: "*", schema: "public", table: "members", filter: "couple_id=eq." + S.couple }, scheduleReload)
    .on("postgres_changes", { event: "*", schema: "public", table: "event_finance" }, scheduleReload)
    .subscribe();
}
function teardown() {
  if (S.channel) { S.sb.removeChannel(S.channel); S.channel = null; }
  Object.assign(S, { couple: null, invite: null, members: [], events: [] });
}
// O iPhone pausa o app em segundo plano: ao voltar, recarrega.
document.addEventListener("visibilitychange", () => { if (!document.hidden && S.couple) loadAll(); });
function notice(text) { const n = $("notice"); n.textContent = text; n.hidden = !text; }

/* ================= pessoas ================= */
const meMember = () => S.members.find((m) => m.user_id === S.me);
const partner = () => S.members.find((m) => m.user_id !== S.me) || null;
const slotOf = (uid) => S.members.find((m) => m.user_id === uid)?.color || "a";
// cor padrão: a da pessoa (azul/rosa) ou mel (dourado) para eventos juntos
const defaultColor = (together, owner) => together ? "mel" : SLOT_COLOR[slotOf(owner)];
const colorKey = (e) => (e.color && (OLD_COLOR[e.color] || e.color)) || defaultColor(e.together, e.owner);
const cssColor = (key) => `var(--c-${key})`;
// pinta um elemento com a cor do compromisso: --c (a cor) e --e (o contorno: o branco ganha borda cinza no tema claro e o preto no escuro)
function tint(node, key) {
  node.style.setProperty("--c", cssColor(key));
  node.style.setProperty("--e", `var(--e-${key}, var(--c-${key}))`);
  node.classList.toggle("pale", PALE.has(key));
  return node;
}

function nameOf(uid) {
  const m = S.members.find((x) => x.user_id === uid);
  if (m?.nickname) return m.nickname;
  return uid === S.me ? "Você" : "Parceiro(a)";
}

/* ================= consultas ================= */
// lembretes marcados como feitos (✓) saem do calendário; ficam só em "feitos", no dia
const isDone = (e) => !!e.done && isReminder(e);
const mine = () => S.events.filter((e) => !e.together && e.owner === S.me && !isDone(e));
const theirs = () => { const p = partner(); return p ? S.events.filter((e) => !e.together && e.owner === p.user_id && !isDone(e)) : []; };
const juntos = () => S.events.filter((e) => e.together && !isDone(e));
const doneOn = (ds, uid) => S.events.filter((e) => e.date === ds && isDone(e) && (e.together || e.owner === uid)).sort(sortEv);
const onDate = (list, date) => list.filter((e) => e.date === date);
// ordem cronológica: horário de início; sem horário, pelo início do turno; "dia todo" primeiro; sem nada, por último
const TURNO_START = { m: 360, t: 720, n: 1080 };
function startKey(e) {
  if (e.start) { const [h, m] = e.start.split(":").map(Number); return h * 60 + m; }
  if (e.turnos.length === 3) return -1;
  const ks = e.turnos.map((k) => TURNO_START[k]);
  return ks.length ? Math.min(...ks) : 1e4;
}
function sortEv(a, b) {
  return startKey(a) - startKey(b) || (a.end || "").localeCompare(b.end || "") || a.title.localeCompare(b.title, "pt-BR");
}
// lembrete: sem turno e sem hora de fim. Com hora, ocupa 30 min; sem hora, fica no topo do dia.
// (plantão com valor não é lembrete, mesmo sem turno)
const REMINDER_MIN = 30;
const isReminder = (e) => !e.turnos.length && !e.end && !(e.id && S.fin[e.id]);

/* ================= valores ================= */
const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
// aceita "1.200,50", "1200,5", "1200.50", "R$ 1.200"
function parseMoney(v) {
  v = String(v || "").replace(/[^\d,.]/g, "");
  if (!v) return 0;
  if (v.includes(",")) v = v.replace(/\./g, "").replace(",", ".");
  else if ((v.match(/\./g) || []).length > 1 || /\.\d{3}$/.test(v)) v = v.replace(/\./g, "");
  const n = Number(v);
  return isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
}
const moneyInput = (n) => (n ? n.toFixed(2).replace(".", ",") : "");
// pagamento "Mês seguinte": dia X do mês seguinte ao do plantão (dia 31 em mês curto cai no último dia)
function nextMonthDay(date, day) {
  const d = parse(date), y = d.getFullYear(), m = d.getMonth() + 1;
  return ymd(new Date(y, m, Math.min(day, new Date(y, m + 1, 0).getDate())));
}
let fPay = "none";
function finForm() {
  const day = Math.floor(Number($("f-payday").value));
  return {
    amount: parseMoney($("f-valor").value), place: $("f-local").value.trim().slice(0, 60), paid: $("f-pago").checked,
    payMode: fPay, payDate: $("f-paydate").value || "", payDay: day >= 1 && day <= 31 ? day : null,
  };
}
// grava (ou apaga) os valores de vários compromissos ({id, date}); quem não tinha valor e continua sem não gera nenhuma chamada
async function saveFinance(rows, f, editedId, paidById = {}) {
  rows = rows.filter((r) => r && r.id);
  if (!rows.length) return {};
  const ids = rows.map((r) => r.id);
  const empty = !f.amount && !f.place;
  const had = ids.filter((id) => S.fin[id]);
  if (empty) return had.length ? await S.sb.from("event_finance").delete().in("event_id", had) : {};
  // as colunas de pagamento só vão quando usadas: assim salvar valores funciona mesmo com o banco antigo
  const withPay = f.payMode !== "none" || had.some((id) => S.fin[id].payDate || S.fin[id].payDay);
  const payOf = (date) => (f.payMode === "date" ? f.payDate || null : f.payMode === "next" && f.payDay ? nextMonthDay(date, f.payDay) : null);
  const out = rows.map(({ id, date }) => ({
    event_id: id, amount: f.amount, place: f.place,
    paid: id in paidById ? paidById[id] : id === editedId ? f.paid : (S.fin[id] ? S.fin[id].paid : (ids.length === 1 ? f.paid : false)),
    ...(withPay ? { pay_date: payOf(date), pay_day: f.payMode === "next" ? f.payDay : null } : {}),
  }));
  return await S.sb.from("event_finance").upsert(out, { onConflict: "event_id" });
}
/* ---------- aba Valores: o que entra de dinheiro em cada mês ---------- */
// Cada mês mostra o que cai nele, dia a dia (o plantão de janeiro pago em fevereiro aparece em fevereiro).
// Plantões no mesmo dia de pagamento e no mesmo local viram uma linha só (é um pagamento só).
const monthName = (key) => parse(key + "-01").toLocaleDateString("pt-BR", { month: "long" });
const dmShort = (s) => s.slice(8, 10) + "/" + s.slice(5, 7);
const sumFin = (l) => l.reduce((t, e) => t + S.fin[e.id].amount, 0);
const isPaid = (e) => S.fin[e.id].paid;
const openPG = new Set(); // grupos abertos (continuam abertos ao marcar recebido)
function myMoney() { return S.events.filter((e) => e.owner === S.me && !e.together && S.fin[e.id]); }
function payGroups(list) {
  const m = new Map();
  for (const e of list) {
    const f = S.fin[e.id], k = (f.payDate || "") + "|" + f.place.toLowerCase();
    const g = m.get(k) || { key: k, date: f.payDate || "", place: f.place, items: [] };
    g.items.push(e); m.set(k, g);
  }
  for (const g of m.values()) g.items.sort((a, b) => a.date.localeCompare(b.date) || sortEv(a, b));
  return [...m.values()].sort((a, b) => a.date.localeCompare(b.date) || a.place.localeCompare(b.place, "pt-BR"));
}
async function setPaid(items, nv) {
  const ids = items.filter((e) => S.fin[e.id].paid !== nv).map((e) => e.id);
  if (!ids.length) return;
  for (const id of ids) S.fin[id].paid = nv;
  renderMoney();
  const { error } = await S.sb.from("event_finance").update({ paid: nv }).in("event_id", ids);
  if (error) { for (const id of ids) S.fin[id].paid = !nv; renderMoney(); showToast(dbError(error)); }
}
function paidBtn(items) {
  const all = items.every(isPaid);
  const b = el("button", "paidbtn", all ? "Recebido ✓" : "Marcar recebido"); b.type = "button";
  b.setAttribute("aria-pressed", all);
  b.onclick = (ev) => { ev.preventDefault(); ev.stopPropagation(); setPaid(items, !all); };
  return b;
}
function dateBox(ds, prefix) {
  const box = el("div", "mdate");
  if (!ds) { box.append(el("b", "", "—")); return box; }
  const d = parse(ds);
  box.append(el("b", "", String(d.getDate()).padStart(2, "0")),
    el("span", "", d.toLocaleDateString("pt-BR", ds.startsWith(prefix) ? { weekday: "short" } : { month: "short" }).replace(".", "")));
  return box;
}
const turnoText = (e) => (e.start ? e.start + (e.end ? "–" + e.end : "") : e.turnos.length === 3 ? "dia todo" : e.turnos.map((t) => TLABEL[t].toLowerCase()).join(" + "));
// uma linha por pagamento (dia + local); com mais de um plantão, toque para ver cada um
function payGroupEl(g, prefix, today) {
  const items = g.items, n = items.length, total = sumFin(items), got = sumFin(items.filter(isPaid));
  const allPaid = items.every(isPaid), late = !allPaid && g.date && g.date < today;
  const wrap = el(n > 1 ? "details" : "div", "pgroup" + (allPaid ? " paid" : "") + (late ? " late" : ""));
  const row = el(n > 1 ? "summary" : "div", "mrow");
  const mid = el("div", "mmid");
  mid.append(el("div", "t", g.place || items[0].title));
  const meta = el("div", "m", n === 1
    ? [g.place ? items[0].title : "", "dia " + dmShort(items[0].date)].filter(Boolean).join(" · ")
    : `${n} plantões · de ${dmShort(items[0].date)} a ${dmShort(items[n - 1].date)}`);
  if (late) { meta.append(" · "); meta.append(el("span", "late", "atrasado")); }
  else if (!allPaid && got > 0) meta.append(" · falta " + BRL.format(total - got));
  mid.append(meta);
  if (n > 1) mid.append(el("div", "more"));
  const right = el("div", "mright");
  right.append(el("b", "", BRL.format(total)), paidBtn(items));
  row.append(dateBox(g.date, prefix), mid, right);
  wrap.append(row);
  if (n > 1) {
    wrap.open = openPG.has(g.key);
    wrap.addEventListener("toggle", () => { if (wrap.open) openPG.add(g.key); else openPG.delete(g.key); });
    const list = el("div", "pitems");
    for (const e of items) {
      const it = el("div", "pitem" + (isPaid(e) ? " paid" : ""));
      const t = el("div", "pt");
      const wd = parse(e.date).toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "");
      t.append(el("b", "", dmShort(e.date) + " " + wd), el("span", "", [e.title, turnoText(e)].filter(Boolean).join(" · ")));
      const r = el("div", "mright");
      r.append(el("b", "", BRL.format(S.fin[e.id].amount)), paidBtn([e]));
      it.append(t, r);
      list.append(it);
    }
    wrap.append(list);
  }
  return wrap;
}

function renderMoney() {
  const M = $("money"); M.replaceChildren();
  const y = S.cursor.getFullYear(), mo = S.cursor.getMonth();
  const prefix = `${y}-${pad(mo + 1)}`, today = ymd(new Date()), mname = monthName(prefix);
  const all = myMoney();
  // entra no mês: tudo com pagamento previsto no mês + o que já foi recebido sem data (fica no mês do plantão)
  const dated = all.filter((e) => S.fin[e.id].payDate.startsWith(prefix));
  const undated = all.filter((e) => !S.fin[e.id].payDate && e.date.startsWith(prefix));
  const inMonth = dated.concat(undated.filter(isPaid)), noDate = undated.filter((e) => !isPaid(e));
  const total = sumFin(inMonth), got = sumFin(inMonth.filter(isPaid));

  const cards = el("div", "mcards");
  for (const [lab, val, cls] of [["Entra em " + mname, total, ""], ["Já recebido", got, "ok"], ["Falta receber", total - got, "due"]]) {
    const c = el("div", "mcard " + cls); c.append(el("span", "", lab), el("b", "", BRL.format(val))); cards.append(c);
  }
  M.append(cards);

  // atrasados (só no mês de hoje): pagamentos de meses anteriores que ainda não foram marcados como recebidos
  if (prefix === today.slice(0, 7)) {
    const late = all.filter((e) => !isPaid(e) && S.fin[e.id].payDate && S.fin[e.id].payDate < prefix + "-01");
    if (late.length) {
      const P = el("div", "panel late");
      P.append(el("h3", "", "Atrasados · " + BRL.format(sumFin(late))),
        el("div", "sub", "Era para ter caído antes de " + mname + ". Já recebeu? Marque aqui."));
      for (const g of payGroups(late)) P.append(payGroupEl(g, prefix, today));
      M.append(P);
    }
  }

  const P = el("div", "panel");
  P.append(el("h3", "", "O que entra em " + mname), el("div", "sub", "Por dia do pagamento. Toque para ver os plantões."));
  const groups = payGroups(inMonth);
  if (!groups.length) P.append(el("p", "empty", "Nada previsto para entrar em " + mname + ". Ao criar um plantão, preencha o Valor e escolha quando o pagamento cai."));
  for (const g of groups) P.append(payGroupEl(g, prefix, today));
  M.append(P);

  // plantões do mês sem data de pagamento: não entram na conta até ter uma data
  if (noDate.length) {
    const N = el("div", "panel");
    N.append(el("h3", "", "Sem data de pagamento · " + BRL.format(sumFin(noDate))),
      el("div", "sub", "Plantões de " + mname + " que ainda não sabem quando caem. Toque para escolher."));
    for (const e of noDate.sort((a, b) => a.date.localeCompare(b.date) || sortEv(a, b))) {
      const row = el("div", "mrow tap");
      const mid = el("div", "mmid");
      mid.append(el("div", "t", e.title), el("div", "m", [S.fin[e.id].place, turnoText(e)].filter(Boolean).join(" · ")));
      const right = el("div", "mright");
      right.append(el("b", "", BRL.format(S.fin[e.id].amount)), paidBtn([e]));
      row.append(dateBox(e.date, prefix), mid, right);
      row.onclick = () => openForm(e);
      N.append(row);
    }
    M.append(N);
  }

  // próximos meses: quanto ainda vai entrar em cada um (toque para ir até o mês)
  const ahead = new Map();
  for (const e of all) {
    const f = S.fin[e.id];
    if (f.paid || !f.payDate || f.payDate.slice(0, 7) <= prefix) continue;
    const k = f.payDate.slice(0, 7), g = ahead.get(k) || { n: 0, total: 0 };
    g.n++; g.total += f.amount; ahead.set(k, g);
  }
  if (ahead.size) {
    const A = el("div", "panel");
    A.append(el("h3", "", "Próximos meses"));
    for (const [k, g] of [...ahead.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(0, 6)) {
      const row = el("button", "drow");
      row.type = "button";
      const l = el("div", "dl");
      l.append(el("b", "", cap(parse(k + "-01").toLocaleDateString("pt-BR", { month: "long", year: "numeric" }))), el("span", "", `${g.n} ${g.n === 1 ? "plantão" : "plantões"} · ver o mês ›`));
      row.append(l, el("b", "", BRL.format(g.total)));
      row.onclick = () => { const [yy, mm] = k.split("-").map(Number); S.cursor = new Date(yy, mm - 1, 1); S.sel = ymd(S.cursor); render(); window.scrollTo(0, 0); };
      A.append(row);
    }
    M.append(A);
  }
}

/* ================= desenho ================= */
function render() {
  const p = partner();
  $("v-mine").setAttribute("aria-pressed", S.view === "mine");
  $("v-partner").setAttribute("aria-pressed", S.view === "partner");
  $("v-money").setAttribute("aria-pressed", S.view === "money");
  const money = S.view === "money";
  $("periods").hidden = money;
  $("money").hidden = !money;
  $("v-partner").textContent = p ? nameOf(p.user_id) : "Convidar";
  // na aba da outra pessoa, o "+" cria evento juntos (é o único jeito de pôr algo no calendário dela)
  $("fabs").hidden = money || (S.view === "partner" && !p);
  const otherSlot = p ? p.color : (slotOf(S.me) === "a" ? "b" : "a");
  const k = S.view === "partner" ? otherSlot : slotOf(S.me);
  const rs = document.documentElement.style;
  rs.setProperty("--accent", `var(--${k})`); rs.setProperty("--accent-soft", `var(--${k}-soft)`); rs.setProperty("--on-accent", `var(--on-${k})`);
  for (const [id, p2] of [["p-day", "day"], ["p-week", "week"], ["p-month", "month"]]) $(id).setAttribute("aria-pressed", S.period === p2);
  $("mtitle").textContent = money ? cap(S.cursor.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })) : periodTitle();
  $("main").dataset.period = money ? "money" : S.period;
  $("cal").hidden = money || S.period !== "month";
  $("week").hidden = money || S.period !== "week";
  $("panel").hidden = money || S.period === "week";
  renderWho();
  if (money) { renderMoney(); return; }
  if (S.period === "month") renderGrid();
  if (S.period === "week") renderWeek();
  if (S.period !== "week") renderPanel();
  // dica do gesto, até a primeira vez que for usado
  let seen = "1"; try { seen = localStorage.getItem("don.swipeHint"); } catch {}
  const host = S.period === "week" ? $("week") : $("panel");
  if (!seen && host.querySelector(".swipe")) host.append(el("p", "hint", "Dica: deslize um compromisso para a esquerda para apagar."));
}

/* ---------- períodos: dia, semana, mês ---------- */
const weekStart = (ds) => { const d = parse(ds); return addDays(d, -d.getDay()); };
function periodTitle() {
  if (S.period === "month") return cap(S.cursor.toLocaleDateString("pt-BR", { month: "long", year: "numeric" }));
  if (S.period === "day") {
    const d = parse(S.sel);
    return cap(d.toLocaleDateString("pt-BR", { weekday: "short", day: "numeric", month: "short" })).replace(/\./g, "");
  }
  const a = weekStart(S.sel), b = addDays(a, 6);
  const f = (d) => d.toLocaleDateString("pt-BR", { day: "numeric", month: "short" }).replace(/\./g, "").replace(" de ", " ");
  return f(a) + " – " + f(b);
}
function setSel(ds) { S.sel = ds; const d = parse(ds); S.cursor = new Date(d.getFullYear(), d.getMonth(), 1); }
function step(dir) {
  if (S.period === "month" || S.view === "money") {
    S.cursor = new Date(S.cursor.getFullYear(), S.cursor.getMonth() + dir, 1);
    const t = new Date();
    S.sel = ymd(S.cursor.getMonth() === t.getMonth() && S.cursor.getFullYear() === t.getFullYear() ? t : S.cursor);
  } else setSel(ymd(addDays(parse(S.sel), dir * (S.period === "week" ? 7 : 1))));
  render();
}
function setPeriod(p) {
  S.period = p;
  try { localStorage.setItem("don.period", p); } catch {}
  setSel(S.sel); render();
}

// itens do dia conforme a aba
function itemsFor(ds) {
  // cada calendário mostra os compromissos da pessoa e os eventos juntos
  if (S.view === "partner") return onDate([...theirs(), ...juntos()], ds).sort(sortEv);
  return onDate([...mine(), ...juntos()], ds).sort(sortEv);
}

// cartão de convite: aparece na aba da outra pessoa enquanto ela não entrou
function inviteCard() {
  const box = el("div", "invite-card");
  box.append(el("h4", "", "A outra pessoa ainda não entrou no Don"));
  box.append(el("p", "muted", "Quando ela entrar, os compromissos dela aparecem aqui, só para ver. Mande este código para ela:"));
  if (S.invite) {
    const code = el("div", "code", S.invite);
    const b = el("button", "btn", "Copiar código"); b.type = "button";
    b.onclick = async () => {
      try { await navigator.clipboard.writeText(S.invite); b.textContent = "Copiado ✓"; }
      catch { const r = document.createRange(); r.selectNodeContents(code); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); b.textContent = "Selecionado: copie"; }
      setTimeout(() => (b.textContent = "Copiar código"), 2000);
    };
    box.append(code, b);
  }
  box.append(el("p", "muted small", "No iPhone dela: abrir erizzatto.github.io/Don no Safari → Compartilhar → Adicionar à Tela de Início → Criar conta → “Recebi um código”."));
  return box;
}

// intervalo em minutos de um compromisso: horário, ou o turno inteiro (manhã 6–12, tarde 12–18, noite 18–24)
const TURNO_RANGE = { m: [360, 720], t: [720, 1080], n: [1080, 1440] };
function spanOf(e) {
  if (e.start) {
    const s0 = toMin(e.start);
    let e1 = e.end ? toMin(e.end) : s0 + (e.turnos.length ? 60 : REMINDER_MIN);
    if (e1 <= s0) e1 = 1440;            // termina depois da meia-noite: vai até o fim do dia
    return [s0, Math.min(e1, 1440)];
  }
  if (!e.turnos.length || e.turnos.length === 3) return null;   // sem horário ou dia todo: faixa do topo
  const r = e.turnos.map((k) => TURNO_RANGE[k]);
  return [Math.min(...r.map((x) => x[0])), Math.max(...r.map((x) => x[1]))];
}
// compromissos que se sobrepõem ficam lado a lado
function layoutCols(list) {
  list.sort((a, b) => a.s - b.s || b.e - a.e);
  let cluster = [], cols = [], clusterEnd = -1;
  const flush = () => { const n = cols.length; cluster.forEach((x) => (x.n = n)); cluster = []; cols = []; };
  for (const x of list) {
    if (x.s >= clusterEnd) { flush(); clusterEnd = -1; }
    let c = cols.findIndex((end) => end <= x.s);
    if (c < 0) { c = cols.length; cols.push(0); }
    cols[c] = x.e; x.c = c; cluster.push(x); clusterEnd = Math.max(clusterEnd, x.e);
  }
  flush();
  return list;
}
function renderWeek() {
  const W = $("week"); W.replaceChildren();
  if (S.view === "partner" && !partner()) { W.append(inviteCard()); return; }
  const a = weekStart(S.sel), todayS = ymd(new Date());
  const days = Array.from({ length: 7 }, (_, i) => { const d = addDays(a, i); return { d, ds: ymd(d) }; });
  const HH = 44; // altura de uma hora, em px
  const all = days.map(({ ds }) => itemsFor(ds));
  let h0 = 6;
  for (const list of all) for (const e of list) { const sp = spanOf(e); if (sp) h0 = Math.min(h0, Math.floor(sp[0] / 60)); }
  const h1 = 24, height = (h1 - h0) * HH;

  const grid = el("div", "wk");
  grid.style.setProperty("--hh", HH + "px");
  // cabeçalho: dias
  const head = el("div", "wk-head");
  head.append(el("div", "wk-gut"));
  for (const { d, ds } of days) {
    const b = el("button", "wk-day" + (ds === todayS ? " today" : "") + (ds === S.sel ? " sel" : "")); b.type = "button";
    b.append(el("span", "wdn", d.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "").slice(0, 3)), el("span", "wnum", d.getDate()));
    b.setAttribute("aria-label", "Abrir " + d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" }));
    b.onclick = () => { setSel(ds); setPeriod("day"); };
    head.append(b);
  }
  grid.append(head);
  // faixa do topo: dia todo / sem horário
  const allday = el("div", "wk-allday");
  allday.append(el("div", "wk-gut small", "dia"));
  let anyAllDay = false;
  days.forEach(({ ds }, i) => {
    const cell = el("div", "wk-adcell");
    for (const e of all[i]) {
      if (spanOf(e)) continue;
      anyAllDay = true;
      const chip = el("button", "wk-chip", (isReminder(e) ? "🔔 " : "") + e.title); chip.type = "button";
      tint(chip, colorKey(e));
      if (e.together || e.owner === S.me) chip.onclick = () => openForm(e);
      cell.append(chip);
    }
    allday.append(cell);
  });
  if (anyAllDay) grid.append(allday);
  // corpo: horas + colunas
  const body = el("div", "wk-body");
  body.style.height = height + "px";
  const gut = el("div", "wk-gut wk-hours");
  for (let h = h0; h < h1; h++) { const l = el("span", "", String(h).padStart(2, "0")); l.style.top = (h - h0) * HH + "px"; gut.append(l); }
  body.append(gut);
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  days.forEach(({ ds }, i) => {
    const col = el("div", "wk-col" + (ds === todayS ? " today" : ""));
    col.style.backgroundSize = `100% ${HH}px`;

    const blocks = layoutCols(all[i].map((ev) => { const sp = spanOf(ev); return sp ? { ev, s: sp[0], e: sp[1] } : null; }).filter(Boolean));
    for (const x of blocks) {
      const ev = x.ev;
      const blk = el("button", "wk-ev" + ((x.e - x.s) < 45 ? " short" : "")); blk.type = "button";
      blk.style.top = ((x.s - h0 * 60) / 60) * HH + "px";
      blk.style.height = Math.max(18, ((x.e - x.s) / 60) * HH - 2) + "px";
      blk.style.left = `calc(${(x.c / x.n) * 100}% + 1px)`;
      blk.style.width = `calc(${100 / x.n}% - 2px)`;
      tint(blk, colorKey(ev));
      blk.append(el("b", "", (isReminder(ev) ? "🔔 " : "") + ev.title));
      const tm = ev.start ? ev.start + (ev.end ? "–" + ev.end : "") : TURNOS.map(([k]) => k).filter((k) => ev.turnos.includes(k)).map((k) => TLABEL[k]).join(" + ");
      if ((x.e - x.s) >= 50) blk.append(el("span", "", tm));
      blk.title = `${ev.title} · ${tm}`;
      if (ev.together || ev.owner === S.me) blk.onclick = (evt) => { evt.stopPropagation(); openForm(ev); };
      else blk.onclick = (evt) => evt.stopPropagation();
      col.append(blk);
    }
    // linha da hora atual
    if (ds === todayS && nowMin >= h0 * 60) { const ln = el("div", "wk-now"); ln.style.top = ((nowMin - h0 * 60) / 60) * HH + "px"; col.append(ln); }
    // tocar num espaço vazio: novo compromisso naquele dia e hora
    col.onclick = (evt) => {
      const y = evt.clientY - col.getBoundingClientRect().top;
      const h = Math.min(23, h0 + Math.floor(y / HH));
      setSel(ds); openForm(null);
      $("f-date").value = ds; $("f-date").dispatchEvent(new Event("change"));
      $("f-start").value = String(h).padStart(2, "0") + ":00"; $("f-start").dispatchEvent(new Event("change"));
    };
    body.append(col);
  });
  grid.append(body);
  W.append(grid);
}

function renderWho() {
  const w = $("who"); w.replaceChildren();
  S.members.forEach((m) => {
    const p = el("span", "pill");
    const sw = el("span", "sw"); sw.style.background = `var(--${m.color})`;
    p.append(sw, document.createTextNode(nameOf(m.user_id)));
    w.append(p);
  });
  w.append(el("span", "gear", "⚙︎"));
}


function renderGrid() {
  const g = $("grid"); g.replaceChildren();
  const first = S.cursor;
  const start = addDays(first, -first.getDay());
  const todayS = ymd(new Date());
  const M = [...(S.view === "partner" ? theirs() : mine()), ...juntos()];
  for (let i = 0; i < 42; i++) {
    const d = addDays(start, i); const ds = ymd(d);
    if (i === 35 && d.getMonth() !== first.getMonth()) break;
    const cell = el("button", "day"); cell.type = "button";
    cell.setAttribute("role", "gridcell");
    if (d.getMonth() !== first.getMonth()) cell.classList.add("out");
    if (ds === todayS) cell.classList.add("today");
    cell.setAttribute("aria-selected", ds === S.sel);
    cell.setAttribute("aria-label", d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" }));
    cell.append(el("span", "n", d.getDate()));
    const items = onDate(M, ds).sort(sortEv);
    if (items.length) {
      const dots = el("div", "dots");
      items.slice(0, 6).forEach((e) => dots.append(tint(el("i"), colorKey(e))));
      cell.append(dots);
      const chips = el("div", "chips");
      items.slice(0, 3).forEach((e) => chips.append(tint(el("span", "chip", e.title), colorKey(e))));
      if (items.length > 3) chips.append(el("span", "chip more", "+" + (items.length - 3)));
      cell.append(chips);
    }
    cell.onclick = () => {
      S.sel = ds; render();
      if (matchMedia("(max-width:860px)").matches) $("panel").scrollIntoView({ behavior: "smooth", block: "start" });
    };
    g.append(cell);
  }
}

function evButton(e) {
  const editable = e.together || e.owner === S.me;
  const b = el(editable ? "button" : "div", "ev" + (editable ? "" : " ro"));
  if (editable) { b.type = "button"; b.onclick = () => openForm(e); }
  // coluna do horário, à esquerda
  const when = el("div", "when");
  if (e.start) { when.append(el("b", "", e.start)); if (e.end) when.append(el("span", "", e.end)); else if (isReminder(e)) when.append(el("span", "", "🔔")); }
  else if (e.turnos.length === 3) when.append(el("b", "small", "Dia todo"));
  else if (e.turnos.length) {
    // todos os turnos marcados: o primeiro em destaque, os outros embaixo (ex.: Manhã / + Tarde)
    const ts = TURNOS.map(([k]) => k).filter((k) => e.turnos.includes(k));
    when.append(el("b", "small", TLABEL[ts[0]]));
    if (ts.length > 1) when.append(el("span", "", "+ " + ts.slice(1).map((k) => TLABEL[k]).join(" + ")));
  }
  else when.append(el("b", "small", isReminder(e) ? "🔔" : "—"));
  const dot = tint(el("span", "dot"), colorKey(e));
  const body = el("div"); body.style.minWidth = "0";
  body.append(el("div", "t", e.title));
  const meta = [];
  if (e.start && e.turnos.length && e.turnos.length < 3) meta.push(TURNOS.map(([k]) => k).filter((k) => e.turnos.includes(k)).map((t) => TLABEL[t]).join(" + "));
  if (isReminder(e)) meta.push("Lembrete");
  if (e.together) meta.push("Juntos");
  if (e.series) meta.push("↻ repete");
  const fv = S.fin[e.id];
  if (fv && e.owner === S.me) meta.push(BRL.format(fv.amount) + (fv.place ? " · " + fv.place : "") + (fv.paid ? " · recebido ✓" : ""));
  if (meta.length) body.append(el("div", "m", meta.join(" · ")));
  if (e.notes) body.append(el("div", "m", e.notes));
  b.append(when, dot, body);
  if (!editable) return b;
  if (!isReminder(e)) return makeSwipe(b, e);
  // lembrete: bolinha de ✓ à direita. Marcado, ele sai do calendário (dá para desfazer)
  const line = el("div", "evline" + (e.done ? " done" : ""));
  const ck = el("button", "tick"); ck.type = "button";
  ck.setAttribute("aria-pressed", e.done ? "true" : "false");
  ck.setAttribute("aria-label", (e.done ? "Desmarcar: " : "Marcar como feito: ") + e.title);
  ck.onclick = (ev) => {
    ev.stopPropagation();
    if (e.done) return markDone(e.id, false);
    line.classList.add("checking"); ck.setAttribute("aria-pressed", "true");
    setTimeout(() => markDone(e.id, true), 420);
  };
  line.append(b, ck);
  return makeSwipe(line, e);
}

// marca/desmarca o ✓ de um lembrete: muda na tela na hora e grava no banco
async function markDone(id, done) {
  const cur = () => S.events.find((x) => x.id === id);
  const e = cur(); if (!e) return;
  const prev = e.done;
  e.done = done ? new Date().toISOString() : null;
  render();
  if (done) showToast("Feito: " + e.title, "Desfazer", () => markDone(id, false));
  const { error } = await S.sb.from("events").update({ done_at: e.done }).eq("id", id);
  if (error) {
    const x = cur(); if (x) x.done = prev;
    render();
    showToast(missingColumn(error) ? "Para usar o ✓, rode de novo o supabase/schema.sql no Supabase (veja o LEIA-ME)." : dbError(error));
  }
}

/* ---------- deslizar para apagar (com "Desfazer") ---------- */
let openRow = null;
function makeSwipe(row, e) {
  const wrap = el("div", "swipe");
  const del = el("button", "swipe-del", "Apagar"); del.type = "button";
  wrap.append(del, row);
  const W = 92;
  let x0 = 0, y0 = 0, dx = 0, base = 0, drag = false, axis = null, moved = false;
  const set = (x, anim) => { row.style.transition = anim ? "transform .2s ease" : "none"; row.style.transform = x ? `translateX(${x}px)` : ""; };
  const close = () => { set(0, true); base = 0; if (openRow && openRow.wrap === wrap) openRow = null; };
  const remove = () => {
    try { localStorage.setItem("don.swipeHint", "1"); } catch {}
    const next = e.series ? S.events.filter((x) => x.series === e.series && x.date > e.date && (x.owner === S.me || x.together)) : [];
    if (next.length) { close(); askSeriesDelete(e, next); return; }
    set(-wrap.clientWidth, true); wrap.classList.add("gone");
    setTimeout(() => softDelete([e]), 180);
  };
  row.addEventListener("pointerdown", (ev) => {
    if (ev.pointerType === "mouse" && ev.button !== 0) return;
    x0 = ev.clientX; y0 = ev.clientY; dx = base; drag = true; axis = null; moved = false;
    if (openRow && openRow.wrap !== wrap) openRow.close();
  });
  row.addEventListener("pointermove", (ev) => {
    if (!drag) return;
    const mx = ev.clientX - x0, my = ev.clientY - y0;
    if (!axis) {
      if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
      axis = Math.abs(mx) > Math.abs(my) ? "x" : "y";
      if (axis === "x") { try { row.setPointerCapture(ev.pointerId); } catch {} }
    }
    if (axis !== "x") return;
    moved = true;
    dx = Math.max(-wrap.clientWidth, Math.min(0, base + mx));
    set(dx, false);
  });
  const end = () => {
    if (!drag) return; drag = false;
    if (axis !== "x") return;
    if (dx < -wrap.clientWidth * 0.55) remove();
    else if (dx < -W / 2) { set(-W, true); base = -W; openRow = { wrap, close }; }
    else close();
  };
  row.addEventListener("pointerup", end);
  row.addEventListener("pointercancel", end);
  // depois de arrastar, o toque não abre o formulário; com o botão aberto, um toque fecha
  row.addEventListener("click", (ev) => {
    if (moved || base) { ev.preventDefault(); ev.stopImmediatePropagation(); if (!moved) close(); moved = false; }
  }, true);
  del.onclick = remove;
  return wrap;
}

// pergunta, para compromisso que se repete
// botão que responde ao soltar o dedo (o primeiro toque logo após um gesto às vezes não vira "clique")
function onTap(btn, fn) {
  let busy = false;
  const run = (ev) => { if (busy) return; busy = true; ev.preventDefault(); fn(); setTimeout(() => (busy = false), 400); };
  btn.onclick = run;
  btn.onpointerup = (ev) => {
    if (ev.pointerType === "mouse") return;
    run(ev);
    // o navegador ainda manda um "clique" logo depois; como a janela já fechou, ele cairia no que estiver por baixo
    const swallow = (e) => { e.stopPropagation(); e.preventDefault(); };
    document.addEventListener("click", swallow, true);
    setTimeout(() => document.removeEventListener("click", swallow, true), 450);
  };
}
function askSeriesDelete(e, next) {
  $("ds-sub").textContent = `${e.title} · ${shortDate(e.date)}`;
  $("ds-next").textContent = `Apagar este e os próximos (${next.length + 1})`;
  onTap($("ds-one"), () => { $("delsheet").hidden = true; softDelete([e], " (só este dia)"); });
  onTap($("ds-next"), () => { $("delsheet").hidden = true; softDelete([e, ...next], ` e os próximos (${next.length + 1})`); });
  onTap($("ds-cancel"), () => { $("delsheet").hidden = true; });
  $("delsheet").hidden = false;
}

// apaga na tela na hora; no banco só depois de 5 s (dá para desfazer)
const pendingDel = new Map(); // id -> lote
let batchSeq = 0;
const batches = new Map();    // lote -> { evs, timer }
function softDelete(list, suffix = "") {
  const ids = new Set(list.map((x) => x.id));
  S.events = S.events.filter((x) => !ids.has(x.id));
  const b = ++batchSeq;
  batches.set(b, { evs: list, timer: setTimeout(() => commitDelete(b), 5000) });
  for (const id of ids) pendingDel.set(id, b);
  openRow = null;
  render();
  showToast("Apagado: " + list[0].title + suffix, "Desfazer", () => {
    const p = batches.get(b);
    if (!p) return;
    clearTimeout(p.timer); batches.delete(b);
    for (const x of p.evs) pendingDel.delete(x.id);
    S.events.push(...p.evs); render();
  });
}
async function commitDelete(b) {
  const p = batches.get(b);
  if (!p) return;
  clearTimeout(p.timer); batches.delete(b);
  const ids = p.evs.map((x) => x.id);
  for (const id of ids) pendingDel.delete(id);
  const { error } = await S.sb.from("events").delete().in("id", ids);
  if (error) { S.events.push(...p.evs); render(); showToast(dbError(error)); }
}
// app indo para segundo plano: apaga já. O pedido "keepalive" continua mesmo se o iPhone suspender o app;
// o commitDelete normal vai junto (apagar duas vezes não faz mal) e serve de reserva.
function flushDeletes() {
  if (!batches.size) return;
  $("toast").hidden = true; clearTimeout(toastTimer); // o "Desfazer" não vale mais
  for (const b of [...batches.keys()]) {
    const ids = batches.get(b).evs.map((x) => x.id);
    if (S.token) {
      try {
        fetch(`${cfg.SUPABASE_URL}/rest/v1/events?id=in.(${ids.join(",")})`, {
          method: "DELETE", keepalive: true,
          headers: { apikey: cfg.SUPABASE_ANON_KEY, Authorization: "Bearer " + S.token },
        }).catch(() => {});
      } catch {}
    }
    commitDelete(b);
  }
}
document.addEventListener("visibilitychange", () => { if (document.hidden) flushDeletes(); });
window.addEventListener("pagehide", flushDeletes);

let toastTimer = null;
function showToast(text, actLabel, onAct) {
  const t = $("toast");
  $("toast-msg").textContent = text;
  const a = $("toast-act");
  a.hidden = !actLabel; a.textContent = actLabel || "";
  onTap(a, () => { t.hidden = true; clearTimeout(toastTimer); onAct && onAct(); });
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 5000);
}

function renderPanel() {
  const P = $("panel"); P.replaceChildren();
  if (S.period !== "day") P.append(el("h3", "", cap(parse(S.sel).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" }))));
  if (S.view === "partner" && !partner()) { P.append(inviteCard()); return; }
  const isMine = S.view === "mine";
  P.append(el("div", "sub", isMine ? "Seus compromissos e os eventos juntos" : "Compromissos de " + nameOf(partner().user_id) + " (só para ver) e os eventos juntos"));
  const list = el("div", "tlist");
  const items = onDate([...(isMine ? mine() : theirs()), ...juntos()], S.sel).sort(sortEv);
  const done = doneOn(S.sel, isMine ? S.me : partner().user_id);
  if (!items.length && done.length) list.append(el("p", "empty", "Tudo feito por aqui ✓"));
  else if (!items.length) list.append(el("p", "empty", isMine ? "Nada marcado. Toque em “+ Compromisso” para adicionar." : "Nada marcado neste dia."));
  else if (S.period === "day") {
    // visão Dia: organizada por turno
    TURNOS.forEach(([k, lab]) => {
      const g = el("div", "tgroup"); g.append(el("h4", "", lab));
      const its = items.filter((e) => turnosOf(e).includes(k));
      its.forEach((e) => g.append(evButton(e)));
      if (!its.length) g.append(el("p", "empty", "Livre"));
      list.append(g);
    });
    const nt = items.filter((e) => !turnosOf(e).length);
    if (nt.length) { const g = el("div", "tgroup"); g.append(el("h4", "", nt.every(isReminder) ? "Lembretes do dia" : "Sem horário")); nt.forEach((e) => g.append(evButton(e))); list.append(g); }
  } else items.forEach((e) => list.append(evButton(e)));
  if (done.length) {
    const d = el("details", "donebox");
    d.append(el("summary", "", `✓ ${done.length} ${done.length > 1 ? "lembretes feitos" : "lembrete feito"}`));
    const box = el("div", "tgroup"); done.forEach((e) => box.append(evButton(e))); d.append(box);
    d.open = doneOpen; d.ontoggle = () => { doneOpen = d.open; };
    list.append(d);
  }
  P.append(list);
}
let doneOpen = false;

/* ================= formulário ================= */
let fTurnos = new Set();
function syncTurnos() {
  document.querySelectorAll("#f-turnos button").forEach((b) => {
    const t = b.dataset.t;
    b.setAttribute("aria-pressed", t === "all" ? fTurnos.size === 3 : fTurnos.has(t));
  });
  timeHint();
  showConflicts();
}
document.querySelectorAll("#f-turnos button").forEach((b) => (b.onclick = () => {
  const t = b.dataset.t;
  if (t === "all") fTurnos = fTurnos.size === 3 ? new Set() : new Set(["m", "t", "n"]);
  else if (fTurnos.has(t)) fTurnos.delete(t); else fTurnos.add(t);
  syncTurnos();
}));
/* ---------- horário digitado ---------- */
// aceita "730", "0730", "7:30", "7h30", "19", "19h" → "07:30", "19:00". Devolve "" (vazio) ou null (inválido).
function parseTime(v) {
  const s = String(v || "").trim().toLowerCase().replace(/\s+/g, "");
  if (!s) return "";
  let h, m, x;
  if ((x = s.match(/^(\d{1,2})[:h.,](\d{0,2})(min)?$/))) { h = +x[1]; m = x[2] ? +x[2] : 0; }
  else if (/^\d{1,4}$/.test(s)) { if (s.length <= 2) { h = +s; m = 0; } else { h = +s.slice(0, -2); m = +s.slice(-2); } }
  else return null;
  return h > 23 || m > 59 ? null : pad(h) + ":" + pad(m);
}
const timeVal = (id) => parseTime($(id).value) || "";
const addMin = (t, n) => { const x = (toMin(t) + n) % 1440; return pad(Math.floor(x / 60)) + ":" + pad(x % 60); };
// enquanto digita: põe os dois-pontos sozinho (o teclado numérico do iPhone não tem ":")
function typeTime(ev) {
  const t = ev.target;
  if (ev.inputType && ev.inputType.startsWith("delete")) return;
  const v = t.value.replace(/[^\d:]/g, "");
  let out;
  if (v.includes(":")) { const [a, b = ""] = v.split(":"); out = a.slice(0, 2) + ":" + b.replace(/\D/g, "").slice(0, 2); }
  else {
    const d = v.slice(0, 4);
    if (d.length === 1) out = Number(d) >= 3 ? d + ":" : d;                       // 7 → 7:
    else if (d.length === 2) out = Number(d) <= 23 ? d + ":" : d[0] + ":" + d[1];   // 19 → 19: · 73 → 7:3
    else if (d.length === 3) out = Number(d.slice(0, 2)) <= 23 ? d.slice(0, 2) + ":" + d[2] : d[0] + ":" + d.slice(1);
    else out = d.slice(0, 2) + ":" + d.slice(2);
  }
  if (out !== t.value) t.value = out;
}
// ao sair do campo: deixa no formato 07:30 (ou marca como inválido)
function settleTime(ev) {
  const t = ev.target, v = parseTime(t.value);
  if (v) t.value = v;
  t.classList.toggle("bad", v === null);
  timeHint();
}
for (const id of ["f-start", "f-end"]) {
  $(id).addEventListener("input", typeTime);
  $(id).addEventListener("change", settleTime);
  $(id).addEventListener("focus", () => setTimeout(() => { try { $(id).select(); } catch {} }, 0));
}
let fKind = "ev"; // "ev" = compromisso, "lb" = lembrete
function timeHint() {
  const st = parseTime($("f-start").value), en = fKind === "lb" ? "" : parseTime($("f-end").value);
  let txt = "", bad = false;
  if (st === null || en === null) { txt = "Horário inválido. Escreva assim: 7:30, 0730 ou 19h."; bad = true; }
  else if (fKind === "lb") txt = st ? `Ocupa 30 min no calendário (${st}–${addMin(st, REMINDER_MIN)}) e avisa na hora.` : "Sem hora, fica no topo do dia. Com hora, ocupa 30 min e avisa na hora.";
  else if (!fTurnos.size && !en) txt = st ? `Sem turno e sem fim: vira lembrete de 30 min (${st}–${addMin(st, REMINDER_MIN)}).` : "Sem horário nem turno: vira lembrete 🔔 no topo do dia.";
  const h = $("f-timehint");
  h.textContent = txt; h.hidden = !txt; h.classList.toggle("bad", bad);
}
function setKind(k, byUser) {
  fKind = k;
  const lb = k === "lb";
  document.querySelectorAll("#f-type button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.k === k));
  $("ftitle").textContent = (S.editing ? "Editar " : "Novo ") + (lb ? "lembrete" : "compromisso");
  $("f-title").placeholder = lb ? "Ex.: pagar a luz, ligar para a mãe" : "Ex.: Plantão, academia, jantar";
  $("f-startlab").textContent = lb ? "Hora (opcional)" : "Início (opcional)";
  $("f-turnobox").hidden = lb;
  $("f-endbox").hidden = lb;
  if (byUser && !lb && !fTurnos.size) autoTurno();
  syncFinBox(); renderColors(); timeHint(); showConflicts();
}
document.querySelectorAll("#f-type button").forEach((b) => (b.onclick = () => setKind(b.dataset.k, true)));

function autoTurno() {
  if (fKind === "lb") return;
  const s = timeVal("f-start"), e = timeVal("f-end");
  if (!s) return;
  const h = (v) => Number(v.split(":")[0]);
  const ts = (x) => (x < 12 ? "m" : x < 18 ? "t" : "n");
  const a = ts(h(s));
  const z = e ? ts(Math.max(h(s), h(e) - (e.endsWith(":00") ? 1 : 0))) : a;
  const ord = ["m", "t", "n"];
  fTurnos = new Set(ord.slice(ord.indexOf(a), Math.max(ord.indexOf(a), ord.indexOf(z)) + 1));
  syncTurnos();
}
$("f-start").addEventListener("change", autoTurno);
$("f-end").addEventListener("change", autoTurno);

let fColor = "azul", colorTouched = false;
// ✓ escuro nas cores claras e branco nas escuras (lê a cor do tema atual)
function onColor(k) {
  const m = /^#([0-9a-f]{6})$/i.exec(getComputedStyle(document.documentElement).getPropertyValue("--c-" + k).trim());
  if (!m) return "#FFFFFF";
  const n = parseInt(m[1], 16), lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const lum = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return lum > 0.25 ? "#1F2328" : "#FFFFFF";
}
function syncFinBox() { $("f-finbox").hidden = fKind === "lb" || $("f-j").checked || (!!S.editing && S.editing.owner !== S.me); }
function renderColors() {
  // evento juntos é sempre mel (dourado): sem escolha de cor
  $("f-colorbox").hidden = $("f-j").checked || fKind === "lb";
  const box = $("f-colors"); box.replaceChildren();
  COLORS.forEach(([k, label]) => {
    const b = el("button"); b.type = "button";
    b.setAttribute("role", "radio"); b.setAttribute("aria-label", label);
    b.setAttribute("aria-checked", k === fColor);
    tint(b, k);
    if (k === fColor) { b.textContent = "✓"; b.style.color = onColor(k); }
    b.onclick = () => { fColor = k; colorTouched = true; renderColors(); };
    box.append(b);
  });
}
$("f-j").addEventListener("change", () => syncFinBox());
$("f-j").addEventListener("change", () => {
  if (!colorTouched || $("f-j").checked) fColor = defaultColor($("f-j").checked, S.editing?.owner || S.me);
  if (!$("f-j").checked && fColor === "mel") fColor = defaultColor(false, S.editing?.owner || S.me);
  renderColors();
});
// Mesmo nome de antes (ex.: "Plantão") puxa a mesma cor automaticamente
$("f-title").addEventListener("input", () => {
  if (colorTouched || S.editing) return;
  const t = $("f-title").value.trim().toLowerCase();
  const prev = [...S.events].reverse().find((e) => e.title.toLowerCase() === t && e.owner === S.me && !e.together);
  fColor = prev ? colorKey(prev) : defaultColor($("f-j").checked, S.me);
  renderColors();
  if (prev && S.fin[prev.id] && !$("f-valor").value && !$("f-local").value) {
    $("f-valor").value = moneyInput(S.fin[prev.id].amount);
    $("f-local").value = S.fin[prev.id].place;
    renderPlaces();
    if (S.fin[prev.id].payDay && fPay === "none") { $("f-payday").value = String(S.fin[prev.id].payDay); setPay("next"); }
  }
});

// Locais já usados: botões embaixo do campo "Local / clínica". Tocar preenche; tocar de novo limpa.
// "Editar" deixa tirar locais da lista (os compromissos antigos continuam com o local).
// Os tirados ficam guardados na conta da pessoa (só ela vê; vale no celular e no computador)
// e voltam sozinhos se ela usar o local de novo num compromisso.
let fPlaces = [], fPlaceEdit = false;
function hiddenOf(u) {
  const l = u?.user_metadata?.hidden_places;
  return new Set(Array.isArray(l) ? l.filter((x) => typeof x === "string") : []);
}
async function saveHidden(next) {
  const prev = S.hiddenPlaces;
  S.hiddenPlaces = next;
  const { error } = await S.sb.auth.updateUser({ data: { hidden_places: [...next].slice(-100) } });
  if (error) S.hiddenPlaces = prev;
  return error;
}
function hidePlace(p, hide) {
  const next = new Set(S.hiddenPlaces);
  if (hide) next.add(p.toLowerCase()); else next.delete(p.toLowerCase());
  saveHidden(next).then((err) => { if (err) { msg("f-err", dbError(err), true); renderPlaces(); } });
  renderPlaces();
}
function renderPlaces() {
  const v = $("f-local").value.trim().toLowerCase();
  const all = fPlaces.filter((p) => !S.hiddenPlaces.has(p.toLowerCase()));
  if (!all.length) fPlaceEdit = false;
  const list = fPlaceEdit ? all : (v && !all.some((p) => p.toLowerCase() === v) ? all.filter((p) => p.toLowerCase().includes(v)) : all).slice(0, 12);
  const btns = list.map((p) => {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = p;
    if (fPlaceEdit) {
      b.className = "rm"; b.setAttribute("aria-label", "Tirar " + p + " da lista");
      b.onclick = () => { hidePlace(p, true); showToast("Tirado da lista: " + p, "Desfazer", () => hidePlace(p, false)); };
    } else {
      b.setAttribute("aria-pressed", String(p.toLowerCase() === v));
      b.onclick = () => { $("f-local").value = p.toLowerCase() === $("f-local").value.trim().toLowerCase() ? "" : p; renderPlaces(); fillPayFromPlace(); };
    }
    return b;
  });
  if (list.length) {
    const ed = document.createElement("button");
    ed.type = "button"; ed.className = "pl-edit"; ed.id = "f-placeedit";
    ed.textContent = fPlaceEdit ? "Pronto" : "Editar";
    ed.onclick = () => { fPlaceEdit = !fPlaceEdit; renderPlaces(); };
    btns.push(ed);
  }
  $("f-placechips").replaceChildren(...btns);
  $("f-placechips").hidden = !list.length;
}
$("f-local").addEventListener("input", () => { renderPlaces(); fillPayFromPlace(); });
// local que já tem dia de pagamento (ex.: Expermed paga dia 10 do mês seguinte): escolher o local já preenche
// o "Mês seguinte" com o mesmo dia da última vez (só se o pagamento ainda estiver em "Sem previsão")
function placePayDay(pl) {
  const k = pl.trim().toLowerCase();
  if (!k) return null;
  let best = null;
  for (const e of S.events) {
    const f = S.fin[e.id];
    if (f && f.payDay && f.place.trim().toLowerCase() === k && (!best || e.date > best.date)) best = { date: e.date, day: f.payDay };
  }
  return best && best.day;
}
function fillPayFromPlace() {
  if (fPay !== "none") return;
  const d = placePayDay($("f-local").value);
  if (d) { $("f-payday").value = String(d); setPay("next"); }
}

/* ---------- conflitos de horário ---------- */
const toMin = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
function turnosOf(e) {
  if (e.turnos && e.turnos.length) return e.turnos;
  if (!e.start) return [];
  const ts = (x) => (x < 720 ? "m" : x < 1080 ? "t" : "n");
  const ord = ["m", "t", "n"], a = ord.indexOf(ts(toMin(e.start)));
  const z = e.end && toMin(e.end) > toMin(e.start) ? ord.indexOf(ts(toMin(e.end) - 1)) : a;
  return ord.slice(a, Math.max(a, z) + 1);
}
function rangeOf(e) {
  if (!e.start) return null;
  const s = toMin(e.start);
  let en = e.end ? toMin(e.end) : s + (e.turnos && e.turnos.length ? 60 : REMINDER_MIN);
  if (en <= s) en += 1440;
  return [s, en];
}
// mesmo dia e (horários que se cruzam, ou turnos em comum)
function overlaps(a, b) {
  if (a.date !== b.date) return false;
  const ra = rangeOf(a), rb = rangeOf(b);
  if (ra && rb) return ra[0] < rb[1] && rb[0] < ra[1];
  const tb = turnosOf(b);
  return turnosOf(a).some((t) => tb.includes(t));
}
function formCandidates() {
  const date = $("f-date").value;
  if (!date) return [];
  const lb = fKind === "lb";
  const base = { turnos: lb ? [] : TURNOS.map(([k]) => k).filter((k) => fTurnos.has(k)), start: timeVal("f-start"), end: lb ? "" : timeVal("f-end") };
  const dates = S.editing && !ruleChanged() ? [date] : occurrences(regenStart());
  return dates.map((d) => ({ ...base, date: d }));
}
function findConflicts() {
  const together = $("f-j").checked;
  const owner = S.editing ? S.editing.owner : S.me;
  // juntos: confere os calendários individuais dos dois; pessoal: confere os eventos juntos
  const pool = together ? S.events.filter((e) => !e.together) : S.events.filter((e) => e.together);
  const out = [];
  for (const c of formCandidates()) {
    if (!turnosOf(c).length || isReminder(c)) continue;   // lembrete não ocupa a agenda
    for (const e of pool) {
      if (S.editing && e.id === S.editing.id) continue;
      if (isReminder(e)) continue;
      if (!together && owner !== S.me) continue;
      if (overlaps(c, e)) out.push(e);
    }
  }
  return out;
}
function showConflicts() {
  const box = $("f-conflict"), list = findConflicts();
  box.replaceChildren();
  $("f-save").textContent = list.length ? "Salvar mesmo assim" : "Salvar";
  box.hidden = !list.length;
  if (!list.length) return;
  box.append(el("strong", "", $("f-j").checked ? "Conflito com a agenda individual" : "Conflito com um evento juntos"));
  const ul = el("ul");
  list.slice(0, 6).forEach((e) => {
    const who = e.together ? "Juntos" : nameOf(e.owner);
    const when = e.start ? e.start + (e.end ? "–" + e.end : "") : turnosOf(e).map((t) => TLABEL[t].toLowerCase()).join(" + ");
    const day = parse(e.date).toLocaleDateString("pt-BR", { weekday: "short", day: "numeric", month: "numeric" }).replace(".", "");
    const li = el("li");
    const dot = tint(el("i"), colorKey(e));
    li.append(dot, document.createTextNode(`${who}: ${e.title} (${when}) · ${day}`));
    ul.append(li);
  });
  if (list.length > 6) ul.append(el("li", "", `e mais ${list.length - 6}`));
  box.append(ul);
}
for (const id of ["f-start", "f-end", "f-j"]) $(id).addEventListener("change", () => showConflicts());

/* ---------- repetição ---------- */
const MAX_OCC = 200;
// identificador da série (UUID v4)
function newId() {
  if (crypto.randomUUID) { try { return crypto.randomUUID(); } catch {} }
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
const addMonths = (d, n) => new Date(d.getFullYear(), d.getMonth() + n, d.getDate());
const shortDate = (s) => parse(s).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
let fWdays = new Set(), fWdaysTouched = false, fScope = "one";

const UNIT_NAMES = { day: ["dia", "dias"], week: ["semana", "semanas"], month: ["mês", "meses"], year: ["ano", "anos"] };
const WD_NAME = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const WD_SHORT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
let fUntilTouched = false;
// "Personalizar → Escolher os dias": os dias marcados no calendarinho e o mês que ele mostra
let fDates = new Set(), fCalMonth = new Date();
const isDatesRule = (r) => !!(r && r.mode === "custom" && r.unit === "dates");
const datesMode = () => $("f-rep").value === "custom" && $("f-cmode").querySelector('[data-m="dates"]').getAttribute("aria-pressed") === "true";
// cada tipo de "Repetir" é um caso de "a cada N dias/semanas/meses/anos" (ou uma lista de dias escolhidos)
function ruleShape(r) {
  if (isDatesRule(r)) return { unit: "dates", every: 1, dates: Array.isArray(r.dates) ? r.dates : [] };
  switch (r.mode) {
    case "daily": return { unit: "day", every: 1 };
    case "weekly": return { unit: "week", every: 1, wdays: r.wdays };
    case "workdays": return { unit: "week", every: 1, wdays: [1, 2, 3, 4, 5] };
    case "biweekly": return { unit: "week", every: 2 };
    case "monthly": return { unit: "month", every: 1, monthBy: "day" };
    case "yearly": return { unit: "year", every: 1 };
    default: return { unit: UNIT_NAMES[r.unit] ? r.unit : "day", every: Math.max(1, Math.floor(r.every) || 1), wdays: r.wdays, monthBy: r.monthBy || "day" };
  }
}
// até quando repetir, se a pessoa não escolher: 3 meses (dias e semanas), 1 ano (meses), 5 anos (anos)
const defaultUntil = (unit, s) => addMonths(s, unit === "year" ? 60 : unit === "month" ? 12 : 3);
// datas de uma regra a partir de um dia
function datesFor(r, startStr) {
  if (!startStr) return [];
  if (!r) return [startStr];
  const s = parse(startStr), sh = ruleShape(r), every = sh.every;
  // dias escolhidos um a um: os marcados, a partir do início
  if (sh.unit === "dates") return [...new Set(sh.dates)].filter((d) => /^\d{4}-\d\d-\d\d$/.test(d) && d >= startStr).sort().slice(0, MAX_OCC);
  const byCount = r.end === "count";
  const count = Math.min(MAX_OCC, Math.max(1, Math.floor(Number(r.count)) || 1));
  const until = r.until ? parse(r.until) : defaultUntil(sh.unit, s);
  const out = [];
  const done = (d) => (byCount ? out.length >= count : d > until) || out.length >= MAX_OCC;
  if (sh.unit === "day") {
    for (let d = new Date(s), i = 0; i < 20000 && !done(d); d = addDays(d, every), i++) out.push(ymd(d));
  } else if (sh.unit === "week") {
    const days = new Set(sh.wdays && sh.wdays.length ? sh.wdays : [s.getDay()]);
    for (let i = 0; i < 20000; i++) {
      const d = addDays(s, i);
      if (done(d)) break;
      const week = Math.floor((s.getDay() + i) / 7); // semanas (domingo a sábado) desde a do início
      if (week % every === 0 && days.has(d.getDay())) out.push(ymd(d));
    }
  } else if (sh.unit === "month") {
    const wd = s.getDay(), nth = Math.ceil(s.getDate() / 7);
    for (let i = 0; i < 1200; i += every) {
      const y = s.getFullYear(), m = s.getMonth() + i, dim = new Date(y, m + 1, 0).getDate();
      let day;
      if (sh.monthBy === "nth") { day = 1 + ((wd - new Date(y, m, 1).getDay() + 7) % 7) + (nth - 1) * 7; if (day > dim) continue; }
      else if (sh.monthBy === "last") day = dim - ((new Date(y, m, dim).getDay() - wd + 7) % 7);
      else day = Math.min(s.getDate(), dim); // dia 31 em mês curto: último dia do mês
      const d = new Date(y, m, day);
      if (done(d)) break;
      out.push(ymd(d));
    }
  } else {
    for (let i = 0; i < 200; i += every) {
      const y = s.getFullYear() + i, m = s.getMonth();
      const d = new Date(y, m, Math.min(s.getDate(), new Date(y, m + 1, 0).getDate())); // 29/02 → 28/02
      if (done(d)) break;
      out.push(ymd(d));
    }
  }
  return out;
}
// datas que serão criadas, conforme "Repetir" e "Termina"
function occurrences(startOverride) {
  return datesFor(currentRule(), startOverride || $("f-date").value);
}
// regra atual do formulário (null = não repete)
function currentRule() {
  const mode = $("f-rep").value;
  if (mode === "none") return null;
  if (datesMode()) return { mode: "custom", unit: "dates", dates: [...fDates].sort().slice(0, MAX_OCC) };
  const r = { mode, end: $("f-endmode").value };
  if (mode === "weekly") r.wdays = [...fWdays].sort();
  if (mode === "custom") {
    r.every = Math.min(99, Math.max(1, Math.floor(Number($("f-every").value)) || 1));
    r.unit = $("f-unit").value;
    if (r.unit === "week") r.wdays = [...fWdays].sort();
    if (r.unit === "month") r.monthBy = $("f-monthby").value || "day";
  }
  if (r.end === "count") r.count = Math.min(MAX_OCC, Math.max(1, Math.floor(Number($("f-count").value)) || 1));
  else r.until = $("f-until").value;
  return r;
}
// opções de "Em que dia do mês", conforme a data: dia 15 · 3ª quarta-feira · última quarta-feira
function fillMonthBy(dateStr, keep) {
  const sel = $("f-monthby");
  if (!dateStr) return;
  const d = parse(dateStr), wd = d.getDay(), dd = d.getDate(), nth = Math.ceil(dd / 7), masc = wd === 0 || wd === 6;
  const dim = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  const opts = [["day", `Todo dia ${dd}` + (dd > 28 ? " (ou o último dia do mês)" : "")]];
  if (nth <= 4) opts.push(["nth", `${masc ? "Todo" : "Toda"} ${nth}${masc ? "º" : "ª"} ${WD_NAME[wd]} do mês`]);
  if (dd + 7 > dim) opts.push(["last", `${masc ? "Todo último" : "Toda última"} ${WD_NAME[wd]} do mês`]);
  const cur = keep || sel.value || "day";
  sel.replaceChildren(...opts.map(([v, t]) => { const o = document.createElement("option"); o.value = v; o.textContent = t; return o; }));
  sel.value = opts.some(([v]) => v === cur) ? cur : "day";
}
// lista de dias em palavras: "15, 16 e 17/12" ou "30/12, 31/12 e 2/1"
function datesText(list) {
  const sameMonth = list.every((d) => d.slice(0, 7) === list[0].slice(0, 7));
  const fmt = (d) => String(Number(d.slice(8))) + (sameMonth ? "" : "/" + Number(d.slice(5, 7)));
  const shown = list.slice(0, 10).map(fmt);
  const tail = sameMonth ? "/" + Number(list[0].slice(5, 7)) : "";
  if (list.length > 10) return shown.join(", ") + tail + " e mais " + (list.length - 10);
  return (shown.length > 1 ? shown.slice(0, -1).join(", ") + " e " + shown[shown.length - 1] : shown[0]) + tail;
}
// a regra personalizada, em palavras
function ruleText(r) {
  if (!r || r.mode !== "custom") return "";
  const sh = ruleShape(r), n = sh.every;
  if (sh.unit === "dates") { const l = [...new Set(sh.dates)].sort(); return l.length ? (l.length === 1 ? "Dia " : "Dias ") + datesText(l) : ""; }
  if (sh.unit === "day") return n === 1 ? "Todo dia" : `A cada ${n} dias`;
  if (sh.unit === "week") {
    const wd = (sh.wdays && sh.wdays.length ? sh.wdays : [parse($("f-date").value).getDay()]).map(Number).sort((a, b) => a - b).map((x) => WD_SHORT[x]).join(", ");
    return (n === 1 ? "Toda semana" : `A cada ${n} semanas`) + ": " + wd;
  }
  if (sh.unit === "month") {
    const opt = [...$("f-monthby").options].find((o) => o.value === sh.monthBy);
    return (n === 1 ? "Todo mês" : `A cada ${n} meses`) + (opt ? ", " + opt.textContent.charAt(0).toLowerCase() + opt.textContent.slice(1) : "");
  }
  return n === 1 ? "Todo ano" : `A cada ${n} anos`;
}
const ruleKey = (r) => JSON.stringify(r || null);
let origRule = "null";
const seriesOf = (e) => (e && e.series ? S.events.filter((x) => x.series === e.series).sort((a, b) => a.date.localeCompare(b.date)) : []);
// séries antigas (sem regra salva): deduz a regra pelas datas
function inferRule(list) {
  if (list.length < 2) return null;
  const ds = list.map((x) => parse(x.date));
  const diffs = ds.slice(1).map((d, i) => Math.round((d - ds[i]) / 864e5));
  const last = list[list.length - 1].date;
  if (diffs.every((x) => x === 1)) return { mode: "daily", end: "date", until: last };
  if (diffs.every((x) => x === 14)) return { mode: "biweekly", end: "date", until: last };
  const monthly = ds.slice(1).every((d, i) => (d.getFullYear() * 12 + d.getMonth()) - (ds[i].getFullYear() * 12 + ds[i].getMonth()) === 1);
  if (monthly) return { mode: "monthly", end: "date", until: last };
  return { mode: "weekly", wdays: [...new Set(ds.map((d) => d.getDay()))].sort(), end: "date", until: last };
}
function applyRuleToForm(r, startDate, seriesDates) {
  $("f-rep").value = r ? r.mode : "none";
  // "Escolher os dias": começa com os dias da série (ou só com a data do formulário)
  fDates = new Set(isDatesRule(r) ? r.dates : seriesDates && seriesDates.length ? seriesDates : [startDate]);
  setCmode(isDatesRule(r) ? "dates" : "every", true);
  $("f-endmode").value = r && r.end === "count" ? "count" : "date";
  $("f-count").value = String(r && r.count ? r.count : 10);
  $("f-every").value = String(r && r.every ? r.every : 1);
  $("f-unit").value = r && r.unit && UNIT_NAMES[r.unit] ? r.unit : "week";
  fillMonthBy(startDate, (r && r.monthBy) || "day");
  $("f-until").value = r && r.until ? r.until : ymd(defaultUntil(r ? ruleShape(r).unit : "day", parse(startDate)));
  fUntilTouched = !!(r && r.until);
  fWdays = new Set(r && r.wdays ? r.wdays : [parse(startDate).getDay()]);
  fWdaysTouched = !!(r && r.wdays);
  syncWdays();
}
const ruleChanged = () => !!S.editing && ruleKey(currentRule()) !== origRule;

/* ---------- "Escolher os dias" ---------- */
function setCmode(m, quiet) {
  $("f-cmode").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.m === m));
  if (m === "dates") {
    // um dia só (ou nenhum): começa pela data do formulário
    if (fDates.size <= 1 && $("f-date").value) fDates = new Set([$("f-date").value]);
    const first = [...fDates].sort()[0] || $("f-date").value;
    if (first) { const d = parse(first); fCalMonth = new Date(d.getFullYear(), d.getMonth(), 1); }
    syncDateField();
    renderMcal();
  }
  if (!quiet) updateRepUI();
}
// num compromisso novo, a "Data" é o primeiro dia escolhido
function syncDateField() {
  const first = [...fDates].sort()[0];
  if (!S.editing && first && $("f-date").value !== first) $("f-date").value = first;
}
function renderMcal() {
  const m = fCalMonth, y = m.getFullYear(), mo = m.getMonth();
  $("f-mtitle").textContent = cap(m.toLocaleDateString("pt-BR", { month: "long", year: "numeric" }));
  const grid = $("f-mgrid"); grid.replaceChildren();
  ["D", "S", "T", "Q", "Q", "S", "S"].forEach((x) => grid.append(el("span", "mcal-wd", x)));
  for (let i = 0; i < new Date(y, mo, 1).getDay(); i++) grid.append(el("span"));
  const today = ymd(new Date()), dim = new Date(y, mo + 1, 0).getDate();
  for (let d = 1; d <= dim; d++) {
    const ds = ymd(new Date(y, mo, d));
    const b = el("button", ds === today ? "today" : "", String(d)); b.type = "button";
    b.dataset.d = ds;
    b.setAttribute("aria-pressed", fDates.has(ds));
    b.setAttribute("aria-label", parse(ds).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" }));
    b.onclick = () => {
      if (fDates.has(ds)) { if (fDates.size === 1) return; fDates.delete(ds); } // pelo menos um dia
      else if (fDates.size < MAX_OCC) fDates.add(ds);
      syncDateField(); renderMcal(); updateRepUI();
    };
    grid.append(b);
  }
}
$("f-cmode").querySelectorAll("button").forEach((b) => (b.onclick = () => setCmode(b.dataset.m)));
$("f-mprev").onclick = () => { fCalMonth = new Date(fCalMonth.getFullYear(), fCalMonth.getMonth() - 1, 1); renderMcal(); };
$("f-mnext").onclick = () => { fCalMonth = new Date(fCalMonth.getFullYear(), fCalMonth.getMonth() + 1, 1); renderMcal(); };

function syncWdays() {
  document.querySelectorAll("#f-wdays button").forEach((b) => b.setAttribute("aria-pressed", fWdays.has(Number(b.dataset.d))));
}
function updateRepUI() {
  const mode = $("f-rep").value, e0 = S.editing;
  const canEditRule = !e0 || e0.owner === S.me || e0.together;
  $("f-replabel").hidden = !canEditRule;
  $("f-repbox").hidden = !canEditRule || mode === "none";
  const custom = mode === "custom", unit = $("f-unit").value, dm = datesMode();
  $("f-cmode").hidden = !custom;
  $("f-custombox").hidden = !custom || dm;
  $("f-datesbox").hidden = !dm;
  $("f-endrow").hidden = dm;
  $("f-wdbox").hidden = dm || !(mode === "weekly" || (custom && unit === "week"));
  $("f-monthbybox").hidden = dm || !(custom && unit === "month");
  const n = Math.max(1, Math.floor(Number($("f-every").value)) || 1);
  [...$("f-unit").options].forEach((o) => (o.textContent = UNIT_NAMES[o.value][n === 1 ? 0 : 1]));
  fillMonthBy($("f-date").value);
  // "Até" acompanha o tipo de repetição enquanto a pessoa não escolher uma data
  if (!fUntilTouched && mode !== "none" && $("f-date").value) $("f-until").value = ymd(defaultUntil(ruleShape(currentRule()).unit, parse($("f-date").value)));
  const byCount = $("f-endmode").value === "count";
  $("f-untilbox").hidden = byCount;
  $("f-countbox").hidden = !byCount;
  const changed = ruleChanged();
  // mudar a repetição de uma série não vale para "só este"
  const oneBtn = document.querySelector('#f-scope [data-s="one"]');
  oneBtn.disabled = changed;
  // dias escolhidos: o normal é refazer a série toda com os dias marcados
  if (changed && fScope === "one") setScope(dm ? "all" : "next");
  $("f-scopenote").hidden = !(changed && e0 && e0.series);
  let sum = "";
  if (mode !== "none" && (!e0 || changed)) {
    const occ = occurrences(regenStart());
    const range = occ.length && !dm ? `, de ${shortDate(occ[0])} a ${shortDate(occ[occ.length - 1])}` : "";
    const verb = e0 && e0.series ? "Vai refazer com " : e0 ? "Vai repetir: " : "Vai criar ";
    const what = fKind === "lb" ? ["lembrete", "lembretes"] : ["compromisso", "compromissos"];
    // dias escolhidos: lista só os que vão ser (re)feitos
    const rt = dm ? (occ.length ? (occ.length === 1 ? "Dia " : "Dias ") + datesText(occ) : "") : ruleText(currentRule());
    sum = !occ.length ? (dm ? "Nenhum dia escolhido a partir desta data." : "Nenhuma data nesse intervalo. Ajuste o fim ou os dias.")
      : (rt ? rt + ". " : "") + verb + (occ.length === 1 ? "1 " + what[0] : `${occ.length} ${what[1]}`) + range + (occ.length >= MAX_OCC ? " (máximo de 200)." : ".");
  } else if (e0 && e0.series && changed && mode === "none") {
    sum = fScope === "all" ? "Vai deixar só este compromisso e apagar os outros da série." : "Vai apagar os próximos e deixar este sem repetir.";
  }
  $("f-repsum").textContent = sum;
  $("f-repsum").hidden = !sum;
  showConflicts();
  payNote();
}
// de que data a série (re)começa
function regenStart() {
  const date = $("f-date").value, e0 = S.editing;
  // dias escolhidos: todos os marcados (em "Este e os próximos", só a partir deste)
  if (datesMode() && (!e0 || !e0.series || fScope === "all")) return [...fDates].sort()[0] || date;
  if (!e0 || !e0.series || fScope !== "all") return date;
  const first = seriesOf(e0)[0];
  const shift = Math.round((parse(date) - parse(e0.date)) / 864e5);
  return first ? ymd(addDays(parse(first.date), shift)) : date;
}
document.querySelectorAll("#f-wdays button").forEach((b) => (b.onclick = () => {
  const d = Number(b.dataset.d);
  if (fWdays.has(d) && fWdays.size === 1) return; // pelo menos um dia
  if (fWdays.has(d)) fWdays.delete(d); else fWdays.add(d);
  fWdaysTouched = true; syncWdays(); updateRepUI();
}));
$("f-date").addEventListener("change", () => {
  const v = $("f-date").value;
  if (v && datesMode() && !S.editing) {
    // num compromisso novo, a data escolhida entra na lista (se só havia um dia, troca)
    if (fDates.size <= 1) fDates = new Set([v]); else fDates.add(v);
    const d = parse(v); fCalMonth = new Date(d.getFullYear(), d.getMonth(), 1);
    syncDateField(); renderMcal();
  }
  if (v) {
    if (!fWdaysTouched) { fWdays = new Set([parse(v).getDay()]); syncWdays(); }
    if (!$("f-until").value || $("f-until").value < v) fUntilTouched = false;
  }
  updateRepUI();
  payNote();
});
$("f-until").addEventListener("input", () => { fUntilTouched = true; });
for (const id of ["f-rep", "f-endmode", "f-until", "f-count", "f-every", "f-unit", "f-monthby"]) { $(id).addEventListener("change", updateRepUI); $(id).addEventListener("input", updateRepUI); }
function setScope(sc) {
  fScope = sc;
  document.querySelectorAll("#f-scope button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.s === sc));
  resetDel();
}
document.querySelectorAll("#f-scope button").forEach((b) => (b.onclick = () => { setScope(b.dataset.s); updateRepUI(); }));
// quantos compromissos a ação atinge
function scopeEvents(e) {
  if (!e.series || fScope === "one") return [e];
  return S.events.filter((x) => x.series === e.series && (fScope === "all" || x.date >= e.date));
}

/* ---------- pagamento ---------- */
function setPay(mode) {
  fPay = mode;
  document.querySelectorAll("#f-paymode button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.p === mode));
  $("f-paydatebox").hidden = mode !== "date";
  $("f-paydaybox").hidden = mode !== "next";
  payNote();
}
function payNote() {
  const day = Math.floor(Number($("f-payday").value)), date = $("f-date").value;
  let t = "";
  if (fPay === "next" && day >= 1 && day <= 31 && date) {
    const ex = `o de ${shortDate(date)} cai em ${shortDate(nextMonthDay(date, day))}`;
    const many = $("f-rep").value !== "none" || (S.editing && S.editing.series && fScope !== "one");
    t = many ? `Cada plantão cai no dia ${day} do mês seguinte (${ex}).` : `Cai em ${shortDate(nextMonthDay(date, day))}.`;
  } else if (fPay === "none") t = "Fica em “Sem previsão” na aba Valores até você escolher uma data.";
  $("f-paynote").textContent = t; $("f-paynote").hidden = !t;
}
document.querySelectorAll("#f-paymode button").forEach((b) => (b.onclick = () => setPay(b.dataset.p)));
$("f-payday").addEventListener("input", payNote);

function openForm(e, kind) {
  S.editing = e || null;
  $("f-title").value = e?.title || "";
  $("f-date").value = e?.date || S.sel;
  $("f-start").value = e?.start || "";
  $("f-end").value = e?.end || "";
  $("f-start").classList.remove("bad"); $("f-end").classList.remove("bad");
  $("f-notes").value = e?.notes || "";
  $("f-j").checked = e ? e.together : S.view === "partner";
  $("f-j").disabled = !!e && e.owner !== S.me;   // só o dono pode tirar o "juntos"
  let rule0 = e ? (e.series ? (e.rule || inferRule(seriesOf(e))) : null) : null;
  const sDates = e && e.series ? seriesOf(e).map((x) => x.date) : null;
  // dias escolhidos: valem os que a série tem hoje (algum pode ter sido apagado sozinho)
  if (isDatesRule(rule0)) rule0 = { ...rule0, dates: sDates };
  applyRuleToForm(rule0, $("f-date").value, sDates);
  origRule = ruleKey(e ? currentRule() : null);
  $("f-scopebox").hidden = !(e && e.series);
  setScope("one");
  fTurnos = new Set(e?.turnos || []);
  fKind = e ? (isReminder(e) ? "lb" : "ev") : (kind || "ev");
  syncTurnos();
  colorTouched = false;
  fColor = e ? colorKey(e) : defaultColor($("f-j").checked, S.me);
  renderColors();
  // valores (só nos meus compromissos, não nos juntos)
  const fv = e ? S.fin[e.id] : null;
  $("f-valor").value = fv ? moneyInput(fv.amount) : "";
  $("f-local").value = fv ? fv.place : "";
  $("f-pago").checked = !!(fv && fv.paid);
  $("f-paydate").value = (fv && fv.payDate) || "";
  $("f-payday").value = fv && fv.payDay ? String(fv.payDay) : "";
  setPay(fv && fv.payDay ? "next" : fv && fv.payDate ? "date" : "none");
  // locais/clínicas já usados (os mais usados primeiro; "expermed" e "Expermed" contam como um só)
  const places = new Map();
  for (const x of Object.values(S.fin)) {
    const pl = (x.place || "").trim(); if (!pl) continue;
    const k = pl.toLowerCase(), cur = places.get(k);
    places.set(k, cur ? { ...cur, n: cur.n + 1 } : { name: pl, n: 1 });
  }
  fPlaces = [...places.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, "pt-BR")).map((x) => x.name);
  $("f-places").replaceChildren(...fPlaces.filter((pl) => !S.hiddenPlaces.has(pl.toLowerCase())).map((pl) => { const o = document.createElement("option"); o.value = pl; return o; }));
  fPlaceEdit = false;
  renderPlaces();
  setKind(fKind);
  updateRepUI();
  payNote();
  $("f-del").hidden = !e; resetDel();
  msg("f-err", "");
  $("sheet").hidden = false;
}
function closeSheets() { $("sheet").hidden = true; $("settings").hidden = true; $("delsheet").hidden = true; S.editing = null; }
$("f-cancel").onclick = closeSheets;
$("s-cancel").onclick = closeSheets;
for (const id of ["sheet", "settings", "delsheet"]) $(id).addEventListener("click", (ev) => { if (ev.target === $(id)) closeSheets(); });
document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") closeSheets(); });
$("fab").onclick = () => openForm(null);
$("fab-lb").onclick = () => openForm(null, "lb");

function missingColumn(e) {
  const m = (e?.message || "").toLowerCase();
  return e?.code === "PGRST204" || e?.code === "42703" || (m.includes("column") && (m.includes("schema cache") || m.includes("does not exist")));
}
function dbError(e) {
  const m = (e?.message || "").toLowerCase();
  const code = e?.code ? ` (código ${e.code})` : "";
  if (m.includes("fetch") || m.includes("network") || m.includes("load failed")) return "Sem conexão. Tente de novo quando a internet voltar.";
  // banco sem as colunas novas: falta rodar o schema.sql atualizado
  if (e?.code === "PGRST204" || e?.code === "PGRST205" || e?.code === "42P01" || e?.code === "42703" || (m.includes("column") && (m.includes("schema cache") || m.includes("does not exist"))))
    return "O banco do Don está desatualizado. No Supabase, rode de novo o arquivo supabase/schema.sql (SQL Editor) e tente outra vez." + code;
  if (e?.code === "42501" || m.includes("row-level")) return "Você não tem permissão para mudar esse compromisso." + code;
  if (m.includes("events_mel_only_juntos")) return "O dourado é só para eventos juntos. Escolha outra cor." + code;
  // cor nova num banco que ainda tem a paleta antiga
  if (m.includes("events_color_check")) return "O banco do Don ainda tem as cores antigas. No Supabase, rode de novo o arquivo supabase/schema.sql (SQL Editor) e tente outra vez." + code;
  if (m.includes("check constraint")) return "Algum campo está grande demais ou inválido." + code;
  if (m.includes("jwt") || e?.status === 401) return "Sua sessão expirou. Saia (⚙︎ Ajustes → Sair) e entre de novo." + code;
  return "Não foi possível salvar: " + (e?.message || "erro desconhecido") + code;
}

$("form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const title = $("f-title").value.trim();
  const date = $("f-date").value;
  const lb = fKind === "lb";
  if (!title) return msg("f-err", lb ? "Escreva do que é o lembrete." : "Dê um nome ao compromisso.", true);
  if (!date) return msg("f-err", "Escolha a data.", true);
  const st = parseTime($("f-start").value), en = lb ? "" : parseTime($("f-end").value);
  if (st === null || en === null) return msg("f-err", "Horário inválido. Escreva assim: 7:30, 0730 ou 19h.", true);
  if (en && !st) return msg("f-err", "Preencha também o horário de início.", true);
  const body = {
    title, date,
    together: $("f-j").checked,
    turnos: lb ? [] : TURNOS.map(([k]) => k).filter((k) => fTurnos.has(k)),
    start_time: st || null,
    end_time: en || null,
    notes: $("f-notes").value.trim(),
  };
  // guarda só cores escolhidas; a padrão acompanha a pessoa (se trocarem azul/rosa, muda junto)
  const owner = S.editing ? S.editing.owner : S.me;
  body.color = body.together || fColor === "mel" || fColor === defaultColor(false, owner) ? null : fColor;
  const e0 = S.editing;
  // um lembrete feito que virou compromisso volta a aparecer
  if (e0?.done && (body.turnos.length || body.end_time)) body.done_at = null;
  const rule = currentRule();
  // lembrete não mexe nos valores (se já tinha, mantém); evento juntos não tem valores
  const keep = e0 && S.fin[e0.id];
  const fin = body.together ? { amount: 0, place: "", paid: false, payMode: "none" }
    : !lb ? finForm()
    : keep ? { ...keep, payMode: keep.payDay ? "next" : keep.payDate ? "date" : "none" } : null;
  if (fin && !body.together && (fin.amount || fin.place) && !(e0 && e0.owner !== S.me)) {
    if (fin.payMode === "next" && !fin.payDay) return msg("f-err", "Escreva o dia do pagamento (de 1 a 31).", true);
    if (fin.payMode === "date" && !fin.payDate) return msg("f-err", "Escolha a data do pagamento, ou marque “Sem previsão”.", true);
  }
  $("f-save").disabled = true;
  let res, finRows = [], paidById = {};
  if (e0 && ruleChanged()) {
    res = await saveWithNewRule(e0, body, rule);
    finRows = res.finRows || [];
    // o dia que está sendo editado fica com o "Já recebi" do formulário
    paidById = { ...(res.paidById || {}) };
    for (const r of res.newRows || []) if (r.date === res.editedDate && fin) paidById[r.id] = fin.paid;
  } else if (e0 && (!e0.series || fScope === "one")) {
    res = await S.sb.from("events").update(body).eq("id", e0.id).select("id");
    if (!res.error && !res.data?.length) res = { error: { code: "42501" } };
    finRows = [{ id: e0.id, date }];
  } else if (e0) {
    // série: muda os campos de todos; se a data mudou, desloca todos pelo mesmo número de dias
    const shift = Math.round((parse(date) - parse(e0.date)) / 864e5);
    const fields = { ...body }; delete fields.date;
    let q = S.sb.from("events").update(fields).eq("series_id", e0.series);
    if (fScope === "next") q = q.gte("date", e0.date);
    res = await q.select("id, date");
    if (!res.error && !res.data?.length) res = { error: { code: "42501" } };
    if (!res.error) finRows = res.data.map((r) => ({ id: r.id, date: shift ? ymd(addDays(parse(r.date), shift)) : r.date }));
    if (!res.error && shift) {
      for (const r of res.data) {
        const r2 = await S.sb.from("events").update({ date: ymd(addDays(parse(r.date), shift)) }).eq("id", r.id);
        if (r2.error) { res = r2; break; }
      }
    }
  } else {
    const dates = occurrences();
    if (!dates.length) { $("f-save").disabled = false; return msg("f-err", "Nenhuma data para criar. Ajuste a repetição.", true); }
    const series_id = dates.length > 1 ? newId() : null;
    // series_id e a regra só vão quando há repetição (assim, salvar um compromisso simples funciona mesmo em banco antigo)
    res = await S.sb.from("events").insert(dates.map((d) => ({ ...body, couple_id: S.couple, date: d, ...(series_id ? { series_id, repeat_rule: rule } : {}) }))).select("id, date");
    if (!res.error) finRows = (res.data || []).map((r) => ({ id: r.id, date: r.date }));
  }
  if (!res.error && fin && finRows.length && !(e0 && e0.owner !== S.me)) {
    const fr = await saveFinance(finRows, fin, e0 ? e0.id : null, paidById);
    if (fr.error) res = fr;
  }
  $("f-save").disabled = false;
  if (res.error) return msg("f-err", dbError(res.error), true);
  // usou de novo um local tirado da lista (num compromisso novo ou trocando o local): ele volta para a lista
  const pk = (fin?.place || "").toLowerCase();
  if (pk && S.hiddenPlaces.has(pk) && (!keep || keep.place.toLowerCase() !== pk)) hidePlace(pk, false);
  S.sel = date;
  const d = parse(date); S.cursor = new Date(d.getFullYear(), d.getMonth(), 1);
  closeSheets();
  loadAll();
});

// mudou a repetição: cria as novas datas e depois remove as antigas (nessa ordem, para não perder nada se a internet cair)
async function saveWithNewRule(e0, body, rule) {
  const editable = (x) => x.owner === S.me || x.together;
  const old = e0.series ? seriesOf(e0).filter((x) => editable(x) && (fScope === "all" || x.date >= e0.date)) : [e0];
  const fields = { ...body }; delete fields.date;
  if (!rule) {
    // parar de repetir: este fica avulso, os outros saem
    const r1 = await S.sb.from("events").update({ ...body, series_id: null, repeat_rule: null }).eq("id", e0.id).select("id");
    if (r1.error) return r1;
    const others = old.filter((x) => x.id !== e0.id).map((x) => x.id);
    const r2 = others.length ? await S.sb.from("events").delete().in("id", others) : r1;
    return r2.error ? r2 : { finRows: [{ id: e0.id, date: body.date }] };
  }
  const dates = occurrences(regenStart());
  if (!dates.length) return { error: { message: "Nenhuma data para criar. Ajuste a repetição." } };
  const series_id = e0.series && fScope === "all" ? e0.series : newId();
  const ins = await S.sb.from("events").insert(dates.map((d) => ({ ...fields, date: d, couple_id: S.couple, series_id, repeat_rule: rule }))).select("id, date");
  if (ins.error) return ins;
  // o "Já recebi" de cada dia antigo passa para o dia novo de mesma data (as linhas antigas somem junto com os eventos)
  const paidByDate = {};
  for (const x of old) if (S.fin[x.id]) paidByDate[x.date] = S.fin[x.id].paid;
  const paidById = {};
  for (const r of ins.data || []) if (r.date in paidByDate) paidById[r.id] = paidByDate[r.date];
  const ids = old.map((x) => x.id);
  const del = ids.length ? await S.sb.from("events").delete().in("id", ids) : ins;
  return del.error ? del : { finRows: (ins.data || []).map((r) => ({ id: r.id, date: r.date })), paidById, editedDate: body.date, newRows: ins.data || [] };
}

let delArmed = false, delTimer = null;
function resetDel() { delArmed = false; clearTimeout(delTimer); $("f-del").textContent = "Excluir"; }
$("f-del").onclick = async () => {
  const e = S.editing, n = scopeEvents(e).length;
  if (!delArmed) { delArmed = true; $("f-del").textContent = n > 1 ? `Toque de novo para excluir ${n}` : "Toque de novo para excluir"; delTimer = setTimeout(resetDel, 3000); return; }
  resetDel();
  let q = S.sb.from("events").delete();
  if (!e.series || fScope === "one") q = q.eq("id", e.id);
  else { q = q.eq("series_id", e.series); if (fScope === "next") q = q.gte("date", e.date); }
  const { error } = await q;
  if (error) return msg("f-err", dbError(error), true);
  closeSheets(); loadAll();
};

/* ================= ajustes ================= */
function openSettings() {
  $("s-nick").value = meMember()?.nickname || "";
  $("s-invite").hidden = !S.invite;
  $("s-code").textContent = S.invite || "";
  $("s-email").textContent = (S.email ? "Conectado como " + S.email + " · " : "") + "Don " + APP_VERSION;
  const me = meMember() || {};
  const rm = me.remind_minutes === undefined ? 60 : me.remind_minutes;
  $("n-remind").value = rm == null ? "" : String(rm);
  if (rm != null && $("n-remind").value === "") $("n-remind").value = "60";
  $("n-morning").checked = me.morning_summary !== false;
  $("n-juntos").checked = me.notify_juntos !== false;
  const p = partner();
  $("n-juntos-l").textContent = "Avisar quando " + (p ? nameOf(p.user_id) : "a outra pessoa") + " marcar algo juntos";
  msg("s-msg", "");
  refreshPushStatus();
  $("settings").hidden = false;
}

/* ---------- notificações ---------- */
function b64uToBytes(s) {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(s + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
async function currentSub() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}
async function refreshPushStatus() {
  const st = $("n-status"), en = $("n-enable"), te = $("n-test");
  te.hidden = true; en.hidden = false; en.disabled = false;
  if (!cfg.VAPID_PUBLIC_KEY) { st.textContent = "As notificações ainda não foram configuradas no servidor (veja o LEIA-ME)."; en.hidden = true; return; }
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    st.textContent = isStandalone() ? "Este aparelho não aceita notificações. No iPhone, é preciso iOS 16.4 ou mais novo."
      : "Para receber notificações, abra o Don pelo ícone na tela de início (Compartilhar → Adicionar à Tela de Início).";
    en.hidden = true; return;
  }
  if (Notification.permission === "denied") { st.textContent = "Notificações bloqueadas. Libere em Ajustes do iPhone → Notificações → Don."; en.hidden = true; return; }
  const sub = await currentSub().catch(() => null);
  if (sub && Notification.permission === "granted") { st.textContent = "Ativadas neste aparelho ✓"; en.hidden = true; te.hidden = false; }
  else st.textContent = "Desativadas neste aparelho.";
}
$("n-enable").onclick = async () => {
  $("n-enable").disabled = true;
  try {
    const perm = await Notification.requestPermission();
    if (perm !== "granted") { await refreshPushStatus(); return; }
    const reg = await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) ||
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBytes(cfg.VAPID_PUBLIC_KEY) }));
    const j = sub.toJSON();
    const { error } = await S.sb.rpc("save_push_subscription", { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
    if (error) throw error;
    msg("s-msg", "Notificações ativadas.");
  } catch (e) {
    msg("s-msg", "Não foi possível ativar as notificações agora. Tente de novo.", true);
  }
  await refreshPushStatus();
};
$("n-test").onclick = async () => {
  $("n-test").disabled = true;
  const { data, error } = await S.sb.functions.invoke("notify", { body: { test: true } });
  $("n-test").disabled = false;
  if (error) return msg("s-msg", "O servidor de notificações não respondeu. Confira a configuração no LEIA-ME.", true);
  msg("s-msg", data?.sent ? "Teste enviado: deve chegar em instantes." : "Aguarde um minuto e tente de novo.");
};
async function removeThisDevice() {
  try {
    const sub = await currentSub();
    if (sub) { await S.sb.from("push_subscriptions").delete().eq("endpoint", sub.endpoint); await sub.unsubscribe(); }
  } catch {}
}
$("who").onclick = openSettings;
$("s-copy").onclick = async () => {
  try { await navigator.clipboard.writeText(S.invite); msg("s-msg", "Código copiado."); }
  catch { const r = document.createRange(); r.selectNodeContents($("s-code")); const s = getSelection(); s.removeAllRanges(); s.addRange(r); msg("s-msg", "Selecionado: copie pelo menu do iPhone."); }
};
$("set-form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const rv = $("n-remind").value;
  const { error } = await S.sb.from("members").update({
    nickname: $("s-nick").value.trim().slice(0, 24),
    remind_minutes: rv ? Number(rv) : null,
    morning_summary: $("n-morning").checked,
    notify_juntos: $("n-juntos").checked,
  }).eq("user_id", S.me);
  if (error) return msg("s-msg", dbError(error), true);
  closeSheets(); loadAll();
});
let swapArmed = false;
$("s-swap").onclick = async () => {
  if (!swapArmed) { swapArmed = true; $("s-swap").textContent = "Toque de novo para trocar"; setTimeout(() => { swapArmed = false; $("s-swap").textContent = "Trocar azul ↔ rosa entre nós"; }, 3000); return; }
  swapArmed = false; $("s-swap").textContent = "Trocar azul ↔ rosa entre nós";
  const { error } = await S.sb.rpc("swap_colors");
  if (error) return msg("s-msg", "Não foi possível trocar agora. Tente de novo.", true);
  msg("s-msg", "Cores trocadas."); loadAll();
};
$("s-logout").onclick = async () => { closeSheets(); await removeThisDevice(); await S.sb.auth.signOut(); };

/* ================= navegação ================= */
$("v-mine").onclick = () => { S.view = "mine"; render(); };
$("v-partner").onclick = () => { S.view = "partner"; render(); };
$("v-money").onclick = () => { S.view = "money"; render(); };
$("prev").onclick = () => step(-1);
$("next").onclick = () => step(1);
$("today").onclick = () => { setSel(ymd(new Date())); render(); };
$("p-day").onclick = () => setPeriod("day");
$("p-week").onclick = () => setPeriod("week");
$("p-month").onclick = () => setPeriod("month");
// deslizar o dedo para o lado troca de dia/semana/mês
let touch0 = null;
$("main").addEventListener("touchstart", (e) => { if (e.target.closest(".swipe")) { touch0 = null; return; } const t = e.touches[0]; touch0 = { x: t.clientX, y: t.clientY }; }, { passive: true });
$("main").addEventListener("touchend", (e) => {
  if (!touch0) return;
  const t = e.changedTouches[0], dx = t.clientX - touch0.x, dy = t.clientY - touch0.y;
  touch0 = null;
  if (Math.abs(dx) > 70 && Math.abs(dy) < 50) step(dx < 0 ? 1 : -1);
}, { passive: true });
})();
