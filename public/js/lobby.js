/* ---------- quick reactions (pixel pictures, drawn from text grids) ---------- */
var FACE=['..kkkkk..','.kyyyyyk.','kyyyyyyyk','kyyyyyyyk','kyyyyyyyk','kyyyyyyyk','kyyyyyyyk','.kyyyyyk.','..kkkkk..'];
function face(changes){var g=FACE.slice();for(var row in changes)g[row]=changes[row];return g}
var REACTS=[
  {name:'Haha',art:face({2:'kykyyykyk',3:'kkykykykk',5:'kykkkkkyk',6:'kyykwkyyk'})},
  {name:'Cry',art:face({3:'kykkykkyk',4:'kybyyybyk',5:'kybkkkbyk',6:'kybyyybyk'})},
  {name:'Angry',art:face({2:'kkyyyyykk',3:'kyykykyyk',4:'kykkykkyk',6:'kyykkkyyk'}),color:'#ff6b4a'},
  {name:'Hurry up!',art:['kkkkkkkkk','.kwwwwwk.','..kyyyk..','...kyk...','....k....','...kwk...','..kwywk..','.kyyyyyk.','kkkkkkkkk']}
];
function reactSvg(r){
  var col={k:'#111111',y:r.color||'#ffd21f',w:'#ffffff',b:'#3b82f6'},h='';
  r.art.forEach(function(row,y){for(var x=0;x<row.length;x++)if(row[x]!=='.')h+='<rect x="'+x+'" y="'+y+'" width="1" height="1" fill="'+col[row[x]]+'"/>'});
  return '<svg viewBox="0 0 9 9" shape-rendering="crispEdges" aria-hidden="true">'+h+'</svg>';
}
function showReaction(slot,i){
  var box=$('box'+slot),r=REACTS[i];if(!box||!r)return;
  var a=box.getBoundingClientRect(),el=document.createElement('div'),old=$('bubble'+slot);
  if(old)old.remove();
  el.className='bubble';el.id='bubble'+slot;el.setAttribute('role','status');
  el.innerHTML=reactSvg(r)+r.name;
  document.body.appendChild(el);
  el.style.left=Math.max(8,Math.min(innerWidth-el.offsetWidth-8,a.left+a.width/2-el.offsetWidth/2))+'px';
  el.style.top=Math.max(8,Math.min(innerHeight-el.offsetHeight-8,a.top+Math.max(100,Math.min(170,a.height-90))))+'px';
  SFX.play('tick',0,i/3);
  if(canAnim)el.animate([{transform:'scale(.2)',opacity:0},{transform:'scale(1.15)',opacity:1,offset:.12},{transform:'scale(1)',offset:.2},{transform:'translateY(0)',opacity:1,offset:.85},{transform:'translateY(-20px)',opacity:0}],{duration:2200,fill:'forwards'});
  setTimeout(function(){el.remove()},2200);
}
function buildReacts(){
  var bar=document.createElement('div');bar.className='reacts';
  REACTS.forEach(function(r,i){
    var b=document.createElement('button');b.type='button';b.innerHTML=reactSvg(r)+'<span>'+r.name+'</span>';
    b.addEventListener('click',function(){
      send({t:'react',e:i});
      [].forEach.call(bar.children,function(x){x.disabled=true});
      setTimeout(function(){[].forEach.call(bar.children,function(x){x.disabled=false})},2000);
    });
    bar.appendChild(b);
  });
  var msg=$('msg');msg.parentNode.insertBefore(bar,msg); // inside the board's column
}
function renderAwards(){
  var box=$('awards');box.innerHTML='';
  (S.awards||[]).forEach(function(a){
    var d=document.createElement('div');d.className='award';
    var t=document.createElement('b');t.textContent=a.name;d.appendChild(t);
    var who=a.who.length>1?'Both':a.who[0]===S.you?'You':S.names[a.who[0]];
    d.appendChild(document.createTextNode(who+' · '+a.text));
    box.appendChild(d);
  });
}
buildReacts();

function connect(){
  clearTimeout(rt);closing=false;
  var sock=new WebSocket(wsUrl());ws=sock;
  sock.onopen=function(){retry=0;send({t:'hello',token:token,name:myName(),google:myToken(),bot:botLevel||undefined,size:roomSize,rank:roomRank,accept:accepted||undefined})};
  sock.onmessage=function(e){var m;try{m=JSON.parse(e.data)}catch(x){return}handle(m)};
  sock.onclose=function(){
    if(closing||ws!==sock)return;
    $('msg').textContent='Connection lost. Reconnecting…';
    rt=setTimeout(connect,Math.min(1000*Math.pow(2,retry++),8000));
  };
}
function enterRoom(c,level,size){
  code=c;S=null;sel=-1;oppSel=-1;pending=false;notesGid=null;resetAnim();
  botLevel=level||null;
  try{if(size)sessionStorage.setItem('sd_size_'+c,size);else size=+sessionStorage.getItem('sd_size_'+c)||9}catch(e){}
  roomSize=size||9;
  roomRank=false;invite=null;accepted=0;
  try{roomRank=sessionStorage.getItem('sd_rank_'+c)==='1'}catch(e){}
  try{if(level)sessionStorage.setItem('sd_bot_'+c,level);else botLevel=sessionStorage.getItem('sd_bot_'+c)||null}catch(e){}
  history.replaceState(null,'','?room='+c);
  $('waitTitle').textContent=botLevel?'Starting game…':'Connecting…';$('waitStatus').textContent='';
  $('hostBox').classList.add('hidden');
  show('wait');connect();
}
function leaveRoom(){
  invite=null;accepted=0;
  closing=true;clearTimeout(rt);
  if(ws){try{ws.close()}catch(e){}}
  ws=null;S=null;code=null;botLevel=null;sel=-1;oppSel=-1;pending=false;notesGid=null;resetAnim();
  history.replaceState(null,'',location.pathname);
  show('menu');
}
setInterval(function(){send({t:'ping'})},25000);

/* ---------- friend setup (host) and ranked invite (friend) ---------- */
var roomRank=false,invite=null,accepted=0;
function choose(size,rank){
  roomSize=size;roomRank=rank;
  try{sessionStorage.setItem('sd_size_'+code,size);sessionStorage.setItem('sd_rank_'+code,rank?'1':'0')}catch(e){}
  send({t:'setup',size:size,rank:rank});
}
$('set9').addEventListener('click',function(){choose(9,roomRank)});
$('set16').addEventListener('click',function(){choose(16,roomRank)});
$('setCasual').addEventListener('click',function(){choose(roomSize,false)});
$('setRanked').addEventListener('click',function(){choose(roomSize,true)});
function paintInvite(){
  // showAccount() can run before these variables exist
  if(!invite)return;
  var signed=!!myToken();
  $('invTitle').textContent=invite.host+' challenges you';
  $('invText').textContent='Ranked battle, '+(invite.size===16?'Super Sudoku 16 × 16':'Normal Sudoku 9 × 9')+'. The result changes your Elo and the clock never pauses.'+(signed?'':' Sign in with Google to accept.');
  $('invAccept').disabled=!signed||!!accepted;
  $('invAccept').textContent=accepted?'Joining…':'Accept battle';
}
function hello(){send({t:'hello',token:token,name:myName(),google:myToken(),accept:accepted||undefined})}
$('invAccept').addEventListener('click',function(){accepted=invite.size;paintInvite();hello()});
$('invNo').addEventListener('click',function(){leaveRoom()});

/* spinner on buttons that wait for the server */
['set9','set16','setCasual','setRanked','rematch','invAccept'].forEach(function(id){
  $(id).addEventListener('click',function(){var b=this;if(b.getAttribute('aria-pressed')==='true')return;b.classList.add('loading');setTimeout(function(){b.classList.remove('loading')},6000)});
});

/* ---------- server messages ---------- */
/* ---------- ranked: wait in the queue, then join the room we are given ---------- */
var queueSock=null,wasRanked=false;
function stopQueue(){var s=queueSock;queueSock=null;if(s){try{s.close()}catch(e){}}}
function startRanked(){
  if(!myToken()){show('menu');toast('Sign in with Google here to play ranked.');return}
  stopQueue();
  show('wait');$('hostBox').classList.add('hidden');
  $('waitTitle').textContent='Finding an opponent…';$('waitStatus').textContent='Connecting…';
  var s=new WebSocket(location.origin.replace(/^http/,'ws')+'/ranked');queueSock=s;
  s.onopen=function(){s.send(JSON.stringify({t:'queue',google:myToken()}))};
  s.onmessage=function(e){
    if(s!==queueSock)return;
    var m=JSON.parse(e.data);
    if(m.t==='queued')$('waitStatus').textContent='Your rating: '+m.elo+' Elo';
    else if(m.t==='match'){stopQueue();toast('Opponent found!');enterRoom(m.room,undefined,9)}
    else if(m.t==='signin'){stopQueue();show('menu');toast('Please sign in with Google again.')}
  };
  s.onclose=function(){if(s===queueSock){queueSock=null;show('playMenu');toast('Lost the connection to matchmaking.')}};
}
$('ranked').addEventListener('click',startRanked);

/* ---------- leaderboard ---------- */
var lbAsk=0;
function showLeaders(){
  var ask=++lbAsk,list=$('lbList'),status=$('lbStatus'),t=myToken();
  show('board100');list.innerHTML='';status.textContent='Loading…';
  fetch('/leaderboard',{headers:t?{Authorization:'Bearer '+t}:{}}).then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(d){
    if(ask!==lbAsk)return;
    status.textContent=d.rows.length?'Ranked players by Elo':'No ranked matches yet. Be the first!';
    d.rows.concat(d.me?[d.me]:[]).forEach(function(p){
      var li=document.createElement('li');if(p.you)li.className='me';
      // names come from other players, so they are only ever set as text
      [['span','#'+p.rank],['b',p.name+(p.you?' (you)':'')],['span',p.elo+' Elo'],['small',p.wins+' won · '+p.losses+' lost · '+p.draws+' drawn']].forEach(function(c){
        var el=document.createElement(c[0]);el.textContent=c[1];li.appendChild(el);
      });
      list.appendChild(li);
    });
  }).catch(function(){if(ask===lbAsk)status.textContent='Could not load the leaderboard. Try again.'});
}
$('leaders').addEventListener('click',showLeaders);
$('lbBack').addEventListener('click',function(){lbAsk++;show('menu')});
$('cancel').addEventListener('click',stopQueue);
function handle(m){
  [].forEach.call(document.querySelectorAll('button.loading'),function(b){b.classList.remove('loading')});
  if(m.t==='invite'){
    if(!m.ranked){invite=null;accepted=0;hello();return}
    if(accepted!==m.size)accepted=0;
    invite=m;show('invite');paintInvite();return;
  }
  if(m.t==='signin'){accepted=0;useToken('');toast('Please sign in with Google again.');return}
  if(m.t==='selfplay'){accepted=0;paintInvite();toast('You can’t play a ranked battle against your own account.');return}
  if(m.t==='hostaway'){$('invText').textContent='Waiting for '+invite.host+' to come back. The battle starts by itself.';return}
  if(m.t==='cancelled'){leaveRoom();toast('Your opponent did not join. No Elo lost.');return}
  if(m.t==='full'){leaveRoom();toast('That game already has two players.');return}
  if(m.t==='sel'){if(S&&S.phase==='playing'&&S.turn!==S.you){oppSel=m.i;render()}return}
  if(m.t==='react'){showReaction(m.slot,m.e);return}
  if(m.t!=='state')return;
  var fresh=!S||S.seq!==m.seq||S.phase!==m.phase;
  var prevCells=S&&S.gid===m.gid?puCells(S):null;
  if(m.board&&m.board.length&&m.board.length!==NN)setSize(m.board.length===256?16:9);
  var prevTurn=S&&S.gid===m.gid?(S.phase==='playing'?S.turn:S.phase==='mystery'||S.phase==='cloudpick'?-1:-2):-2;
  m.at=performance.now()+(m.remaining||0);
  S=m;
  invite=null;
  if(S.phase==='playing'&&skipSpin)skipSpin(); // the server has moved on: never cover the board
  pending=false;
  if(m.gid!==undefined)syncNotes(m.gid);
  if(m.board)pruneNotes();
  if(fresh)oppSel=-1;
  if(fresh&&S.phase==='playing')reportSel();
  var anim=S.phase!=='waiting'&&S.log?syncLog():false;
  if(S.phase==='draw')startDraw();else stopDraw();
  if(S.phase==='intro')announceGrace();else stopIntro();
  if(S.phase==='playing'&&prevTurn!==-2&&prevTurn!==S.turn&&S.turn===S.you)SFX.play('turn',.45);
  if((S.phase==='playing'||S.phase==='mystery'||S.phase==='cloudpick')&&prevCells){
    var moved=puCells(S).filter(function(c){return prevCells.indexOf(c)<0});
    if(moved.length){
      moved.forEach(pulseCell);SFX.play('warp');
      if(!(S.last&&S.last.pu))toast(moved.length>1?'Some bonuses moved!':'New bonus: '+PU[S.pu[moved[0]]].name+'!');
    }
  }
  // let the last star land before the result screen replaces the board
  if(S.phase==='over'&&anim){holdEnd=true;setTimeout(function(){holdEnd=false;render()},S.last&&S.last.pu?(S.last.got?11500:5500):S.last&&S.last.combo?4200:2800)}
  render();
}
function puCells(st){var a=[];if(st&&st.pu)for(var i=0;i<NN;i++)if(st.pu[i]&&!(st.board&&st.board[i]))a.push(i);return a}
function render(){
  if(!S)return;
  if(S.phase==='waiting'){show('wait');renderWait()}
  else if(S.phase==='over'&&!holdEnd){show('end');renderEnd()}
  else{show('game');renderGame()}
}

/* ---------- waiting room ---------- */
function renderWait(){
  var host=S.you===0;
  $('hostBox').classList.toggle('hidden',!host);
  $('waitTitle').textContent=host?'Play a friend':'Waiting for the host…';
  var set=S.setup;
  if(host){
    roomSize=set.size;
    [['set9',set.size===9],['set16',set.size===16],['setCasual',!set.ranked],['setRanked',set.ranked]].forEach(function(x){$(x[0]).setAttribute('aria-pressed',x[1])});
    $('setRanked').disabled=!set.canRank;
    $('rankHint').textContent=!set.canRank?'To play ranked, sign in with Google on the main menu first.':set.ranked?'Your friend has to sign in with Google and accept.':'';
  }
  $('waitStatus').textContent=host
    ?'Choose your game, then send the link. It starts when your friend '+(set.ranked?'accepts.':'opens it.')
    :'The host is reconnecting. The game will start in a moment.';
  $('link').value=inviteLink();
}
$('copy').addEventListener('click',function(){
  var l=inviteLink();
  function fallback(){var i=$('link');i.select();try{document.execCommand('copy');toast('Link copied!')}catch(e){toast('Press Ctrl+C to copy')}}
  if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(l).then(function(){toast('Link copied!')},fallback)}
  else fallback();
});
$('link').addEventListener('focus',function(){this.select()});
if(navigator.share){
  $('share').addEventListener('click',function(){
    navigator.share({title:'Sudoku Duel',text:'Join me for a Sudoku Duel!',url:inviteLink()}).catch(function(){});
  });
}else{$('share').classList.add('hidden')}