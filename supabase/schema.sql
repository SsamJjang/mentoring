-- =====================================================================
-- Mentoring Club — full schema.
-- Paste into Supabase Studio -> SQL Editor -> Run. Safe to re-run.
--
-- Three things live here that deliberately do NOT live in the browser:
--   * the daily 6-digit code       (no RLS policy reads it, ever)
--   * clocking in / out            (the server stamps both times)
--   * the 12-hour absence deadline (measured against now() on the server,
--                                   not against a clock the phone controls)
-- Everything else is ordinary tables + row level security.
-- =====================================================================

create extension if not exists citext;
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. mentors = THE ROSTER / ALLOWLIST.
--    An email that is not in here (or is here but active = false) cannot
--    create an account at all. See the trigger in section 4.
-- ---------------------------------------------------------------------
create table if not exists public.mentors (
  email            citext primary key,
  full_name        text    not null,
  grade            smallint check (grade between 8 and 12),
  graduation_year  smallint check (graduation_year between 2000 and 2100),
  phone            text,
  role             text    not null default 'mentor'
                     check (role in ('mentor', 'officer', 'admin')),
  active           boolean not null default true,
  notes            text,
  created_at       timestamptz not null default now()
);

comment on table public.mentors is
  'Allowlist. Only emails listed here (active = true) may sign in.';

-- ---------------------------------------------------------------------
-- 2. profiles = the account created on first successful login.
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id               uuid primary key references auth.users on delete cascade,
  email            citext unique not null,
  full_name        text not null,
  grade            smallint,
  graduation_year  smallint,
  phone            text,
  role             text not null default 'mentor'
                     check (role in ('mentor', 'officer', 'admin')),
  avatar_url       text,
  pronouns         text,
  subjects         text,          -- 'Algebra II, Chemistry' — free text
  bio              text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 3. Club settings. One row. The numbers that govern rounding, the grace
--    window, and the absence deadline live HERE rather than in the code,
--    so an officer can tune them without a redeploy.
-- ---------------------------------------------------------------------
create table if not exists public.club_settings (
  id                   boolean primary key default true check (id),
  club_name            text    not null default 'Mentoring Club',
  school_year          text    not null default '2026-27',
  -- Every "today" in this schema is a day in THIS zone, not UTC. It is what
  -- makes the daily code roll over at local midnight.
  timezone             text    not null default 'Asia/Seoul',
  -- Sessions round UP to a whole unit of this many minutes. Generous on
  -- purpose: 35 minutes in the room is credited as a full hour.
  round_minutes        integer not null default 30 check (round_minutes between 5 and 120),
  -- Under this many minutes is treated as a mis-tap and logs nothing.
  grace_minutes        integer not null default 10 check (grace_minutes >= 0),
  -- A session not closed by this local time counts for nothing. Replaces
  -- an older "cap the hours" rule: forgetting has to cost the hour, or
  -- people keep forgetting.
  cutoff_time          time    not null default '19:00',
  -- How far ahead a mentor must call out of a shift.
  absence_notice_hours integer not null default 12 check (absence_notice_hours >= 0),
  site_url             text
);

insert into public.club_settings (id) values (true) on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- 4. The signup gate. Raising inside this AFTER INSERT trigger rolls the
--    whole signup back, so no auth.users row survives an off-roster login.
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $fn$
declare
  m public.mentors%rowtype;
begin
  select * into m from public.mentors where email = new.email and active;

  if not found then
    raise exception 'not_on_roster: % is not on the mentor roster', new.email
      using errcode = '42501';
  end if;

  insert into public.profiles (
    id, email, full_name, grade, graduation_year, phone, role, avatar_url
  ) values (
    new.id,
    new.email,
    coalesce(nullif(m.full_name, ''), new.raw_user_meta_data ->> 'full_name', new.email::text),
    m.grade, m.graduation_year, m.phone, m.role,
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;

  return new;
end;
$fn$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- 5. Helpers. SECURITY DEFINER so they bypass RLS and cannot recurse when
--    referenced from a policy on profiles.
-- ---------------------------------------------------------------------
create or replace function public.is_mentor()
returns boolean language sql stable security definer set search_path = public as $fn$
  select exists (
    select 1 from public.profiles p
      join public.mentors m on m.email = p.email
     where p.id = auth.uid() and m.active
  );
$fn$;

create or replace function public.is_officer()
returns boolean language sql stable security definer set search_path = public as $fn$
  select exists (
    select 1 from public.profiles p
      join public.mentors m on m.email = p.email
     where p.id = auth.uid() and m.active and p.role in ('officer', 'admin')
  );
$fn$;

create or replace function public.club_tz()
returns text language sql stable security definer set search_path = public as $fn$
  select coalesce((select timezone from public.club_settings where id), 'Asia/Seoul');
$fn$;

-- "Today" in the club's timezone. Everything dated goes through here, which
-- is what makes the code reset at local midnight rather than at 09:00.
create or replace function public.club_today()
returns date language sql stable security definer set search_path = public as $fn$
  select (now() at time zone public.club_tz())::date;
$fn$;

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $fn$
begin
  new.updated_at = now();
  return new;
end;
$fn$;

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- The roster stays authoritative: edit someone there and it lands on their
-- profile too, so the directory reflects officer edits immediately.
create or replace function public.sync_mentor_to_profile()
returns trigger language plpgsql security definer set search_path = public as $fn$
begin
  update public.profiles
     set role            = new.role,
         full_name       = coalesce(nullif(new.full_name, ''), full_name),
         grade           = new.grade,
         graduation_year = new.graduation_year,
         phone           = new.phone,
         updated_at      = now()
   where email = new.email;
  return new;
end;
$fn$;

drop trigger if exists on_mentor_updated on public.mentors;
create trigger on_mentor_updated after update on public.mentors
  for each row execute function public.sync_mentor_to_profile();

-- ---------------------------------------------------------------------
-- 6. Where mentoring happens, and who is where on which weekday.
-- ---------------------------------------------------------------------
create table if not exists public.locations (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  room       text,
  sort_order integer not null default 100,
  active     boolean not null default true
);

insert into public.locations (name, room, sort_order)
select 'Learning Center', 'Main', 10
 where not exists (select 1 from public.locations);

-- One recurring weekly assignment. weekday 0 = Sunday, matching JS
-- Date#getDay() so the app never has to shift the index.
create table if not exists public.shifts (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  weekday     smallint not null check (weekday between 0 and 6),
  location_id uuid references public.locations(id) on delete set null,
  starts_at   time not null,
  ends_at     time not null,
  active      boolean not null default true,
  note        text,
  created_at  timestamptz not null default now(),
  check (ends_at > starts_at)
);

create index if not exists shifts_weekday_idx on public.shifts (weekday);
create index if not exists shifts_user_idx    on public.shifts (user_id);

-- "I can't make this one." Written only through request_absence() below,
-- which is what enforces the notice period.
create table if not exists public.absences (
  id         uuid primary key default gen_random_uuid(),
  shift_id   uuid not null references public.shifts(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  on_date    date not null,
  reason     text,
  created_at timestamptz not null default now(),
  unique (shift_id, on_date)
);

create index if not exists absences_date_idx on public.absences (on_date);

-- ---------------------------------------------------------------------
-- 7. The daily code.
--
--    One row per day, generated on demand. RLS is ON and there is NO
--    select policy — not for officers, not for anyone. The only readers
--    are today_code(), which checks is_officer() itself, and clock_in(),
--    which compares but never returns it. A mentor who opens the network
--    tab finds nothing to find.
-- ---------------------------------------------------------------------
create table if not exists public.daily_codes (
  on_date    date primary key,
  -- Two independent codes. One was not enough: a mentor who reads the note
  -- once knows it all day, so they could clock in, leave, and clock out
  -- from anywhere. A separate sign-out code means being at the desk to
  -- finish as well as to start.
  in_code    char(6) not null,
  out_code   char(6) not null,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles(id) on delete set null
);

create or replace function public.new_code()
returns char(6) language sql volatile as $fn$
  select lpad((floor(random() * 1000000))::integer::text, 6, '0')::char(6);
$fn$;

-- Officers only. Creates today's code the first time it is asked for, so
-- there is no cron job to forget — the code exists the moment someone looks
-- at it, and a new date means a new row means a new code.
-- Returns SETOF the table's own row type rather than a RETURNS TABLE list.
-- Naming the output columns on_date/code/created_at would make them OUT
-- parameters, and `on conflict (on_date)` then cannot tell the parameter from
-- the column — "column reference on_date is ambiguous".
create or replace function public.today_code()
returns setof public.daily_codes
language plpgsql security definer set search_path = public as $fn$
declare
  d date := public.club_today();
begin
  if not public.is_officer() then
    raise exception 'officers_only: only officers can see the daily codes'
      using errcode = '42501';
  end if;

  insert into public.daily_codes (on_date, in_code, out_code, created_by)
  values (d, public.new_code(), public.new_code(), auth.uid())
  on conflict (on_date) do nothing;

  return query select * from public.daily_codes where on_date = d;
end;
$fn$;

-- Burn today's code and issue a new one — for when the sticky note walks off.
create or replace function public.rotate_code(p_which text default 'both')
returns setof public.daily_codes
language plpgsql security definer set search_path = public as $fn$
declare
  d date := public.club_today();
begin
  if not public.is_officer() then
    raise exception 'officers_only: only officers can rotate the daily codes'
      using errcode = '42501';
  end if;

  if p_which not in ('in', 'out', 'both') then
    raise exception 'bad_argument: rotate which code - in, out, or both'
      using errcode = '22023';
  end if;

  insert into public.daily_codes (on_date, in_code, out_code, created_by)
  values (d, public.new_code(), public.new_code(), auth.uid())
  on conflict (on_date) do update
    set in_code    = case when p_which in ('in', 'both')
                          then public.new_code() else public.daily_codes.in_code end,
        out_code   = case when p_which in ('out', 'both')
                          then public.new_code() else public.daily_codes.out_code end,
        created_at = now(),
        created_by = auth.uid();

  return query select * from public.daily_codes where on_date = d;
end;
$fn$;

-- ---------------------------------------------------------------------
-- 8. Sessions — the hours log. A row is opened by clock_in() and closed by
--    clock_out(); both timestamps are set by the SERVER, so the device's
--    clock is never trusted.
-- ---------------------------------------------------------------------
create table if not exists public.sessions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles(id) on delete cascade,
  on_date      date not null,
  clock_in_at  timestamptz not null default now(),
  clock_out_at timestamptz,
  -- What the clock actually measured, kept beside what was credited so a
  -- dispute can be settled without anyone redoing the arithmetic.
  raw_minutes  integer,
  hours        numeric(4,1) check (hours >= 0),
  note         text,
  source       text not null default 'clock' check (source in ('clock', 'manual')),
  -- Closed by the system rather than by the mentor tapping out.
  auto_closed  boolean not null default false,
  -- Settled but worth nothing: not clocked out before the cutoff. Kept as
  -- a row so the mentor can see why, and an officer can override.
  voided       boolean not null default false,
  edited_by    uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now()
);

create index if not exists sessions_user_idx on public.sessions (user_id, on_date desc);

-- A mentor can have at most one session running. Enforced here rather than
-- in the app, because two open tabs can both believe they are the only one.
create unique index if not exists sessions_one_open
  on public.sessions (user_id) where clock_out_at is null;

-- Round UP to a whole unit, then express it in hours.
--   25 min -> 0.5    35 min -> 1.0    95 min -> 2.0   (unit = 30)
-- Generosity is the point: nobody should lose credit for leaving five
-- minutes early, and the club would rather over-credit than argue.
create or replace function public.round_generous(p_minutes integer, p_unit integer)
returns numeric language sql immutable as $fn$
  select round((ceil(greatest(p_minutes, 0)::numeric / p_unit) * p_unit) / 60.0, 1);
$fn$;

-- ---------------------------------------------------------------------
-- 9. settle_session — the one place the rounding rule exists. Shared by
--    the mentor clocking out and by the auto-close path.
-- ---------------------------------------------------------------------
-- The cutoff instant for a service date, in the club's timezone.
create or replace function public.cutoff_at(p_on_date date)
returns timestamptz language sql stable security definer set search_path = public as $fn$
  select (p_on_date + coalesce(
            (select cutoff_time from public.club_settings where id), '19:00'::time
          )) at time zone public.club_tz();
$fn$;

create or replace function public.settle_session(p_id uuid, p_auto boolean default false)
returns public.sessions
language plpgsql security definer set search_path = public as $fn$
declare
  cfg    public.club_settings%rowtype;
  s      public.sessions%rowtype;
  v_raw  integer;
  v_row  public.sessions%rowtype;
begin
  select * into cfg from public.club_settings where id;
  select * into s from public.sessions where id = p_id and clock_out_at is null;
  if not found then
    raise exception 'not_clocked_in: there is no open session to close' using errcode = '22023';
  end if;

  v_raw := floor(extract(epoch from (now() - s.clock_in_at)) / 60)::integer;

  -- Below the grace window this was a mis-tap, not a shift. Delete and
  -- return NULL — never RAISE, which would roll the delete back and leave
  -- the mentor clocked in with a message saying they were not.
  if v_raw < cfg.grace_minutes then
    delete from public.sessions where id = s.id;
    return null;
  end if;

  -- Past the cutoff the session is settled but worth nothing. The row
  -- stays so the mentor can see why, and so an officer can override.
  if now() > public.cutoff_at(s.on_date) then
    update public.sessions
       set clock_out_at = now(),
           raw_minutes  = v_raw,
           hours        = 0,
           voided       = true,
           auto_closed  = p_auto
     where id = s.id
     returning * into v_row;
    return v_row;
  end if;

  update public.sessions
     set clock_out_at = now(),
         raw_minutes  = v_raw,
         hours        = public.round_generous(v_raw, cfg.round_minutes),
         voided       = false,
         auto_closed  = p_auto
   where id = s.id
   returning * into v_row;

  return v_row;
end;
$fn$;

-- ---------------------------------------------------------------------
-- 10. clock_in(code)
-- ---------------------------------------------------------------------
create or replace function public.clock_in(p_code text)
returns public.sessions
language plpgsql security definer set search_path = public as $fn$
declare
  v_uid   uuid := auth.uid();
  v_today date := public.club_today();
  v_code  char(6);
  v_open  public.sessions%rowtype;
  v_row   public.sessions%rowtype;
begin
  if v_uid is null then
    raise exception 'not_signed_in: sign in first' using errcode = '42501';
  end if;
  if not public.is_mentor() then
    raise exception 'not_on_roster: this account is not an active mentor'
      using errcode = '42501';
  end if;

  if now() > public.cutoff_at(v_today) then
    raise exception 'past_cutoff: the desk is closed for today - clocking in now would not count'
      using errcode = '22023';
  end if;

  select c.in_code into v_code from public.daily_codes c where c.on_date = v_today;
  if v_code is null then
    raise exception 'no_code_today: no codes have been posted for today yet - ask an officer'
      using errcode = '22023';
  end if;

  -- Digits only, so spaces and dashes typed on a phone still match.
  if regexp_replace(coalesce(p_code, ''), '\D', '', 'g') is distinct from btrim(v_code::text) then
    raise exception 'bad_code: that is not today''s sign-in code' using errcode = '22023';
  end if;

  -- A session left open from an earlier day is settled (and, being past
  -- its own cutoff, voided) rather than blocking today's clock-in forever.
  select * into v_open from public.sessions
   where user_id = v_uid and clock_out_at is null;

  if found then
    if v_open.on_date < v_today then
      perform public.settle_session(v_open.id, true);
    else
      raise exception 'already_clocked_in: you are already clocked in - clock out first'
        using errcode = '22023';
    end if;
  end if;

  insert into public.sessions (user_id, on_date, clock_in_at)
  values (v_uid, v_today, now())
  returning * into v_row;

  return v_row;
end;
$fn$;

-- ---------------------------------------------------------------------
-- 11. clock_out(note)
-- ---------------------------------------------------------------------
create or replace function public.clock_out(p_code text, p_note text default null)
returns public.sessions
language plpgsql security definer set search_path = public as $fn$
declare
  v_uid  uuid := auth.uid();
  s      public.sessions%rowtype;
  v_code char(6);
  v_row  public.sessions%rowtype;
begin
  if v_uid is null then
    raise exception 'not_signed_in: sign in first' using errcode = '42501';
  end if;

  select * into s from public.sessions where user_id = v_uid and clock_out_at is null;
  if not found then
    raise exception 'not_clocked_in: you are not clocked in' using errcode = '22023';
  end if;

  -- The out code is read for the session's OWN date, so someone who left a
  -- session open overnight cannot close it with tomorrow's note.
  select c.out_code into v_code from public.daily_codes c where c.on_date = s.on_date;
  if v_code is null then
    raise exception 'no_code_today: no sign-out code was posted for that day - ask an officer'
      using errcode = '22023';
  end if;

  if regexp_replace(coalesce(p_code, ''), '\D', '', 'g') is distinct from btrim(v_code::text) then
    raise exception 'bad_code: that is not today''s sign-out code' using errcode = '22023';
  end if;

  v_row := public.settle_session(s.id, false);

  -- NULL means it was under the grace window and has been removed.
  if v_row.id is null then
    return null;
  end if;

  if coalesce(btrim(p_note), '') <> '' then
    update public.sessions set note = btrim(p_note) where id = v_row.id
     returning * into v_row;
  end if;

  return v_row;
end;
$fn$;

-- Settles every session left open past its cutoff. The officers' Hours tab
-- calls this on load, so the log tidies itself without needing pg_cron.
create or replace function public.close_stale_sessions()
returns integer
language plpgsql security definer set search_path = public as $fn$
declare
  r     record;
  n     integer := 0;
begin
  if not public.is_officer() then
    raise exception 'officers_only' using errcode = '42501';
  end if;

  for r in
    select id from public.sessions
     where clock_out_at is null and now() > public.cutoff_at(on_date)
  loop
    perform public.settle_session(r.id, true);
    n := n + 1;
  end loop;

  return n;
end;
$fn$;

-- What the clock page shows: your open session, if any. A function rather
-- than a query so the page has one round trip and one shape to render.
create or replace function public.my_open_session()
returns setof public.sessions
language sql stable security definer set search_path = public as $fn$
  select * from public.sessions where user_id = auth.uid() and clock_out_at is null;
$fn$;

-- Server time, so the clock page can count up without trusting the device.
create or replace function public.server_now()
returns timestamptz language sql stable as $fn$ select now(); $fn$;

-- ---------------------------------------------------------------------
-- 12. request_absence(shift, date, reason)
--     The deadline is measured against now() on the server. A phone with
--     its clock wound back gets exactly the same answer as everyone else.
-- ---------------------------------------------------------------------
create or replace function public.request_absence(
  p_shift_id uuid,
  p_on_date  date,
  p_reason   text default null
)
returns public.absences
language plpgsql security definer set search_path = public as $fn$
declare
  cfg     public.club_settings%rowtype;
  sh      public.shifts%rowtype;
  v_uid   uuid := auth.uid();
  v_start timestamptz;
  v_row   public.absences%rowtype;
begin
  if v_uid is null then
    raise exception 'not_signed_in: sign in first' using errcode = '42501';
  end if;

  select * into cfg from public.club_settings where id;
  select * into sh from public.shifts where id = p_shift_id;
  if not found then
    raise exception 'no_such_shift: that shift no longer exists' using errcode = '22023';
  end if;

  -- Officers can call someone out on their behalf; nobody else can.
  if sh.user_id <> v_uid and not public.is_officer() then
    raise exception 'not_your_shift: that is not your shift' using errcode = '42501';
  end if;

  if extract(dow from p_on_date)::smallint <> sh.weekday then
    raise exception 'wrong_weekday: that shift does not run on that day'
      using errcode = '22023';
  end if;

  -- The shift's real start instant, built in the club's timezone.
  v_start := (p_on_date + sh.starts_at) at time zone public.club_tz();

  if v_start <= now() then
    raise exception 'already_started: that shift has already started' using errcode = '22023';
  end if;

  -- Officers may override a late call-out; mentors may not.
  if v_start - now() < make_interval(hours => cfg.absence_notice_hours)
     and not public.is_officer() then
    raise exception 'too_late: absences need % hours notice - tell an officer directly',
      cfg.absence_notice_hours using errcode = '22023';
  end if;

  insert into public.absences (shift_id, user_id, on_date, reason)
  values (p_shift_id, sh.user_id, p_on_date, nullif(btrim(p_reason), ''))
  on conflict (shift_id, on_date) do update set reason = excluded.reason
  returning * into v_row;

  return v_row;
end;
$fn$;

-- Taking it back is only allowed while the same deadline still holds, so a
-- mentor cannot un-cancel an hour beforehand and leave the desk uncovered.
create or replace function public.cancel_absence(p_id uuid)
returns void
language plpgsql security definer set search_path = public as $fn$
declare
  cfg     public.club_settings%rowtype;
  a       public.absences%rowtype;
  sh      public.shifts%rowtype;
  v_start timestamptz;
begin
  select * into cfg from public.club_settings where id;
  select * into a from public.absences where id = p_id;
  if not found then return; end if;

  if a.user_id <> auth.uid() and not public.is_officer() then
    raise exception 'not_yours: that is not your absence' using errcode = '42501';
  end if;

  select * into sh from public.shifts where id = a.shift_id;
  v_start := (a.on_date + sh.starts_at) at time zone public.club_tz();

  if v_start - now() < make_interval(hours => cfg.absence_notice_hours)
     and not public.is_officer() then
    raise exception 'too_late: it is inside the % hour window now - tell an officer',
      cfg.absence_notice_hours using errcode = '22023';
  end if;

  delete from public.absences where id = p_id;
end;
$fn$;

-- ---------------------------------------------------------------------
-- 13. posts = news and notices. No events — the schedule is the calendar.
-- ---------------------------------------------------------------------
create table if not exists public.posts (
  id         uuid primary key default gen_random_uuid(),
  slug       text unique not null,
  title      text not null,
  summary    text,
  body       text not null default '',
  category   text not null default 'notice' check (category in ('news', 'notice')),
  cover_url  text,
  pinned     boolean not null default false,
  published  boolean not null default false,
  author_id  uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists posts_created_idx on public.posts (created_at desc);

drop trigger if exists posts_touch on public.posts;
create trigger posts_touch before update on public.posts
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- 14. Row level security. The anon key is public, so every rule that
--     matters lives here.
-- ---------------------------------------------------------------------
alter table public.mentors       enable row level security;
alter table public.profiles      enable row level security;
alter table public.club_settings enable row level security;
alter table public.locations     enable row level security;
alter table public.shifts        enable row level security;
alter table public.absences      enable row level security;
alter table public.sessions      enable row level security;
alter table public.posts         enable row level security;
alter table public.daily_codes   enable row level security;

-- daily_codes gets NO policies at all. today_code() and clock_in() are
-- SECURITY DEFINER and are its only readers. That is the whole point.

drop policy if exists mentors_officer_read on public.mentors;
create policy mentors_officer_read on public.mentors
  for select to authenticated using (public.is_officer());

drop policy if exists mentors_officer_insert on public.mentors;
create policy mentors_officer_insert on public.mentors
  for insert to authenticated with check (public.is_officer());

-- You cannot demote or deactivate yourself, so the club can never lock
-- itself out of its own admin area.
drop policy if exists mentors_officer_update on public.mentors;
create policy mentors_officer_update on public.mentors
  for update to authenticated
  using (public.is_officer())
  with check (
    public.is_officer()
    and (
      email <> (select p.email from public.profiles p where p.id = auth.uid())
      or (role in ('officer', 'admin') and active)
    )
  );

drop policy if exists mentors_officer_delete on public.mentors;
create policy mentors_officer_delete on public.mentors
  for delete to authenticated
  using (
    public.is_officer()
    and email <> (select p.email from public.profiles p where p.id = auth.uid())
  );

drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles
  for select to authenticated using (public.is_mentor());

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (
    id = auth.uid()
    and role = (select p.role from public.profiles p where p.id = auth.uid())
  );

drop policy if exists profiles_officer_update on public.profiles;
create policy profiles_officer_update on public.profiles
  for update to authenticated using (public.is_officer()) with check (public.is_officer());

drop policy if exists settings_read on public.club_settings;
create policy settings_read on public.club_settings
  for select to authenticated using (public.is_mentor());

drop policy if exists settings_officer_write on public.club_settings;
create policy settings_officer_write on public.club_settings
  for update to authenticated using (public.is_officer()) with check (public.is_officer());

drop policy if exists locations_read on public.locations;
create policy locations_read on public.locations
  for select to authenticated using (public.is_mentor());

drop policy if exists locations_officer_write on public.locations;
create policy locations_officer_write on public.locations
  for all to authenticated using (public.is_officer()) with check (public.is_officer());

-- The schedule is open to the club: knowing who is on the desk on Tuesday
-- is the entire point of having one.
drop policy if exists shifts_read on public.shifts;
create policy shifts_read on public.shifts
  for select to authenticated using (public.is_mentor());

drop policy if exists shifts_officer_write on public.shifts;
create policy shifts_officer_write on public.shifts
  for all to authenticated using (public.is_officer()) with check (public.is_officer());

-- Absences are readable by the club so mentors can see a desk is short.
-- They are WRITTEN only through request_absence() — no insert policy exists
-- for mentors, which is what makes the notice period impossible to route
-- around from the browser.
drop policy if exists absences_read on public.absences;
create policy absences_read on public.absences
  for select to authenticated using (public.is_mentor());

drop policy if exists absences_officer_write on public.absences;
create policy absences_officer_write on public.absences
  for all to authenticated using (public.is_officer()) with check (public.is_officer());

-- Same shape for sessions: you read your own, officers read all, and the
-- only way to create one is to stand in the room and clock in.
drop policy if exists sessions_read on public.sessions;
create policy sessions_read on public.sessions
  for select to authenticated using (user_id = auth.uid() or public.is_officer());

drop policy if exists sessions_officer_write on public.sessions;
create policy sessions_officer_write on public.sessions
  for all to authenticated using (public.is_officer()) with check (public.is_officer());

drop policy if exists posts_read on public.posts;
create policy posts_read on public.posts
  for select to authenticated
  using (public.is_mentor() and (published or public.is_officer()));

drop policy if exists posts_officer_write on public.posts;
create policy posts_officer_write on public.posts
  for all to authenticated using (public.is_officer()) with check (public.is_officer());

-- ---------------------------------------------------------------------
-- 15. Per-mentor totals, readable by the club. Individual session rows
--     stay private to their owner; only the sums are shared.
-- ---------------------------------------------------------------------
create or replace view public.mentor_hours
with (security_invoker = off) as
  select p.id as user_id,
         coalesce(sum(s.hours), 0)                       as total_hours,
         count(s.id) filter (where s.hours is not null)  as session_count,
         max(s.on_date)                                  as last_served_on
    from public.profiles p
    left join public.sessions s on s.user_id = p.id and s.clock_out_at is not null
   group by p.id;

grant select on public.mentor_hours to authenticated;

-- ---------------------------------------------------------------------
-- 16. Storage: post images and mentor avatars.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public) values ('post-images', 'post-images', true)
  on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('avatars', 'avatars', true)
  on conflict (id) do nothing;

drop policy if exists "public read images" on storage.objects;
create policy "public read images" on storage.objects
  for select using (bucket_id in ('post-images', 'avatars'));

drop policy if exists "officers write post images" on storage.objects;
create policy "officers write post images" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'post-images' and public.is_officer());

drop policy if exists "officers update post images" on storage.objects;
create policy "officers update post images" on storage.objects
  for update to authenticated using (bucket_id = 'post-images' and public.is_officer());

drop policy if exists "officers delete post images" on storage.objects;
create policy "officers delete post images" on storage.objects
  for delete to authenticated using (bucket_id = 'post-images' and public.is_officer());

drop policy if exists "mentors write own avatar" on storage.objects;
create policy "mentors write own avatar" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars' and public.is_mentor()
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "mentors update own avatar" on storage.objects;
create policy "mentors update own avatar" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "mentors delete own avatar" on storage.objects;
create policy "mentors delete own avatar" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
