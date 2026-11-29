-- MOVA: credit referral commissions only after a referred member's Premium payment is confirmed.
-- Commission rates reflect the current MOVA referral display: Tier 1 ₦9,000,
-- Tier 2 ₦300, Tier 3 ₦100. All values are stored in kobo.

begin;

-- The current referral UI describes three commission tiers. The earlier table
-- constraint allowed only tiers 1 and 2, so include tier 3.
alter table public.referral_commissions
  drop constraint if exists referral_commissions_tier_check;

alter table public.referral_commissions
  add constraint referral_commissions_tier_check
  check (tier in (1, 2, 3));

-- Helper: create one commission record and its matching wallet credit exactly once.
-- The existing unique (referred_user_id, tier) constraint protects against
-- duplicate commissions for the same member's single Premium activation.
create or replace function public.mova_credit_referral_commission(
  p_referred_user_id uuid,
  p_source_payment_id uuid,
  p_tier smallint,
  p_referrer_user_id uuid,
  p_amount_kobo bigint
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_commission_id uuid;
  v_activity text;
begin
  if p_referrer_user_id is null or p_referrer_user_id = p_referred_user_id or p_amount_kobo <= 0 then
    return;
  end if;

  if not exists (select 1 from public.profiles where id = p_referrer_user_id) then
    return;
  end if;

  insert into public.referral_commissions (
    referrer_user_id, referred_user_id, tier, amount_kobo, status, source_payment_id
  )
  values (
    p_referrer_user_id, p_referred_user_id, p_tier, p_amount_kobo, 'approved', p_source_payment_id
  )
  on conflict (referred_user_id, tier) do nothing
  returning id into v_commission_id;

  -- Only credit the wallet when this call created the commission record.
  if v_commission_id is null then
    return;
  end if;

  v_activity := case p_tier
    when 1 then 'referral_direct'
    when 2 then 'referral_indirect_1'
    else 'referral_indirect_2'
  end;

  insert into public.wallet_ledger (
    user_id, activity_type, amount_kobo, status, idempotency_key, metadata
  )
  values (
    p_referrer_user_id,
    v_activity,
    p_amount_kobo,
    'approved',
    'referral-commission:' || p_source_payment_id::text || ':' || p_referrer_user_id::text || ':' || p_tier::text,
    jsonb_build_object(
      'description', 'Referral commission from confirmed MOVA Premium activation',
      'wallet_source', 'referral',
      'referral_commission_id', v_commission_id,
      'referred_user_id', p_referred_user_id,
      'source_payment_id', p_source_payment_id,
      'tier', p_tier,
      'trigger', 'premium_payment_confirmed'
    )
  )
  on conflict (idempotency_key) do nothing;
end;
$$;

-- Walk up the referral chain from the member whose Premium payment was confirmed.
-- Registration alone creates only the referral relationship, never a commission.
create or replace function public.mova_issue_referral_commissions(
  p_referred_user_id uuid,
  p_source_payment_id uuid
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tier1 uuid;
  v_tier2 uuid;
  v_tier3 uuid;
begin
  select referred_by into v_tier1
  from public.profiles
  where id = p_referred_user_id;

  if v_tier1 is null then
    return;
  end if;

  select referred_by into v_tier2
  from public.profiles
  where id = v_tier1;

  if v_tier2 = v_tier1 or v_tier2 = p_referred_user_id then
    v_tier2 := null;
  end if;

  if v_tier2 is not null then
    select referred_by into v_tier3
    from public.profiles
    where id = v_tier2;
  end if;

  if v_tier3 = v_tier2 or v_tier3 = v_tier1 or v_tier3 = p_referred_user_id then
    v_tier3 := null;
  end if;

  perform public.mova_credit_referral_commission(p_referred_user_id, p_source_payment_id, 1, v_tier1, 900000);
  perform public.mova_credit_referral_commission(p_referred_user_id, p_source_payment_id, 2, v_tier2, 30000);
  perform public.mova_credit_referral_commission(p_referred_user_id, p_source_payment_id, 3, v_tier3, 10000);
end;
$$;

-- Replace Premium review with the same admin validation/audit behaviour plus
-- referral commission issuance in the same database transaction as activation.
create or replace function public.mova_admin_review_premium(
  p_admin_id uuid,
  p_payment_id uuid,
  p_decision text,
  p_notes text default null
) returns public.premium_payments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin public.profiles%rowtype;
  v_payment public.premium_payments%rowtype;
begin
  select * into v_admin
  from public.profiles
  where id = p_admin_id and role = 'admin';

  if not found then
    raise exception 'Admin access required';
  end if;

  select * into v_payment
  from public.premium_payments
  where id = p_payment_id
  for update;

  if not found or v_payment.status <> 'pending' then
    raise exception 'Pending payment not found';
  end if;

  if p_decision is null or p_decision not in ('confirmed', 'rejected') then
    raise exception 'Invalid decision';
  end if;

  update public.premium_payments
  set status = p_decision,
      admin_notes = p_notes,
      verified_by = p_admin_id,
      verified_at = now()
  where id = p_payment_id
  returning * into v_payment;

  if p_decision = 'confirmed' then
    update public.profiles
    set membership_status = 'premium',
        premium_activated_at = coalesce(premium_activated_at, now())
    where id = v_payment.user_id;

    perform public.mova_issue_referral_commissions(v_payment.user_id, v_payment.id);
  end if;

  insert into public.mova_admin_audit_log (
    admin_user_id, action, entity_type, entity_id, details
  )
  values (
    p_admin_id,
    'premium_payment_' || p_decision,
    'premium_payment',
    p_payment_id,
    jsonb_build_object(
      'member_id', v_payment.user_id,
      'notes', p_notes,
      'referral_commissions_triggered', (p_decision = 'confirmed')
    )
  );

  return v_payment;
end;
$$;

-- These helper functions must only run inside the trusted server-side workflow.
revoke all on function public.mova_credit_referral_commission(uuid, uuid, smallint, uuid, bigint) from public, anon, authenticated;
revoke all on function public.mova_issue_referral_commissions(uuid, uuid) from public, anon, authenticated;
revoke all on function public.mova_admin_review_premium(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.mova_admin_review_premium(uuid, uuid, text, text) to service_role;

commit;
