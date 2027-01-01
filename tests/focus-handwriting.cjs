// Run with Node.js and @napi-rs/canvas available (npm install --no-save @napi-rs/canvas).
// This is a DOM/pointer-event simulation with real canvas rendering, not a browser or device test.
const assert=require('node:assert/strict'), fs=require('node:fs'),vm=require('node:vm');
const {createCanvas}=require('@napi-rs/canvas');
const src=fs.readFileSync(require('node:path').join(__dirname,'..','app.js'),'utf8').replace(/\binit\(\);\s*$/,'');
let checks=0;
class El {
 constructor(tag){this.tag=tag;this.children=[];this.attrs={};this.listeners={};this.className='';this.value='';this.style={};this.dataset={};this.disabled=false;this.open=false;this.rect={left:0,top:0,width:800,height:600};this.classList={add:(...a)=>this.className=[...new Set([...this.className.split(/\s+/),...a])].join(' '),remove:(...a)=>this.className=this.className.split(/\s+/).filter(x=>!a.includes(x)).join(' '),contains:x=>this.className.split(/\s+/).includes(x),toggle:(x,v)=>{const next=v??!this.classList.contains(x);next?this.classList.add(x):this.classList.remove(x);return next;} };if(tag==='canvas'){this.native=createCanvas(300,150);this.getContext=(...a)=>this.native.getContext(...a);Object.defineProperties(this,{width:{get:()=>this.native.width,set:n=>this.native.width=n},height:{get:()=>this.native.height,set:n=>this.native.height=n},clientWidth:{get:()=>this.rect.width}});}}
 append(...els){this.children.push(...els);}
 appendChild(el){this.append(el);return el;}
 set innerHTML(s){if(s==='')this.children=[];this._html=s;} get innerHTML(){return this._html;}
 setAttribute(n,v){this.attrs[n]=v;}
 addEventListener(n,f){(this.listeners[n]??=[]).push(f);}
 dispatchEvent(e){e.currentTarget=this;e.target=this;for(const f of this.listeners[e.type]??[])f(e);}
 click(){if(!this.disabled)this.dispatchEvent(new Ev('click'));}
 focus(){} blur(){} setPointerCapture(id){this.captured=id;}
 showModal(){this.open=true;}
 close(reason=''){this.open=false;this.returnValue=reason;this.dispatchEvent(new Ev('close'));}
 getBoundingClientRect(){return this.rect;}
 matches(s){return (s.startsWith('.')?this.classList.contains(s.slice(1).split('[')[0]):this.tag===s)&&(!s.includes('[open]')||this.open);}
 querySelectorAll(s){const parts=s.split(' '); return this.children.flatMap(c=>[...(c.matches(parts[0])?(parts.length===1?[c]:c.querySelectorAll(parts.slice(1).join(' '))):[]),...c.querySelectorAll(s)]);}
 querySelector(s){return this.querySelectorAll(s)[0]??null;}
}
class Ev{constructor(type,props={}){this.type=type;Object.assign(this,props);}preventDefault(){}}
function run(ios){
 const ids=new Map();const get=id=>{if(!ids.has(id))ids.set(id,new El('div'));return ids.get(id);};
 const store=new Map(),document={getElementById:get,createElement:t=>new El(t),querySelectorAll:s=>get('questions').querySelectorAll(s),querySelector:s=>get('questions').querySelector(s)};
 const sandbox={document,navigator:{userAgent:ios?'iPad':'Chrome',platform:'',maxTouchPoints:ios?5:0},window:{devicePixelRatio:2},localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)},ResizeObserver:class{constructor(f){this.f=f;}observe(el){this.el=el;}disconnect(){}},Event:Ev,requestAnimationFrame:f=>f(),setInterval:()=>1,clearInterval:()=>{},console};
 vm.createContext(sandbox);const run=s=>vm.runInContext(s,sandbox);run(src);
 run('page={mode:"practice",level:"3",questions:[{id:"1",text:"12 + 7 =",skill:"addsub",answer:19,userAnswer:""},{id:"2",text:"Simplify: 2/4 =",skill:"fractions",answer:"1/2",userAnswer:""}]}; renderQuestions()');
 const [card1,card2]=get('questions').children;
 const summary=c=>c.querySelector('.scratchpad summary'),dlg=c=>c.querySelector('.scratch-dialog'),canvas=c=>c.querySelector('canvas'),answer=c=>c.querySelector('.scratch-answer input');
 const button=(c,name)=>c.querySelectorAll('button').find(b=>b.textContent===name);
 const assertEq=(a,b)=>{assert.equal(a,b);checks++;};
 const ink=c=>{let a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=3;i<a.length;i+=4)if(a[i])n++;return n;};
 summary(card1).click();assertEq(dlg(card1).open,true);assertEq(canvas(card1).width,1600);
 const c=canvas(card1);
 for(const [i,type] of ['mouse','touch','pen'].entries()){
   const start={button:0,isPrimary:true,pointerId:i+1,pointerType:type,clientX:50+i*60,clientY:60};
   c.dispatchEvent(new Ev('pointerdown',start));
   c.dispatchEvent(new Ev('pointermove',{...start,clientX:start.clientX+50,clientY:110}));
   c.dispatchEvent(new Ev('pointerup',start));
 }
 assertEq(run('page.questions[0].scratch.actions.length'),3);assert.ok(ink(c)>0);checks++;
 const originalInk=ink(c);button(dlg(card1),'◻ Eraser').click();
 c.dispatchEvent(new Ev('pointerdown',{button:0,isPrimary:true,pointerId:9,clientX:50,clientY:60}));
 c.dispatchEvent(new Ev('pointermove',{pointerId:9,clientX:100,clientY:110}));c.dispatchEvent(new Ev('pointerup',{pointerId:9}));
 assert.ok(ink(c)<originalInk);checks++;
 button(dlg(card1),'↶ Undo').click();assertEq(ink(c),originalInk);
 button(dlg(card1),'Clear').click();assertEq(ink(c),0);
 button(dlg(card1),'↶ Undo').click();assertEq(ink(c),originalInk);
 button(dlg(card1),'Notes').click();const notes=dlg(card1).querySelector('textarea');notes.value='test note';notes.dispatchEvent(new Ev('input'));
 if(ios){answer(card1).click();const pad=dlg(card1).querySelector('.answer-pad');button(pad,'1').click();button(pad,'9').click();button(pad,'Done').click();}
 else{answer(card1).value='19';answer(card1).dispatchEvent(new Ev('input'));}
 assertEq(run('page.questions[0].userAnswer'),'19');assertEq(card1.querySelector('input').value,'19');assertEq(run('answersMatch(page.questions[0].userAnswer,page.questions[0].answer)'),true);
 button(dlg(card1),'Next →').click();assertEq(dlg(card1).open,false);assertEq(dlg(card2).open,true);assertEq(ink(canvas(card2)),0);
 if(ios){answer(card2).click();const pad=dlg(card2).querySelector('.answer-pad');button(pad,'1').click();button(pad,'/').click();button(pad,'2').click();}
 else{answer(card2).value='1/2';answer(card2).dispatchEvent(new Ev('input'));}
 assertEq(run('answersMatch(page.questions[1].userAnswer,page.questions[1].answer)'),true);
 button(dlg(card2),'← Previous').click();assertEq(dlg(card1).open,true);assertEq(ink(c),originalInk);assertEq(notes.value,'test note');assertEq(answer(card1).value,'19');
 c.rect.width=400;c.rect.height=300;run('scratchObservers[0].f()');assertEq(c.width,800);assert.ok(ink(c)>0);checks++;
 button(dlg(card1),'Back to worksheet').click();assertEq(dlg(card1).open,false);assertEq(store.size,0);
 run('pauseActive=true');summary(card1).click();assertEq(dlg(card1).open,false);
 run('pauseActive=false');summary(card1).click();assertEq(dlg(card1).open,true);
 run('sessionExpired=true; lockSession()');assertEq(dlg(card1).open,false);assertEq(get('focusStart').disabled,true);
 summary(card1).click();assertEq(dlg(card1).open,false);
 assertEq(store.size,0);
 console.log(ios?'iPad keypad simulated: PASS':'Desktop input simulated: PASS');
}
run(false);run(true);console.log(checks+' assertions passed; native canvas pixels checked; DOM and pointer events simulated, not a browser test.');
