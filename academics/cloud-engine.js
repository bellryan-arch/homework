/* BellStuff Academics deterministic cloud engine scaffold, v1.
 * Offline preview unchanged. Educational generators/banks adapted from user-owned
 * homework/app.js and english/app.js, base 8eca26e3d40f17f4f08531197125f0a88c15aa8d.
 * Pin this file and golden fixtures to engine version; never change a shipped v1
 * algorithm or question bank in place. No authentication or network I/O.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==="object"&&module.exports)module.exports=api;
  else root.BellAcademicsEngine=api;
})(typeof globalThis!=="undefined"?globalThis:this,function(){
"use strict";
const ENGINE={math:"math.v1",english:"english.v1"};
const SKILLS=["addsub","muldiv","decimals","fractions","percents","orderops"];
const MATH_FOCUS={adaptive:"adaptive",mixed:"mixed",word_problems:"word",add_subtract:"addsub",multiply_divide:"muldiv",decimals:"decimals",fractions:"fractions",percents:"percents",order_of_operations:"orderops"};
const ENGLISH_MODE={daily_mix:"mixed",fix_sentence:"editing",word_power:"vocabulary",reading_sprint:"reading",spelling_studio:"spelling"};
function seeded(seed){
  let h=2166136261;
  for(let i=0;i<seed.length;i++)h=Math.imul(h^seed.charCodeAt(i),16777619);
  return function(){h=(h+0x6D2B79F5)|0;let t=h;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296};
}
function secureHex(bytes){
  if(bytes===undefined){if(typeof crypto==="undefined"||!crypto.getRandomValues)throw Error("Secure random source unavailable");bytes=crypto.getRandomValues(new Uint8Array(16))}
  if(!(bytes instanceof Uint8Array)||bytes.length!==16)throw Error("Seed entropy must be 16 bytes");
  return Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
}
function assertAssignment(a){
  if(!a||!Number.isInteger(a.grade)||!Number.isInteger(a.question_count)||a.question_count<1||a.question_count>80)throw Error("Invalid assignment");
  if(a.subject==="math"&&a.grade>=1&&a.grade<=8&&["practice","test"].includes(a.mode)&&Object.hasOwn(MATH_FOCUS,a.focus))return;
  if(a.subject==="english"&&a.grade>=3&&a.grade<=6&&Object.hasOwn(ENGLISH_MODE,a.mode)&&a.focus==="adaptive")return;
  throw Error("Invalid assignment subject, grade, mode or focus");
}
function mathSeed(stats,bytes){
  // Freeze only a six-nibble weighting recipe, not names, raw rates or responses.
  // Fixed-point weights approximate the existing adaptive policy. Explicit focus
  // and mixed generation ignore this recipe; the seed still has one stable shape.
  const recipe=SKILLS.map(k=>{
    const s=stats?.["math:"+k]||{},attempts=Math.max(1,Number.isFinite(s.attempts)?Math.max(0,s.attempts):0),correct=Math.max(0,Math.min(attempts,Number.isFinite(s.firstCorrect)?s.firstCorrect:0)),streak=Math.min(5,Math.max(0,Number.isFinite(s.streak)?s.streak:0));
    const w=1.2+(1-correct/attempts)*3+(0.5-streak/10);
    return Math.max(1,Math.min(15,Math.round(w*3))).toString(16);
  }).join("");
  return "m1_"+recipe+"_"+secureHex(bytes);
}
function createSeed(a,stats,bytes){assertAssignment(a);return a.subject==="math"?mathSeed(stats,bytes):"e1_"+secureHex(bytes)}
function verifySeed(a,seed){
  if(typeof seed!=="string"||!(a.subject==="math"?/^m1_[1-9a-f]{6}_[0-9a-f]{32}$/:/^e1_[0-9a-f]{32}$/).test(seed))throw Error("Unrecognized deterministic seed");
}
function mathQuestions(a,seed){
  const random=seeded(seed);
  const progress={difficulty:Object.fromEntries(SKILLS.map(k=>[k,1])),skills:Object.fromEntries(SKILLS.map(k=>[k,{attempts:0,correct:0,streak:0}]))};
  function clamp(n, lo, hi){ return Math.max(lo, Math.min(hi, n)); }
function randInt(min,max){ return Math.floor(random()*(max-min+1))+min; }
function choice(arr){ return arr[randInt(0, arr.length-1)]; }
function gcd(a,b){ a=Math.abs(a); b=Math.abs(b); while(b){ [a,b]=[b,a%b]; } return a; }
function lcm(a,b){ return Math.abs(a*b)/gcd(a,b); }
function normalizeAnswer(s){ return String(s??"").trim().replace(/\s+/g,""); }
function isFrac(s){ return /^[+-]?\d+\/[+-]?\d+$/.test(s); }
function fracToNum(s){ const [a,b]=s.split("/").map(Number); return b===0?NaN:a/b; }
function levelNum(level){
  const n = Number(level);
  return Number.isFinite(n) ? n : 4;
}
function levelScalar(level){
  // Smoothly scale difficulty from Grade 1 → 8
  const n = clamp(levelNum(level), 1, 8);
  // 1 => 0.45, 4 => 0.85, 8 => 1.35
  return 0.35 + (n/8)*1.0;
}
function diffScalar(step){ return 0.75 + step*0.15; }
function ranges(level, skill){
  const n = clamp(levelNum(level), 1, 8);
  const s = levelScalar(level) * diffScalar(progress.difficulty[skill] ?? 1);

  // Grade-aware caps (keep things truly Grade-1/2 friendly)
  const addCaps = [0, 20, 100, 500, 900, 1500, 3000, 5000, 8000]; // index by grade
  const addMax = Math.round(addCaps[n] * (0.75 + (s/1.35)*0.5));

  const mulA_cap = [0, 0, 10, 12, 18, 22, 28, 35, 45];
  const mulB_cap = [0, 0, 12, 18, 24, 30, 40, 55, 75];
  const mulA = clamp(Math.round(6*s), 2, mulA_cap[n] || 18);
  const mulB = clamp(Math.round(10*s), 2, mulB_cap[n] || 24);

  const divB = clamp(Math.round(6*s), 2, mulA_cap[n] || 18);

  const decPlaces = (n <= 4) ? 0 : (n === 5 ? 2 : (n === 6 ? 2 : 3));

  const fracDenPool = (n <= 2) ? [2,3,4]
    : (n === 3) ? [2,3,4,5,6,8]
    : (n === 4) ? [2,3,4,5,6,8,10,12]
    : [2,3,4,5,6,8,10,12,15,16];

  return { addMax, mulA, mulB, divB, decPlaces, fracDenPool };
}
function qAddSub(level){
  const r = ranges(level,"addsub");
  let a=randInt(0,r.addMax), b=randInt(0,r.addMax);
  const op = choice(["+","-","+"]);
  if (op==="-" && b>a) [a,b]=[b,a];
  const ans = op==="+" ? a+b : a-b;
  return { skill:"addsub", text:`${a} ${op} ${b} =`, answer: ans, hint:"Add/Subtract", explain: op==="+"?"Line up place values.":"Borrow if needed." };
}
function qMulDiv(level){
  const r = ranges(level,"muldiv");
  const kind = choice(["mul","div","mul"]);
  if (kind==="mul"){
    const a=randInt(2,r.mulA), b=randInt(2,r.mulB);
    return { skill:"muldiv", text:`${a} × ${b} =`, answer:a*b, hint:"Multiplication", explain:"Break apart numbers to multiply." };
  } else {
    const b=randInt(2,r.divB);
    const ans=randInt(2, clamp(Math.round(18*levelScalar(level)), 10, 40));
    return { skill:"muldiv", text:`${b*ans} ÷ ${b} =`, answer: ans, hint:"Division", explain:"Division is inverse of multiplication." };
  }
}
function qDecimals(level){
  const r = ranges(level,"decimals");
  const p=Math.max(1,r.decPlaces||1);
  let a=Number((randInt(10,999)/Math.pow(10,p)).toFixed(p));
  let b=Number((randInt(10,999)/Math.pow(10,p)).toFixed(p));
  const op=choice(["+","-"]);
  if (op==="-" && b>a) [a,b]=[b,a];
  const ans = op==="+" ? a+b : a-b;
  return { skill:"decimals", text:`${a.toFixed(p)} ${op} ${b.toFixed(p)} =`, answer: ans.toFixed(p), hint:"Decimals", explain:"Line up decimal points." };
}
function qFractions(level){
  const r = ranges(level,"fractions");
  const dens=r.fracDenPool;
  const kind = (level==="4") ? choice(["simplify","simplify","add_same"]) : choice(["simplify","add","simplify"]);
  if (kind==="simplify"){
    const den=choice(dens), factor=randInt(2,6), n=randInt(1,den-1);
    const num=n*factor, d=den*factor, g=gcd(num,d);
    return { skill:"fractions", text:`Simplify: ${num}/${d} =`, answer:`${num/g}/${d/g}`, hint:"Fractions", explain:"Divide top and bottom by GCF." };
  }
  if (kind==="add_same"){
    const d=choice([2,3,4,5,6,8,10]);
    const a=randInt(1,d-1), b=randInt(1,d-1);
    const num=a+b, g=gcd(num,d);
    return { skill:"fractions", text:`${a}/${d} + ${b}/${d} =`, answer:`${num/g}/${d/g}`, hint:"Fractions", explain:"Same denominator: add numerators, reduce." };
  }
  const d1=choice(dens), d2=choice([d1, choice(dens)]);
  const a=randInt(1,d1-1), b=randInt(1,d2-1);
  const L=lcm(d1,d2);
  const num=a*(L/d1)+b*(L/d2), g=gcd(num,L);
  return { skill:"fractions", text:`${a}/${d1} + ${b}/${d2} =`, answer:`${num/g}/${L/g}`, hint:"Fractions", explain:"Common denominator, add, reduce." };
}
function qPercents(level){
  const p = (level==="4"||level==="5") ? choice([10,20,25,50]) : choice([5,10,15,20,25,30,40,50]);
  const base=randInt(20, clamp(Math.round(500*levelScalar(level)), 120, 800));
  const ans=(p/100)*base;
  const out = Number.isInteger(ans) ? String(ans) : String(Math.round(ans*100)/100);
  return { skill:"percents", text:`${p}% of ${base} =`, answer: out, hint:"Percents", explain:"Percent → decimal, then multiply." };
}
function qOrderOps(level){
  const a=randInt(2, 30), b=randInt(2, 15), c=randInt(2, 10);
  const kind=choice(["nop","par","nop"]);
  if (kind==="nop"){
    return { skill:"orderops", text:`${a} + ${b} × ${c} =`, answer: a + b*c, hint:"Order of Ops", explain:"Multiply before adding." };
  }
  return { skill:"orderops", text:`(${a} + ${b}) × ${c} =`, answer: (a+b)*c, hint:"Order of Ops", explain:"Parentheses first." };
}
function qWord(level){
  // Word problems tied to grade/level.
  // Keep early grades mostly one-step; later grades can include 2-step setups.
  const n = clamp(levelNum(level), 1, 8);

  const domains = (n<=1) ? ["addsub"]
    : (n===2) ? ["addsub","muldiv"]
    : (n===3) ? ["addsub","muldiv","fractions"]
    : (n===4) ? ["addsub","muldiv","fractions"]
    : (n===5) ? ["addsub","muldiv","decimals","fractions","orderops"]
    : (n===6) ? ["addsub","muldiv","decimals","fractions","percents","orderops"]
    : ["addsub","muldiv","decimals","fractions","percents","orderops"];

  const domain = choice(domains);

  if (domain==="addsub"){
    const max = (n<=1)?20:(n===2?200:(n<=4?800:3000));
    const a=randInt(0,max), b=randInt(0,max);
    if (random()<0.5){
      return { skill:"addsub", text:`Word: Mia has ${a} stickers. She gets ${b} more.
How many stickers now?`, answer: a+b, hint:"Add", explain:"Total = start + more." };
    } else {
      const big=Math.max(a,b), small=Math.min(a,b);
      return { skill:"addsub", text:`Word: A box has ${big} crayons. Another has ${small}.
How many more crayons in the first box?`, answer: big-small, hint:"Subtract", explain:"Difference = larger − smaller." };
    }
  }

  if (domain==="muldiv"){
    const packs=randInt(2, n<=2?6:(n<=4?10:14));
    const per=randInt(2, n<=2?8:(n<=4?12:25));
    if (random()<0.5){
      return { skill:"muldiv", text:`Word: There are ${packs} bags. Each bag has ${per} apples.
How many apples total?`, answer: packs*per, hint:"Multiply", explain:"Equal groups → multiply." };
    } else {
      const total=packs*per;
      return { skill:"muldiv", text:`Word: ${total} cookies are shared equally into ${packs} plates.
How many cookies per plate?`, answer: total/packs, hint:"Divide", explain:"Equal sharing → divide." };
    }
  }

  if (domain==="decimals"){
    let a=Number((randInt(125,995)/100).toFixed(2));
    let b=Number((randInt(105,875)/100).toFixed(2));
    const op=random()<0.5?"+":"-";
    if (op==="-" && b>a) [a,b]=[b,a];
    const ans = op==="+" ? a+b : a-b;
    const q = op==="+" 
      ? `Word: A notebook costs $${a.toFixed(2)} and a pen costs $${b.toFixed(2)}.
How much together?`
      : `Word: You have $${a.toFixed(2)}. You spend $${b.toFixed(2)}.
How much left?`;
    return { skill:"decimals", text:q, answer: ans.toFixed(2), hint:"Money (decimals)", explain:"Line up decimal points." };
  }

  if (domain==="fractions"){
    if (n<=3){
      const den=choice([2,3,4,5,6,8,10]);
      const num=randInt(1,den-1);
      const total=randInt(12,60);
      const scaled=total-(total%den);
      const ans=(num/den)*scaled;
      return { skill:"fractions", text:`Word: ${num}/${den} of ${scaled} students wore a hat.
How many students wore a hat?`, answer: ans, hint:"Fraction of a number", explain:"Divide by denominator, multiply by numerator." };
    } else {
      const d1=choice([2,3,4,5,6,8,10,12]);
      const d2=choice([d1,4,6,8,12]);
      const a=randInt(1,d1-1), b=randInt(1,d2-1);
      const L=lcm(d1,d2);
      const num=a*(L/d1)+b*(L/d2), g=gcd(num,L);
      return { skill:"fractions", text:`Word: Rowan drank ${a}/${d1} of a bottle in the morning and ${b}/${d2} in the afternoon.
How much did she drink total?`, answer:`${num/g}/${L/g}`, hint:"Add fractions", explain:"Common denominator → add → reduce." };
    }
  }

  if (domain==="percents"){
    const p=choice(n<=6?[10,20,25,50]:[5,10,15,20,25,30,40,50]);
    const base=randInt(40, (n<=6?400:900));
    const disc=(p/100)*base;
    const out=Number.isInteger(disc)?String(disc):String(Math.round(disc*100)/100);
    return { skill:"percents", text:`Word: A shirt costs $${base}. It's ${p}% off.
How much is the discount?`, answer: out, hint:"Percent of a number", explain:"Discount = percent × price." };
  }

  // order ops
  const a=randInt(2, n<=5?12:20), b=randInt(2, n<=5?8:12), c=randInt(2, n<=5?6:10);
  if (n>=7 && random()<0.35){
    // 2-step style
    return { skill:"orderops", text:`Word: You buy ${a} packs with ${b} cards each. Then you give away ${c} cards.
How many cards left? (Use: ${a}×${b}-${c})`, answer: a*b - c, hint:"Multiply then subtract", explain:"Multiply first, then subtract." };
  }
  return { skill:"orderops", text:`Word: You buy ${a} packs. Each pack has ${b} cards.
Then you get ${c} extra cards.
How many cards total? (Use: ${a}×${b}+${c})`, answer: a*b + c, hint:"Multiply then add", explain:"Multiply first, then add extras." };
}
function availableSkills(level){
  const n = clamp(levelNum(level), 1, 8);
  // Unlock skills progressively by grade
  if (n <= 1) return ["addsub"];
  if (n === 2) return ["addsub","muldiv"];
  if (n === 3) return ["addsub","muldiv","fractions"];
  if (n === 4) return ["addsub","muldiv","fractions","decimals"];
  if (n === 5) return ["addsub","muldiv","fractions","decimals","percents"];
  return ["addsub","muldiv","fractions","decimals","percents","orderops"];
}
function weightsFor(focus, level){
  const allowed = availableSkills(level);

  if (focus==="word") return [{item:"word", w:1}];

  if (focus!=="adaptive"){
    if (focus==="mixed"){
      // Only include skills allowed at this grade
      const base = [
        {item:"addsub", w:2.2},
        {item:"muldiv", w:2.0},
        {item:"fractions", w:1.6},
        {item:"decimals", w:1.5},
        {item:"orderops", w:1.0},
        {item:"percents", w:1.0},
      ].filter(x=>allowed.includes(x.item));
      return base.length ? base : [{item:"addsub", w:1}];
    }
    // Specific focus requested: if not allowed yet, fall back to adaptive
    if (SKILLS.includes(focus) && allowed.includes(focus)){
      return allowed.map(s => ({item:s, w:(s===focus)?6:1}));
    }
  }

  // adaptive: focus on weaker accuracy and low streak (only within allowed skills)
  const out=[];
  for (const s of allowed){
    const st=progress.skills[s];
    const attempts=Math.max(1, st.attempts);
    const acc=st.correct/attempts;
    const streakBonus=clamp(st.streak/10,0,0.5);
    let w=1.2+(1-acc)*3+(0.5-streakBonus);
    out.push({item:s, w:Math.max(0.25,w)});
  }
  return out.length ? out : [{item:"addsub", w:1}];
}
function pickWeighted(items){
  const total=items.reduce((s,x)=>s+x.w,0);
  let r=random()*total;
  for (const x of items){ r-=x.w; if (r<=0) return x.item; }
  return items[items.length-1].item;
}
  const grade=String(a.grade),allowed=availableSkills(grade),requested=MATH_FOCUS[a.focus];
  if(!["adaptive","mixed","word"].includes(requested)&&!allowed.includes(requested))throw Error("Math focus unavailable for assigned grade");
  const frozen=seed.split("_")[1];
  const weights=requested==="adaptive"?allowed.map(k=>({item:k,w:parseInt(frozen[SKILLS.indexOf(k)],16)})):weightsFor(requested,grade);
  const builders={addsub:qAddSub,muldiv:qMulDiv,decimals:qDecimals,fractions:qFractions,percents:qPercents,orderops:qOrderOps,word:qWord};
  const out=[],seen=new Set();
  for(let i=0;i<a.question_count;i++){
    let q,skill;
    for(let retry=0;retry<30;retry++){
      skill=requested==="word"?"word":allowed.includes(requested)?requested:pickWeighted(weights);
      q=builders[skill](grade);
      if(!seen.has(q.text)||retry===29)break;
    }
    seen.add(q.text);
    const sub=q.text.match(/^(\d+)\s*-\s*(\d+)\s*=/);
    out.push({question_id:"q"+(i+1),kind:"math",skill:q.skill,prompt:q.text,answer:String(q.answer),hint:q.explain||q.hint,counters:sub&&a.grade<=2&&+sub[1]<=30?+sub[1]:0});
  }
  return out;
}
const editingBank = {
  3:[
    ["my brother and i planted three seeds","My brother and I planted three seeds.","Begin with a capital, capitalize I, and add end punctuation."],
    ["the puppy chase the red ball","The puppy chases the red ball.","The singular subject puppy needs a matching present-tense verb."],
    ["on monday we visited the library","On Monday, we visited the library.","Capitalize the day and use a comma after the opening phrase."],
    ["where did you put my blue pencil","Where did you put my blue pencil?","A direct question ends with a question mark."],
    ["sam packed apples crackers and cheese","Sam packed apples, crackers, and cheese.","Use capitals, commas in a list, and end punctuation."],
    ["the birds was singing in the tree","The birds were singing in the tree.","A plural subject takes were."],
    ["i dont know the answer yet","I don't know the answer yet.","Capitalize I and add the apostrophe in don't."],
    ["we seen a rainbow after the storm","We saw a rainbow after the storm.","Use the past-tense form saw."],
    ["maya said this book is funny","Maya said, “This book is funny.”","Capitalize the name and punctuate the speaker's exact words."],
    ["our class have two new fish","Our class has two new fish.","Treat class as a singular subject here."],
    ["the tiny mouse ran quick across the floor","The tiny mouse ran quickly across the floor.","Use an adverb to describe how the mouse ran."],
    ["can me and leo play too","Can Leo and I play too?","Put the other person first and use the subject pronoun I."]
  ],
  4:[
    ["after lunch we walked to the science room","After lunch, we walked to the science room.","Use a comma after an introductory phrase."],
    ["the basket of apples were on the counter","The basket of apples was on the counter.","The subject is basket, not apples."],
    ["its going to rain before soccer practice","It's going to rain before soccer practice.","Use the contraction for it is."],
    ["ava asked can we build the model today","Ava asked, “Can we build the model today?”","Punctuate a direct quotation and the question inside it."],
    ["we brought sandwiches juice and oranges","We brought sandwiches, juice, and oranges.","Separate items in a series with commas."],
    ["my friend and me finished the poster","My friend and I finished the poster.","Use the subject pronoun I."],
    ["the rabbit moved silent through the garden","The rabbit moved silently through the garden.","Use an adverb to describe the verb moved."],
    ["each of the players have a water bottle","Each of the players has a water bottle.","The subject each is singular."],
    ["yesterday we go to the community pool","Yesterday, we went to the community pool.","Use past tense and a comma after the opening word."],
    ["did you remember your hat mittens and boots","Did you remember your hat, mittens, and boots?","Add a capital, list commas, and question mark."],
    ["there dog likes to sleep by the window","Their dog likes to sleep by the window.","Use the possessive word their."],
    ["the team practised hard but they was nervous","The team practised hard, but they were nervous.","Join the two complete thoughts with a comma and use were."]
  ],
  5:[
    ["although the trail was muddy we continued hiking","Although the trail was muddy, we continued hiking.","Use a comma after the dependent opening clause."],
    ["neither of the answers are completely correct","Neither of the answers is completely correct.","Neither is singular in formal written English."],
    ["the students finished there experiments carefully","The students finished their experiments carefully.","Use the possessive word their."],
    ["the wind howled the windows rattled","The wind howled, and the windows rattled.","Repair the run-on by joining the complete thoughts correctly."],
    ["we should of checked the map before leaving","We should have checked the map before leaving.","Use should have, not should of."],
    ["the documentary was interesting it was also surprising","The documentary was interesting; it was also surprising.","A semicolon can join closely related complete thoughts."],
    ["maya who loves astronomy found saturn first","Maya, who loves astronomy, found Saturn first.","Set off extra information and capitalize proper nouns."],
    ["if the rain stops we can practise outside","If the rain stops, we can practise outside.","Use a comma after an opening dependent clause."],
    ["the instructions were more clearer after the example","The instructions were clearer after the example.","Avoid a double comparison."],
    ["our group chose the topic because its relevant","Our group chose the topic because it's relevant.","Use the contraction for it is."],
    ["walking through the museum the fossils amazed us","Walking through the museum, we were amazed by the fossils.","Make the person walking the subject of the main clause."],
    ["the coach said that we done our best","The coach said that we did our best.","Use did for the simple past tense."]
  ],
  6:[
    ["despite the delay the team completed its presentation","Despite the delay, the team completed its presentation.","Use a comma after an introductory phrase."],
    ["the evidence suggest that the habitat is changing","The evidence suggests that the habitat is changing.","The singular subject evidence needs suggests."],
    ["the novel was suspenseful however the ending felt rushed","The novel was suspenseful; however, the ending felt rushed.","Use a semicolon before and comma after the conjunctive adverb."],
    ["between you and i the second plan is stronger","Between you and me, the second plan is stronger.","A preposition takes the object pronoun me."],
    ["each student should revise their paragraph careful","Each student should revise their paragraph carefully.","Use an adverb to modify revise."],
    ["the report includes maps charts and a glossary","The report includes maps, charts, and a glossary.","Use commas to separate items in a series."],
    ["having finished the experiment the results were recorded","Having finished the experiment, we recorded the results.","The person who finished must be the subject that follows."],
    ["the committee have reached it's decision","The committee has reached its decision.","Use singular agreement and the possessive its."],
    ["because the source was unreliable we looked for another","Because the source was unreliable, we looked for another.","Use a comma after an opening dependent clause."],
    ["the two explanations are different then each other","The two explanations are different from each other.","Use different from in formal writing."],
    ["she asked whether the data was accurate?","She asked whether the data was accurate.","An indirect question usually ends with a period."],
    ["the article that we read yesterday it described the discovery","The article that we read yesterday described the discovery.","Remove the repeated subject it."]
  ]
};

const vocabularyBank = {
  3:[
    ["Which word means almost the same as enormous?",["tiny","huge","quiet","smooth"],"huge","Enormous and huge both mean very large."],
    ["In “The path was narrow,” what does narrow mean?",["not wide","very long","brightly lit","full of turns"],"not wide","Context tells us the path has little width."],
    ["Which prefix changes happy to its opposite?",["re-","un-","pre-","mis-"],"un-","The prefix un- can mean not."],
    ["Which word is a verb?",["jump","blue","friend","slow"],"jump","A verb names an action or state."],
    ["What does reread mean?",["read again","read before","read badly","not read"],"read again","The prefix re- means again."],
    ["Choose the best word: The glass ornament was __, so we carried it carefully.",["fragile","massive","ordinary","distant"],"fragile","Fragile means easily broken."],
    ["Which pair are antonyms?",["begin / start","rapid / fast","ancient / modern","silent / quiet"],"ancient / modern","Antonyms have opposite meanings."],
    ["The suffix -ful in helpful means:",["without","full of","one who","again"],"full of","Helpful means full of help or providing help."],
    ["Which word belongs with ocean, lake, and river?",["water","forest","desert","mountain"],"water","All three are bodies of water."],
    ["What does predict mean?",["tell what may happen","explain the past","copy exactly","ask a question"],"tell what may happen","To predict is to say what you think will happen."],
    ["Choose the more precise verb: The eagle __ above the trees.",["went","soared","did","was"],"soared","Soared describes smooth, high flight."],
    ["Which word has the base word care?",["careless","carpet","scared","carry"],"careless","Careless is care plus the suffix -less."]
  ],
  4:[
    ["What does the prefix inter- mean in international?",["between or among","before","against","under"],"between or among","Inter- often means between or among."],
    ["Choose the best meaning of reluctant: Priya was reluctant to enter the dark cave.",["eager","unwilling","unable","prepared"],"unwilling","The dark cave makes hesitation likely."],
    ["Which word is the strongest replacement for said?",["whispered","made","went","felt"],"whispered","Whispered tells how the words were spoken."],
    ["Which pair are synonyms?",["observe / notice","scarce / plentiful","permit / refuse","expand / shrink"],"observe / notice","Both mean to see or become aware of something."],
    ["The suffix -less in harmless means:",["full of","without","able to","one who"],"without","Harmless means without harm."],
    ["In “Water was scarce after weeks without rain,” scarce means:",["dirty","hard to find","flowing","cold"],"hard to find","The lack of rain makes water limited."],
    ["Which word has a Greek or Latin root meaning to look or see?",["inspect","transport","audible","rewrite"],"inspect","The root spect relates to seeing or looking."],
    ["Choose the best transition: The first design was heavy. __, the new design was light.",["For example","In contrast","Meanwhile","Because"],"In contrast","The second sentence shows an opposite quality."],
    ["What does autobiography mean?",["a life story written by that person","a made-up adventure","a list of facts","a poem about nature"],"a life story written by that person","Auto means self and biography is a life story."],
    ["Which word is most specific?",["vehicle","car","electric hatchback","machine"],"electric hatchback","It names the narrowest category."],
    ["The word misjudge most nearly means:",["judge again","judge wrongly","avoid judging","judge early"],"judge wrongly","The prefix mis- means wrongly or badly."],
    ["Which word completes the analogy: kitten is to cat as calf is to __?",["cow","horse","sheep","goat"],"cow","A kitten is a young cat; a calf is a young cow."]
  ],
  5:[
    ["In “The scientist's explanation was concise,” concise means:",["brief and clear","long and confusing","loud and forceful","new and surprising"],"brief and clear","Concise writing uses few words clearly."],
    ["What does the root struct mean in construction?",["build","hear","write","carry"],"build","Struct relates to building or arranging."],
    ["Which transition best introduces a result?",["Consequently","Similarly","For instance","Meanwhile"],"Consequently","Consequently signals a result."],
    ["Which word has the most positive connotation?",["determined","stubborn","rigid","obstinate"],"determined","Determined usually praises persistence."],
    ["The prefix sub- in submarine means:",["under","across","before","many"],"under","A submarine travels under water."],
    ["Choose the best meaning: The crowd dispersed after the concert.",["gathered","spread apart","cheered","waited"],"spread apart","Dispersed means moved in different directions."],
    ["Which pair shows cause and effect?",["erosion / worn rock","winter / summer","question / answer","author / reader"],"erosion / worn rock","Erosion causes rock to wear away."],
    ["What does biodegradable mean?",["able to break down naturally","made of metal","harmful to plants","used only once"],"able to break down naturally","Bio relates to life and degradable means able to break down."],
    ["Which is the most precise verb? The river __ through the canyon.",["meandered","went","was","did"],"meandered","Meandered describes a winding path."],
    ["The suffix -ology most often means:",["study of","fear of","able to","without"],"study of","For example, biology is the study of life."],
    ["Which word is an antonym of abundant?",["scarce","ample","plentiful","generous"],"scarce","Scarce means in short supply."],
    ["Infer the meaning of nocturnal: Owls are nocturnal and hunt after sunset.",["active at night","unable to fly","living underground","awake all day"],"active at night","The clue after sunset points to nighttime activity."]
  ],
  6:[
    ["What does the root cred mean in credible?",["believe","write","move","measure"],"believe","Cred relates to belief or trust."],
    ["In “Her claim was plausible but unproven,” plausible means:",["seemingly reasonable","certainly false","already proven","hard to hear"],"seemingly reasonable","A plausible idea could be true based on what is known."],
    ["Which transition concedes a point before contrasting it?",["Admittedly","Therefore","For example","Likewise"],"Admittedly","Admittedly acknowledges a point before another is made."],
    ["Which word has the most neutral connotation?",["thin","scrawny","slender","gaunt"],"thin","Thin is the least emotionally loaded choice."],
    ["What does counterargument mean?",["a reason opposing a claim","a repeated conclusion","an unrelated example","a source citation"],"a reason opposing a claim","Counter- signals opposition."],
    ["The suffix -ity in visibility changes visible into:",["a noun","a verb","an adverb","a preposition"],"a noun","Visibility names the state of being visible."],
    ["Which word best replaces very important?",["essential","interesting","noticeable","ordinary"],"essential","Essential means absolutely necessary or extremely important."],
    ["In science writing, to synthesize sources means to:",["combine ideas into a new understanding","copy one source","list titles alphabetically","reject every opinion"],"combine ideas into a new understanding","Synthesis connects ideas across sources."],
    ["What does the root chron mean in chronological?",["time","place","sound","light"],"time","Chron relates to time."],
    ["Which pair are closest in meaning?",["verify / confirm","imply / state","expand / reduce","bias / fairness"],"verify / confirm","Both mean to establish that something is accurate."],
    ["Which phrase is an example of figurative language?",["the city never sleeps","the city has streets","the city is crowded","the city grew"],"the city never sleeps","The city is given a human action."],
    ["Infer ambiguous: The directions were ambiguous, so each group interpreted them differently.",["open to more than one meaning","perfectly clear","written quickly","missing a title"],"open to more than one meaning","Different interpretations signal unclear or multiple meanings."]
  ]
};

const passages = {
  3:[
    {title:"The Balcony Garden",text:"Mina wanted to grow food, but her apartment had no yard. She placed three pots on the sunny balcony and planted lettuce seeds. Every morning, she checked the soil with one finger. If it felt dry, she added a little water. Two weeks later, pale green leaves pushed through the soil. Mina measured them on Sundays and drew each change in a notebook.",questions:[
      ["Why did Mina use pots?",["Her apartment had no yard","She disliked gardens","The soil was frozen","The pots were gifts"],"Her apartment had no yard","The first sentence explains the problem."],
      ["What did Mina do when the soil felt dry?",["Added water","Moved the pots inside","Picked the leaves","Changed the soil"],"Added water","The passage states this directly."],
      ["What does measured mean in the passage?",["Found the size","Guessed the colour","Counted the pots","Smelled the leaves"],"Found the size","Mina tracked how much the leaves grew."]]},
    {title:"A Shortcut Home",text:"Eli usually walked home along Maple Street. One afternoon, he followed a narrow path beside the creek instead. A fallen branch blocked the trail, and the rocks were slippery from rain. Eli slowed down, stepped around the branch, and tested each rock before moving forward. The shortcut took longer than his usual route, but he discovered a quiet place where tiny fish flashed in the water.",questions:[
      ["Why were the rocks slippery?",["It had rained","Fish covered them","The creek was frozen","Eli spilled water"],"It had rained","The passage says the rocks were slippery from rain."],
      ["How did Eli move safely?",["He tested each rock","He ran quickly","He jumped over the creek","He turned off the path"],"He tested each rock","This action is stated directly."],
      ["What did Eli discover?",["A quiet place with fish","A new Maple Street","A lost backpack","A bridge home"],"A quiet place with fish","The final sentence describes the discovery."]]}
  ],
  4:[
    {title:"The Library Seed Swap",text:"The neighbourhood library usually lent books, but this spring it also lent an idea. Staff placed labelled envelopes of vegetable seeds beside the checkout desk. Visitors could take one envelope, grow the plants, and return seeds after harvest. Mr. Chen chose beans because they would climb the railing outside his window. By August, his vines formed a green screen and produced enough beans to share with two neighbours.",questions:[
      ["How was the seed swap meant to continue?",["Growers returned seeds after harvest","Visitors paid for each envelope","Staff planted every garden","Neighbours traded books"],"Growers returned seeds after harvest","Returning seeds replenishes the shared supply."],
      ["Why did Mr. Chen choose beans?",["They could climb his railing","They grew without sunlight","They needed no water","They were the only seeds left"],"They could climb his railing","The passage gives this reason."],
      ["What does produced mean here?",["Grew or yielded","Purchased","Cooked","Delivered"],"Grew or yielded","The vines created beans that could be shared."]]},
    {title:"Listening for Frogs",text:"At dusk, Nia and her grandfather carried a clipboard to the pond. They were helping a community science project count frog calls. Instead of looking for frogs, they listened for different patterns. One species made a sound like a finger moving across a comb. Another gave a single deep note. Nia recorded the time, weather, and number of calls. The information would help scientists notice changes in the pond habitat.",questions:[
      ["How did Nia identify the frogs?",["By their call patterns","By catching them","By their footprints","By their nests"],"By their call patterns","They listened instead of looking."],
      ["Why did Nia record the weather?",["To give scientists useful context","To predict her walk home","To choose a coat","To name the frogs"],"To give scientists useful context","Weather can affect calls and helps interpret the observations."],
      ["The project is best described as:",["community science","a music lesson","a fishing contest","a weather report"],"community science","Volunteers collected observations for scientific use."]]}
  ],
  5:[
    {title:"The Cooler Roof",text:"During hot afternoons, the school’s flat roof absorbed sunlight and warmed the rooms below. A student eco-team wondered whether a lighter surface could help. They placed identical boxes under black, silver, and white sheets, then measured the air inside each box every five minutes. The box under the white sheet stayed coolest. Their test was small, but it gave the principal evidence to investigate reflective roof materials before the next repair.",questions:[
      ["What variable did the students change?",["The colour of the sheet","The size of each box","The measuring time","The outdoor temperature"],"The colour of the sheet","The boxes and timing stayed the same."],
      ["Why is the test described as small?",["It used boxes rather than a whole roof","The sheets were hard to see","Few students knew about it","The roof was already repaired"],"It used boxes rather than a whole roof","The model offered evidence but was not a full-scale trial."],
      ["What conclusion was best supported?",["A light surface may reduce heating","Black roofs never need repair","Silver always costs less","Classrooms need more windows"],"A light surface may reduce heating","The white-covered box stayed coolest."]]},
    {title:"A Map Made of Sound",text:"When Theo joined the forest walk, he expected to sketch trees. Instead, the guide asked everyone to make a sound map. Theo marked his location at the centre of a page. For five quiet minutes, he added symbols around it: three quick lines for a woodpecker, a spiral for wind in the leaves, and a dotted arc for an airplane fading west. Comparing maps later showed that each person had noticed a different layer of the same place.",questions:[
      ["What did the symbols show?",["Sounds and their directions","Tree species and ages","Distances walked","Weather changes"],"Sounds and their directions","Theo placed sound symbols around his location."],
      ["What is a central idea of the passage?",["People notice different details in one place","Drawing trees is always difficult","Airplanes disturb every forest","Guides should speak quietly"],"People notice different details in one place","The comparison revealed different layers noticed by each person."],
      ["What does fading suggest about the airplane?",["Its sound became weaker","It landed nearby","It changed colour","It flew in circles"],"Its sound became weaker","A receding sound fades as it becomes quieter."]]}
  ],
  6:[
    {title:"The Repair Café",text:"On the first Saturday of each month, volunteers transformed the community hall into a repair café. Residents arrived with lamps, torn backpacks, and small appliances that might otherwise be discarded. The volunteers did not promise every item could be saved. Instead, they explained each diagnosis and invited owners to help with safe repairs. The event reduced waste, but its larger effect was harder to measure: people left with the confidence to investigate the next broken object before replacing it.",questions:[
      ["What does diagnosis mean in this context?",["Identification of the problem","Price of a replacement","History of the object","Promise of success"],"Identification of the problem","The volunteers explained what was wrong before attempting repairs."],
      ["Which outcome was harder to measure?",["People's growing confidence","The number of lamps","The hall's size","The date of each event"],"People's growing confidence","The passage explicitly contrasts waste reduction with confidence."],
      ["Which theme is best supported?",["Shared skills can make a community more resourceful","Every broken item should be repaired","New products are always wasteful","Experts should work alone"],"Shared skills can make a community more resourceful","Owners participate and gain confidence from volunteers."]]},
    {title:"A Darker Night",text:"A town council considered replacing bright white streetlights with warmer, shielded lamps. Supporters argued that directing light downward would preserve visibility while reducing glare and helping migrating birds. Some residents worried that dimmer-looking streets would feel unsafe. The council began a three-month pilot on two blocks and asked residents to report visibility concerns. It also partnered with a local astronomy club to measure sky brightness before and after the change.",questions:[
      ["Why did the council run a pilot?",["To gather evidence before a wider change","To avoid speaking with residents","To close the streets","To help the astronomy club sell lamps"],"To gather evidence before a wider change","The limited trial collects both resident and brightness data."],
      ["What competing concerns appear in the passage?",["Reducing glare and maintaining safety","Saving birds and closing roads","Astronomy and electricity prices","Warm lamps and cold weather"],"Reducing glare and maintaining safety","Supporters and concerned residents emphasize these two goals."],
      ["Which evidence would best evaluate the pilot?",["Visibility reports and sky-brightness measurements","The colour of nearby houses","The number of council members","Old photographs of the town"],"Visibility reports and sky-brightness measurements","Both measures directly test the stated goals and concerns."]]}
  ]
};

const spellingBank = {
  3:["because","people","friend","beautiful","different","thought","enough","every","country","school","really","favourite"],
  4:["separate","believe","necessary","surprise","favourite","neighbour","through","probably","calendar","knowledge","straight","different"],
  5:["environment","community","temperature","responsible","opportunity","dictionary","immediately","especially","physical","rhythm","excellent","curious"],
  6:["accommodate","conscience","exaggerate","independent","perspective","privilege","recommend","relevant","sufficient","threshold","vocabulary","committee"]
};
function englishQuestions(a,seed){
  const random=seeded(seed),g=a.grade,n=a.question_count;
  function shuffle(items){const copy=[...items];for(let i=copy.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]]}return copy}
  function cycle(bank,n){if(!bank.length)throw Error("Empty question bank");const out=[];while(out.length<n)out.push(...shuffle(bank));return out.slice(0,n)}
  function editing(n){return cycle(editingBank[g],n).map(item=>({kind:"editing",skill:"editing",prompt:"Rewrite the sentence correctly: "+item[0],answer:item[1],hint:item[2]}))}
  function vocabulary(n){return cycle(vocabularyBank[g],n).map(item=>({kind:"vocabulary",skill:"vocabulary",prompt:item[0],options:shuffle(item[1]),answer:item[2],hint:item[3]}))}
  function reading(n){let bank=[];for(const p of shuffle(passages[g]))for(const item of shuffle(p.questions))bank.push({kind:"reading",skill:"reading",passageTitle:p.title,passage:p.text,prompt:item[0],options:shuffle(item[1]),answer:item[2],hint:item[3]});return cycle(bank,n)}
  function spelling(n){return cycle(spellingBank[g],n).map(word=>({kind:"spelling",skill:"spelling",prompt:"Listen, then type the word.",answer:word,hint:"Listen again, then try the sounds in order."}))}
  let questions;
  const mode=ENGLISH_MODE[a.mode];
  if(mode==="reading")questions=reading(n);
  else if(mode==="editing")questions=editing(n);
  else if(mode==="vocabulary")questions=vocabulary(n);
  else if(mode==="spelling")questions=spelling(n); // custom spelling remains local; not uploaded
  else {const r=n>=8?2:1,e=Math.ceil((n-r)/2),v=n-r-e;questions=shuffle([...reading(r),...editing(e),...vocabulary(v)])}
  return questions.map((q,i)=>({...q,question_id:"q"+(i+1)}));
}
function normalize(value){return String(value||"").normalize("NFKC").replace(/[“”]/g,'"').replace(/[‘’]/g,"'").replace(/\s+/g," ").replace(/\s+([,.!?;:])/g,"$1").trim();}
function answerMatches(question,value){if(question.type==="choice")return value===question.answer;if(question.type==="spelling")return normalize(value).toLocaleLowerCase("en-CA")===question.answer.toLocaleLowerCase("en-CA");return normalize(value)===normalize(question.answer);}
function mathMatch(q,a){
  const parse=x=>{x=String(x).trim();if(/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(x))return Number(x);let m=x.match(/^(-?\d+)\s*\/\s*(\d+)$/);return m&&+m[2]?+m[1]/+m[2]:NaN};
  let x=parse(a),y=parse(q.answer);
  if(!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x-y)>1e-8)return false;
  return q.prompt.startsWith("Simplify:")?String(a).replace(/\s+/g,"")===q.answer:true;
}
function matches(q,a){if(typeof a!=="string"||!a.trim())return false;return q.kind==="math"?mathMatch(q,a):answerMatches({type:q.options?"choice":q.kind==="spelling"?"spelling":"text",answer:q.answer},a)}
function generate(a,engine,seed){assertAssignment(a);if(engine!==ENGINE[a.subject])throw Error("Unsupported engine version; do not resume with new questions");verifySeed(a,seed);return a.subject==="math"?mathQuestions(a,seed):englishQuestions(a,seed)}
return Object.freeze({ENGINE,SKILLS,MATH_FOCUS,ENGLISH_MODE,createSeed,generate,matches,normalize});
});
