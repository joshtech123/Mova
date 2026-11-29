-- MOVA AI companion chat, private history, and shared daily message rewards.
-- ₦100 (10,000 kobo) per qualifying member message, maximum 100/day combined.
-- Requires existing public.profiles and public.wallet_ledger tables.

create extension if not exists pgcrypto;

create table if not exists public.mova_ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  chat_type text not null check (chat_type in ('robot','talking_stage')),
  personality text not null default 'general',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists mova_ai_conversations_member_type_idx
  on public.mova_ai_conversations(user_id, chat_type, updated_at desc);

create table if not exists public.mova_ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.mova_ai_conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null check (char_length(content) between 1 and 1200),
  created_at timestamptz not null default now()
);
create index if not exists mova_ai_messages_conversation_idx
  on public.mova_ai_messages(conversation_id, created_at);

create table if not exists public.mova_ai_daily_usage (
  user_id uuid not null references public.profiles(id) on delete cascade,
  usage_date date not null default (now() at time zone 'Africa/Lagos')::date,
  message_count integer not null default 0 check (message_count between 0 and 100),
  total_reward_kobo bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, usage_date)
);

alter table public.mova_ai_conversations enable row level security;
alter table public.mova_ai_messages enable row level security;
alter table public.mova_ai_daily_usage enable row level security;

create or replace function public.mova_reward_ai_chat_message(
  p_user_id uuid,
  p_message_id uuid,
  p_chat_type text,
  p_amount_kobo bigint default 10000
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_today date := (now() at time zone 'Africa/Lagos')::date;
  v_count integer;
  v_profile_status text;
  v_conversation_user uuid;
  v_message_role text;
begin
  if p_chat_type not in ('robot','talking_stage') then raise exception 'Invalid MOVA AI chat type'; end if;
  if p_amount_kobo <> 10000 then raise exception 'MOVA AI reward amount is fixed at ₦100'; end if;
  select membership_status into v_profile_status from public.profiles where id = p_user_id;
  if v_profile_status is distinct from 'premium' then raise exception 'MOVA Premium is required'; end if;
  select c.user_id, m.role into v_conversation_user, v_message_role
    from public.mova_ai_messages m
    join public.mova_ai_conversations c on c.id = m.conversation_id
    where m.id = p_message_id;
  if v_conversation_user is distinct from p_user_id or v_message_role <> 'user' then
    raise exception 'Invalid qualifying chat message';
  end if;
  if exists (select 1 from public.wallet_ledger where idempotency_key = 'mova-ai-chat:' || p_message_id::text) then
    select message_count into v_count from public.mova_ai_daily_usage where user_id = p_user_id and usage_date = v_today;
    return jsonb_build_object('rewarded', false, 'remaining', greatest(0,100-coalesce(v_count,0)), 'duplicate', true);
  end if;
  insert into public.mova_ai_daily_usage(user_id, usage_date, message_count, total_reward_kobo)
    values(p_user_id, v_today, 0, 0) on conflict (user_id, usage_date) do nothing;
  update public.mova_ai_daily_usage
    set message_count = message_count + 1,
        total_reward_kobo = total_reward_kobo + p_amount_kobo,
        updated_at = now()
    where user_id = p_user_id and usage_date = v_today and message_count < 100
    returning message_count into v_count;
  if not found then
    select message_count into v_count from public.mova_ai_daily_usage where user_id = p_user_id and usage_date = v_today;
    return jsonb_build_object('rewarded', false, 'remaining', 0, 'limitReached', true);
  end if;
  insert into public.wallet_ledger(user_id, activity_type, amount_kobo, status, idempotency_key, metadata)
    values(p_user_id, case when p_chat_type = 'robot' then 'ai_chat_robot' else 'ai_talking_stage' end,
      p_amount_kobo, 'approved', 'mova-ai-chat:' || p_message_id::text,
      jsonb_build_object('description', case when p_chat_type = 'robot' then 'Chat with Robot message reward' else 'Talking Stage message reward' end,
        'wallet_source','task','chat_type',p_chat_type,'message_id',p_message_id,'usage_date',v_today));
  return jsonb_build_object('rewarded', true, 'remaining', greatest(0,100-v_count), 'todayEarned', (v_count * p_amount_kobo)::numeric / 100);
end;
$$;

revoke all on function public.mova_reward_ai_chat_message(uuid,uuid,text,bigint) from public, anon, authenticated;
grant execute on function public.mova_reward_ai_chat_message(uuid,uuid,text,bigint) to service_role;
grant select, insert, update, delete on public.mova_ai_conversations, public.mova_ai_messages, public.mova_ai_daily_usage to service_role;
