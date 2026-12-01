/* 記録の保存（localStorage）と復習キュー */
// ---------- State ----------
var STORE_KEY="vieta-standalone-v1";
var sessions=[]; // {total, correct}
var allAttempts=[]; // {lv, pattern, correct, tag}
var reviewQueue=[]; // {id, q snapshot, dueAt, stage}
var quiz=null;
var _nextId=1;
function saveStore(){
  try{ localStorage.setItem(STORE_KEY, JSON.stringify({sessions:sessions, allAttempts:allAttempts, reviewQueue:reviewQueue, nextId:_nextId})); }catch(e){}
}
function loadStore(){
  try{
    var raw=localStorage.getItem(STORE_KEY); if(!raw) return;
    var d=JSON.parse(raw);
    if(Array.isArray(d.sessions)) sessions=d.sessions;
    if(Array.isArray(d.allAttempts)) allAttempts=d.allAttempts;
    if(Array.isArray(d.reviewQueue)) reviewQueue=d.reviewQueue;
    if(d.nextId) _nextId=d.nextId;
  }catch(e){}
}
loadStore();
function dueAtForStage(stage){ var days = stage<=1?1:(stage===2?3:7); return Date.now()+days*24*60*60*1000; }
function dueLabel(item){
  if(!item.dueAt) return "明日";
  var diff=item.dueAt-Date.now();
  if(diff<=0) return "復習できます";
  var days=Math.ceil(diff/(24*60*60*1000));
  var dt=new Date(item.dueAt);
  return "あと"+days+"日（"+(dt.getMonth()+1)+"/"+dt.getDate()+"〜）";
}
function enqueueReview(q){
  reviewQueue.push({id:_nextId++, q:q, dueAt:dueAtForStage(1), stage:1});
  saveStore();
}
