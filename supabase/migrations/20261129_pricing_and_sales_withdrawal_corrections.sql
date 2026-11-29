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


-- Reassert the Premium activation side effect in the live database.
-- An approval must update the member profile in the same transaction as the payment status.
create or replace function public.mova_admin_review_premium(
  p_admin_id uuid, p_payment_id uuid, p_decision text, p_notes text default null
) returns public.premium_payments
language plpgsql security definer set search_path = public as $$
declare
  v_admin public.profiles%rowtype;
  v_payment public.premium_payments%rowtype;
  v_updated integer;
begin
  select * into v_admin from public.profiles where id = p_admin_id and role = 'admin';
  if not found then raise exception 'Admin access required'; end if;
  select * into v_payment from public.premium_payments where id = p_payment_id for update;
  if not found or v_payment.status <> 'pending' then raise exception 'Pending payment not found'; end if;
  if p_decision not in ('confirmed','rejected') then raise exception 'Invalid decision'; end if;

  update public.premium_payments
    set status = p_decision, admin_notes = p_notes, verified_by = p_admin_id, verified_at = now()
    where id = p_payment_id returning * into v_payment;

  if p_decision = 'confirmed' then
    update public.profiles
      set membership_status = 'premium', premium_activated_at = coalesce(premium_activated_at, now())
      where id = v_payment.user_id;
    get diagnostics v_updated = row_count;
    if v_updated <> 1 then raise exception 'Premium payment confirmed but member profile could not be activated'; end if;
  end if;

  insert into public.mova_admin_audit_log(admin_user_id, action, entity_type, entity_id, details)
    values (p_admin_id, 'premium_payment_' || p_decision, 'premium_payment', p_payment_id,
      jsonb_build_object('member_id', v_payment.user_id, 'notes', p_notes, 'membership_status', case when p_decision = 'confirmed' then 'premium' else null end));
  return v_payment;
end;
$$;

revoke all on function public.mova_admin_review_premium(uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.mova_admin_review_premium(uuid,uuid,text,text) to service_role;

-- Repair members whose payment was already marked confirmed before the activation fix.
update public.profiles as profile
set membership_status = 'premium',
    premium_activated_at = coalesce(profile.premium_activated_at, payment.confirmed_at, payment.created_at, now())
from (
  select user_id, max(verified_at) as confirmed_at, max(created_at) as created_at
  from public.premium_payments
  where status = 'confirmed'
  group by user_id
) as payment
where profile.id = payment.user_id
  and profile.membership_status is distinct from 'premium';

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
