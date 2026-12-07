// Don — função "notify" (Supabase Edge Function)
//
// Roda a cada 5 minutos (agendada pelo arquivo supabase/notificacoes.sql) e envia:
//   • lembrete X minutos antes de cada compromisso com horário;
//   • os lembretes (🔔) na hora marcada;
//   • resumo do dia às 7h (seus compromissos, os eventos juntos e o que a outra pessoa tem);
//   • aviso quando a outra pessoa marca ou altera um evento juntos.
// Também atende o botão "Enviar notificação de teste" do app.
//
// Segredos (Edge Functions → Secrets): DON_SECRET_KEY (a Secret key sb_secret_... do projeto),
// CRON_SECRET, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, APP_URL. SUPABASE_URL já existe automaticamente.
// Sem bibliotecas externas: Web Push (RFC 8291/8292) feito com a WebCrypto nativa.

const TZ = "America/Sao_Paulo";
const PUSH_HOSTS = /^https:\/\/([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//;
const TLABEL = { m: "manhã", t: "tarde", n: "noite" };
const enc = new TextEncoder();

/* ---------------- utilidades ---------------- */
export function b64uToBytes(s) {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(s + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
export function bytesToB64u(b) {
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function concat(...arrs) {
  const out = new Uint8Array(arrs.reduce((n, a) => n + a.length, 0));
  let i = 0;
  for (const a of arrs) { out.set(a, i); i += a.length; }
  return out;
}
async function hmac(key, data) {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data));
}
async function hkdf(salt, ikm, info, len) {
  const prk = await hmac(salt, ikm);
  return (await hmac(prk, concat(info, new Uint8Array([1])))).slice(0, len);
}
function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/* ---------------- Web Push ---------------- */
// Criptografa a mensagem para o aparelho (aes128gcm, RFC 8291).
export async function encryptPayload(payload, p256dhB64u, authB64u) {
  const uaPub = b64uToBytes(p256dhB64u);
  const authSecret = b64uToBytes(authB64u);
  const as = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", as.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, as.privateKey, 256));
  const ikm = await hkdf(authSecret, shared, concat(enc.encode("WebPush: info\0"), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, concat(payload, new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]); // 4096
  return concat(salt, rs, new Uint8Array([asPub.length]), asPub, ct);
}

// Assinatura VAPID (RFC 8292): prova para a Apple/Google que a mensagem veio do seu servidor.
export async function vapidHeader(endpoint, publicB64u, privateB64u, subject) {
  const pub = b64uToBytes(publicB64u);
  const jwk = { kty: "EC", crv: "P-256", d: privateB64u, x: bytesToB64u(pub.slice(1, 33)), y: bytesToB64u(pub.slice(33, 65)), ext: true };
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const head = bytesToB64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = bytesToB64u(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(head + "." + body)));
  return `vapid t=${head}.${body}.${bytesToB64u(sig)}, k=${publicB64u}`;
}

export async function sendPush(sub, message, env) {
  if (!PUSH_HOSTS.test(sub.endpoint)) return { status: 0, gone: true };
  const body = await encryptPayload(enc.encode(JSON.stringify(message)), sub.p256dh, sub.auth);
  const res = await fetch(sub.endpoint, {
    method: "POST",
    headers: {
      Authorization: await vapidHeader(sub.endpoint, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY, env.APP_URL || "mailto:don@example.com"),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: "3600",
      Urgency: "normal",
    },
    body,
  });
  return { status: res.status, gone: res.status === 404 || res.status === 410 };
}

/* ---------------- datas no fuso de São Paulo ---------------- */
export function localNow(date = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}
function addDaysStr(ymd, n) {
  const [y, m, d] = ymd.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}
const hm = (t) => (t || "").slice(0, 5);
const toMin = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
function dayLabel(ymd, today) {
  if (ymd === today) return "hoje";
  if (ymd === addDaysStr(today, 1)) return "amanhã";
  const [y, m, d] = ymd.split("-").map(Number);
  const wd = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"][new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${wd} ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
}
function when(e) {
  if (e.start_time) return hm(e.start_time) + (e.end_time ? "–" + hm(e.end_time) : "");
  const t = e.turnos || [];
  if (t.length === 3) return "dia todo";
  return t.map((k) => TLABEL[k]).join(" + ");
}
// lembrete: sem turno e sem hora de fim (com hora, ocupa 30 min)
export const isReminder = (e) => !(e.turnos || []).length && !e.end_time;
// lembrete marcado como feito (✓): não avisa mais
export const isDone = (e) => !!e.done_at && isReminder(e);
// conflito: mesmo dia e (horários que se cruzam, ou turnos em comum)
function turnosOf(e) {
  if (e.turnos && e.turnos.length) return e.turnos;
  if (!e.start_time) return [];
  const ts = (x) => (x < 720 ? "m" : x < 1080 ? "t" : "n");
  const ord = ["m", "t", "n"], s = toMin(e.start_time), a = ord.indexOf(ts(s));
  const z = e.end_time && toMin(e.end_time) > s ? ord.indexOf(ts(toMin(e.end_time) - 1)) : a;
  return ord.slice(a, Math.max(a, z) + 1);
}
function rangeOf(e) {
  if (!e.start_time) return null;
  const s = toMin(e.start_time);
  let en = e.end_time ? toMin(e.end_time) : s + ((e.turnos || []).length ? 60 : 30);
  if (en <= s) en += 1440;
  return [s, en];
}
export function overlaps(a, b) {
  if (a.date !== b.date || isReminder(a) || isReminder(b)) return false;
  const ra = rangeOf(a), rb = rangeOf(b);
  if (ra && rb) return ra[0] < rb[1] && rb[0] < ra[1];
  const tb = turnosOf(b);
  return turnosOf(a).some((t) => tb.includes(t));
}

function inMinutes(n) {
  if (n < 60) return `em ${n} min`;
  const h = Math.floor(n / 60), m = n % 60;
  return m ? `em ${h} h ${m} min` : `em ${h} h`;
}

/* ---------------- banco (REST com a chave de serviço) ---------------- */
// chave de servidor: a Secret key nova (sb_secret_...) ou, se não houver, a antiga service_role
const serverKey = (env) => env.DON_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
function db(env) {
  const base = env.SUPABASE_URL + "/rest/v1/";
  const key = serverKey(env);
  const headers = { apikey: key, "Content-Type": "application/json" };
  if (!String(key).startsWith("sb_")) headers.Authorization = "Bearer " + key;
  return {
    async get(path) {
      const r = await fetch(base + path, { headers });
      if (!r.ok) {
        const t = (await r.text()).slice(0, 200);
        if (t.includes("42501")) throw new Error(`o robô não tem permissão nas tabelas do Don. Rode de novo o supabase/schema.sql no SQL Editor. Detalhe: ${t}`);
        if (r.status === 401 || r.status === 403) throw new Error(`o banco recusou a chave (${r.status}). Confira o segredo DON_SECRET_KEY: deve ser a Secret key (sb_secret_...) de Project Settings → API Keys. Detalhe: ${t}`);
        throw new Error(`leitura de ${path.split("?")[0]} falhou: ${r.status} ${t}`);
      }
      return r.json();
    },
    // grava "já enviei"; devolve true só para quem gravou primeiro (sem repetição)
    async claim(user_id, key) {
      const r = await fetch(base + "sent_notifications", {
        method: "POST",
        headers: { ...headers, Prefer: "resolution=ignore-duplicates,return=representation" },
        body: JSON.stringify({ user_id, key }),
      });
      if (!r.ok) throw new Error(`claim: ${r.status} ${await r.text()}`);
      return (await r.json()).length > 0;
    },
    async del(path) { await fetch(base + path, { method: "DELETE", headers }); },
  };
}

/* ---------------- o que avisar ---------------- */
export function planNotifications({ members, events, now }) {
  const today = now.date, nowMin = now.minutes;
  const tomorrow = addDaysStr(today, 1);
  const byId = Object.fromEntries(members.map((m) => [m.user_id, m]));
  const out = []; // {user_id, key, message}
  const sortEv = (a, b) => (hm(a.start_time) || "99").localeCompare(hm(b.start_time) || "99");

  for (const m of members) {
    const coupleEvents = events.filter((e) => e.couple_id === m.couple_id);
    const mine = coupleEvents.filter((e) => (e.together || e.owner_id === m.user_id) && !isDone(e));
    const partner = members.find((x) => x.couple_id === m.couple_id && x.user_id !== m.user_id);
    const pname = partner?.nickname || "Seu amor";

    // 1a) lembretes (🔔): na hora marcada (o robô roda a cada 5 min; vale até 15 min depois)
    for (const e of mine) {
      if (!isReminder(e) || !e.start_time || e.date !== today) continue;
      const late = nowMin - toMin(e.start_time);
      if (late >= 0 && late < 15) {
        out.push({
          user_id: m.user_id,
          key: `lembrete:${e.id}:${e.date}:${hm(e.start_time)}`,
          message: { title: `🔔 ${e.title}`, body: [hm(e.start_time), e.together ? "juntos" : "", e.notes].filter(Boolean).join(" · "), tag: "lembrete-" + e.id },
        });
      }
    }

    // 1b) aviso antes dos compromissos com horário
    if (m.remind_minutes) {
      for (const e of mine) {
        if (isReminder(e) || !e.start_time || (e.date !== today && e.date !== tomorrow)) continue;
        const start = toMin(e.start_time) + (e.date === tomorrow ? 1440 : 0);
        const left = start - nowMin;
        if (left > 0 && left <= m.remind_minutes) {
          out.push({
            user_id: m.user_id,
            key: `lembrete:${e.id}:${e.date}:${hm(e.start_time)}`,
            message: { title: `${e.title} ${inMinutes(left)}`, body: [when(e), e.together ? "juntos" : "", e.notes].filter(Boolean).join(" · "), tag: "lembrete-" + e.id },
          });
        }
      }
    }

    // 2) resumo do dia, entre 7h e 8h
    if (m.morning_summary && nowMin >= 7 * 60 && nowMin < 8 * 60) {
      const todayMine = mine.filter((e) => e.date === today).sort(sortEv);
      const todayPartner = partner ? coupleEvents.filter((e) => !e.together && e.owner_id === partner.user_id && e.date === today && !isDone(e)).sort(sortEv) : [];
      if (todayMine.length || todayPartner.length) {
        const lines = todayMine.map((e) => `${e.together ? "💛 " : ""}${isReminder(e) ? "🔔 " : ""}${e.title}${when(e) ? ` (${when(e)})` : isReminder(e) ? "" : " (sem horário)"}`);
        if (todayPartner.length) lines.push(`${pname}: ` + todayPartner.map((e) => `${e.title} (${when(e) || "sem horário"})`).join(", "));
        out.push({ user_id: m.user_id, key: `resumo:${today}`, message: { title: "Bom dia! Hoje no Don", body: lines.join("\n"), tag: "resumo-" + today } });
      }
    }

    // 3) a outra pessoa marcou ou alterou um evento juntos (nas últimas 2 h)
    if (m.notify_juntos) {
      for (const e of coupleEvents) {
        if (!e.together || !e.updated_by || e.updated_by === m.user_id) continue;
        if (e.date < today) continue;
        const ageMin = (Date.now() - Date.parse(e.updated_at)) / 60000;
        if (ageMin > 120) continue;
        const isNew = Math.abs(Date.parse(e.updated_at) - Date.parse(e.created_at)) < 5000;
        const who = byId[e.updated_by]?.nickname || pname;
        // a outra pessoa deu ✓ num lembrete juntos
        if (isDone(e) && Math.abs(Date.parse(e.updated_at) - Date.parse(e.done_at)) < 5000) {
          out.push({ user_id: m.user_id, key: `feito:${e.id}:${e.done_at}`, message: { title: `${who} fez ✓`, body: `🔔 ${e.title} · ${dayLabel(e.date, today)}`, tag: "juntos-" + e.id } });
          continue;
        }
        if (isDone(e)) continue;
        const clash = coupleEvents.filter((x) => !x.together && x.owner_id === m.user_id && overlaps(e, x));
        const warn = clash.length ? "\n⚠️ Bate com: " + clash.map((x) => `${x.title} (${when(x)})`).join(", ") : "";
        out.push({
          user_id: m.user_id,
          key: `juntos:${e.id}:${e.updated_at}`,
          message: { title: `${who} ${isNew ? "marcou" : "alterou"} um evento juntos 💛`, body: `${e.title} · ${dayLabel(e.date, today)}${when(e) ? " · " + when(e) : ""}${warn}`, tag: "juntos-" + e.id },
        });
      }
    }
  }
  return out;
}

/* ---------------- servidor ---------------- */
function missingSecrets(env, forSending) {
  const need = ["SUPABASE_URL"];
  if (!serverKey(env)) need.push("DON_SECRET_KEY");
  if (forSending) need.push("VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY");
  const miss = need.filter((k) => k === "DON_SECRET_KEY" ? !serverKey(env) : !env[k]);
  return miss.length ? `falta o segredo ${miss.join(", ")} (Edge Functions → Secrets)` : "";
}

async function handle(req, env) {
  const auth = req.headers.get("Authorization") || "";
  const token = auth.replace(/^Bearer\s+/i, "");
  const store = db(env);
  const body = await req.json().catch(() => ({}));

  // Botão "Enviar notificação de teste" do app: vem com o login da pessoa.
  if (body && body.test) {
    const miss = missingSecrets(env, true);
    if (miss) return new Response("erro: " + miss, { status: 500 });
    const u = await fetch(env.SUPABASE_URL + "/auth/v1/user", { headers: { apikey: serverKey(env), Authorization: "Bearer " + token } });
    if (!u.ok) return new Response("unauthorized", { status: 401 });
    const user = await u.json();
    const minute = new Date().toISOString().slice(0, 16);
    if (!(await store.claim(user.id, "teste:" + minute))) return Response.json({ sent: 0, note: "aguarde um minuto" });
    const subs = await store.get(`push_subscriptions?user_id=eq.${user.id}&select=*`);
    let sent = 0;
    for (const s of subs) {
      const r = await sendPush(s, { title: "Don 🐶", body: "Notificações funcionando neste iPhone!", tag: "teste" }, env);
      if (r.gone) await store.del(`push_subscriptions?endpoint=eq.${encodeURIComponent(s.endpoint)}`); else if (r.status < 300) sent++;
    }
    return Response.json({ sent });
  }

  // Chamada agendada (a cada 5 min)
  if (!env.CRON_SECRET) return new Response("erro: falta o segredo CRON_SECRET (Edge Functions → Secrets)", { status: 500 });
  if (!safeEqual(token, env.CRON_SECRET)) return new Response("unauthorized: o CRON_SECRET do notificacoes.sql não é igual ao dos Secrets", { status: 401 });
  const miss = missingSecrets(env, true);
  if (miss) return new Response("erro: " + miss, { status: 500 });

  const subs = await store.get("push_subscriptions?select=*");
  if (!subs.length) return Response.json({ sent: 0 });
  const users = [...new Set(subs.map((s) => s.user_id))];
  const now = localNow();
  const members = await store.get(`members?select=user_id,couple_id,nickname,remind_minutes,morning_summary,notify_juntos&user_id=in.(${users.join(",")})`);
  const couples = [...new Set(members.map((m) => m.couple_id))];
  if (!couples.length) return Response.json({ sent: 0 });
  const allMembers = await store.get(`members?select=user_id,couple_id,nickname,remind_minutes,morning_summary,notify_juntos&couple_id=in.(${couples.join(",")})`);
  const evCols = "id,couple_id,owner_id,together,title,date,turnos,start_time,end_time,notes,created_at,updated_at,updated_by";
  const evFilter = `&couple_id=in.(${couples.join(",")})&date=gte.${addDaysStr(now.date, -1)}&date=lte.${addDaysStr(now.date, 60)}`;
  // banco ainda sem a coluna do ✓ (schema.sql antigo): lê sem ela
  const events = await store.get(`events?select=${evCols},done_at${evFilter}`)
    .catch((err) => String(err).includes("done_at") ? store.get(`events?select=${evCols}${evFilter}`) : Promise.reject(err));

  // quem não tem aparelho cadastrado entra só como "a outra pessoa" (nome e compromissos), sem receber nada
  const plan = planNotifications({
    members: allMembers.map((m) => users.includes(m.user_id) ? m : { ...m, remind_minutes: null, morning_summary: false, notify_juntos: false }),
    events, now,
  });

  let sent = 0;
  for (const n of plan) {
    if (!(await store.claim(n.user_id, n.key))) continue;
    for (const s of subs.filter((x) => x.user_id === n.user_id)) {
      try {
        const r = await sendPush(s, { ...n.message, url: env.APP_URL || "./" }, env);
        if (r.gone) await store.del(`push_subscriptions?endpoint=eq.${encodeURIComponent(s.endpoint)}`);
        else if (r.status < 300) sent++;
      } catch (err) { console.error("push falhou", String(err)); }
    }
  }
  // limpeza: registros com mais de 30 dias
  if (now.minutes < 5) await store.del(`sent_notifications?sent_at=lt.${new Date(Date.now() - 30 * 864e5).toISOString()}`);
  return Response.json({ sent, planned: plan.length });
}

// O app (no GitHub Pages) chama o "Enviar teste" de outro endereço: o navegador só deixa o app
// ler a resposta se o robô disser que aquele endereço pode (CORS). Liberamos só o endereço do app.
export function corsHeaders(env) {
  let origin = "*";
  try { if (env.APP_URL) origin = new URL(env.APP_URL).origin; } catch (e) { /* APP_URL inválido: usa * */ }
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}
export async function serve(req, env) {
  const cors = corsHeaders(env);
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  let res;
  try { res = await handle(req, env); }
  catch (e) {
    console.error(e);
    res = new Response("erro: " + String(e && e.message ? e.message : e).slice(0, 400), { status: 500 });
  }
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(cors)) headers.set(k, v);
  return new Response(res.body, { status: res.status, headers });
}

// deno-lint-ignore no-undef
if (typeof Deno !== "undefined") {
  // deno-lint-ignore no-undef
  Deno.serve((req) => serve(req, Deno.env.toObject()));
}
