// Isolated, invitation-only Supabase pilot. No connection until supplied a pilot project.
(function(root,factory){
  if(typeof module==="object"&&module.exports) module.exports=factory(require("./cloud-adapter.js"));
  else root.BellAcademicsPilot=factory(root.BellAcademicsCloud);
})(typeof globalThis!=="undefined"?globalThis:this,function(Cloud){
"use strict";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAIR=/^[0-9a-f]{64}$/;
class PilotError extends Error{constructor(code){super(code);this.name="PilotError";this.code=code}}
const fail=code=>{throw new PilotError(code)};
const id=v=>{if(typeof v!=="string"||!UUID.test(v))fail("invalid_id");return v.toLowerCase()};
async function request(work){
  let r;try{r=await work()}catch(_){fail("unavailable")}
  if(!r||r.error)fail("request_denied");
  return r.data;
}
function connect(createClient,{url,publishableKey,role,storage}){
  if(typeof createClient!=="function"||!["parent","child"].includes(role))fail("invalid_configuration");
  // Deliberately accepts only a hosted Supabase project and browser-safe key.
  if(typeof url!=="string"||!/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(url)||
     typeof publishableKey!=="string"||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey))fail("invalid_configuration");
  if(role==="child"&&(!storage||!["getItem","setItem","removeItem"].every(k=>typeof storage[k]==="function")))fail("storage_required");
  const project=new URL(url).hostname.split(".")[0];
  const auth={storageKey:"bellstuff-acad.pilot."+project+"."+role+".v1",
    persistSession:role==="child",autoRefreshToken:true,detectSessionInUrl:false};
  if(role==="child")auth.storage=storage;
  const client=createClient(url,publishableKey,{auth});
  async function identity(allowMissing=false){
    let r;try{r=await client.auth.getUser()}catch(_){fail("unavailable")}
    if(r?.error&&allowMissing&&r.error.name==="AuthSessionMissingError")return null;
    if(!r||r.error)fail("authorization_unavailable");
    const u=r.data?.user;
    if(!u){if(allowMissing)return null;fail("sign_in_required")}
    if(role==="parent"&&(u.is_anonymous!==false||!u.email_confirmed_at))fail("verified_parent_required");
    if(role==="child"&&u.is_anonymous!==true)fail("anonymous_device_required");
    return {id:id(u.id)};
  }
  async function logout(){await request(()=>client.auth.signOut({scope:"local"}))}
  if(role==="parent"){
    async function family(){
      const u=await identity();
      const row=await request(()=>client.from("acad_families").select("id,owner_id").eq("owner_id",u.id).maybeSingle());
      if(row&&id(row.owner_id)!==u.id)fail("scope_mismatch");
      return row;
    }
    async function ensureFamily(){
      const row=await family();if(row)return row;
      const u=await identity();
      // No upsert: owner_id unique; a concurrent create re-reads after failure.
      try{
        const created=await request(()=>client.from("acad_families").insert({owner_id:u.id}).select("id,owner_id").single());
        if(id(created.owner_id)!==u.id)fail("scope_mismatch");
        return created;
      }catch(e){const found=await family();if(found)return found;throw e}
    }
    async function child(childId){
      const row=await family();if(!row)fail("family_required");
      const data=await request(()=>client.from("acad_children").select("id,family_id,nickname,avatar").eq("family_id",id(row.id)).eq("id",id(childId)).maybeSingle());
      if(!data||id(data.id)!==id(childId)||id(data.family_id)!==id(row.id))fail("child_unavailable");
      return data;
    }
    return Object.freeze({
      identity,logout,ensureFamily,
      async sendCode(email,captchaToken){
        if(await identity(true))fail("already_signed_in");
        if(typeof email!=="string"||!/^\S+@\S+\.\S+$/.test(email)||email.length>254)fail("invalid_email");
        await request(()=>client.auth.signInWithOtp({email,options:{shouldCreateUser:false,...(captchaToken?{captchaToken}:{})}}));
      },
      async verifyCode(email,token){
        if(await identity(true))fail("already_signed_in");
        if(typeof email!=="string"||typeof token!=="string"||!/^\d{6,10}$/.test(token))fail("invalid_code");
        await request(()=>client.auth.verifyOtp({email,token,type:"email"}));
        try{return await identity()}catch(e){await logout().catch(()=>{});throw e}
      },
      async children(){
        const row=await family();if(!row)return [];
        const rows=await request(()=>client.from("acad_children").select("id,family_id,nickname,avatar").eq("family_id",id(row.id)));
        if(!Array.isArray(rows)||rows.some(x=>id(x.family_id)!==id(row.id)))fail("scope_mismatch");
        return rows;
      },
      async addChild(nickname,avatar){
        if(typeof nickname!=="string"||!nickname.trim()||nickname.trim().length>32||!Number.isInteger(avatar)||avatar<1||avatar>12)fail("invalid_profile");
        const row=await ensureFamily();
        return request(()=>client.from("acad_children").insert({family_id:id(row.id),nickname:nickname.trim(),avatar}).select("id,family_id,nickname,avatar").single());
      },
      async assign(childId,subject,plan){
        await child(childId);
        const payload=Cloud.assignmentFromPlan(id(childId),subject,plan);
        return request(()=>client.from("acad_assignments").insert(payload).select().single());
      },
      async issuePairing(childId){
        await child(childId);
        const token=await request(()=>client.rpc("acad_issue_pairing",{p_child_id:id(childId)}));
        if(typeof token!=="string"||!PAIR.test(token))fail("invalid_pairing_response");
        return token; // caller must never store or log this.
      },
      async revoke(childId,accountId){
        await child(childId);
        const rows=await request(()=>client.from("acad_devices").delete().eq("child_id",id(childId)).eq("account_id",id(accountId)).select("account_id"));
        if(!Array.isArray(rows)||rows.length!==1||id(rows[0].account_id)!==id(accountId))fail("device_unavailable");
      }
    });
  }
  let lastScope=null;
  async function paired(){
    const u=await identity();
    const d=await request(()=>client.from("acad_devices").select("account_id,child_id").eq("account_id",u.id).maybeSingle());
    if(!d)return null;
    if(id(d.account_id)!==u.id)fail("scope_mismatch");
    lastScope={accountId:u.id,childId:id(d.child_id)};
    return {...lastScope};
  }
  return Object.freeze({
    identity,paired,
    async pair(token,captchaToken){
      if(typeof token!=="string"||!PAIR.test(token))fail("invalid_pairing_code");
      if(!await identity(true)){
        // No child email or metadata. CAPTCHA is required for a fresh pilot device.
        if(typeof captchaToken!=="string"||!captchaToken)fail("captcha_required");
        await request(()=>client.auth.signInAnonymously({options:{captchaToken}}));
        await identity();
      }
      if(await paired())fail("device_already_paired");
      const childId=id(await request(()=>client.rpc("acad_redeem_pairing",{p_token:token})));
      const scope=await paired();
      if(!scope||scope.childId!==childId)fail("scope_mismatch");
      return scope;
    },
    async learner(){
      const scope=await paired();if(!scope)fail("pairing_required");
      const profile=await request(()=>client.from("acad_children").select("id,nickname,avatar").eq("id",scope.childId).maybeSingle());
      if(!profile||id(profile.id)!==scope.childId)fail("scope_mismatch");
      const assignments=await request(()=>client.from("acad_assignments").select().eq("child_id",scope.childId).eq("active",true));
      if(!Array.isArray(assignments)||assignments.some(a=>id(a.child_id)!==scope.childId))fail("scope_mismatch");
      return {profile,assignments};
    },
    async adapter(clearLearnerCache){
      const scope=await paired();if(!scope)fail("pairing_required");
      return Cloud.createChildAdapter({transport:Cloud.createSupabaseTransport(client),scope,
        queue:Cloud.scopedQueue(storage,scope),clearLearnerCache});
    },
    async disconnect(clearLearnerCache){
      if(typeof clearLearnerCache!=="function")fail("cache_clear_required");
      const u=await identity();
      const scope=await paired()||lastScope;
      if(!scope||scope.accountId!==u.id)fail("known_scope_required");
      Cloud.scopedQueue(storage,scope).clear();
      await clearLearnerCache(scope);
      await logout();lastScope=null;
    }
  });
}
return Object.freeze({connect,PilotError});
});
