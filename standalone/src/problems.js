/* 出題ロジック：分数計算・解の生成・問題の組み立て */
// ---------- Fraction ----------
function gcd(a,b){a=Math.abs(a);b=Math.abs(b);while(b){var t=a%b;a=b;b=t}return a||1}
function frac(n,d){ if(d===undefined)d=1; if(d<0){n=-n;d=-d} var g=gcd(n,d); return {n:n/g,d:d/g}; }
function fAdd(a,b){return frac(a.n*b.d+b.n*a.d, a.d*b.d)}
function fMul(a,b){return frac(a.n*b.n, a.d*b.d)}
function fNeg(a){return frac(-a.n,a.d)}
function fEq(a,b){return a.n===b.n && a.d===b.d}
function fStr(f){ if(f.d===1) return String(f.n); return f.n+"/"+f.d; }
function fHtml(f){ if(f.d===1) return String(f.n); return '<span style="display:inline-block;vertical-align:middle;text-align:center;line-height:1.05"><span style="display:block;border-bottom:2px solid currentColor;padding:0 4px">'+f.n+'</span><span style="display:block;padding:0 4px">'+f.d+'</span></span>'; }
function parseInput(s){
  if(!s || s==="-" || s==="/") return null;
  s=s.trim();
  if(s.indexOf("/")>=0){ var p=s.split("/"); if(p.length!==2) return null; var n=parseInt(p[0],10), d=parseInt(p[1],10); if(isNaN(n)||isNaN(d)||d===0) return null; return frac(n,d); }
  var v=parseInt(s,10); if(isNaN(v)) return null; return frac(v,1);
}
function lcm(a,b){return a*b/gcd(a,b)}
function randInt(a,b){return a+Math.floor(Math.random()*(b-a+1))}
function pick(arr){return arr[Math.floor(Math.random()*arr.length)]}
function shuffle(a){for(var i=a.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1));var t=a[i];a[i]=a[j];a[j]=t}return a}

// ---------- Levels & Patterns ----------
var LEVELS=[
 {lv:1, name:"Lv1 整数解・基本", desc:"解は小さな整数、a=1。まずは符号と因数分解の感覚から。例：x²−5x+6=0 → 和 5・積 6"},
 {lv:2, name:"Lv2 整数解・負も混ざる", desc:"解は −9〜9 の整数、a=1。負の解や和が負になるパターンに慣れます。"},
 {lv:3, name:"Lv3 a≠1", desc:"2x² や 3x² など。α+β = −b/a の割り算が暗算の山場です。"},
 {lv:4, name:"Lv4 分数解", desc:"解に 1/2, 2/3, −3/5 など。例：15x²+16x−7=0 → 和 −16/15。通分・約分を速く。"},
 {lv:5, name:"Lv5 分数＋対称式", desc:"分数解と対称式の合わせ技。α²+β² などを和・積だけで処理します。"},
 {lv:6, name:"Lv6 無理数・3次", desc:"2±√3 のような共役ペアと3次方程式。和・積は有理数になる点が攻略の鍵。"}
];
var PATTERNS=[
 {id:"sumprod", name:"係数→和・積", desc:"方程式を見て、解の和 α+β と積 αβ を答える。解と係数の関係の基本形"},
 {id:"roots", name:"式→解", desc:"方程式を見て、2つの解そのものを答える。和と積の手がかりから解のペアを探す練習"},
 {id:"coeff", name:"解→式", desc:"解が与えられるので、x² + px + q = 0 の p と q を答える。逆向きに考える練習"},
 {id:"sym", name:"対称式", desc:"α²+β² や 1/α+1/β など、対称式の値を答える。和と積だけから計算する練習"},
 {id:"random", name:"ランダム", desc:"上の4パターンからランダムに出題。バランスよく鍛えたいときにおすすめ"}
];
var selLevel=1, selPattern="sumprod";

// ---------- Problem generation (reverse generation) ----------
function rootsForLevel(lv){
  if(lv===1){ var a,b; do{a=randInt(-4,5)}while(a===0); do{b=randInt(-4,5)}while(b===a||b===0); return [frac(a),frac(b)]; }
  if(lv===2){ var a2,b2; do{a2=randInt(-9,9)}while(a2===0); do{b2=randInt(-9,9)}while(b2===a2); return [frac(a2),frac(b2)]; }
  if(lv===3){ var a3=randInt(-7,7)||3, b3; do{b3=randInt(-7,7)}while(b3===a3); return [frac(a3),frac(b3)]; }
  // fraction roots Lv4-5
  var dens=[2,2,3,3,4,5];
  function fr(){ var d=pick(dens), n; do{n=randInt(-9,9)}while(n===0||gcd(n,d)!==1); return frac(n,d); }
  var r1=fr(), r2=fr(); if(fEq(r1,r2)) r2=fr();
  return [r1,r2];
}
function eqFromRoots(r1,r2,lv){
  var S=fAdd(r1,r2), P=fMul(r1,r2);
  var L=lcm(r1.d,r2.d);
  var a=L; if(lv===3) a=pick([2,3,2,3,4]);
  if(lv<=2) a=1;
  // ensure integer b,c: scale a to multiple of L and of denom of P
  var need=lcm(L, P.d); if(a%need!==0) a=need*(Math.max(1,Math.round(a/need))||1);
  if(lv===3 && a%need!==0) a=need*randInt(1,2);
  var bF=fMul(frac(a), fNeg(S)), cF=fMul(frac(a), P);
  return {a:a, b:bF.n, c:cF.n, S:S, P:P};
}
function fmtEq(a,b,c){
  function term(coef, sym, first){
    if(coef===0) return "";
    var sign = coef<0 ? " − " : (first? "" : " ＋ ");
    if(first && coef<0) sign="−";
    var av=Math.abs(coef);
    var num = (sym && av===1) ? "" : String(av);
    return sign+num+sym;
  }
  var s = (a===1?"":a) + '<span class="var">x</span>²';
  s += term(b,'<span class="var">x</span>',false);
  s += term(c,'',false);
  return s+" = 0";
}
function fmtEqCubic(e1,e2,e3){ // x^3 - e1 x^2 + e2 x - e3
  function t(v,sym,first){ if(v===0)return""; var sign=v<0?" − ":(first?"":" ＋ "); if(first&&v<0)sign="−"; var av=Math.abs(v); return sign+((sym&&av===1)?"":av)+sym; }
  return '<span class="var">x</span>³' + t(-e1,'<span class="var">x</span>²',false) + t(e2,'<span class="var">x</span>',false) + t(-e3,'',false) + " = 0";
}

function genQuestion(lv, patternWanted){
  var pattern = patternWanted==="random" ? pick(["sumprod","roots","coeff","sym"]) : patternWanted;
  // Lv6 special
  if(lv===6 && Math.random()<0.30){
    // irrational conjugate pair p ± sqrt(q)
    var p=randInt(-3,3), q=pick([2,3,5,6,7,10]);
    var S=frac(2*p), P=frac(p*p-q);
    var eq={a:1,b:-2*p,c:p*p-q,S:S,P:P};
    var rootStr = p===0 ? ("±√"+q) : (p+" ± √"+q);
    if(pattern==="roots"||pattern==="coeff") pattern="sumprod"; // ask sum/prod for irrational
    return buildQ(lv, pattern, eq, null, "解は "+rootStr+" です", S, P);
  }
  if(lv===6 && Math.random()<0.30){
    // cubic with integer roots
    var rs=[randInt(-5,5),randInt(-5,5),randInt(-5,5)];
    var e1=rs[0]+rs[1]+rs[2], e2=rs[0]*rs[1]+rs[1]*rs[2]+rs[2]*rs[0], e3=rs[0]*rs[1]*rs[2];
    return {
      lv:lv, pattern:"cubic", eqHtml:fmtEqCubic(e1,e2,e3), ask:"α+β+γ と αβγ を求めよう（3次方程式）",
      fields:[{label:"α + β + γ", ans:frac(e1)},{label:"αβγ", ans:frac(e3)}],
      roots:rs, S:frac(e1), P:frac(e3),
      explain:["符号：積 αβγ = "+e3+" の符号から、負の解の個数が偶数か奇数か当たりをつける","候補：積の約数から3つの解の候補を挙げる（解は "+rs.join(", ")+"）","検算：和が "+e1+"、積が "+e3+" になるか確かめる"]
    };
  }
  var roots=rootsForLevel(lv);
  var eq=eqFromRoots(roots[0],roots[1],lv);
  return buildQ(lv, pattern, eq, roots, null, eq.S, eq.P);
}
function buildQ(lv, pattern, eq, roots, extraNote, S, P){
  var eqHtml=fmtEq(eq.a,eq.b,eq.c);
  var base={lv:lv, pattern:pattern, eqHtml:eqHtml, eq:eq, roots:roots, S:S, P:P};
  if(pattern==="sumprod"){
    base.ask="α + β と αβ を求めよう"; if(extraNote) base.ask=extraNote+" ／ "+base.ask;
    base.fields=[{label:"α + β", ans:S},{label:"αβ", ans:P}];
    base.explain=["符号：α+β = −b/a = "+fStr(frac(-eq.b,eq.a))+"、αβ = c/a = "+fStr(frac(eq.c,eq.a))+"。符号を先に確定させる","候補：積 "+fStr(P)+" の約数の組を挙げ、和が "+fStr(S)+" になる組を探す"+(roots?("（解は "+fStr(roots[0])+" と "+fStr(roots[1])+"）"):""),"検算：候補の和・積が係数と一致するか確かめる"];
  } else if(pattern==="roots"){
    base.ask="解 α, β を求めよう（順不同）";
    base.fields=[{label:"解 1つめ", ans:roots[0]},{label:"解 2つめ", ans:roots[1]}];
    base.explain=["符号：和 "+fStr(S)+" と積 "+fStr(P)+" の符号から、解の符号の組み合わせを絞る","候補：積 "+fStr(P)+" の約数ペアを和 "+fStr(S)+" と照らす","検算：解は "+fStr(roots[0])+" と "+fStr(roots[1])+"。和・積に戻して一致を確認"];
    base.orderFree=true;
  } else if(pattern==="coeff"){
    base.ask="解が "+fStr(roots[0])+" , "+fStr(roots[1])+" のとき、x² + px + q = 0 の p, q は？";
    base.eqHtml="解： α = "+fStr(roots[0])+"， β = "+fStr(roots[1]);
    base.fields=[{label:"p", ans:fNeg(S)},{label:"q", ans:P}];
    base.explain=["符号：p = −(α+β) なので和の符号を反転させるのがポイント。和は "+fStr(S),"候補：q = αβ = "+fStr(P)+"。p = "+fStr(fNeg(S)),"検算：x² + ("+fStr(fNeg(S))+")x + ("+fStr(P)+") に解を戻して 0 になるか確かめる"];
  } else { // sym
    var choices=[
      {label:"α² + β²", val:fAdd(fMul(S,S), fNeg(fMul(frac(2),P))), how:"α²+β² = (α+β)² − 2αβ"},
      {label:"(α − β)²", val:fAdd(fMul(S,S), fNeg(fMul(frac(4),P))), how:"(α−β)² = (α+β)² − 4αβ"},
      {label:"(α + 1)(β + 1)", val:fAdd(fAdd(P,S),frac(1)), how:"(α+1)(β+1) = αβ + (α+β) + 1"}
    ];
    if(!(P.n===0)) choices.push({label:"1/α + 1/β", val:frac(S.n*P.d, S.d*P.n), how:"1/α + 1/β = (α+β)/αβ"});
    var ch=pick(choices);
    base.ask=ch.label+" の値を求めよう";
    base.fields=[{label:ch.label, ans:ch.val}];
    base.explain=["符号：まず和 "+fStr(S)+" と積 "+fStr(P)+" を係数から読む","候補："+ch.how+" に当てはめる","検算：代入して計算すると "+fStr(ch.val)+" になるか確かめる"];
  }
  return base;
}
