"use strict";
const assert=require("node:assert/strict");
const Pilot=require("../pilot-auth.js");
const P="11111111-1111-4111-8111-111111111111", D="22222222-2222-4222-8222-222222222222",
 F="33333333-3333-4333-8333-333333333333", C="44444444-4444-4444-8444-444444444444",
 OTHER="55555555-5555-4555-8555-555555555555", TOKEN="a".repeat(64);
const storage={getItem:()=>null,setItem(){},removeItem(){}};
const config={url:"https://pilotproject.supabase.co",publishableKey:"sb_publishable_example",storage};
const ok=data=>({data,error:null});
const parent={id:P,is_anonymous:false,email_confirmed_at:"2027-01-01"};
const anon={id:D,is_anonymous:true};
function fixture(user=null){
 const calls=[], rows={acad_families:[],acad_children:[],acad_assignments:[],acad_devices:[]};
 let options;
 const auth={
  getUser:async()=>user?ok({user}):{error:{name:"AuthSessionMissingError"}},
  signInWithOtp:async arg=>{calls.push(["otp",arg]);return ok(null)},
  verifyOtp:async arg=>{calls.push(["verify",arg]);user=parent;return ok(null)},
  signInAnonymously:async arg=>{calls.push(["anonymous",arg]);user=anon;return ok(null)},
  signOut:async arg=>{calls.push(["logout",arg]);user=null;return ok(null)}
 };
 function from(table){
   let filters=[],op="select",payload;
   const q={select(){return q},eq(k,v){filters.push([k,v]);return q},insert(p){op="insert";payload=p;return q},delete(){op="delete";return q},maybeSingle(){return finish(true)},single(){return finish(true)},then(resolve,reject){return finish(false).then(resolve,reject)}};
   async function finish(single){
     calls.push([table,op,filters,payload]);
     let found=rows[table].filter(x=>filters.every(([k,v])=>x[k]===v));
     if(op==="insert"){const r={id:table==="acad_families"?F:C,...payload};rows[table].push(r);found=[r]}
     if(op==="delete")rows[table]=rows[table].filter(x=>!found.includes(x));
     return ok(single?found[0]??null:found);
   }
   return q;
 }
 const rpc=async(name,args)=>{calls.push([name,args]);if(name==="acad_issue_pairing")return ok(TOKEN);
 if(name==="acad_redeem_pairing"){rows.acad_devices.push({account_id:D,child_id:C});return ok(C)}throw Error("unexpected")};
 function createClient(url,key,o){options=o;return {auth,from,rpc}}
 return {createClient,calls,rows,get options(){return options},setUser(u){user=u}};
}
(async()=>{
 let f=fixture();const p=Pilot.connect(f.createClient,{...config,role:"parent"});
 assert.equal(f.options.auth.persistSession,false);assert.equal(f.options.auth.detectSessionInUrl,false);
 assert.match(f.options.auth.storageKey,/\.parent\.v1$/);
 assert.throws(()=>Pilot.connect(f.createClient,{...config,role:"parent",publishableKey:"sb_secret_no"}),/invalid_configuration/);
 assert.throws(()=>Pilot.connect(f.createClient,{...config,role:"parent",url:"https://pilotproject.supabase.co.evil.example"}),/invalid_configuration/);
 await assert.rejects(p.ensureFamily(),/authorization_unavailable/);
 await p.sendCode("parent@example.invalid");
 assert.equal(f.calls.find(x=>x[0]==="otp")[1].options.shouldCreateUser,false);
 await p.verifyCode("parent@example.invalid","123456");assert.equal((await p.identity()).id,P);
 assert.equal((await p.ensureFamily()).id,F);await p.ensureFamily();assert.equal(f.rows.acad_families.length,1);
 await p.addChild("Demo Fox",1);assert.equal((await p.children())[0].nickname,"Demo Fox");
 const assigned=await p.assign(C,"math",{mathGrade:4,mathCount:10,mathMode:"practice",mathFocus:"mixed"});
 assert.equal(assigned.child_id,C);assert.equal(assigned.grade,4);assert.equal(assigned.question_count,10);
 await assert.rejects(p.assign(OTHER,"math",{mathGrade:4,mathCount:10,mathFocus:"mixed"}),/child_unavailable/);
 await assert.rejects(p.issuePairing(OTHER),/child_unavailable/);
 assert.equal(await p.issuePairing(C),TOKEN);
 f.rows.acad_devices.push({account_id:D,child_id:C});await p.revoke(C,D);assert.equal(f.rows.acad_devices.length,0);
 f.setUser(anon);await assert.rejects(p.children(),/verified_parent_required/);f.setUser({...parent,email_confirmed_at:null});await assert.rejects(p.children(),/verified_parent_required/);
 f=fixture();const c=Pilot.connect(f.createClient,{...config,role:"child"});
 assert.equal(f.options.auth.persistSession,true);assert.equal(f.options.auth.storage,storage);assert.match(f.options.auth.storageKey,/\.child\.v1$/);
 await assert.rejects(c.pair("short"),/invalid_pairing_code/);
 await assert.rejects(c.pair(TOKEN),/captcha_required/);
 assert.equal(f.calls.length,0);
 assert.deepEqual(await c.pair(TOKEN,"synthetic-captcha"),{accountId:D,childId:C});
 assert.deepEqual(f.calls.find(x=>x[0]==="anonymous")[1],{options:{captchaToken:"synthetic-captcha"}});
 assert.equal(f.calls.filter(x=>x[0]==="acad_redeem_pairing").length,1);
 await assert.rejects(c.pair(TOKEN,"synthetic-captcha"),/device_already_paired/);
 f.rows.acad_children.push({id:C,nickname:"Demo Fox",avatar:1},{id:OTHER,nickname:"Demo Owl",avatar:2});
 f.rows.acad_assignments.push({child_id:C,active:true},{child_id:C,active:false},{child_id:OTHER,active:true});
 const view=await c.learner();assert.equal(view.profile.nickname,"Demo Fox");assert.equal(view.assignments.length,1);
 assert.equal(typeof (await c.adapter(()=>{})).save,"function");
 f.rows.acad_devices.length=0;
 assert.equal(await c.paired(),null);
 let cleared;await c.disconnect(s=>{cleared=s});assert.deepEqual(cleared,{accountId:D,childId:C});
 assert.equal(f.calls.find(x=>x[0]==="logout")[1].scope,"local");
 f.setUser(parent);await assert.rejects(c.pair(TOKEN,"captcha"),/anonymous_device_required/);
 assert.equal(f.calls.filter(x=>x[0]==="acad_redeem_pairing").length,1);
 console.log("PASS: invitation-only OTP, verified parent role, separate SDK storage, family scope, one-time pairing request, CAPTCHA gate, child scope, adapter wiring, revocation request and scoped logout (mock SDK only).");
})().catch(e=>{console.error(e);process.exitCode=1});
