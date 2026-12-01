-- Don — agenda a função "notify" para rodar a cada 5 minutos.
-- Rode no SQL Editor DEPOIS de publicar a função (passo a passo no LEIA-ME).
-- Troque as DUAS coisas marcadas com  <<< TROQUE  e clique em Run. Pode rodar de novo.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- 1) Guarda o CRON_SECRET no cofre do Supabase (Vault), em vez de deixar escrito no agendamento.
do $$
declare v_id uuid;
begin
  select id into v_id from vault.secrets where name = 'don_cron_secret';
  if v_id is null then
    perform vault.create_secret('COLE-AQUI-O-CRON_SECRET', 'don_cron_secret');          -- <<< TROQUE
  else
    perform vault.update_secret(v_id, 'COLE-AQUI-O-CRON_SECRET');                         -- <<< TROQUE (o mesmo valor)
  end if;
end $$;

-- 2) Agenda a chamada.
select cron.unschedule(jobid) from cron.job where jobname = 'don-notify';
select cron.schedule('don-notify', '*/5 * * * *', $job$
  select net.http_post(
    url     := 'https://bljvkittglswhdesgedx.supabase.co/functions/v1/notify',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'don_cron_secret')
    ),
    body    := '{}'::jsonb
  );
$job$);

-- Para conferir depois: select * from cron.job_run_details order by start_time desc limit 5;
-- Para desligar as notificações:  select cron.unschedule('don-notify');
