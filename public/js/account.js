/* ---------- identity (one per browser tab) ---------- */
var token;
try{token=sessionStorage.getItem('sd_token')}catch(e){}
if(!token){
  var rnd=new Uint8Array(12);crypto.getRandomValues(rnd);
  token=Array.from(rnd,function(b){return ('0'+b.toString(16)).slice(-2)}).join('');
  try{sessionStorage.setItem('sd_token',token)}catch(e){}
}
var nameIn=$('myName');
try{nameIn.value=localStorage.getItem('sd_name')||''}catch(e){}
nameIn.addEventListener('input',function(){try{localStorage.setItem('sd_name',nameIn.value.trim())}catch(e){}});
/* ---------- names: a Google account, a typed nickname, or Guest1234 ---------- */
var guestName='';
try{guestName=localStorage.getItem('sd_guest')||''}catch(e){}
if(!/^Guest\d{4}$/.test(guestName)){
  guestName='Guest'+(1000+Math.floor(Math.random()*9000));
  try{localStorage.setItem('sd_guest',guestName)}catch(e){}
}
nameIn.placeholder=guestName;
var googleToken='',googleUser=null;
// read the name out of the token for display only; the server does the real check
function readToken(t){
  try{
    var raw=atob(t.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'));
    var p=JSON.parse(decodeURIComponent(Array.prototype.map.call(raw,function(c){return '%'+('0'+c.charCodeAt(0).toString(16)).slice(-2)}).join('')));
    return p.exp*1000>Date.now()+30000?p:null;
  }catch(e){return null}
}
function showAccount(){
  nameIn.disabled=!!googleUser;
  if(googleUser)nameIn.value=googleUser.name||googleUser.given_name||'Player';
  else{try{nameIn.value=localStorage.getItem('sd_name')||''}catch(e){nameIn.value=''}}
  $('gsignin').classList.toggle('hidden',!!googleUser||!window.google);
  $('gsignout').classList.toggle('hidden',!googleUser);
  $('gsignin2').classList.toggle('hidden',!!googleUser||!window.google);
  if(window.paintInvite)paintInvite(); // lobby.js loads later
}
function useToken(t){
  var p=readToken(t);
  googleToken=p?t:'';googleUser=p;
  try{p?localStorage.setItem('sd_google',t):localStorage.removeItem('sd_google')}catch(e){}
  showAccount();
}
try{var saved=localStorage.getItem('sd_google');if(saved)useToken(saved)}catch(e){}
// the Google button only appears once a client ID is set in wrangler.jsonc
fetch('/config').then(function(r){return r.json()}).then(function(cfg){
  if(!cfg.googleClientId)return;
  var s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';s.async=true;
  s.onload=function(){
    google.accounts.id.initialize({client_id:cfg.googleClientId,auto_select:true,callback:function(r){useToken(r.credential)}});
    google.accounts.id.renderButton($('gsignin'),{theme:'outline',size:'large',text:'signin_with',shape:'pill'});
    google.accounts.id.renderButton($('gsignin2'),{theme:'outline',size:'large',text:'signin_with',shape:'pill'});
    showAccount();
    // tokens last an hour: quietly renew for someone who signed in before
    var returning=false;try{returning=localStorage.getItem('sd_signed')==='1'}catch(e){}
    if(returning&&!googleUser)google.accounts.id.prompt();
  };
  document.head.appendChild(s);
}).catch(function(){});
$('gsignout').addEventListener('click',function(){
  if(window.google)google.accounts.id.disableAutoSelect();
  try{localStorage.removeItem('sd_signed')}catch(e){}
  useToken('');
});
function myName(){return googleUser?nameIn.value:(nameIn.value.trim()||guestName)}
// a fresh token, or nothing if it has expired
function myToken(){
  if(!googleToken||!readToken(googleToken))return undefined;
  try{localStorage.setItem('sd_signed','1')}catch(e){}
  return googleToken;
}

/* ---------- helpers ---------- */
function show(id){if($(id).classList.contains('hidden'))window.scrollTo(0,0);document.body.classList.toggle('playing',id==='game');if(id!=='game')document.body.classList.remove('myturn');if(id!=='end')stopVictory();MUSIC.set(id==='game'?'game':id==='end'?null:'lobby');['menu','board100','playMenu','sizeMenu','botMenu','wait','invite','game','end'].forEach(function(s){$(s).classList.toggle('hidden',s!==id)})}
var toastT;
function toast(t){var el=$('toast');el.textContent=t;el.classList.add('on');clearTimeout(toastT);toastT=setTimeout(function(){el.classList.remove('on')},2200)}
function genCode(){
  var al='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',a=new Uint8Array(6);crypto.getRandomValues(a);
  return Array.from(a,function(b){return al[b%al.length]}).join('');
}

/* ---------- connection ---------- */
var ws=null,code=null,botLevel=null,roomSize=9,retry=0,closing=true,rt=null;
var S=null,sel=-1,oppSel=-1;

function wsUrl(){return (location.protocol==='https:'?'wss://':'ws://')+location.host+'/ws/'+code}
function inviteLink(){return location.origin+location.pathname+'?room='+code}
function send(o){if(ws&&ws.readyState===1)ws.send(JSON.stringify(o))}