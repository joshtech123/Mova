-- MOVA username-based referral codes and earnings reporting support.
-- Run once in the Supabase SQL Editor before deploying this release.

begin;

-- Keep existing profile usernames. Rebase referral codes to each profile's
-- current username so every referral code is the username shown on the account.
-- The temporary unique values avoid collisions with legacy random referral codes.
update public.profiles
set referral_code = 'legacy-' || replace(id::text, '-', '');

update public.profiles
set referral_code = username;

-- New signups keep the username the member entered, without adding a random suffix.
-- Referral attribution accepts the username (case-insensitive) as the referral code.
create or replace function public.mova_create_profile_after_signup()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_full_name text;
  v_username text;
  v_referrer_id uuid;
begin
  v_full_name := coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(coalesce(new.email, 'mova@member.local'), '@', 1));
  v_username := lower(coalesce(nullif(regexp_replace(trim(coalesce(new.raw_user_meta_data ->> 'username', '')), '[^a-zA-Z0-9_]', '', 'g'), ''), 'mova_' || substr(replace(new.id::text, '-', ''), 1, 8)));

  select id into v_referrer_id
  from public.profiles
  where lower(username) = lower(trim(coalesce(new.raw_user_meta_data ->> 'referred_by', '')))
     or lower(referral_code) = lower(trim(coalesce(new.raw_user_meta_data ->> 'referred_by', '')))
  limit 1;

  if v_referrer_id = new.id then v_referrer_id := null; end if;

  insert into public.profiles (
    id, full_name, username, phone, country, role, membership_status,
    referral_code, welcome_bonus_kobo, referred_by
  )
  values (
    new.id, v_full_name, v_username,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'phone', '')), ''),
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'country'), ''), 'Nigeria'),
    case when lower(new.email) = 'movadigital87@gmail.com' and new.email_confirmed_at is not null then 'admin' else 'user' end,
    'standard', v_username, 910000, v_referrer_id
  )
  on conflict (id) do update
    set referred_by = coalesce(public.profiles.referred_by, excluded.referred_by);

  return new;
end;
$$;

commit;
