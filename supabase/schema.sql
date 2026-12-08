-- Nosso Calendário — esquema do banco (Supabase / Postgres)
-- Cole tudo no SQL Editor do Supabase e clique em "Run". Pode rodar de novo sem problema.
--
-- Modelo de segurança:
--   * Cada pessoa pertence a no máximo UM casal (tabela members).
--   * Um casal tem no máximo DUAS pessoas. Quando a segunda entra, o código de convite é apagado.
--   * Todas as tabelas têm Row Level Security: ninguém lê nem escreve nada de outro casal.
--   * Cada um só cria/edita/apaga os PRÓPRIOS compromissos; eventos "juntos" os dois editam.
--   * Entrar/criar casal só acontece pelas funções abaixo (o app não insere direto nas tabelas).

-- ---------- tabelas ----------
create table if not exists public.couples (
  id          uuid primary key default gen_random_uuid(),
  invite_code text unique,
  created_at  timestamptz not null default now()
);

create table if not exists public.members (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  couple_id  uuid not null references public.couples(id) on delete cascade,
  nickname   text not null default '' check (char_length(nickname) <= 24),
  color      text not null check (color in ('a','b')),
  joined_at  timestamptz not null default now()
);

create table if not exists public.events (
  id          uuid primary key default gen_random_uuid(),
  couple_id   uuid not null references public.couples(id) on delete cascade,
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  together    boolean not null default false,
  title       text not null check (char_length(title) between 1 and 80),
  date        date not null,
  turnos      text[] not null default '{}' check (turnos <@ array['m','t','n']::text[]),
  start_time  time,
  end_time    time,
  notes       text not null default '' check (char_length(notes) <= 300),
  color       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists events_couple_date on public.events (couple_id, date);

-- Atualizações para quem já rodou uma versão anterior deste arquivo
alter table public.events add column if not exists color text;
-- paleta de cores dos compromissos: 10 fortes + 6 pastel ("mel", o dourado, só para eventos juntos)
alter table public.events drop constraint if exists events_color_check;
-- as cores da paleta antiga (até a v25) viram a nova mais parecida
update public.events set color = case color
    when 'coral' then 'vermelho' when 'lima' then 'verde' when 'turquesa' then 'ceu' when 'celeste' then 'ceu'
    when 'indigo' then 'anil' when 'roxo' then 'violeta' when 'lilas' then 'lavanda' when 'magenta' then 'violeta'
    when 'marrom' then 'pessego' when 'grafite' then 'cinza' end
  where color in ('coral','lima','turquesa','celeste','indigo','roxo','lilas','magenta','marrom','grafite');
alter table public.events add constraint events_color_check check (color in ('vermelho','laranja','amarelo','verde','azul','anil','violeta','cinza','preto','branco','rosa','pessego','baunilha','menta','ceu','lavanda','mel'));
alter table public.events add column if not exists updated_by uuid references auth.users(id) on delete set null;

-- compromissos que se repetem compartilham o mesmo series_id (para editar/apagar a série)
alter table public.events add column if not exists series_id uuid;
create index if not exists events_series on public.events (series_id) where series_id is not null;

-- regra de repetição da série (para poder alterá-la depois), ex.: {"mode":"weekly","wdays":[1,3],"end":"date","until":"2027-03-01"}
-- ou dias escolhidos um a um: {"mode":"custom","unit":"dates","dates":["2026-12-15","2026-12-16","2026-12-17"]}
alter table public.events add column if not exists repeat_rule jsonb;
-- ✓ dos lembretes: quando foi marcado como feito (vazio = não feito)
alter table public.events add column if not exists done_at timestamptz;
-- cabe até ~200 dias escolhidos um a um
alter table public.events drop constraint if exists events_repeat_rule_size;
alter table public.events add constraint events_repeat_rule_size check (repeat_rule is null or pg_column_size(repeat_rule) < 4000);
-- o dourado ("mel") é exclusivo dos eventos juntos
do $$ begin
  alter table public.events add constraint events_mel_only_juntos
    check ((together and (color is null or color = 'mel')) or (not together and color is distinct from 'mel'));
exception when duplicate_object then null; end $$;
-- a cor de cada pessoa (a = azul, b = rosa) pode ser trocada entre os dois
alter table public.members drop constraint if exists members_couple_id_color_key;
alter table public.members add constraint members_couple_id_color_key unique (couple_id, color) deferrable initially deferred;

-- ---------- função auxiliar: o casal de quem está logado ----------
create or replace function public.my_couple()
returns uuid language sql stable security definer set search_path = '' as $$
  select couple_id from public.members where user_id = auth.uid()
$$;

-- ---------- Row Level Security ----------
alter table public.couples enable row level security;
alter table public.members enable row level security;
alter table public.events  enable row level security;

-- Sem acesso nenhum para quem não está logado.
revoke all on public.couples, public.members, public.events from anon;
revoke all on public.couples, public.members, public.events from authenticated;

-- couples: só ler o próprio casal (para ver o código de convite).
grant select on public.couples to authenticated;
drop policy if exists couples_read on public.couples;
create policy couples_read on public.couples for select to authenticated
  using (id = public.my_couple());

-- members: ler o próprio casal; alterar só o próprio apelido.
grant select on public.members to authenticated;
grant update (nickname) on public.members to authenticated;
drop policy if exists members_read on public.members;
create policy members_read on public.members for select to authenticated
  using (couple_id = public.my_couple());
drop policy if exists members_update_self on public.members;
create policy members_update_self on public.members for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- events
grant select, insert, delete on public.events to authenticated;
grant update (together, title, date, turnos, start_time, end_time, notes, color, series_id, repeat_rule, done_at) on public.events to authenticated;

drop policy if exists events_read on public.events;
create policy events_read on public.events for select to authenticated
  using (couple_id = public.my_couple());

drop policy if exists events_insert on public.events;
create policy events_insert on public.events for insert to authenticated
  with check (couple_id = public.my_couple() and owner_id = auth.uid());

drop policy if exists events_update on public.events;
create policy events_update on public.events for update to authenticated
  using      (couple_id = public.my_couple() and (owner_id = auth.uid() or together))
  with check (couple_id = public.my_couple() and (owner_id = auth.uid() or together));

drop policy if exists events_delete on public.events;
create policy events_delete on public.events for delete to authenticated
  using (couple_id = public.my_couple() and (owner_id = auth.uid() or together));

-- updated_at e "quem mexeu por último" são preenchidos pelo banco, nunca pelo app
create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  -- a hora do ✓ é a do servidor, não a do celular
  if new.done_at is not null then
    if tg_op = 'INSERT' then new.done_at := now();
    elsif old.done_at is null then new.done_at := now();
    end if;
  end if;
  return new;
end $$;
drop trigger if exists events_touch on public.events;
create trigger events_touch before insert or update on public.events
  for each row execute function public.touch_updated_at();

-- ---------- funções de casal ----------
drop function if exists public.create_couple(text);
create or replace function public.create_couple(p_nickname text default '', p_color text default 'a')
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_couple uuid;
  v_code text;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if exists (select 1 from public.members where user_id = v_uid) then
    raise exception 'already_in_couple';
  end if;
  if p_color not in ('a','b') then raise exception 'invalid_color'; end if;
  -- 10 caracteres sem ambiguidade (sem 0/O/1/I/L), sorteados de um UUID aleatório
  v_code := (select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789',
                 1 + (get_byte(b, i) % 31), 1), '')
             from (select uuid_send(gen_random_uuid()) as b) r, generate_series(0, 9) i);
  insert into public.couples (invite_code) values (v_code) returning id into v_couple;
  insert into public.members (user_id, couple_id, nickname, color)
    values (v_uid, v_couple, left(coalesce(trim(p_nickname), ''), 24), p_color);
  return v_code;
end $$;

create or replace function public.join_couple(p_code text, p_nickname text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_couple uuid;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if exists (select 1 from public.members where user_id = v_uid) then
    raise exception 'already_in_couple';
  end if;
  select id into v_couple from public.couples
    where invite_code = upper(trim(p_code)) for update;
  if v_couple is null then raise exception 'invalid_code'; end if;
  if (select count(*) from public.members where couple_id = v_couple) >= 2 then
    raise exception 'couple_full';
  end if;
  insert into public.members (user_id, couple_id, nickname, color)
    values (v_uid, v_couple, left(coalesce(trim(p_nickname), ''), 24),
            coalesce((select case when color = 'a' then 'b' else 'a' end
                      from public.members where couple_id = v_couple limit 1), 'b'));
  update public.couples set invite_code = null where id = v_couple;  -- casal completo: código deixa de valer
end $$;

-- trocar as cores (azul/rosa) entre os dois
create or replace function public.swap_colors()
returns void language plpgsql security definer set search_path = '' as $$
declare v_couple uuid := public.my_couple();
begin
  if v_couple is null then raise exception 'not_in_couple'; end if;
  update public.members set color = case color when 'a' then 'b' else 'a' end where couple_id = v_couple;
end $$;

revoke all on function public.create_couple(text, text), public.join_couple(text, text), public.swap_colors(), public.my_couple() from public, anon;
grant execute on function public.create_couple(text, text), public.join_couple(text, text), public.swap_colors(), public.my_couple() to authenticated;

-- ---------- tempo real ----------
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.events;  exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.members; exception when duplicate_object then null; end;
  end if;
end $$;

-- =====================================================================
-- Notificações
-- =====================================================================

-- Preferências de cada pessoa
alter table public.members add column if not exists remind_minutes int default 60
  check (remind_minutes is null or remind_minutes between 5 and 1440);
alter table public.members add column if not exists morning_summary boolean not null default true;
alter table public.members add column if not exists notify_juntos boolean not null default true;
grant update (nickname, remind_minutes, morning_summary, notify_juntos) on public.members to authenticated;

-- Aparelhos que recebem notificação (cada um só vê e apaga os seus)
create table if not exists public.push_subscriptions (
  endpoint   text primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  p256dh     text not null check (char_length(p256dh) < 200),
  auth       text not null check (char_length(auth) < 100),
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant select, delete on public.push_subscriptions to authenticated;
drop policy if exists push_own_read on public.push_subscriptions;
create policy push_own_read on public.push_subscriptions for select to authenticated using (user_id = auth.uid());
drop policy if exists push_own_delete on public.push_subscriptions;
create policy push_own_delete on public.push_subscriptions for delete to authenticated using (user_id = auth.uid());

-- Registro do que já foi enviado (evita notificação repetida). Só o servidor usa.
create table if not exists public.sent_notifications (
  user_id uuid not null references auth.users(id) on delete cascade,
  key     text not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.sent_notifications enable row level security;
revoke all on public.sent_notifications from anon, authenticated;

-- Salvar o aparelho atual. Só aceita os serviços de push oficiais (Apple, Google, Mozilla, Microsoft).
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if char_length(p_endpoint) > 1000 or p_endpoint !~ '^https://([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)/' then
    raise exception 'invalid_endpoint';
  end if;
  -- só substitui um registro do mesmo endereço se for da própria pessoa ou do mesmo aparelho
  -- (as mesmas chaves): quem só conhece o endereço não consegue "roubar" as notificações de outra pessoa
  delete from public.push_subscriptions
   where endpoint = p_endpoint and (user_id = v_uid or (p256dh = p_p256dh and auth = p_auth));
  if exists (select 1 from public.push_subscriptions where endpoint = p_endpoint) then
    raise exception 'endpoint_in_use';
  end if;
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth) values (p_endpoint, v_uid, p_p256dh, p_auth);
  -- no máximo 5 aparelhos por pessoa
  delete from public.push_subscriptions
   where user_id = v_uid
     and endpoint not in (select endpoint from public.push_subscriptions where user_id = v_uid order by created_at desc limit 5);
end $$;
revoke all on function public.save_push_subscription(text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;

-- =====================================================================
-- Valores dos plantões (só o dono vê e altera os próprios valores)
-- =====================================================================
create table if not exists public.event_finance (
  event_id   uuid primary key references public.events(id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  amount     numeric(10,2) not null default 0 check (amount >= 0 and amount < 10000000),
  place      text not null default '' check (char_length(place) <= 60),
  paid       boolean not null default false,
  updated_at timestamptz not null default now()
);
-- data do pagamento (vazia = sem previsão) e, quando é "dia X do mês seguinte", o dia escolhido
alter table public.event_finance add column if not exists pay_date date;
alter table public.event_finance add column if not exists pay_day smallint;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'event_finance_pay_day_check') then
    alter table public.event_finance add constraint event_finance_pay_day_check check (pay_day between 1 and 31);
  end if;
end $$;
alter table public.event_finance enable row level security;
revoke all on public.event_finance from anon, authenticated;
grant select, insert, update, delete on public.event_finance to authenticated;
drop policy if exists finance_own on public.event_finance;
create policy finance_own on public.event_finance for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.events e where e.id = event_id and e.owner_id = auth.uid() and not e.together)
  );

-- =====================================================================
-- Acesso do "robô" de notificações (Edge Function)
-- Ele entra no banco com a chave secreta, como "service_role". Em projetos novos do
-- Supabase, tabelas novas não dão acesso automático a esse papel; aqui liberamos só as do Don.
-- =====================================================================
grant usage on schema public to service_role;
grant select, insert, update, delete on
  public.couples, public.members, public.events,
  public.push_subscriptions, public.sent_notifications, public.event_finance
to service_role;

-- tempo real dos valores (marcar "recebido" num aparelho aparece no outro)
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.event_finance; exception when duplicate_object then null; end;
  end if;
end $$;
