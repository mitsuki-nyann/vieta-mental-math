/* 画面表示・テンキー・クイズの進行 */
function show(id){
  ["view-home","view-quiz","view-result","view-stats","view-review","view-ref"].forEach(function(v){document.getElementById(v).classList.toggle("hidden", v!==id)});
  window.scrollTo(0,0);
  if(id==="view-home") renderHomeStats();
}
function renderHomeStats(){
  var tot=allAttempts.length, cor=allAttempts.filter(function(a){return a.correct}).length;
  document.getElementById("statSets").textContent=sessions.length;
  document.getElementById("statAcc").textContent= tot? Math.round(cor/tot*100)+"%" : "—";
  document.getElementById("statReview").textContent=reviewQueue.length;
  document.getElementById("reviewCount").textContent= reviewQueue.length? ("復習待ち "+reviewQueue.length+" 件") : "間違えた問題はまだありません";
  document.getElementById("btnReview").disabled = reviewQueue.length===0;
}

// ---------- Setup UI ----------
var lvWrap=document.getElementById("levelChips");
LEVELS.forEach(function(L){
  var b=document.createElement("button"); b.className="chip"; b.textContent=L.name.split(" ")[0]+" "+L.name.split(" ").slice(1).join(" "); b.setAttribute("aria-pressed", L.lv===selLevel?"true":"false");
  b.onclick=function(){ selLevel=L.lv; updateChips(); }; b.dataset.lv=L.lv; lvWrap.appendChild(b);
});
var patWrap=document.getElementById("patternChips");
PATTERNS.forEach(function(P){
  var b=document.createElement("button"); b.className="chip"; b.textContent=P.name; b.setAttribute("aria-pressed", P.id===selPattern?"true":"false");
  b.onclick=function(){ selPattern=P.id; updateChips(); }; b.dataset.pat=P.id; patWrap.appendChild(b);
});
function updateChips(){
  lvWrap.querySelectorAll(".chip").forEach(function(c){c.setAttribute("aria-pressed", Number(c.dataset.lv)===selLevel?"true":"false")});
  patWrap.querySelectorAll(".chip").forEach(function(c){c.setAttribute("aria-pressed", c.dataset.pat===selPattern?"true":"false")});
  var L=LEVELS[selLevel-1]; document.getElementById("lvDesc").innerHTML="<b>"+L.name+"</b> — "+L.desc;
  var P=PATTERNS.filter(function(x){return x.id===selPattern})[0]; if(P) document.getElementById("patDesc").innerHTML="<b>"+P.name+"</b> — "+P.desc;
}
updateChips();

// ---------- Keypad ----------
var KEYS=["7","8","9","⌫","4","5","6","C","1","2","3","±","0","/","00","答"];
var keypadEl=document.getElementById("keypad");
KEYS.forEach(function(k){
  var b=document.createElement("button"); b.className="key"+((k==="⌫"||k==="C"||k==="±"||k==="/")?" fn":"")+((k==="答")?" go":""); b.textContent=(k==="答"?"答える":k);
  b.onclick=function(){ onKey(k); }; keypadEl.appendChild(b);
});
function onKey(k){
  if(!quiz || quiz.judged) { if(k==="答") judge(); return; }
  var f=quiz.fieldsEl[quiz.activeField]; if(!f) return;
  var cur=f.dataset.val||"";
  if(k==="⌫") cur=cur.slice(0,-1);
  else if(k==="C") cur="";
  else if(k==="±"){ cur = cur.startsWith("-")? cur.slice(1) : ("-"+cur); if(cur==="-"&&false) cur="-"; }
  else if(k==="答"){ judge(); return; }
  else if(k==="/"){ if(cur.indexOf("/")<0 && cur!=="" && cur!=="-") cur+="/"; }
  else if(k==="00"){ if(cur!==""&&cur!=="-"&&!cur.endsWith("/")) cur+="00"; }
  else { // digit
    if(cur.replace("-","").replace("/","").length<10) cur+=k;
  }
  f.dataset.val=cur; f.querySelector(".val").textContent=cur;
}

// ---------- Quiz flow ----------
var timerInt=null;
function startTimer(){
  clearInterval(timerInt);
  timerInt=setInterval(function(){
    if(!quiz) return;
    var el;
    if(quiz.mode==="attack"){ quiz.remain-=0.25; if(quiz.remain<=0){ quiz.remain=0; finishQuiz(); } el="残り "+Math.ceil(quiz.remain)+" 秒"; }
    else { quiz.elapsed+=0.25; var m=Math.floor(quiz.elapsed/60), s=Math.floor(quiz.elapsed%60); el=String(m).padStart(2,"0")+":"+String(s).padStart(2,"0"); }
    document.getElementById("timerLabel").textContent=el;
  },250);
}
function startQuiz(mode, questions){
  quiz={mode:mode, questions:questions, idx:0, correct:0, elapsed:0, remain:60, judged:false, activeField:0, fieldsEl:[], results:[]};
  document.getElementById("quizModeLabel").textContent = mode==="attack"?"⏱ 60秒タイムアタック":(mode==="review"?"↻ 復習モード":"学習モード Lv"+selLevel);
  show("view-quiz"); startTimer(); renderQuestion();
}
function genSet(n){ var qs=[]; for(var i=0;i<n;i++) qs.push(genQuestion(selLevel, selPattern)); return qs; }

function renderQuestion(){
  var q=quiz.questions[quiz.idx];
  quiz.judged=false; quiz.activeField=0;
  document.getElementById("progBar").style.width = quiz.mode==="attack" ? "100%" : ((quiz.idx)/quiz.questions.length*100)+"%";
  document.getElementById("qCount").textContent = quiz.mode==="attack" ? (quiz.idx+1)+" 問目" : (quiz.idx+1)+" / "+quiz.questions.length;
  document.getElementById("qPattern").textContent = ({sumprod:"係数→和・積",roots:"式→解",coeff:"解→式",sym:"対称式",cubic:"3次"})[q.pattern]||"";
  document.getElementById("qScore").textContent="正解 "+quiz.correct;
  document.getElementById("qEquation").innerHTML=q.eqHtml;
  document.getElementById("qAsk").textContent=q.ask;
  var wrap=document.getElementById("qFields"); wrap.innerHTML=""; wrap.className="fields"+(q.fields.length>1?" two":"");
  quiz.fieldsEl=[];
  q.fields.forEach(function(fd,i){
    var b=document.createElement("button"); b.type="button"; b.className="field"+(i===0?" active":""); b.dataset.val="";
    b.innerHTML="<small>"+fd.label+"</small><span class='val'></span>";
    b.onclick=function(){ quiz.activeField=i; quiz.fieldsEl.forEach(function(x,j){x.classList.toggle("active", j===i)}); };
    wrap.appendChild(b); quiz.fieldsEl.push(b);
  });
  var fb=document.getElementById("feedback"); fb.className="feedback"; fb.innerHTML="";
  document.getElementById("btnJudge").classList.remove("hidden");
  document.getElementById("btnNext").classList.add("hidden");
  document.getElementById("btnNext").textContent = (quiz.mode!=="attack" && quiz.idx===quiz.questions.length-1) ? "結果を見る →" : "次へ →";
}
function mistakeTag(q, userVals){
  // sign error if any field is negation of answer
  for(var i=0;i<q.fields.length;i++){ var u=userVals[i], a=q.fields[i].ans; if(u && a.n!==0 && u.n===-a.n && u.d===a.d) return "符号ミス"; }
  for(var i=0;i<q.fields.length;i++){ var u2=userVals[i], a2=q.fields[i].ans; if(u2 && a2.d!==1 && u2.d===1) return "分数ミス"; }
  return "計算ミス";
}
function judge(){
  if(!quiz || quiz.judged) return;
  var q=quiz.questions[quiz.idx];
  var userVals=quiz.fieldsEl.map(function(f){return parseInput(f.dataset.val||"")});
  if(userVals.some(function(v){return v===null})){ 
    var fb=document.getElementById("feedback"); fb.className="feedback show ng"; fb.innerHTML="<b>まだ入力が空の欄があります</b><br>分数は「−16/15」のように / を使って入力してください。空欄をタップすると入力先が切り替わります。"; return;
  }
  var ok;
  if(q.orderFree){
    ok = (fEq(userVals[0],q.fields[0].ans)&&fEq(userVals[1],q.fields[1].ans)) || (fEq(userVals[0],q.fields[1].ans)&&fEq(userVals[1],q.fields[0].ans));
  } else {
    ok = q.fields.every(function(fd,i){return fEq(userVals[i], fd.ans)});
  }
  quiz.judged=true;
  quiz.fieldsEl.forEach(function(f,i){
    var good = q.orderFree ? (fEq(userVals[i],q.fields[0].ans)||fEq(userVals[i],q.fields[1].ans)) : fEq(userVals[i], q.fields[i].ans);
    f.classList.add(good?"correct":"wrong"); f.classList.remove("active");
  });
  var tag = ok? null : mistakeTag(q,userVals);
  if(ok) quiz.correct++;
  allAttempts.push({lv:q.lv, pattern:q.pattern, correct:ok, tag:tag});
  quiz.results.push({q:q, ok:ok, tag:tag, user:userVals.map(function(v){return fStr(v)})});
  if(!ok && quiz.mode!=="review"){
    enqueueReview(q);
  }
  saveStore();
  if(quiz.mode==="review" && ok){
    // remove one matching review item handled at finish; mark result
  }
  document.getElementById("qScore").textContent="正解 "+quiz.correct;
  var fb2=document.getElementById("feedback"); fb2.className="feedback show "+(ok?"ok":"ng");
  var ansStr=q.fields.map(function(fd){return fd.label+" = "+fStr(fd.ans)}).join("， ");
  fb2.innerHTML="<b>"+(ok?"⭕ 正解！":"❌ 不正解")+"</b>"+(tag?'<span class="tag">'+tag+'</span>':"")+"<br>答え： "+ansStr+"<ol class='steps'>"+q.explain.map(function(s){return "<li>"+s+"</li>"}).join("")+"</ol>";
  document.getElementById("btnJudge").classList.add("hidden");
  document.getElementById("btnNext").classList.remove("hidden");
  if(quiz.mode==="attack" && !ok){ /* attack continues immediately */ }
}
function nextQuestion(){
  if(!quiz) return;
  if(quiz.mode==="attack"){
    quiz.questions.push(genQuestion(selLevel, selPattern)); quiz.idx++; renderQuestion(); return;
  }
  quiz.idx++;
  if(quiz.idx>=quiz.questions.length) finishQuiz(); else renderQuestion();
}
function finishQuiz(){
  clearInterval(timerInt);
  if(!quiz) return;
  if(quiz.mode!=="attack") sessions.push({total:quiz.questions.length, correct:quiz.correct});
  if(quiz.mode==="review"){
    // Advance spaced repetition per item: correct -> next interval (1->3->7 days) or graduate; wrong -> back to tomorrow
    quiz.results.forEach(function(r){
      var id=r.q._reviewId; if(id==null) return;
      var item=null; for(var i=0;i<reviewQueue.length;i++){ if(reviewQueue[i].id===id){ item=reviewQueue[i]; break; } }
      if(!item) return;
      if(r.ok){
        if(item.stage>=3){ reviewQueue=reviewQueue.filter(function(x){return x.id!==id}); }
        else { item.stage++; item.dueAt=dueAtForStage(item.stage); }
      } else { item.stage=1; item.dueAt=dueAtForStage(1); }
    });
  }
  saveStore();
  document.getElementById("resultTitle").textContent = quiz.mode==="attack" ? "タイムアタック結果" : (quiz.mode==="review"?"復習結果":"セット結果");
  document.getElementById("resultScore").textContent=quiz.correct;
  document.getElementById("resultTotal").textContent= quiz.mode==="attack" ? quiz.results.length : quiz.questions.length;
  var sec=Math.round(quiz.elapsed);
  document.getElementById("resultDetail").textContent = quiz.mode==="attack" ? "60秒で "+quiz.results.length+" 問に挑戦しました" : ("所要時間 "+Math.floor(sec/60)+"分"+(sec%60)+"秒 ／ Lv"+(quiz.questions[0]?quiz.questions[0].lv:"")+" ／ 間違えた問題は復習リストに保存されました（翌日→3日後→7日後）");
  var list=document.getElementById("resultList"); list.innerHTML="";
  quiz.results.forEach(function(r,i){
    var d=document.createElement("div"); d.className="review-item";
    d.innerHTML="<b>"+(r.ok?"⭕":"❌")+" 問"+(i+1)+"</b> "+(r.tag?'<span class="pill">'+r.tag+'</span>':"")+"<br><span>"+r.q.eqHtml.replace(/<[^>]+>/g,"")+"</span><br>答え： "+r.q.fields.map(function(fd){return fd.label+"="+fStr(fd.ans)}).join("， ")+(r.ok?"":" ／ あなた： "+r.user.join("， "));
    list.appendChild(d);
  });
  var done=quiz; quiz=null;
  show("view-result");
}

// ---------- Stats / Review rendering ----------
function renderStats(){
  var body=document.getElementById("statsBody");
  if(!allAttempts.length){ body.innerHTML="<p class='note'>まだ記録がありません。まずは学習モードを1セット解いてみてください。</p>"; return; }
  var byLv={};
  allAttempts.forEach(function(a){ byLv[a.lv]=byLv[a.lv]||{t:0,c:0}; byLv[a.lv].t++; if(a.correct)byLv[a.lv].c++; });
  var rows=Object.keys(byLv).sort().map(function(lv){ var v=byLv[lv]; return "<tr><td>Lv"+lv+"</td><td class='num'>"+v.t+" 問</td><td class='num'>"+Math.round(v.c/v.t*100)+"%</td></tr>"}).join("");
  var tags={}; allAttempts.forEach(function(a){ if(a.tag) tags[a.tag]=(tags[a.tag]||0)+1 });
  var tagStr=Object.keys(tags).length? Object.keys(tags).map(function(t){return t+" × "+tags[t]}).join(" ／ ") : "ミスなし";
  body.innerHTML="<table><tr><th>レベル</th><th class='num'>問題数</th><th class='num'>正答率</th></tr>"+rows+"</table><p style='margin-top:14px'><b>ミスの傾向：</b>"+tagStr+"</p><p class='note'>復習待ち： "+reviewQueue.length+" 件（間隔：翌日 → 3日後 → 7日後）</p>";
}
function renderReview(){
  var body=document.getElementById("reviewBody");
  if(!reviewQueue.length){ body.innerHTML="<p class='note'>復習待ちの問題はありません。</p>"; document.getElementById("btnStartReview").disabled=true; return; }
  document.getElementById("btnStartReview").disabled=false;
  body.innerHTML="";
  reviewQueue.slice(0,20).forEach(function(item,i){
    var d=document.createElement("div"); d.className="review-item";
    d.innerHTML="<b>問 "+(i+1)+"</b> <span class='pill'>"+dueLabel(item)+"（段階 "+item.stage+"/3）</span><br>"+item.q.eqHtml+"<br><span class='note'>"+item.q.ask+" ／ 答え： "+item.q.fields.map(function(fd){return fd.label+"="+fStr(fd.ans)}).join("， ")+"</span>";
    body.appendChild(d);
  });
}

// ---------- Buttons ----------
document.getElementById("btnLearn").onclick=function(){ startQuiz("learn", genSet(10)); };
document.getElementById("btnAttack").onclick=function(){ startQuiz("attack", [genQuestion(selLevel, selPattern)]); };
document.getElementById("btnReview").onclick=function(){ renderReview(); show("view-review"); };
document.getElementById("btnStats").onclick=function(){ renderStats(); show("view-stats"); };
document.getElementById("btnRef").onclick=function(){ show("view-ref"); };
document.getElementById("btnJudge").onclick=judge;
document.getElementById("btnNext").onclick=nextQuestion;
document.getElementById("btnSkip").onclick=function(){ if(!quiz) return; if(quiz.judged){ nextQuestion(); return; } allAttempts.push({lv:quiz.questions[quiz.idx].lv, pattern:quiz.questions[quiz.idx].pattern, correct:false, tag:"未回答"}); quiz.results.push({q:quiz.questions[quiz.idx], ok:false, tag:"未回答", user:["—"]}); if(quiz.mode!=="review") enqueueReview(quiz.questions[quiz.idx]); saveStore(); nextQuestion(); };
document.getElementById("btnQuit").onclick=function(){ clearInterval(timerInt); quiz=null; show("view-home"); };
document.getElementById("btnHome2").onclick=function(){ show("view-home"); };
document.getElementById("btnHome3").onclick=function(){ show("view-home"); };
document.getElementById("btnHome4").onclick=function(){ show("view-home"); };
document.getElementById("btnHome5").onclick=function(){ show("view-home"); };
document.getElementById("btnRetry").onclick=function(){ startQuiz("learn", genSet(10)); };
document.getElementById("btnStartReview").onclick=function(){
  if(!reviewQueue.length) return;
  var items=reviewQueue.slice().sort(function(a,b){return (a.dueAt||0)-(b.dueAt||0)}).slice(0,10);
  var qs=items.map(function(it){ var q=JSON.parse(JSON.stringify(it.q)); q._reviewId=it.id; return q; });
  startQuiz("review", shuffle(qs));
};
renderHomeStats();
