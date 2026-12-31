"use strict";
// Mock transport, no network, real users, credentials, database or auth calls.
const assert=require("node:assert/strict"),crypto=require("node:crypto"),E=require("../cloud-engine.js"),A=require("../cloud-adapter.js");
const ACCOUNT="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",ACCOUNT2="dddddddd-dddd-4ddd-8ddd-dddddddddddd",CHILD="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",ASSIGN="11111111-1111-4111-8111-111111111111",S1="33333333-3333-4333-8333-333333333333",S2="44444444-4444-4444-8444-444444444444",S3="55555555-5555-4555-8555-555555555555",S4="66666666-6666-4666-8666-666666666666";
const row={id:ASSIGN,child_id:CHILD,subject:"math",grade:8,mode:"practice",focus:"adaptive",question_count:10,session_minutes:0,active:true};
const entropy=new Uint8Array(16).fill(1),scope={accountId:ACCOUNT,childId:CHILD};
const clone=o=>JSON.parse(JSON.stringify(o)),stable=x=>Array.isArray(x)?x.map(stable):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x,eq=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
function hash(x){return crypto.createHash("sha256").update(JSON.stringify(x)).digest("hex")}
function memoryStorage(){const m=new Map();return {m,getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}}
function err(code){throw new A.TransportError(code)}
class Mock{
 constructor(){this.actor={id:ACCOUNT,is_anonymous:true};this.mapping={account_id:ACCOUNT,child_id:CHILD};this.assignmentRow=clone(row);this.rows=new Map();this.requests=[];this.offline=false;this.loseAfterCommit=false;this.revokeDuringSave=false}
 net(){if(this.offline)err("network_error")}
 async identity(){this.net();return clone(this.actor)}
 async device(){this.net();return clone(this.mapping)}
 async assignment(id){this.net();return this.assignmentRow.id===id?clone(this.assignmentRow):null}
 async session(a,s){this.net();return clone(this.rows.get(a+"/"+s)||null)}
 async save(p){
   this.net();this.requests.push(clone(p));if(this.revokeDuringSave){this.mapping=null;err("42501")}
   if(!this.mapping||!this.assignmentRow.active)err("42501");
   assert.deepEqual(Object.keys(p).sort(),["p_assignment_id","p_session_id","p_expected_revision","p_state","p_completed"].sort());
   assert.deepEqual(Object.keys(p.p_state).sort(),["engine","seed","index","responses"].sort());
   for(const r of p.p_state.responses)assert.deepEqual(Object.keys(r).sort(),["question_id","answer","attempts","first_correct","correct"].sort());
   const key=p.p_assignment_id+"/"+p.p_session_id,old=this.rows.get(key);
   if(old?.revision===p.p_expected_revision+1&&eq(old.state,p.p_state)&&old.completed===p.p_completed)return clone(old);
   if(old&&old.revision!==p.p_expected_revision||!old&&p.p_expected_revision!==0||old?.completed)err("40001");
   if(old){
     if(old.state.engine!==p.p_state.engine||old.state.seed!==p.p_state.seed)err("22023");
     for(const r of old.state.responses.filter(x=>x.attempts>0)){
       const replacement=p.p_state.responses.find(x=>x.question_id===r.question_id);
       if(!replacement||replacement.attempts<r.attempts||replacement.first_correct!==r.first_correct||r.correct&&!replacement.correct)err("22023");
     }
   }
   const newRow={assignment_id:p.p_assignment_id,client_session_id:p.p_session_id,revision:p.p_expected_revision+1,state:clone(p.p_state),completed:p.p_completed,imported:false,updated_at:"2030-01-01T00:00:00Z",completed_at:p.p_completed?"2030-01-01T00:00:00Z":null};
   this.rows.set(key,newRow);
   if(this.loseAfterCommit){this.loseAfterCommit=false;err("network_error")}
   return clone(newRow);
 }
}
function client(mock,storage=memoryStorage(),s=scope){
 const queue=A.scopedQueue(storage,s);let cleared=0;
 const adapter=A.createChildAdapter({transport:mock,scope:s,queue,clearLearnerCache:()=>{cleared++}});
 return {adapter,queue,storage,cleared:()=>cleared}
}
async function main(){
 // Deterministic, version-pinned golden tests.
 const m=A.createDraft(row,{},entropy,S1);
 assert.equal(m.seed,"m1_eeeeee_01010101010101010101010101010101");
 assert.equal(hash(m.questions),"cab6b105bba618ba65c75e22c63c7e656dc3e773a2633bf4a7e9b8ef8daa8b06");
 const eRow={...row,subject:"english",grade:6,mode:"daily_mix",focus:"adaptive"};
 const e=A.createDraft(eRow,{},entropy,S1);
 assert.equal(hash(e.questions),"19ad3f44fef7d9021c9197bd07c3195f78936ba231f44aba0abe88c360e8d7ab");
 assert.deepEqual(E.generate(row,m.engine,m.seed),m.questions);
 const adaptive=A.createDraft(row,{"math:addsub":{attempts:30,firstCorrect:30,streak:5}},entropy,S1);
 assert.notEqual(adaptive.seed,m.seed);assert.deepEqual(E.generate(row,adaptive.engine,adaptive.seed),adaptive.questions);
 assert.throws(()=>E.generate(row,"math.v2",m.seed),/Unsupported engine/);
 assert.throws(()=>E.generate(row,m.engine,"old-random-no-determinism"),/seed/);
 let count=0;
 for(let g=1;g<=8;g++){
   const allowed=g===1?["add_subtract"]:g===2?["add_subtract","multiply_divide"]:g===3?["add_subtract","multiply_divide","fractions"]:g===4?["add_subtract","multiply_divide","fractions","decimals"]:g===5?["add_subtract","multiply_divide","fractions","decimals","percents"]:["add_subtract","multiply_divide","fractions","decimals","percents","order_of_operations"];
   for(const focus of ["adaptive","mixed","word_problems",...allowed]){
     const a={...row,grade:g,focus,question_count:80},d=A.createDraft(a,{},entropy,S1);assert.equal(d.questions.length,80);
     assert.deepEqual(d.questions,E.generate(a,d.engine,d.seed));
     for(const q of d.questions){assert(E.matches(q,q.answer));if(allowed.includes(focus))assert.equal(q.skill,E.MATH_FOCUS[focus]);count++}
   }
 }
 for(let g=3;g<=6;g++)for(const mode of Object.keys(E.ENGLISH_MODE)){
   const a={...eRow,grade:g,mode,question_count:12},d=A.createDraft(a,{},entropy,S1);assert.equal(d.questions.length,12);
   assert.deepEqual(d.questions,E.generate(a,d.engine,d.seed));
   for(const q of d.questions){assert(E.matches(q,q.answer));if(q.options)assert(q.options.includes(q.answer));count++}
 }
 assert.equal(count,4800);
 // Plan maps exact SQL enums/columns, deliberately rejects personal custom lists.
 assert.deepEqual(A.assignmentFromPlan(CHILD,"math",{mathGrade:5,mathCount:25,mathFocus:"muldiv",mathMode:"test"}),{child_id:CHILD,subject:"math",grade:5,mode:"test",focus:"multiply_divide",question_count:25,session_minutes:0});
 assert.equal(A.planFromAssignment({...row,focus:"order_of_operations"}).mathFocus,"orderops");
 assert.equal(A.assignmentFromPlan(CHILD,"english",{englishGrade:4,englishCount:8,englishMode:"spelling",spelling:""}).mode,"spelling_studio");
 assert.throws(()=>A.assignmentFromPlan(CHILD,"english",{englishGrade:4,englishCount:8,englishMode:"spelling",spelling:"local list"}),/does not support custom lists/);
 assert.throws(()=>A.createDraft({...row,session_minutes:10},{},entropy,S1),/Timed assignments/);
 // Allowlisted response serialization, question/seed integrity, no raw drawing,
 // raw profile, bank/answer key, or custom list in the network payload.
 A.setAnswer(m,0,"  "+m.questions[0].answer+"  ");A.checkAnswer(m,0);A.moveIndex(m,1);m.drawings={0:[["private local sketch"]]};m.spelling="local list";m.nickname="private demo";
 const payload=A.serialize(m);
 assert.equal(payload.p_state.responses[0].question_id,"q1");assert.equal(payload.p_state.responses[0].first_correct,true);
 assert(!JSON.stringify(payload).includes("private"));assert(!JSON.stringify(payload).includes("local list"));assert(!Object.hasOwn(payload.p_state,"questions"));
 assert.throws(()=>A.setAnswer(m,1,"not a number"),/nonnumeric/);
 const tampered=clone(m);tampered.questions[0].prompt="changed";assert.throws(()=>A.serialize(tampered),/pinned/);
 const restored=A.restore({assignment_id:ASSIGN,client_session_id:S1,revision:1,state:payload.p_state,completed:false,imported:false},row);
 assert.deepEqual(restored.questions,m.questions);assert.equal(restored.revision,1);assert.equal(restored.index,1);assert.equal(restored.results[0],"correct");
 assert(!Object.hasOwn(restored,"drawings"));
 assert.throws(()=>A.restore({assignment_id:ASSIGN,client_session_id:S1,revision:1,state:{...payload.p_state,responses:[...payload.p_state.responses,...payload.p_state.responses]},completed:false,imported:false},row),/duplicate/);
 assert.throws(()=>A.restore({assignment_id:ASSIGN,client_session_id:S1,revision:1,state:payload.p_state,completed:true,imported:false},row),/completion/);
 // Assessment first attempt is atomic, and correction cannot rewrite first score.
 const assess=A.createDraft({...row,mode:"test",question_count:5},{},entropy,S2);
 A.setAnswer(assess,0,"0");assert.throws(()=>A.checkAnswer(assess,0),/Submit/);
 assert.throws(()=>A.submitAssessment(assess),/every/);assert(assess.attempts.every(x=>x===0));
 for(let i=0;i<assess.questions.length;i++)A.setAnswer(assess,i,i===0?"999999":assess.questions[i].answer);
 A.submitAssessment(assess);assert(assess.assessmentSubmitted);assert.equal(assess.firstCorrect.filter(Boolean).length,4);
 A.setAnswer(assess,0,assess.questions[0].answer);A.checkAnswer(assess,0);assert(assess.completed);assert.equal(assess.firstCorrect.filter(Boolean).length,4);
 // CAS, lost response after commit, persisted exact payload, retry after reload.
 let mock=new Mock(),c=client(mock);let start=await c.adapter.start(ASSIGN,{},entropy,S1);assert.equal(start.status,"started");
 let d=start.draft;A.setAnswer(d,0,d.questions[0].answer);A.checkAnswer(d,0);
 mock.loseAfterCommit=true;assert.equal((await c.adapter.save(d)).status,"retry_needed");
 const firstRequest=clone(mock.requests[0]);assert.deepEqual(c.queue.get(ASSIGN,S1).payload,firstRequest);
 // A later edit cannot replace an unresolved CAS write.
 A.setAnswer(d,1,d.questions[1].answer);assert.equal((await c.adapter.save(d)).status,"pending_edit");
 c=client(mock,c.storage);let retry=await c.adapter.retry(ASSIGN,S1);assert.equal(retry.status,"saved");assert.deepEqual(mock.requests[1],firstRequest);assert.equal(retry.draft.revision,1);assert.equal(c.queue.get(ASSIGN,S1),null);
 const mock2=new Mock();mock2.actor={id:ACCOUNT2,is_anonymous:true};mock2.mapping={account_id:ACCOUNT2,child_id:CHILD};mock2.rows=mock.rows;mock2.assignmentRow=mock.assignmentRow;const device2=client(mock2,memoryStorage(),{accountId:ACCOUNT2,childId:CHILD});let resume=await device2.adapter.resume(ASSIGN,S1);assert.equal(resume.status,"resumed");assert.deepEqual(resume.draft.questions,retry.draft.questions);
 let d1=retry.draft,d2=resume.draft;A.setAnswer(d1,1,d1.questions[1].answer);A.checkAnswer(d1,1);A.moveIndex(d1,2);
 assert.equal((await c.adapter.save(d1)).status,"saved");
 A.setAnswer(d2,2,d2.questions[2].answer);A.checkAnswer(d2,2);
 let conflict=await device2.adapter.save(d2);assert.equal(conflict.status,"conflict");assert.equal(conflict.serverDraft.revision,2);
 assert.equal((await device2.adapter.retry(ASSIGN,S1)).status,"conflict");
 assert.equal((await device2.adapter.acceptServer(ASSIGN,S1,false)).status,"confirmation_required");
 let accepted=await device2.adapter.acceptServer(ASSIGN,S1,true);assert.equal(accepted.status,"server_accepted");assert.equal(accepted.draft.results[1],"correct");assert.equal(accepted.draft.results[2],"");
 // Offline queue, inactive assignment, no accidental write, explicit discard.
 let fresh=(await c.adapter.start(ASSIGN,{},entropy,S3)).draft;A.setAnswer(fresh,0,"3");
 mock.offline=true;assert.equal((await c.adapter.save(fresh)).status,"offline_or_unavailable");
 assert(c.queue.get(ASSIGN,S3));mock.offline=false;mock.assignmentRow.active=false;
 let n=mock.requests.length;assert.equal((await c.adapter.retry(ASSIGN,S3)).status,"inactive_assignment");assert.equal(mock.requests.length,n);
 assert.equal((await c.adapter.discardPending(ASSIGN,S3,false)).status,"confirmation_required");
 assert.equal((await c.adapter.discardPending(ASSIGN,S3,true)).status,"pending_discarded");mock.assignmentRow.active=true;
 // Denial during in-flight save: recheck pairing and clear ONLY scoped data.
 c.storage.setItem("kumon_single_v8","free-data");c.storage.setItem("bells_english_v1","free-data");
 const revocable=(await c.adapter.start(ASSIGN,{},entropy,S4)).draft;mock.revokeDuringSave=true;
 let revoked=await c.adapter.save(revocable);assert.equal(revoked.status,"revoked");assert.equal(revoked.requiresPairing,true);assert.equal(c.cleared(),1);
 assert.equal(c.queue.get(ASSIGN,S4),null);assert.equal(c.storage.getItem("kumon_single_v8"),"free-data");assert.equal(c.storage.getItem("bells_english_v1"),"free-data");assert.equal((await c.adapter.start(ASSIGN)).status,"authorization_lost");
 // Parent/permanent or wrong device identity must not even attempt a write.
 mock=new Mock();mock.actor={id:ACCOUNT2,is_anonymous:false};c=client(mock);
 assert.equal((await c.adapter.start(ASSIGN,{},entropy,S1)).status,"authorization_lost");assert.equal(mock.requests.length,0);
 // Mock server immutability: old attempted IDs, monotonic attempts, unchanging
 // seed, first-correct and final-correct (not an authoritative scoring claim).
 mock=new Mock();const base=A.createDraft(row,{},entropy,S1);A.setAnswer(base,0,base.questions[0].answer);A.checkAnswer(base,0);await mock.save(A.serialize(base));
 const original=A.serialize({...base,revision:1});
 for(const patch of [{seed:"m1_eeeeee_02020202020202020202020202020202"},{responses:[]},{responses:[{...original.p_state.responses[0],attempts:0}]},{responses:[{...original.p_state.responses[0],first_correct:false}]},{responses:[{...original.p_state.responses[0],correct:false}]}]){
   await assert.rejects(mock.save({...original,p_state:{...original.p_state,...patch}}),e=>e.code==="22023");
 }
 // Exercise the SDK bridge with a fake query builder, including exact column
 // names and an array-shaped RPC composite result; no real SDK calls or tokens.
 const bridgeCalls=[];
 const sdk={auth:{getUser:()=>Promise.resolve({data:{user:{id:ACCOUNT,is_anonymous:true}}})},from(table){bridgeCalls.push(table);const query={select(cols){bridgeCalls.push(cols);return this},eq(k,v){bridgeCalls.push([k,v]);return this},maybeSingle(){return Promise.resolve({data:table==="acad_devices"?{account_id:ACCOUNT,child_id:CHILD}:table==="acad_assignments"?row:null})}};return query},rpc(name,args){bridgeCalls.push([name,args]);return Promise.resolve({data:[{revision:1}]})}};
 const bridge=A.createSupabaseTransport(sdk);
 assert.deepEqual(await bridge.identity(),{id:ACCOUNT,is_anonymous:true});assert.equal((await bridge.device()).child_id,CHILD);assert.equal((await bridge.assignment(ASSIGN)).id,ASSIGN);await bridge.session(ASSIGN,S1);assert.equal((await bridge.save(payload)).revision,1);
 assert.deepEqual(bridgeCalls.filter(x=>Array.isArray(x)).at(-1),["acad_save_session",payload]);
 const lost=A.createSupabaseTransport({...sdk,auth:{getUser:()=>Promise.resolve({error:{name:"AuthSessionMissingError"}})}});
 assert.equal(await lost.identity(),null);
 console.log("PASS: "+count+" pinned questions, golden fixtures, assignment enums, narrow normalized payload, deterministic resume, assessment, CAS/immutable attempts, exact retry after lost response, conflict choice, offline/inactive assignment, revocation/cache scope, permanent-account refusal.");
}
main().catch(e=>{console.error(e);process.exitCode=1});
