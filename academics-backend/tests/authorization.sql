-- Run AFTER 001_academics.sql in a throwaway Supabase clone/local project.
-- Everything rolls back; use only these synthetic accounts.
begin;
-- Fixed IDs are deliberately synthetic. Never run against a real project's auth.users.
insert into auth.users(id,aud,role,email,is_anonymous) values
 ('10000000-0000-4000-8000-000000000001','authenticated','authenticated','acad-test-parent-a@example.invalid',false),
 ('10000000-0000-4000-8000-000000000002','authenticated','authenticated','acad-test-parent-b@example.invalid',false),
 ('10000000-0000-4000-8000-000000000003','authenticated','authenticated',null,true),
 ('10000000-0000-4000-8000-000000000004','authenticated','authenticated',null,true),
 ('10000000-0000-4000-8000-000000000005','authenticated','authenticated',null,true);
insert into public.acad_families(id,owner_id) values
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001'),
 ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002');
insert into public.acad_children(id,family_id,nickname) values
 ('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Learner A'),
 ('30000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001','Sibling A'),
 ('30000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000002','Learner B');
insert into public.acad_assignments(id,child_id,subject,grade,mode,question_count) values
 ('40000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','math',3,'practice',1),
 ('40000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','math',3,'practice',1),
 ('40000000-0000-4000-8000-000000000003','30000000-0000-4000-8000-000000000003','english',4,'daily_mix',1);

create temp table acad_test_scratch(k int) on commit drop;
create function pg_temp.must(ok boolean, label text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'FAIL: %',label; end if; raise notice 'PASS: %',label; end $$;
create function pg_temp.err(q text, wanted text, label text) returns void language plpgsql as $$
declare actual text;
begin
  begin execute q;
  exception when others then get stacked diagnostics actual=returned_sqlstate; end;
  perform pg_temp.must(actual=wanted,label||' (expected '||wanted||', got '||coalesce(actual,'no error')||')');
end $$;
create function pg_temp.identity(uid text,is_anon boolean) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub',uid,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated','is_anonymous',is_anon)::text,true);
end $$;
create function pg_temp.state(v text default '6',correct boolean default true,attempts integer default 1,first_correct boolean default null) returns jsonb language sql immutable as $
select jsonb_build_object('engine','math.v1','seed','synthetic-01','index',1,'responses',
  jsonb_build_array(jsonb_build_object('question_id','q1','answer',v,'attempts',attempts,'first_correct',coalesce(first_correct,correct),'correct',correct)));
$$;

-- Parent A owns only their family, both siblings' assignments, never family B.
set local role authenticated;
select pg_temp.identity('10000000-0000-4000-8000-000000000001',false);
select pg_temp.must((select count(*)=1 from public.acad_families),'A sees only own family');
select pg_temp.must((select count(*)=2 from public.acad_children),'A sees two children');
select pg_temp.must((select count(*)=2 from public.acad_assignments),'A sees two assignments');
select pg_temp.must((select count(*)=0 from public.acad_children where id='30000000-0000-4000-8000-000000000003'),'cross-family child invisible');
select pg_temp.err($q$insert into public.acad_children(family_id,nickname) values('20000000-0000-4000-8000-000000000002','no')$q$,'42501','denied adding child to B');
select pg_temp.err($q$update public.acad_assignments set grade=8 where id='40000000-0000-4000-8000-000000000001'$q$,'42501','assignment config immutable (column grant)');
select pg_temp.err($q$select public.acad_issue_pairing('30000000-0000-4000-8000-000000000003')$q$,'42501','foreign child pair denied');
select pg_temp.err($q$select public.acad_save_session('40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001',0,pg_temp.state(),true)$q$,'42501','parent cannot submit as child');
select set_config('acad.test.token',public.acad_issue_pairing('30000000-0000-4000-8000-000000000001'),true);

-- Unpaired anonymous authenticated device sees nothing, cannot create family.
select pg_temp.identity('10000000-0000-4000-8000-000000000003',true);
select pg_temp.must((select count(*)=0 from public.acad_children),'unpaired device sees zero children');
select pg_temp.err($q$insert into public.acad_families(owner_id) values('10000000-0000-4000-8000-000000000003')$q$,'42501','anonymous cannot create family');
select pg_temp.err($q$insert into public.acad_devices(account_id,child_id) values('10000000-0000-4000-8000-000000000003','30000000-0000-4000-8000-000000000001')$q$,'42501','cannot self-enroll by direct insert');
select pg_temp.must(public.acad_redeem_pairing(current_setting('acad.test.token'))='30000000-0000-4000-8000-000000000001'::uuid,'correct token enrolls assigned child');
select pg_temp.must((select count(*)=1 from public.acad_children),'child sees one profile only');
select pg_temp.must((select count(*)=0 from public.acad_families),'child sees no parent family record');
select pg_temp.must((select count(*)=1 from public.acad_assignments),'child sees own assignment only');
select pg_temp.must((select count(*)=1 from public.acad_devices),'child sees own pairing');
select pg_temp.err($q$select public.acad_issue_pairing('30000000-0000-4000-8000-000000000001')$q$,'42501','child cannot issue pairing');
select pg_temp.err($q$insert into public.acad_assignments(child_id,subject,grade,mode,question_count) values('30000000-0000-4000-8000-000000000001','math',3,'practice',1)$q$,'42501','child cannot configure assignments');
select pg_temp.err($q$select public.acad_save_session('40000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000001',0,pg_temp.state(),true)$q$,'42501','child cannot write sibling');
select pg_temp.err($q$select public.acad_save_session('40000000-0000-4000-8000-000000000003','50000000-0000-4000-8000-000000000001',0,pg_temp.state(),true)$q$,'42501','child cannot write foreign family');
select pg_temp.err($q$insert into public.acad_sessions(assignment_id,client_session_id,state) values('40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001',pg_temp.state())$q$,'42501','direct session write denied');
select pg_temp.err($q$select public.acad_save_session('40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001',0,pg_temp.state()||'{"raw_image":"not allowed"}',false)$q$,'42501','arbitrary payload keys denied');
select pg_temp.must((public.acad_save_session('40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001',0,pg_temp.state('5',false),false)).revision=1,'child creates resume checkpoint');
select pg_temp.must((public.acad_save_session('40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001',0,pg_temp.state('5',false),false)).revision=1,'lost response retry not duplicated');
select pg_temp.err($q$select public.acad_save_session('40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001',0,pg_temp.state(),true)$q$,'40001','stale divergent write denied');
select pg_temp.err($q$select public.acad_save_session('40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001',1,pg_temp.state('5',false),true)$q$,'22023','incomplete correction cannot complete');
select pg_temp.err($q$select public.acad_save_session('40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001',1,pg_temp.state('5',false)||'{"seed":"changed"}',false)$q$,'22023','seed cannot change');
select pg_temp.err($q$select public.acad_save_session('40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001',1,pg_temp.state('5',false)||'{"engine":"other.v1"}',false)$q$,'22023','engine cannot change');
select pg_temp.err($q$select public.acad_save_session('40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001',1,pg_temp.state('5',false,0,false),false)$q$,'22023','attempt counter cannot regress');
select pg_temp.err($q$select public.acad_save_session('40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001',1,pg_temp.state()||'{"responses":[]}',false)$q$,'22023','cannot erase attempted response');
select pg_temp.err($q$select public.acad_save_session('40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001',1,pg_temp.state('6',true,2,true),true)$q$,'22023','cannot rewrite first-attempt result');
select pg_temp.must((public.acad_save_session('40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001',1,pg_temp.state('6',true,2,false),true)).revision=2,'child completes session');
select pg_temp.must((public.acad_save_session('40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001',1,pg_temp.state('6',true,2,false),true)).revision=2,'completion exact retry idempotent');
select pg_temp.err($q$select public.acad_save_session('40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001',2,pg_temp.state('7'),true)$q$,'40001','completed session immutable');

-- Second anonymous device cannot use already-consumed token.
select pg_temp.identity('10000000-0000-4000-8000-000000000004',true);
select pg_temp.err($q$select public.acad_redeem_pairing(current_setting('acad.test.token'))$q$,'42501','one-time token cannot replay');
select pg_temp.must((select count(*)=0 from public.acad_sessions),'unpaired cannot read session');

-- Parent B cannot read/write A. Parent A can import completed history without overwrite.
select pg_temp.identity('10000000-0000-4000-8000-000000000002',false);
select pg_temp.must((select count(*)=0 from public.acad_sessions),'B cannot read A progress');
select pg_temp.err($q$select public.acad_import_completed('40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000002',pg_temp.state())$q$,'42501','B cannot import into A');
select pg_temp.identity('10000000-0000-4000-8000-000000000001',false);
select pg_temp.must((select count(*)=1 from public.acad_sessions),'A sees child completion');
select pg_temp.err($q$select public.acad_import_completed('40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000005',pg_temp.state('5',false))$q$,'22023','incomplete history cannot import as complete');
select pg_temp.must((public.acad_import_completed('40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000002',pg_temp.state())).imported,'A explicitly imports');
select pg_temp.must((public.acad_import_completed('40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000002',pg_temp.state())).revision=1,'same import idempotent');
select pg_temp.err($q$select public.acad_import_completed('40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000002',pg_temp.state('9'))$q$,'40001','different payload cannot replace prior import');
update public.acad_assignments set active=false where id='40000000-0000-4000-8000-000000000001';
select pg_temp.identity('10000000-0000-4000-8000-000000000003',true);
select pg_temp.err($q$select public.acad_save_session('40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000006',0,pg_temp.state(),true)$q$,'42501','disabled assignment rejects new saves');
select pg_temp.identity('10000000-0000-4000-8000-000000000001',false);
update public.acad_assignments set active=true where id='40000000-0000-4000-8000-000000000001';
delete from public.acad_devices where account_id='10000000-0000-4000-8000-000000000003';
select pg_temp.identity('10000000-0000-4000-8000-000000000003',true);
select pg_temp.must((select count(*)=0 from public.acad_sessions),'revocation stops reads without fresh JWT');
select pg_temp.err($q$select public.acad_save_session('40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000003',0,pg_temp.state(),true)$q$,'42501','revocation stops writes without fresh JWT');

-- Expired token never enrolls. Unauthenticated publishable-key caller denied.
reset role;
insert into academics_private.pair_tokens(token_hash,child_id,expires_at)
 values(extensions.digest(repeat('1',64),'sha256'),'30000000-0000-4000-8000-000000000001',now()-interval '1 minute');
set local role authenticated;
select pg_temp.identity('10000000-0000-4000-8000-000000000005',true);
select pg_temp.err($q$select public.acad_redeem_pairing(repeat('1',64))$q$,'42501','expired pairing denied');
reset role;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
select set_config('request.jwt.claims','{"role":"anon"}',true);
select pg_temp.err($q$select * from public.acad_children$q$,'42501','unauthenticated table denied');
select pg_temp.err($q$select public.acad_issue_pairing('30000000-0000-4000-8000-000000000001')$q$,'42501','unauthenticated RPC denied');
reset role;
-- Cascade deletion checked as owner, then postgres inspection; auth identity deletion separate.
set local role authenticated;
select pg_temp.identity('10000000-0000-4000-8000-000000000001',false);
delete from public.acad_families where id='20000000-0000-4000-8000-000000000001';
reset role;
select pg_temp.must((select count(*)=0 from public.acad_children where family_id='20000000-0000-4000-8000-000000000001'),'family removal cascades profiles');
select pg_temp.must((select count(*)=0 from public.acad_sessions where assignment_id='40000000-0000-4000-8000-000000000001'),'family removal cascades progress');
select pg_temp.must((select count(*)=1 from public.acad_families where id='20000000-0000-4000-8000-000000000002'),'other family unaffected');
rollback;
