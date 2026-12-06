-- Run this in Supabase SQL Editor after joshuatemitope77@gmail.com has registered
-- or has otherwise been created as an Auth user in this MOVA project.
-- This grants the account the admin role in the MOVA profile table.
update public.profiles as p
set role = 'admin'
from auth.users as u
where p.id = u.id
  and lower(u.email) = lower('joshuatemitope77@gmail.com');

-- Confirm the account is now an admin. This should return one row.
select u.email, p.id, p.role
from auth.users as u
join public.profiles as p on p.id = u.id
where lower(u.email) = lower('joshuatemitope77@gmail.com');
