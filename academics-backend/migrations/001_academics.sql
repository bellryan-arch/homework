-- BellStuff Academics pilot: apply once to a NEW Supabase test project.
-- No secrets, credentials or family data. Never run against the live free tools.
begin;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema if not exists academics_private;
revoke all on schema academics_private from public, anon, authenticated;
grant usage on schema academics_private to authenticated;

create table public.acad_families (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table public.acad_children (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.acad_families(id) on delete cascade,
  nickname text not null check (char_length(nickname) between 1 and 32),
  avatar smallint not null default 1 check (avatar between 1 and 12),
  created_at timestamptz not null default now()
);
create index acad_children_family on public.acad_children(family_id);
create table public.acad_assignments (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references public.acad_children(id) on delete cascade,
  subject text not null check (subject in ('math','english')),
  -- Configuration is immutable: disable old assignment and create new ID to replace.
  grade smallint not null check ((subject='math' and grade between 1 and 8) or
                               (subject='english' and grade between 3 and 6)),
  mode text not null check (
    (subject='math' and mode in ('practice','test')) or
    (subject='english' and mode in ('daily_mix','fix_sentence','word_power','reading_sprint','spelling_studio'))),
  focus text not null default 'adaptive' check (
    (subject='math' and focus in ('adaptive','mixed','word_problems','add_subtract','multiply_divide','decimals','fractions','percents','order_of_operations')) or
    (subject='english' and focus='adaptive')),
  question_count smallint not null check (question_count between 1 and 80),
  session_minutes smallint not null default 0 check (session_minutes between 0 and 120),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index acad_assignments_child on public.acad_assignments(child_id, active);
create table public.acad_devices (
  account_id uuid primary key references auth.users(id) on delete cascade,
  child_id uuid not null references public.acad_children(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index acad_devices_child on public.acad_devices(child_id);
create table public.acad_sessions (
  assignment_id uuid not null references public.acad_assignments(id) on delete cascade,
  client_session_id uuid not null,
  revision bigint not null default 1 check (revision>=1),
  state jsonb not null check (jsonb_typeof(state)='object' and octet_length(state::text)<=65536),
  completed boolean not null default false,
  imported boolean not null default false,
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  primary key (assignment_id, client_session_id),
  check (completed = (completed_at is not null))
);
create table academics_private.pair_tokens (
  token_hash bytea primary key,
  child_id uuid not null references public.acad_children(id) on delete cascade,
  expires_at timestamptz not null
);
create index acad_pair_child on academics_private.pair_tokens(child_id);

-- Default API exposure must never rely on Supabase's default table grants.
alter table public.acad_families enable row level security;
alter table public.acad_children enable row level security;
alter table public.acad_assignments enable row level security;
alter table public.acad_devices enable row level security;
alter table public.acad_sessions enable row level security;
alter table academics_private.pair_tokens enable row level security;
revoke all on table public.acad_families, public.acad_children, public.acad_assignments,
  public.acad_devices, public.acad_sessions, academics_private.pair_tokens
  from public, anon, authenticated;
grant select on table public.acad_families, public.acad_children, public.acad_assignments,
  public.acad_devices, public.acad_sessions to authenticated;
-- No direct session/device writes; only narrowly authorized RPCs below.
grant insert(owner_id) on public.acad_families to authenticated;
grant delete on public.acad_families to authenticated;
grant insert(family_id,nickname,avatar), update(nickname,avatar), delete on public.acad_children to authenticated;
grant insert(child_id,subject,grade,mode,focus,question_count,session_minutes), update(active) on public.acad_assignments to authenticated;
grant delete on public.acad_devices to authenticated;

-- JWT claim is signed by Supabase Auth; never rely on user-editable metadata.
create function academics_private.permanent() returns boolean
language sql stable set search_path = '' as $$
  select auth.uid() is not null and coalesce(auth.jwt()->>'is_anonymous'='false',false);
$$;
create function academics_private.anonymous_device() returns boolean
language sql stable set search_path = '' as $$
  select auth.uid() is not null and coalesce(auth.jwt()->>'is_anonymous'='true',false);
$$;
create function academics_private.owns_family(fid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select academics_private.permanent() and exists(
    select 1 from public.acad_families f where f.id=fid and f.owner_id=auth.uid()
  );
$$;
create function academics_private.owns_child(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select academics_private.permanent() and exists(
    select 1 from public.acad_children c join public.acad_families f on f.id=c.family_id
    where c.id=cid and f.owner_id=auth.uid()
  );
$$;
create function academics_private.is_child_device(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select academics_private.anonymous_device() and exists(
    select 1 from public.acad_devices d where d.child_id=cid and d.account_id=auth.uid()
  );
$$;
create function academics_private.can_read_assignment(aid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.acad_assignments a where a.id=aid and
    (academics_private.owns_child(a.child_id) or academics_private.is_child_device(a.child_id)));
$$;
revoke all on all functions in schema academics_private from public, anon, authenticated;
grant execute on function academics_private.permanent(),
  academics_private.anonymous_device(), academics_private.owns_family(uuid), academics_private.owns_child(uuid),
  academics_private.is_child_device(uuid), academics_private.can_read_assignment(uuid) to authenticated;

create policy acad_family_read on public.acad_families for select to authenticated
using (academics_private.permanent() and owner_id=(select auth.uid()));
create policy acad_family_create on public.acad_families for insert to authenticated
with check (academics_private.permanent() and owner_id=(select auth.uid()));
create policy acad_family_delete on public.acad_families for delete to authenticated
using (academics_private.permanent() and owner_id=(select auth.uid()));
create policy acad_child_read on public.acad_children for select to authenticated
using (academics_private.owns_family(family_id) or academics_private.is_child_device(id));
create policy acad_child_create on public.acad_children for insert to authenticated
with check (academics_private.owns_family(family_id));
create policy acad_child_edit on public.acad_children for update to authenticated
using (academics_private.owns_family(family_id)) with check (academics_private.owns_family(family_id));
create policy acad_child_delete on public.acad_children for delete to authenticated
using (academics_private.owns_family(family_id));
create policy acad_assignment_read on public.acad_assignments for select to authenticated
using (academics_private.owns_child(child_id) or academics_private.is_child_device(child_id));
create policy acad_assignment_create on public.acad_assignments for insert to authenticated
with check (academics_private.owns_child(child_id));
create policy acad_assignment_toggle on public.acad_assignments for update to authenticated
using (academics_private.owns_child(child_id)) with check (academics_private.owns_child(child_id));
create policy acad_device_read on public.acad_devices for select to authenticated
using (academics_private.owns_child(child_id) or (academics_private.anonymous_device() and account_id=(select auth.uid())));
create policy acad_device_revoke on public.acad_devices for delete to authenticated
using (academics_private.owns_child(child_id));
create policy acad_session_read on public.acad_sessions for select to authenticated
using (academics_private.can_read_assignment(assignment_id));

-- 256-bit one-time handoff, 10-minute expiry. Do NOT put token in URLs/logs.
-- Issuing a fresh token invalidates every older pending token for that child.
create function public.acad_issue_pairing(p_child_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare token text;
begin
  if not academics_private.owns_child(p_child_id) then
    raise exception 'not authorized' using errcode='42501';
  end if;
  perform 1 from public.acad_children where id=p_child_id for update;
  if not found then raise exception 'not authorized' using errcode='42501'; end if;
  delete from academics_private.pair_tokens where child_id=p_child_id;
  token := encode(extensions.gen_random_bytes(32),'hex');
  insert into academics_private.pair_tokens(token_hash,child_id,expires_at)
    values(extensions.digest(token,'sha256'),p_child_id,now()+interval '10 minutes');
  return token;
end;
$$;
create function public.acad_redeem_pairing(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare cid uuid;
begin
  if not academics_private.anonymous_device() or p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'pairing denied' using errcode='42501';
  end if;
  -- DELETE RETURNING atomically consumes token; if insertion fails, transaction rolls back.
  -- Never permit a child account to switch profile (parent must authorize a fresh device account).
  delete from academics_private.pair_tokens p
    where p.token_hash=extensions.digest(p_token,'sha256') and p.expires_at>now()
    returning p.child_id into cid;
  if not found then raise exception 'pairing denied' using errcode='42501'; end if;
  insert into public.acad_devices(account_id, child_id) values(auth.uid(),cid);
  return cid;
exception when unique_violation then
  raise exception 'pairing denied' using errcode='42501';
end;
$$;

-- Session JSON allowlist; answer text limited to 256 characters, no scratch images,
-- names, timestamps, uploads, audio, or arbitrary metadata. No award/reward authority.
create function academics_private.valid_state(s jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare r jsonb; k text;
begin
  if s is null or jsonb_typeof(s) <> 'object' or octet_length(s::text)>65536
    or not (s ?& array['engine','seed','index','responses']) then return false; end if;
  for k in select jsonb_object_keys(s) loop
    if k not in ('engine','seed','index','responses') then return false; end if;
  end loop;
  if jsonb_typeof(s->'engine') <> 'string' or (s->>'engine') !~ '^[a-z0-9._-]{1,32}$'
    or jsonb_typeof(s->'seed') <> 'string' or (s->>'seed') !~ '^[a-zA-Z0-9_-]{1,64}$'
    or jsonb_typeof(s->'index') <> 'number' or (s->>'index') !~ '^[0-9]{1,2}$'
    or (s->>'index')::integer>80 or jsonb_typeof(s->'responses') <> 'array' then return false; end if;
  if jsonb_array_length(s->'responses')>80 then return false; end if;
  for r in select value from jsonb_array_elements(s->'responses') loop
    if jsonb_typeof(r)<>'object' or not (r ?& array['question_id','answer','attempts','first_correct','correct']) then return false; end if;
    for k in select jsonb_object_keys(r) loop
      if k not in ('question_id','answer','attempts','first_correct','correct') then return false; end if;
    end loop;
    if jsonb_typeof(r->'question_id')<>'string' or (r->>'question_id') !~ '^[a-zA-Z0-9_.-]{1,80}$'
      or jsonb_typeof(r->'answer')<>'string' or char_length(r->>'answer')>256
      or jsonb_typeof(r->'attempts')<>'number' or (r->>'attempts') !~ '^[0-9]{1,3}$'
      or (r->>'attempts')::integer>100 or jsonb_typeof(r->'first_correct')<>'boolean'
      or jsonb_typeof(r->'correct')<>'boolean' then return false; end if;
    if (r->>'first_correct'='true' and r->>'correct'<>'true')
       or (r->>'correct'='true' and (r->>'attempts')::integer<1) then return false; end if;
  end loop;
  if (select count(*) from jsonb_array_elements(s->'responses')) <>
     (select count(distinct value->>'question_id') from jsonb_array_elements(s->'responses')) then return false; end if;
  return true;
exception when others then return false;
end;
$$;
revoke all on function academics_private.valid_state(jsonb) from public, anon, authenticated;

-- CAS + exact retry. All child writes lock matching active device & assignment rows;
-- revocation and assignment disabling are serialized against in-flight writes.
create function public.acad_save_session(p_assignment_id uuid, p_session_id uuid,
  p_expected_revision bigint, p_state jsonb, p_completed boolean default false)
returns public.acad_sessions language plpgsql security definer set search_path = '' as $$
declare cid uuid; active_assignment boolean; assigned_count smallint; row_value public.acad_sessions;
begin
  if not academics_private.anonymous_device() or p_session_id is null
    or p_expected_revision is null or p_expected_revision<0 or p_expected_revision>1000000 or p_completed is null
    or not academics_private.valid_state(p_state) then
    raise exception 'session denied or invalid' using errcode='42501';
  end if;
  select a.child_id,a.active,a.question_count into cid,active_assignment,assigned_count from public.acad_assignments a
    where a.id=p_assignment_id for share;
  if not found or not active_assignment then raise exception 'session denied or invalid' using errcode='42501'; end if;
  perform 1 from public.acad_devices d where d.account_id=auth.uid() and d.child_id=cid for share;
  if not found then raise exception 'session denied or invalid' using errcode='42501'; end if;
  if jsonb_array_length(p_state->'responses')>assigned_count
    or (p_state->>'index')::integer>assigned_count
    or (p_completed and (jsonb_array_length(p_state->'responses')<>assigned_count or exists(
      select 1 from jsonb_array_elements(p_state->'responses') r where r->>'correct'<>'true'
    ))) then raise exception 'incomplete or invalid session state' using errcode='22023'; end if;
  if p_expected_revision=0 then
    insert into public.acad_sessions(assignment_id,client_session_id,state,completed,completed_at)
      values(p_assignment_id,p_session_id,p_state,p_completed,case when p_completed then now() end)
      on conflict do nothing returning * into row_value;
    if found then return row_value; end if;
  end if;
  select * into row_value from public.acad_sessions
    where assignment_id=p_assignment_id and client_session_id=p_session_id for update;
  if not found then raise exception 'session revision conflict' using errcode='40001'; end if;
  if row_value.revision=p_expected_revision+1 and row_value.state=p_state and row_value.completed=p_completed
    and not row_value.imported then return row_value; end if;
  if row_value.revision<>p_expected_revision or row_value.completed or row_value.imported then
    raise exception 'session revision conflict' using errcode='40001';
  end if;
  -- The client controls practice answers (not a trusted assessment), but can never
  -- rewrite session identity, erase already-attempted questions or regress counters.
  if row_value.state->>'engine' <> p_state->>'engine'
    or row_value.state->>'seed' <> p_state->>'seed'
    or exists (
      select 1 from jsonb_array_elements(row_value.state->'responses') old_r
      where (old_r->>'attempts')::integer>0 and not exists (
        select 1 from jsonb_array_elements(p_state->'responses') new_r
        where new_r->>'question_id'=old_r->>'question_id'
          and (new_r->>'attempts')::integer >= (old_r->>'attempts')::integer
          and new_r->>'first_correct'=old_r->>'first_correct'
          and (old_r->>'correct'='false' or new_r->>'correct'='true')
      )
    ) then raise exception 'session identity or attempt history conflict' using errcode='22023'; end if;
  update public.acad_sessions set revision=revision+1,state=p_state,completed=p_completed,updated_at=now(),
      completed_at=case when p_completed then now() end
    where assignment_id=p_assignment_id and client_session_id=p_session_id returning * into row_value;
  return row_value;
end;
$$;

-- Parent explicitly chooses destination assignment and stable client import UUID.
-- Imports are history only, immutable, idempotent on exact payload, never overwrite.
create function public.acad_import_completed(p_assignment_id uuid, p_session_id uuid, p_state jsonb)
returns public.acad_sessions language plpgsql security definer set search_path = '' as $$
declare cid uuid; assigned_count smallint; row_value public.acad_sessions;
begin
  select child_id,question_count into cid,assigned_count from public.acad_assignments where id=p_assignment_id for share;
  if not found or not academics_private.owns_child(cid) or p_session_id is null
    or not academics_private.valid_state(p_state) then raise exception 'import denied or invalid' using errcode='42501'; end if;
  if jsonb_array_length(p_state->'responses')<>assigned_count
    or (p_state->>'index')::integer>assigned_count
    or exists(select 1 from jsonb_array_elements(p_state->'responses') r where r->>'correct'<>'true')
    then raise exception 'incomplete import' using errcode='22023'; end if;
  insert into public.acad_sessions(assignment_id,client_session_id,state,completed,completed_at,imported)
    values(p_assignment_id,p_session_id,p_state,true,now(),true)
    on conflict do nothing returning * into row_value;
  if found then return row_value; end if;
  select * into row_value from public.acad_sessions where assignment_id=p_assignment_id and client_session_id=p_session_id;
  if found and row_value.imported and row_value.state=p_state then return row_value; end if;
  raise exception 'import conflict' using errcode='40001';
end;
$$;
revoke all on function public.acad_issue_pairing(uuid),public.acad_redeem_pairing(text),
  public.acad_save_session(uuid,uuid,bigint,jsonb,boolean),public.acad_import_completed(uuid,uuid,jsonb)
  from public, anon, authenticated;
grant execute on function public.acad_issue_pairing(uuid),public.acad_redeem_pairing(text),
  public.acad_save_session(uuid,uuid,bigint,jsonb,boolean),public.acad_import_completed(uuid,uuid,jsonb)
  to authenticated;
commit;

-- Deployment gate: run synthetic authorization suite; verify every test passes.
-- Do not expose academics_private through Data API; disable Realtime for these tables.
