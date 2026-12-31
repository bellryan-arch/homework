/* BellStuff Academics cloud client boundary — offline implementation scaffold.
 * Requires a separately authenticated ANONYMOUS child Supabase client and a
 * verified, parent-paired device scope. Does not sign in, redeem tokens, or
 * create accounts. All authorization remains on the backend.
 */
(function(root,factory){
  if(typeof module==="object"&&module.exports)module.exports=factory(require("./cloud-engine.js"));
  else root.BellAcademicsCloud=factory(root.BellAcademicsEngine);
})(typeof globalThis!=="undefined"?globalThis:this,function(Engine){
"use strict";
if(!Engine)throw Error("Load cloud-engine.js first");
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UUID4=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MATH={adaptive:"adaptive",mixed:"mixed",word:"word_problems",addsub:"add_subtract",muldiv:"multiply_divide",decimals:"decimals",fractions:"fractions",percents:"percents",orderops:"order_of_operations"};
const ENGLISH={mixed:"daily_mix",editing:"fix_sentence",vocabulary:"word_power",reading:"reading_sprint",spelling:"spelling_studio"};
const COLUMNS="id,child_id,subject,grade,mode,focus,question_count,session_minutes,active";
const SESSION_COLUMNS="assignment_id,client_session_id,revision,state,completed,imported,updated_at,completed_at";
const KEYS=["engine","seed","index","responses"];
const RESPONSE_KEYS=["question_id","answer","attempts","first_correct","correct"];
const PAYLOAD_KEYS=["p_assignment_id","p_session_id","p_expected_revision","p_state","p_completed"];
function fail(s){throw Error(s)}
function exactKeys(o,keys){return !!o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k))}
function clone(o){return JSON.parse(JSON.stringify(o))}
function validId(x,version4=false){if(typeof x!=="string"||!(version4?UUID4:UUID).test(x))fail("Invalid identifier");return x.toLowerCase()}
function integer(x,min,max,label){if(!Number.isSafeInteger(x)||x<min||x>max)fail("Invalid "+label);return x}
function canonical(o){if(Array.isArray(o))return "["+o.map(canonical).join(",")+"]";if(o&&typeof o==="object")return "{"+Object.keys(o).sort().map(k=>JSON.stringify(k)+":"+canonical(o[k])).join(",")+"}";return JSON.stringify(o)}
function same(a,b){return canonical(a)===canonical(b)}
function byteSize(s){return typeof TextEncoder!=="undefined"?new TextEncoder().encode(s).length:encodeURIComponent(s).replace(/%[0-9A-F]{2}|./g,"x").length}
function assignmentFields(row){
  if(!row||typeof row!=="object")fail("Invalid assignment");
  const out={child_id:validId(row.child_id),subject:row.subject,grade:integer(row.grade,1,8,"grade"),mode:row.mode,focus:row.focus,question_count:integer(row.question_count,1,80,"question count"),session_minutes:integer(row.session_minutes,0,120,"session minutes")};
  if(out.subject==="math"&&["practice","test"].includes(out.mode)&&Object.hasOwn(Engine.MATH_FOCUS,out.focus))return out;
  if(out.subject==="english"&&out.grade>=3&&out.grade<=6&&Object.hasOwn(Engine.ENGLISH_MODE,out.mode)&&out.focus==="adaptive")return out;
  fail("Invalid assignment mode or focus");
}
function assignmentRow(row){const out=assignmentFields(row);if(typeof row.active!=="boolean")fail("Invalid assignment active state");return {...out,id:validId(row.id),active:row.active}}
function assignmentFromPlan(childId,subject,profile){
  if(!profile||typeof profile!=="object")fail("Invalid learning plan");
  if(subject==="math")return assignmentFields({child_id:childId,subject,grade:Number(profile.mathGrade),mode:profile.mathMode==="test"?"test":profile.mathMode==="practice"||!profile.mathMode?"practice":null,focus:MATH[profile.mathFocus],question_count:Number(profile.mathCount),session_minutes:0});
  if(subject==="english"){
    if(profile.englishMode==="spelling"&&String(profile.spelling||"").trim())fail("Cloud spelling does not support custom lists; keep custom spelling local");
    return assignmentFields({child_id:childId,subject,grade:Number(profile.englishGrade),mode:ENGLISH[profile.englishMode],focus:"adaptive",question_count:Number(profile.englishCount),session_minutes:0});
  }
  fail("Invalid subject");
}
function planFromAssignment(row){
  const a=assignmentRow(row);
  if(a.subject==="math")return {mathGrade:a.grade,mathMode:a.mode,mathFocus:Engine.MATH_FOCUS[a.focus],mathCount:a.question_count,mathOn:a.active,mathAssignmentId:a.id};
  return {englishGrade:a.grade,englishMode:Engine.ENGLISH_MODE[a.mode],englishCount:a.question_count,englishOn:a.active,englishAssignmentId:a.id};
}
function newUUID(){
  if(typeof crypto==="undefined"||!crypto.randomUUID)fail("Secure UUID source unavailable");
  return crypto.randomUUID();
}
function createDraft(row,stats,entropy,sessionId){
  const a=assignmentRow(row);if(!a.active)fail("Assignment inactive");
  if(a.session_minutes!==0)fail("Timed assignments not supported by this scaffold");
  const engine=Engine.ENGINE[a.subject],seed=Engine.createSeed(a,stats,entropy),questions=Engine.generate(a,engine,seed),n=questions.length;
  return {assignment:a,sessionId:validId(sessionId===undefined?newUUID():sessionId,true),revision:0,engine,seed,index:0,questions,answers:Array(n).fill(""),attempts:Array(n).fill(0),results:Array(n).fill(""),firstCorrect:Array(n).fill(false),completed:false,imported:false,assessmentSubmitted:false};
}
function normalizeAnswer(question,value){
  if(typeof value!=="string")fail("Answer must be text");
  // Curated exercise response only; no custom word list, passage, scratch or
  // arbitrary record. Case/punctuation are preserved for editing/spelling.
  let answer=Engine.normalize(value);
  if(Array.from(answer).length>256)fail("Answer exceeds cloud limit; not uploaded");
  if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(answer))fail("Unsupported answer characters");
  if(question.kind==="math"){
    // Permit incomplete numeric drafts such as '-' or '1/' while excluding
    // prose, URLs, scientific notation and identifiers from numeric exercises.
    answer=answer.replace(/\s+/g,"");
    if(!/^[0-9+./-]*$/.test(answer))fail("Math response contains nonnumeric text; not uploaded");
  }else if(question.options&&answer&&!question.options.includes(answer)){
    // Preserve the exact option from the pinned bank; normalize only text.
    const original=question.options.find(x=>Engine.normalize(x)===answer);
    if(!original)fail("Unknown answer option");
    answer=original;
  }
  return answer;
}
function shapeDraft(d){
  const a=assignmentRow(d.assignment),n=a.question_count;
  if(!Array.isArray(d.questions)||!Array.isArray(d.answers)||!Array.isArray(d.attempts)||!Array.isArray(d.results)||!Array.isArray(d.firstCorrect)||[d.questions,d.answers,d.attempts,d.results,d.firstCorrect].some(x=>x.length!==n))fail("Invalid draft length");
  validId(d.sessionId,true);integer(d.revision,0,1000000,"revision");integer(d.index,0,n-1,"question index");
  if(typeof d.completed!=="boolean"||typeof d.imported!=="boolean"||typeof d.assessmentSubmitted!=="boolean")fail("Invalid draft status");
  const questions=Engine.generate(a,d.engine,d.seed);
  if(!same(d.questions,questions))fail("Question set differs from the pinned deterministic engine");
  return {a,n,questions};
}
function setAnswer(d,index,value){
  const {n,questions}=shapeDraft(d);integer(index,0,n-1,"answer index");
  if(d.completed||d.imported||d.results[index]==="correct")fail("Session or answer is immutable");
  d.answers[index]=normalizeAnswer(questions[index],value);return d;
}
function moveIndex(d,index){const {n}=shapeDraft(d);if(d.completed||d.imported)fail("Session immutable");d.index=integer(index,0,n-1,"question index");return d}
function markOne(d,index){
  if(d.results[index]==="correct")return;
  const answer=normalizeAnswer(d.questions[index],d.answers[index]);
  if(!answer.trim())fail("Answer is blank");
  if(d.attempts[index]>=100)fail("Attempt limit reached; start a new session deliberately");
  d.answers[index]=answer;d.attempts[index]++;
  const ok=Engine.matches(d.questions[index],answer);
  if(d.attempts[index]===1)d.firstCorrect[index]=ok;
  d.results[index]=ok?"correct":"wrong";
}
function finishIfCorrect(d){d.completed=d.results.every(x=>x==="correct");return d}
function checkAnswer(d,index){
  const {a,n}=shapeDraft(d);integer(index,0,n-1,"answer index");
  if(d.completed||d.imported)fail("Session immutable");
  if(a.subject==="math"&&a.mode==="test"&&!d.assessmentSubmitted)fail("Submit the full first attempt before corrections");
  markOne(d,index);return finishIfCorrect(d);
}
function submitAssessment(d){
  const {a,n}=shapeDraft(d);
  if(a.subject!=="math"||a.mode!=="test"||d.assessmentSubmitted||d.completed||d.imported||d.attempts.some(x=>x!==0))fail("Assessment already submitted or unavailable");
  // Validate every response first; do not produce a partially submitted
  // assessment if a later answer is missing or invalid.
  for(let i=0;i<n;i++)if(!normalizeAnswer(d.questions[i],d.answers[i]).trim())fail("Answer every assessment question before submit");
  d.assessmentSubmitted=true;for(let i=0;i<n;i++)markOne(d,i);
  return finishIfCorrect(d);
}
function serialize(d){
  const {a,n,questions}=shapeDraft(d);
  if(d.imported)fail("Imported history is immutable");
  const responses=[];
  for(let i=0;i<n;i++){
    const answer=normalizeAnswer(questions[i],d.answers[i]),attempts=integer(d.attempts[i],0,100,"attempt count"),correct=d.results[i]==="correct",first=d.firstCorrect[i];
    if(!["","wrong","correct"].includes(d.results[i])||typeof first!=="boolean"||(attempts===0&&d.results[i]!=="")||(attempts>0&&d.results[i]==="")||(correct&&(!attempts||!Engine.matches(questions[i],answer)))||(first!==!!(correct&&attempts===1)))fail("Inconsistent response progress");
    if(attempts||answer)responses.push({question_id:questions[i].question_id,answer,attempts,first_correct:first,correct});
  }
  if(a.subject==="math"&&a.mode==="test"&&((d.assessmentSubmitted&&d.attempts.some(x=>x<1))||(!d.assessmentSubmitted&&d.attempts.some(x=>x>0))))fail("Partial assessment submission");
  if(d.completed!==d.results.every(x=>x==="correct"))fail("Invalid completion flag");
  const state={engine:d.engine,seed:d.seed,index:d.index,responses};
  // Server's JSONB textual serialization adds separators; keep a margin.
  if(byteSize(JSON.stringify(state))>60000)fail("Session state is too large; not uploaded");
  return {p_assignment_id:a.id,p_session_id:d.sessionId,p_expected_revision:d.revision,p_state:state,p_completed:d.completed};
}
function restore(row,assignment){
  const a=assignmentRow(assignment);
  if(!row||validId(row.assignment_id)!==a.id)fail("Session assignment mismatch");
  let id=validId(row.client_session_id,row.imported!==true);
  const revision=integer(row.revision,1,1000001,"server revision");
  if(typeof row.completed!=="boolean"||typeof row.imported!=="boolean")fail("Invalid server status");
  if(row.imported)fail("Historical imports cannot be resumed as deterministic sessions; show summary only");
  const state=row.state;
  if(!exactKeys(state,KEYS)||!Array.isArray(state.responses)||state.responses.length>a.question_count)fail("Invalid server state");
  integer(state.index,0,a.question_count,"question index");
  if(byteSize(JSON.stringify(state))>65536)fail("Invalid server state size");
  const questions=Engine.generate(a,state.engine,state.seed),n=questions.length,answers=Array(n).fill(""),results=Array(n).fill(""),attempts=Array(n).fill(0),firstCorrect=Array(n).fill(false),seen=new Set();
  for(const r of state.responses){
    if(!exactKeys(r,RESPONSE_KEYS)||typeof r.answer!=="string"||typeof r.first_correct!=="boolean"||typeof r.correct!=="boolean")fail("Invalid server response");
    const i=questions.findIndex(q=>q.question_id===r.question_id);
    if(i<0||seen.has(i))fail("Unknown or duplicate question identifier");
    seen.add(i);
    const normalized=normalizeAnswer(questions[i],r.answer);
    if(normalized!==r.answer)fail("Server answer not normalized");
    attempts[i]=integer(r.attempts,0,100,"server attempts");answers[i]=r.answer;firstCorrect[i]=r.first_correct;
    if(r.correct&&(!attempts[i]||!Engine.matches(questions[i],r.answer)))fail("Invalid server correctness");
    if(r.first_correct!==!!(r.correct&&attempts[i]===1))fail("Invalid first-attempt flag");
    results[i]=r.correct?"correct":attempts[i]?"wrong":"";
  }
  const assessmentSubmitted=a.subject==="math"&&a.mode==="test"&&attempts.every(x=>x>=1);
  if(a.subject==="math"&&a.mode==="test"&&!assessmentSubmitted&&attempts.some(x=>x>0))fail("Partial server assessment");
  if(row.completed!==results.every(x=>x==="correct"))fail("Invalid server completion");
  return {assignment:a,sessionId:id,revision,engine:state.engine,seed:state.seed,index:Math.min(state.index,n-1),questions,answers,attempts,results,firstCorrect,completed:row.completed,savedCompleted:row.completed,imported:false,assessmentSubmitted};
}
function queueKey(scope){return "bellstuff-acad.queue.v1."+validId(scope.accountId)+"."+validId(scope.childId)}
function scopedQueue(storage,scope){
  if(!storage||typeof storage.getItem!=="function"||typeof storage.setItem!=="function"||typeof storage.removeItem!=="function")fail("Durable storage adapter required");
  const key=queueKey(scope),read=()=>{const s=storage.getItem(key);if(!s)return {};const x=JSON.parse(s);if(!x||typeof x!=="object"||Array.isArray(x))fail("Corrupt pending queue");return x},write=obj=>storage.setItem(key,JSON.stringify(obj)),recordKey=(a,s)=>validId(a)+"/"+validId(s,true);
  const get=(a,s)=>{const row=read()[recordKey(a,s)];return row?clone(row):null};
  function put(record){if(!record||!["pending","conflict"].includes(record.status)||!exactKeys(record.payload,PAYLOAD_KEYS))fail("Invalid queue record");const p=record.payload,o=read();o[recordKey(p.p_assignment_id,p.p_session_id)]=clone(record);write(o)}
  function remove(a,s){const o=read();delete o[recordKey(a,s)];if(!Object.keys(o).length)storage.removeItem(key);else write(o)}
  return Object.freeze({get,put,remove,clear:()=>storage.removeItem(key),key});
}
class TransportError extends Error{constructor(code){super("Academics transport did not complete");this.code=typeof code==="string"?code:"network_error"}}
async function unwrap(query){let r;try{r=await query}catch(_){throw new TransportError("network_error")}if(r?.error)throw new TransportError(String(r.error.code||r.error.status||"NETWORK_ERROR"));if(!r||!Object.hasOwn(r,"data"))throw new TransportError("protocol_error");return r.data}
function createSupabaseTransport(client){
  if(!client?.auth?.getUser||!client?.from||!client?.rpc)fail("Authenticated SDK client required");
  return Object.freeze({
    async identity(){let r;try{r=await client.auth.getUser()}catch(_){throw new TransportError("network_error")}if(r?.error){const code=String(r.error.code||r.error.status||"network_error");if(r.error.name==="AuthSessionMissingError"||authCode(code)||code==="403")return null;throw new TransportError(code)}return r?.data?.user?{id:r.data.user.id,is_anonymous:r.data.user.is_anonymous}:null},
    async device(){return unwrap(client.from("acad_devices").select("account_id,child_id").maybeSingle())},
    async assignment(id){return unwrap(client.from("acad_assignments").select(COLUMNS).eq("id",validId(id)).maybeSingle())},
    async session(a,s){return unwrap(client.from("acad_sessions").select(SESSION_COLUMNS).eq("assignment_id",validId(a)).eq("client_session_id",validId(s)).maybeSingle())},
    async save(payload){const r=await unwrap(client.rpc("acad_save_session",payload));return Array.isArray(r)&&r.length===1?r[0]:r}
  });
}
function codeOf(e){return String(e?.code||"network_error")}
function authCode(code){return ["401","PGRST301","bad_jwt","session_not_found","no_authorization","invalid_jwt"].includes(code)}
function result(status,extra={}){return {status,...extra}}
function createChildAdapter({transport,scope,queue,clearLearnerCache}){
  if(!transport||!["identity","device","assignment","session","save"].every(k=>typeof transport[k]==="function")||!queue||!["get","put","remove","clear"].every(k=>typeof queue[k]==="function")||typeof clearLearnerCache!=="function")fail("Child transport, scoped durable queue and cache clearing callback required");
  const accountId=validId(scope.accountId),childId=validId(scope.childId);
  if(queue.key!==queueKey({accountId,childId}))fail("Queue scope mismatch");
  let blocked=false,busy=false;
  async function lose(status){blocked=true;let cleared=true;try{queue.clear()}catch(_){cleared=false}try{await clearLearnerCache({accountId,childId})}catch(_){cleared=false}return result(status,{requiresPairing:true,cacheCleared:cleared})}
  async function authorize(assignmentId,allowInactive=false){
    if(blocked)return result("authorization_lost",{requiresPairing:true});
    try{
      const identity=await transport.identity();
      if(!identity||identity.is_anonymous!==true||!UUID.test(String(identity.id))||String(identity.id).toLowerCase()!==accountId)return lose("authorization_lost");
      const device=await transport.device();
      if(!device||!UUID.test(String(device.account_id))||!UUID.test(String(device.child_id))||String(device.account_id).toLowerCase()!==accountId||String(device.child_id).toLowerCase()!==childId)return lose("revoked");
      const raw=await transport.assignment(validId(assignmentId));
      if(!raw)return result("assignment_unavailable");
      const a=assignmentRow(raw);if(a.child_id!==childId)return result("assignment_unavailable");
      if(!a.active&&!allowInactive)return result("inactive_assignment");
      return result("authorized",{assignment:a});
    }catch(e){const code=codeOf(e);if(authCode(code)||code==="42501")return lose("authorization_lost");return result("offline_or_unavailable")}
  }
  async function serverSession(a,s){const raw=await transport.session(a.id,s);return raw?restore(raw,a):null}
  async function start(id,stats,bytes,sessionId){
    const access=await authorize(id);if(access.status!=="authorized")return access;
    try{return result("started",{draft:createDraft(access.assignment,stats,bytes,sessionId)})}catch(_){return result("unsupported_assignment")}
  }
  async function resume(id,s){
    const access=await authorize(id,true);if(access.status!=="authorized")return access;
    try{const draft=await serverSession(access.assignment,s);if(!draft)return result("session_not_found");return result(!access.assignment.active||draft.completed?"read_only":"resumed",{draft})}
    catch(e){if(authCode(codeOf(e)))return lose("authorization_lost");if(codeOf(e)==="42501"){const now=await authorize(id,true);if(now.status!=="authorized")return now}return result("resume_blocked")}
  }
  async function flush(aid,sid){
    if(blocked)return result("authorization_lost",{requiresPairing:true});
    if(busy)return result("write_in_progress");
    busy=true;
    try{
      let record;try{record=queue.get(aid,sid)}catch(_){return result("queue_error")}
      if(!record)return result("no_pending_write");
      if(record.status==="conflict")return result("conflict",{requiresResolution:true});
      const access=await authorize(aid);
      if(access.status!=="authorized")return access;
      const a=access.assignment,p=record.payload;
      // Validate persisted payload after reload before sending. Only this
      // exact allowlisted CAS request, never a raw client snapshot.
      if(!exactKeys(p,PAYLOAD_KEYS)||validId(p.p_assignment_id)!==a.id||validId(p.p_session_id,true)!==validId(sid,true)||!exactKeys(p.p_state,KEYS)||!Array.isArray(p.p_state.responses))return result("queue_error");
      try{
        integer(p.p_expected_revision,0,1000000,"expected revision");
        if(typeof p.p_completed!=="boolean")fail("Invalid completion");
        // Reuse restore to check response ID/answer/flags and seed before upload.
        const reconstructed=restore({assignment_id:a.id,client_session_id:sid,revision:p.p_expected_revision+1,state:p.p_state,completed:p.p_completed,imported:false},a);
        const roundtrip=serialize({...reconstructed,revision:p.p_expected_revision});
        if(!same(roundtrip.p_state,p.p_state)||roundtrip.p_completed!==p.p_completed)fail("Queue state changed");
      }catch(_){return result("queue_error")}
      try{
        const raw=await transport.save(clone(p));
        if(!raw||validId(raw.assignment_id)!==a.id||validId(raw.client_session_id,true)!==validId(sid,true)||raw.revision!==p.p_expected_revision+1||raw.completed!==p.p_completed||raw.imported!==false||!same(raw.state,p.p_state))return result("protocol_error",{retryExact:true});
        const draft=restore(raw,a);
        try{queue.remove(aid,sid)}catch(_){return result("saved_queue_cleanup_needed",{draft,retryExact:true})}
        return result("saved",{draft});
      }catch(e){
        const code=codeOf(e);
        if(authCode(code))return lose("authorization_lost");
        if(code==="40001"){
          try{queue.put({status:"conflict",payload:p})}catch(_){return result("queue_error")}
          const accessNow=await authorize(aid,true);if(accessNow.status!=="authorized")return accessNow;
          let draft=null;try{draft=await serverSession(accessNow.assignment,sid)}catch(_){}
          return result("conflict",{serverDraft:draft,requiresResolution:true});
        }
        if(code==="42501"){
          const now=await authorize(aid);
          if(now.status!=="authorized")return now;
          try{queue.remove(aid,sid)}catch(_){return result("queue_error")}
          return result("write_denied",{keepLocalDraft:true});
        }
        if(code==="22023"){try{queue.remove(aid,sid)}catch(_){return result("queue_error")}return result("invalid_write",{keepLocalDraft:true})}
        return result("retry_needed",{retryExact:true});
      }
    }catch(_){return result("queue_error")}
    finally{busy=false}
  }
  async function save(draft){
    if(blocked)return result("authorization_lost",{requiresPairing:true});
    if(busy)return result("write_in_progress");
    if(draft?.savedCompleted===true)return result("read_only");
    let p;try{if(draft.assignment.child_id!==childId||!draft.assignment.active)return result("assignment_unavailable");p=serialize(draft)}catch(_){return result("invalid_local_draft",{keepLocalDraft:true})}
    try{
      const prior=queue.get(p.p_assignment_id,p.p_session_id);
      if(prior){
        if(prior.status==="conflict")return result("conflict",{requiresResolution:true});
        if(!same(prior.payload,p))return result("pending_edit",{retryPriorFirst:true});
      }else queue.put({status:"pending",payload:p});
    }catch(_){return result("queue_error",{keepLocalDraft:true})}
    return flush(p.p_assignment_id,p.p_session_id);
  }
  async function acceptServer(aid,sid,confirmed){
    if(confirmed!==true)return result("confirmation_required");
    if(busy)return result("write_in_progress");
    let record;try{record=queue.get(aid,sid)}catch(_){return result("queue_error")}
    if(!record||record.status!=="conflict")return result("no_conflict");
    busy=true;try{const access=await authorize(aid,true);
    if(access.status!=="authorized")return access;
    try{const draft=await serverSession(access.assignment,sid);if(!draft)return result("session_not_found");queue.remove(aid,sid);return result("server_accepted",{draft})}
    catch(_){return result("resume_blocked")}}finally{busy=false}
  }
  async function discardPending(aid,sid,confirmed){
    if(confirmed!==true)return result("confirmation_required");
    if(busy)return result("write_in_progress");
    try{queue.remove(aid,sid);return result("pending_discarded")}catch(_){return result("queue_error")}
  }
  return Object.freeze({start,resume,save,retry:flush,acceptServer,discardPending,verify:authorize});
}
return Object.freeze({assignmentFromPlan,planFromAssignment,assignmentRow,createDraft,setAnswer,moveIndex,checkAnswer,submitAssessment,serialize,restore,scopedQueue,createSupabaseTransport,createChildAdapter,TransportError});
});