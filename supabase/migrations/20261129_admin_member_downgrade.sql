-- MOVA admin member downgrade
-- Allows an authorised administrator to reverse a mistaken Premium activation.
-- This changes membership access only. It does not delete/refund confirmed payments,
-- reverse wallet activity, or alter historical financial records.

begin;

create or replace function public.mova_admin_downgrade_member(
  p_admin_id uuid,
  p_member_id uuid,
  p_reason text
) returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin public.profiles%rowtype;
  v_member public.profiles%rowtype;
  v_previous_status text;
  v_reason text;
begin
  select * into v_admin
  from public.profiles
  where id = p_admin_id and role = 'admin';
  if not found then
    raise exception 'Admin access required';
  end if;

  if p_member_id is null or p_member_id = p_admin_id then
    raise exception 'Select a different member account';
  end if;

  v_reason := trim(coalesce(p_reason, ''));
  if length(v_reason) < 5 or length(v_reason) > 500 then
    raise exception 'A downgrade reason between 5 and 500 characters is required';
  end if;

  select * into v_member
  from public.profiles
  where id = p_member_id
  for update;
  if not found then
    raise exception 'Member profile not found';
  end if;
  if v_member.role = 'admin' then
    raise exception 'Administrator accounts cannot be downgraded through this action';
  end if;
  if v_member.membership_status <> 'premium' then
    raise exception 'This member is not currently Premium';
  end if;

  v_previous_status := v_member.membership_status;
  update public.profiles
  set membership_status = 'unactivated',
      premium_activated_at = null
  where id = p_member_id
  returning * into v_member;

  insert into public.mova_admin_audit_log(
    admin_user_id, action, entity_type, entity_id, details
  ) values (
    p_admin_id,
    'member_membership_downgraded',
    'profile',
    p_member_id,
    jsonb_build_object(
      'member_id', p_member_id,
      'previous_membership_status', v_previous_status,
      'new_membership_status', 'unactivated',
      'reason', v_reason,
      'financial_records_preserved', true
    )
  );

  return v_member;
end;
$$;

revoke all on function public.mova_admin_downgrade_member(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.mova_admin_downgrade_member(uuid, uuid, text) to service_role;

commit;
