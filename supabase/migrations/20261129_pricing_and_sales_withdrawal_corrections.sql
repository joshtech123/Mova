-- MOVA pricing and withdrawal correction
-- Run this migration in Supabase SQL Editor after uploading this release.
-- New Premium submissions are ₦10,000 and the minimum withdrawal is ₦12,000.
-- Existing historical payment records are preserved as-is.

begin;

-- Allow the new ₦10,000 Premium payment amount without rewriting historical records.
alter table public.premium_payments
  alter column amount_kobo set default 1000000;

do $$
declare
  v_constraint record;
begin
  for v_constraint in
    select conname
    from pg_constraint
    where conrelid = 'public.premium_payments'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%amount_kobo%'
      and pg_get_constraintdef(oid) ilike '%1200000%'
  loop
    execute format('alter table public.premium_payments drop constraint %I', v_constraint.conname);
  end loop;
end;
$$;

-- Positive amount validation supports the new fee and preserves prior confirmed payments.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.premium_payments'::regclass
      and conname = 'premium_payments_amount_kobo_positive_check'
  ) then
    alter table public.premium_payments
      add constraint premium_payments_amount_kobo_positive_check check (amount_kobo > 0);
  end if;
end;
$$;

-- Enforce the ₦12,000 minimum in the database, not only in the browser.
create or replace function public.mova_request_withdrawal(
  p_user_id uuid, p_amount_kobo bigint, p_wallet_source text,
  p_bank_name text, p_account_number text, p_account_name text
) returns public.withdrawal_requests
language plpgsql security definer set search_path = public as $$
declare
  v_profile public.profiles%rowtype;
  v_balance bigint;
  v_request public.withdrawal_requests%rowtype;
  v_activity text;
begin
  select * into v_profile from public.profiles where id = p_user_id for update;
  if not found then raise exception 'Member profile not found'; end if;
  if v_profile.membership_status <> 'premium' then raise exception 'Upgrade to MOVA Premium before withdrawing'; end if;
  if p_amount_kobo is null or p_amount_kobo < 1200000 then raise exception 'Minimum withdrawal amount is ₦12,000'; end if;
  if p_wallet_source not in ('task','referral','welcome_pack') then raise exception 'Invalid wallet source'; end if;
  if p_bank_name is null or length(trim(p_bank_name)) = 0 or p_account_number !~ '^[0-9]{10}$' or p_account_name is null or length(trim(p_account_name)) = 0 then
    raise exception 'Enter valid bank and account details';
  end if;

  select coalesce(sum(amount_kobo),0) into v_balance
  from public.wallet_ledger
  where user_id = p_user_id and status = 'approved'
    and case p_wallet_source
      when 'welcome_pack' then activity_type = 'welcome_bonus' or metadata->>'wallet_source' = 'welcome_pack'
      when 'referral' then activity_type in ('referral_direct','referral_indirect_1','referral_indirect_2') or metadata->>'wallet_source' = 'referral'
      else activity_type not in ('referral_direct','referral_indirect_1','referral_indirect_2','welcome_bonus') and coalesce(metadata->>'wallet_source','task') = 'task'
    end;
  if p_amount_kobo > v_balance then raise exception 'Insufficient balance in selected wallet'; end if;

  insert into public.withdrawal_requests(user_id,amount_kobo,wallet_source,bank_name,account_number,account_name,status)
  values(p_user_id,p_amount_kobo,p_wallet_source,trim(p_bank_name),p_account_number,trim(p_account_name),'processing')
  returning * into v_request;

  v_activity := 'withdrawal_' || p_wallet_source;
  insert into public.wallet_ledger(user_id,activity_type,amount_kobo,status,idempotency_key,metadata)
  values(p_user_id,v_activity,-p_amount_kobo,'approved','withdrawal:' || v_request.id::text,
         jsonb_build_object('description','Withdrawal request','wallet_source',p_wallet_source,'withdrawal_id',v_request.id,'bank_name',trim(p_bank_name),'account_number',p_account_number,'account_name',trim(p_account_name)));
  return v_request;
end;
$$;

revoke all on function public.mova_request_withdrawal(uuid,bigint,text,text,text,text) from public, anon, authenticated;
grant execute on function public.mova_request_withdrawal(uuid,bigint,text,text,text,text) to service_role;

commit;
