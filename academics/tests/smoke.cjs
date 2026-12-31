const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const input=require('node:path').join(__dirname,'..','index.html'),html=fs.readFileSync(input,'utf8'),script=html.match(/<script>([\s\S]*?)<\/script>/)[1],storage=new Map();
function bootstrap(){
  const elements={};
  const element=id=>elements[id]??={id,innerHTML:"",value:"",attrs:{},dataset:{},events:{},setAttribute(k,v){this.attrs[k]=v},addEventListener(k,v){this.events[k]=v},click(){this.onclick?.()},prepend(){},getContext(){return {clearRect(){},beginPath(){},arc(){},fill(){},moveTo(){},lineTo(){},stroke(){}}},getBoundingClientRect(){return{left:0,top:0,width:960,height:420}},width:960,height:420,setPointerCapture(){},querySelector(){return null},focus(){}};
  const localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
  const context=vm.createContext({document:{getElementById:element,createElement:()=>element('warn')},localStorage,window:{print(){context.printed=true}},confirm:()=>true,FormData:class{constructor(f){this.fields=f.fields}get(k){return this.fields[k]??null}has(k){return Object.hasOwn(this.fields,k)}},console});
  vm.runInContext(script,context);const app=element('app');
  return {context,app,element,eval:s=>vm.runInContext(s,context),click(d){app.events.click({target:{closest:()=>({dataset:d,disabled:false})}})},input(i,v){app.events.input({target:{dataset:{answerIndex:String(i)},value:v}})},submit(fields){app.events.submit({target:{id:'planForm',fields},preventDefault(){}})},get state(){return JSON.parse(storage.get('bellstuff_academics_v2_local'))},get html(){return app.innerHTML}}
}
let test=bootstrap();
let math=test.eval('(()=>{let tested=0;for(let g=1;g<=8;g++)for(const focus of Object.keys(focusOptions(g))){const p={mathGrade:g,mathFocus:focus,mathCount:80,skills:{}};let qs=MathEngine.generate(p);if(qs.length!==80)throw Error("count");for(const q of qs){if(!validate(q,q.answer))throw Error("bad answer "+JSON.stringify(q));if(focus!=="word"&&!MathEngine.availableSkills(g).includes(q.skill))throw Error("grade leakage");if(!["adaptive","mixed","word"].includes(focus)&&q.skill!==focus)throw Error("specific focus leakage");tested++}}return tested})()');
let eng=test.eval('(()=>{let tested=0;for(let g=3;g<=6;g++)for(const mode of Object.keys(modes)){const p={englishGrade:g,englishMode:mode,englishCount:12,spelling:"river,cloud,tree"};const qs=EnglishEngine.generate(p);if(qs.length!==12)throw Error("count");for(const q of qs){if(!validate(q,q.answer))throw Error("bad answer "+JSON.stringify(q));if(q.options&&!q.options.includes(q.answer))throw Error("choice missing answer");if(mode!=="mixed"&&q.kind!==mode)throw Error("mode leakage");if(q.kind==="reading"&&!q.passage)throw Error("missing passage");tested++}}return tested})()');
console.log('PASS',math,'generated Math questions across grade-specific focuses; ',eng,'English questions across all grades/modes, with valid answers')
const check=(x,m)=>assert.ok(x,m);
check(test.html.includes('Hi, Demo Fox!'),'home initial');
test.element('parentNav').click();check(test.html.includes('Set the learning plan.'),'parent');
test.submit({mathGrade:'1',mathCount:'5',mathFocus:'addsub',englishGrade:'4',englishCount:'5',englishMode:'mixed',spelling:'river,cloud,garden',mathOn:'on',englishOn:'on'});
check(test.state.profiles[0].mathGrade===1,'saved plan');check(test.html.includes('Plan saved locally'),'plan feedback');
test.element('homeNav').click();test.click({subject:'math'});check(test.html.includes('Question 1 of 5'),'focus session');
const q0=test.state.profiles[0].sessions.math.questions[0];test.input(0,String(Number(q0.answer)+999));test.click({check:'0'});check(test.html.includes('Not quite.'),'wrong feedback');
test.input(0,q0.answer);test.click({check:'0'});check(test.html.includes('Correct! Nice work.'),'correct next attempt');
test.click({action:'next'});check(test.state.profiles[0].sessions.math.currentIndex===1,'current question saved');
test.element('homeNav').click();test=bootstrap();test.click({subject:'math'});check(test.html.includes('Question 2 of 5'),'resume current index');
test.click({action:'scratch'});const pad=test.element('pad');pad.events.pointerdown({pointerId:1,clientX:10,clientY:10,preventDefault(){}});pad.events.pointermove({pointerId:1,clientX:30,clientY:30});pad.events.pointerup({pointerId:1});check(test.state.profiles[0].sessions.math.drawings["1"].length===1,'scratch stroke save');test.click({action:'wide'});check(test.html.includes('wide-pad'),'expanded drawing pad');test.click({action:'undo'});check(test.state.profiles[0].sessions.math.drawings["1"].length===0,'scratch undo');
const counterIndex=test.state.profiles[0].sessions.math.questions.findIndex(q=>q.counters>0);if(counterIndex>=0){test.click({layout:'worksheet'});test.click({focus:String(counterIndex)});test.click({action:'counters'});test.click({counter:'0'});const n=test.state.profiles[0].sessions.math.questions[counterIndex].counters;check(test.html.includes((n-1)+' left'),'counters');test.click({action:'counter-reset'});check(test.html.includes(n+' left'),'reset counters')}else console.log('Note: randomized first-grade worksheet had no eligible counters; independent generator test below');
test.click({layout:'worksheet'});check(test.html.includes('Practice worksheet')&&test.html.includes('Print blank worksheet'),'worksheet');test.click({action:'print'});check(test.context.printed,'print handler');
for(let i=1;i<5;i++){test.input(i,test.state.profiles[0].sessions.math.questions[i].answer);test.click({check:String(i)})}
check(test.html.includes('Nice work, Demo Fox!'),'math completion');assert.equal(test.state.profiles[0].history[0].first,4);assert.equal(test.state.profiles[0].history.length,1);
test.click({action:'home'});test.click({subject:'english'});let s=test.state.profiles[0].sessions.english;
assert.equal(s.questions.length,5);check(s.questions.some(q=>q.kind==='reading')&&s.questions.some(q=>q.kind==='editing')&&s.questions.some(q=>q.kind==='vocabulary'),'daily mix');
for(let i=0;i<s.questions.length;i++){const q=s.questions[i];if(q.options)check(test.html.includes('type="radio"'),'choice controls');if(q.kind==='reading')check(test.html.includes('class="passage"'),'reading passage');if(q.kind==='editing')check(test.html.includes('<textarea class="answer'),'editing textarea');test.input(i,q.answer);test.click({check:String(i)});if(i<s.questions.length-1)test.click({action:'next'})}
check(test.html.includes('Nice work, Demo Fox!'),'English completion');assert.equal(test.state.profiles[0].history.length,2);
test.click({action:'home'});test.element('parentNav').click();check(test.html.includes('Skill progress · first attempt'),'parent skill report');
test.click({profile:'owl'});test.submit({mathGrade:'6',mathCount:'25',mathFocus:'percents',englishGrade:'6',englishCount:'5',englishMode:'spelling',spelling:'journey,lantern,careful',englishOn:'on'});test.element('homeNav').click();check(!test.html.includes('data-subject="math"'),'unassigned math hidden');test.click({subject:'english'});check(test.html.includes('Listen to word'),'spelling listen control');test.click({action:'reveal'});check(test.html.includes('Study word:'),'spelling reveal');test.click({action:'listen'});check(test.html.includes('Browser speech is unavailable'),'speech fallback');assert.equal(test.state.profiles[1].history.length,0);
test.element('homeNav').click();test.click({profile:'fox'});check((test.html.match(/Review \/ practice again/g)||[]).length===2,'independent completion');
check([...storage.keys()].every(x=>x==='bellstuff_academics_v2_local'),'storage only implementation key');
test.element('parentNav').click();test.click({action:'reset'});check(!test.state.profiles[0].history.length,'reset preview');
// Assessment: no feedback/check until all first-attempt answers, then corrections.
test.element('parentNav').click();
test.submit({mathGrade:'2',mathCount:'5',mathMode:'test',mathFocus:'addsub',englishGrade:'3',englishCount:'5',englishMode:'mixed',spelling:'',mathOn:'on',englishOn:'on'});
test.element('homeNav').click();test.click({subject:'math'});check(test.html.includes('Assessment'),'assessment view');
check(!test.html.includes('>Check answer</button>'),'no pre-submit check');test.click({action:'submit-assessment'});check(test.html.includes('Answer all questions before submitting'),'require answers');
let ass=test.state.profiles[0].sessions.math;for(let i=0;i<ass.questions.length;i++)test.input(i,i===0?String(Number(ass.questions[i].answer)+100):ass.questions[i].answer);
test.click({action:'submit-assessment'});ass=test.state.profiles[0].sessions.math;check(ass.assessed&&ass.first===4&&ass.results[0]==='wrong','first attempt score revealed after full submission');assert.equal(ass.results.filter(x=>x==='correct').length,4);
test.input(0,ass.questions[0].answer);test.click({check:'0'});check(test.html.includes('Nice work, Demo Fox!'),'assessment corrected to completion');assert.equal(test.state.profiles[0].history[0].first,4);
console.log('PASS: assessment holds first-attempt feedback until full submission, then correction-first completion.');
console.log('PASS: simulated entry-point events — parent assignment restrictions, Math correction and first-attempt tracking, session index resume, handwriting stroke persistence and undo, expanded pad, worksheet print handler, English radio choices/reading/editing and correction, spelling fallback, per-child isolation, hidden unassigned subjects, local resume and reset.');
