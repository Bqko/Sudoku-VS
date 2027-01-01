/* ---------- slot-machine draw: who goes first ---------- */
var drawGid=null,drawTok=0,ROW=64;
function stopDraw(){drawTok++;var o=$('draw');if(o)o.classList.add('hidden');document.documentElement.classList.remove('blurred')}
function startDraw(){
  if(drawGid===S.gid)return;
  drawGid=S.gid;
  var tok=++drawTok,first=S.turn,second=1-first,names=S.names,you=S.you;
  function label(p){return names[p]+(p===you?' (you)':'')}
  var T=36;if(T%2!==first)T++; // item k shows player k % 2, so the reel must stop on an item of the winner's parity
  var strip=$('dStrip'),reel=$('dReel');
  strip.innerHTML='';
  for(var k=0;k<=T+1;k++){
    var it=document.createElement('div');it.className='ritem r'+(k%2);
    var sm=document.createElement('small');sm.textContent=k%2?'Player II':'Player I';
    var nm=document.createElement('b');nm.textContent=label(k%2);
    it.appendChild(sm);it.appendChild(nm);strip.appendChild(it);
  }
  function setPos(pos){strip.style.transform='translateY('+(-(pos-1)*ROW)+'px)'}
  setPos(0);
  reel.classList.remove('win');
  $('dTitle').textContent='Who goes first?';
  $('dFirst').textContent='…';$('dSecond').textContent='…';
  $('dFirst').className='';$('dSecond').className='';
  $('draw').classList.remove('hidden');
  document.documentElement.classList.add('blurred');

  function reveal(sound){
    if(tok!==drawTok)return;
    setPos(T);
    $('dFirst').textContent=label(first);$('dFirst').className='r'+first;
    $('dSecond').textContent=label(second);$('dSecond').className='r'+second;
    $('dTitle').textContent=first===you?'You go first!':names[first]+' goes first!';
    if(canAnim)reel.classList.add('win');
    if(sound)SFX.play('win');
  }
  // joined late (page refreshed or reconnected during the draw): just show the result
  if(!canAnim||S.remaining<DRAWMS-1200){reveal(false);return}

  var LEAD=700,SPIN=4600,lever=$('dLever').lastElementChild;
  setTimeout(function(){
    if(tok!==drawTok)return;
    SFX.play('lever');
    lever.animate([{transform:'translateY(0)'},{transform:'translateY(70px)'},{transform:'translateY(0)'}],{duration:420,easing:'ease-in-out'});
  },250);
  var t0=performance.now()+LEAD,lastF=0,lastTick=0;
  function frame(now){
    if(tok!==drawTok)return;
    var el=now-t0;
    if(el<0){requestAnimationFrame(frame);return}
    var u=Math.min(1,el/SPIN),pos=T*(1-Math.pow(1-u,3.2));
    setPos(pos);
    var f=Math.floor(pos);
    if(f>lastF){lastF=f;if(now-lastTick>45){lastTick=now;SFX.play('tick',0,u)}}
    if(u<1)requestAnimationFrame(frame);
    else{
      setPos(T);SFX.play('stop');
      setTimeout(function(){reveal(true)},350);
    }
  }
  requestAnimationFrame(frame);
}

document.addEventListener('keydown',function(e){
  if(!S||(S.phase!=='playing'&&S.phase!=='grace'&&S.phase!=='intro')||e.target.tagName==='INPUT')return;
  var key=N===16?'0123456789abcdef'.indexOf(e.key.toLowerCase())+1:'123456789'.indexOf(e.key)+1;
  if(e.key.length===1&&key>0&&!e.ctrlKey&&!e.metaKey){enter(key);return}
  if(e.key==='n'||e.key==='N'){if(isMyTurn())setNotesMode(!notesMode);return}
  if(sel<0){ // the first arrow press picks a square
    if(e.key.indexOf('Arrow')===0){e.preventDefault();for(var f=0;f<NN;f++)if(!S.board[f]&&!blocked(f)){sel=f;reportSel();render();break}}
    return;
  }
  if(e.key==='Backspace'||e.key==='Delete'){clearNotes();return}
  var d={ArrowLeft:-1,ArrowRight:1,ArrowUp:-N,ArrowDown:N}[e.key];
  if(d){
    var j=sel+d;
    var k=sel;
    // step over squares that are under clouds
    do{if((d===-1&&k%N===0)||(d===1&&k%N===N-1)){k=-1;break}k+=d}while(k>=0&&k<NN&&blocked(k));
    if(k>=0&&k<NN){sel=k;reportSel();render()}
    e.preventDefault();
  }
});

$('leave').addEventListener('click',function(){
  if(confirm('Resign? You will lose the match.'))send({t:'resign'});
});

/* ---------- victory screen: dancing boy + confetti out of the box ---------- */
var BOY={W:22,H:30,pal:{"K": "#111111", "S": "#ffcfa3", "H": "#6b3e1e", "C": "#ff8787", "M": "#c0392b", "R": "#f03e3e", "Y": "#ffd21f", "N": "#1c4fa1", "T": "#3b82f6", "P": "#374151", "B": "#7c2d12"},frames:[["......................", ".........KK...........", "........KYYK..........", "........KRRK..........", ".......KRRYYK.........", ".......KRYYRK.........", "......KRYYRRYK........", "......KYYRRYYK........", ".....KYYRRYYRRK...KK..", "....KNNNNNNNNNNK.KSSK.", ".....KHHHHHHHHK..KSSK.", "....KHHSSSSSSHHK.KTTK.", "....KSSKSSSSKSSKKTTK..", "....KSSKSSSSKSSKKTTK..", "....KSCSMSSMSCSKTTK...", "....KSSSSMMSSSSKTTK...", ".....KSSSSSSSSKTTK....", ".....KTTTTTTTTKTTK....", "....KTTTTTTTTTTTK.....", "...KTTTTTYYTTTKK......", "...KTTTTTYYTTTK.......", "..KTTKTTTTTTTTK.......", ".KKTTKTTTTTTTTK.......", "KSSTK.KPPPKKPPPK......", "KSSK..KPPPKKPPPK......", ".KK..KBBBBKBBBBK......", ".....KBBBBKBBBBK......", "......KKKK.KKKK.......", "......................", "......................"], ["..........KK..........", ".........KYYK.........", ".........KYRK.........", "........KYRRYK........", "........KRRYYK........", ".......KRRYYRRK.......", ".......KRYYRRYK.......", "..KK..KRYYRRYYRK..KK..", ".KSSKKNNNNNNNNNNKKSSK.", ".KSSK.KHHHHHHHHK.KSSK.", "..KTTKHHSSSSSSHHKKTTK.", "..KTTKSSKSSSSKSSKKTTK.", "...KTTSSKSSSSKSSKTTK..", "...KTTSCSMSSMSCSKTTK..", "....KTTSSSMMSSSSTTK...", "....KTTSSSSSSSSKTTK...", ".....KTTTTTTTTTTTK....", ".....KTTTTTTTTTTTK....", "......KTTTYYTTTKK.....", "......KTTTYYTTTK......", "......KTTTTTTTTK......", "......KTTTTTTTTK......", "......KKKKKKKKKK......", ".....KPPPK..KPPPK.....", "....KBBBBK.KBBBBK.....", "....KBBBBK.KBBBBK.....", ".....KKKK...KKKK......", "......................", "......................", "......................"], ["......................", "...........KK.........", "..........KYYK........", "..........KRRK........", ".........KRRYYK.......", ".........KRYYRK.......", "........KRYYRRYK......", "........KYYRRYYK......", "..KK...KYYRRYYRRK.....", ".KSSK.KNNNNNNNNNNK....", ".KSSK..KHHHHHHHHK.....", "..KTTKKHHSSSSSSHHK....", "...KTTKSSKSSSSKSSK....", "...KTTKSSKSSSSKSSK....", "....KTTSCSMSSMSCSK....", "....KTTSSSSMMSSSSK....", ".....KTTSSSSSSSSK.....", ".....KTTTTTTTTTTKK....", "......KTTTTTTTTTTTK...", ".......KTTTYYTTTKTTK..", ".......KTTTYYTTTKTTK..", ".......KTTTTTTTTKKTTK.", ".......KTTTTTTTTKKTTK.", "......KPPPKKPPPK..KSSK", "......KPPPKKPPPK..KSSK", ".....KBBBBKBBBBK...KK.", ".....KBBBBKBBBBK......", "......KKKK.KKKK.......", "......................", "......................"], ["......................", "......................", "..........KK..........", ".........KYYK.........", ".........KRYK.........", "........KRYYRK........", "........KYYRRK........", ".......KYYRRYYK.......", ".......KYRRYYRK.......", "......KYRRYYRRYK......", ".....KNNNNNNNNNNK.....", "......KHHHHHHHHK......", ".....KHHSSSSSSHHK.....", ".....KSSKSSSSKSSK.....", ".....KSSKSSSSKSSK.....", ".....KSCSMSSMSCSK.....", ".....KSSSSMMSSSSK.....", "......KSSSSSSSSK......", "KKKKKKKTTTTTTTTKKKKKKK", "SSTTTTTTTTTTTTTTTTTTSS", "SSKKKKKTTTYYTTTKKKKKSS", "KK....KTTTYYTTTK....KK", "......KTTTTTTTTK......", ".....KKTTTTTTTTKK.....", "....KPPPKKKKKKPPPK....", "...KBBBBK...KBBBBK....", "...KBBBBK...KBBBBK....", "....KKKK.....KKKK.....", "......................", "......................"]]};
var vicGid=null,vicTimer=0,vicFrame=0,confRaf=0,confParts=[],confLast=0,confStart=0;
function drawBoy(k){
  var cv=$('vcanvas'),c=cv.getContext('2d'),f=BOY.frames[k];
  if(!c)return;
  c.clearRect(0,0,cv.width,cv.height);
  for(var y=0;y<f.length;y++)for(var x=0;x<f[y].length;x++){
    var ch=f[y][x];if(ch==='.')continue;
    c.fillStyle=BOY.pal[ch];c.fillRect(x,y,1,1);
  }
}
var CONF_COLORS=['#ff6b6b','#ffd21f','#4dabf7','#69db7c','#da77f2','#ff922b','#ffffff'];
function spawnConfetti(n){
  var b=$('vbox').getBoundingClientRect();
  for(var i=0;i<n;i++){
    // three "cannons" on the top edge of the box: left corner, middle, right corner
    var src=Math.floor(Math.random()*3),x=b.left+b.width*(src===0?.08:src===1?.5:.92),dir=src===0?-1:src===2?1:0;
    var sz=Math.random()<.5?6:8;
    confParts.push({x:x+(Math.random()-.5)*20,y:b.top+6,
      vx:dir*(2+Math.random()*7)+(Math.random()-.5)*(dir?3:9),vy:-(9+Math.random()*10),
      w:sz,h:Math.random()<.4?sz*2:sz,c:CONF_COLORS[Math.floor(Math.random()*CONF_COLORS.length)]});
  }
  if(confParts.length>260)confParts.splice(0,confParts.length-260);
}
function confettiLoop(now){
  var cv=$('confetti');
  if(!cv||cv.classList.contains('hidden'))return;
  var dt=Math.min(2.5,(now-confLast)/16.67||1);confLast=now;
  if(cv.width!==innerWidth||cv.height!==innerHeight){cv.width=innerWidth;cv.height=innerHeight}
  var c=cv.getContext('2d');if(!c)return;c.clearRect(0,0,cv.width,cv.height);
  var age=now-confStart;
  spawnConfetti(age<1800?4:1); // a big burst at first, then a steady trickle
  for(var i=confParts.length-1;i>=0;i--){
    var p=confParts[i];
    p.vy+=.38*dt;p.vx*=Math.pow(.992,dt);p.x+=p.vx*dt;p.y+=p.vy*dt;
    if(p.y>cv.height+20){confParts.splice(i,1);continue}
    c.fillStyle=p.c;c.fillRect(Math.round(p.x),Math.round(p.y),p.w,p.h);
  }
  confRaf=requestAnimationFrame(confettiLoop);
}
function stopVictory(){
  clearInterval(vicTimer);vicTimer=0;cancelAnimationFrame(confRaf);confParts=[];
  var cv=$('confetti');if(cv){cv.classList.add('hidden');var c=cv.getContext('2d');if(c)c.clearRect(0,0,cv.width,cv.height)}
}
function startVictory(){
  if(vicGid===S.gid)return;
  vicGid=S.gid;
  var me=S.scores[S.you],opp=S.scores[1-S.you];
  $('vicMe').textContent='YOU';$('vicOppName').textContent=S.names[1-S.you];
  $('vicMeN').textContent=me;$('vicOppN').textContent=opp;
  $('vic').querySelector('.me').style.color=S.you?'var(--p2)':'var(--p1)';
  $('vic').querySelector('.opp').style.color=S.you?'var(--p1)':'var(--p2)';
  vicFrame=0;drawBoy(0);
  SFX.play('horn');
  if(!MUSIC.jingle('win'))SFX.play('win',.35);
  if(!canAnim)return; // reduced motion: a still picture, no dancing or confetti
  // the star totals count up
  var t0=performance.now();
  (function cnt(now){
    var k=Math.min(1,(now-t0)/1100),e=1-Math.pow(1-k,3);
    $('vicMeN').textContent=Math.round(me*e);$('vicOppN').textContent=Math.round(opp*e);
    if(k<1&&vicGid===S.gid)requestAnimationFrame(cnt);
  })(t0);
  vicTimer=setInterval(function(){vicFrame=(vicFrame+1)%BOY.frames.length;drawBoy(vicFrame)},190);
  var cv=$('confetti');cv.classList.remove('hidden');
  confStart=confLast=performance.now();
  confRaf=requestAnimationFrame(confettiLoop);
}

/* ---------- losing screen: the same box, but a rain cloud, tears and a dropped party hat ---------- */
function drawSad(k){
  var c=$('vcanvas').getContext('2d');if(!c)return;
  function r(col,x,y,w,h){c.fillStyle=col;c.fillRect(x,y,w,h)}
  var K='#111111',skin='#ffcfa3',hair='#6b3e1e',shirt='#3b82f6',tear='#7dd3fc';
  var sigh=(k%8>=4)?1:0; // head and shoulders sink slowly
  c.clearRect(0,0,22,30);
  [3,7,11,15,18].forEach(function(x,j){r('#93c5fd',x,6+(k*2+j*7)%22,1,2)}); // rain, behind the boy
  // cloud
  r(K,6,0,6,1);r(K,4,1,14,1);r(K,2,2,18,4);r(K,3,6,16,1);
  r('#cbd5e1',6,1,6,1);r('#cbd5e1',4,2,14,1);r('#94a3b8',3,3,16,2);r('#64748b',3,5,16,1);
  // legs and shoes
  r(K,7,23,8,6);r('#374151',8,23,2,5);r('#374151',12,23,2,5);r('#7c2d12',7,28,3,1);r('#7c2d12',12,28,3,1);
  // shirt and hanging arms
  r(K,5,17+sigh,12,7-sigh);r(shirt,6,18+sigh,10,5-sigh);r('#1c4fa1',7,19+sigh,1,4-sigh);r('#1c4fa1',14,19+sigh,1,4-sigh);
  r(K,3,18+sigh,3,7);r(K,16,18+sigh,3,7);r(shirt,4,19+sigh,1,4);r(shirt,17,19+sigh,1,4);r(skin,4,23+sigh,1,1);r(skin,17,23+sigh,1,1);
  // head
  var y=8+sigh;
  r(K,6,y,10,10);r(skin,7,y+1,8,8);r(hair,7,y+1,8,2);r(hair,7,y+3,1,2);r(hair,14,y+3,1,2);
  r(hair,9,y+3,1,1);r(hair,8,y+4,1,1);r(hair,12,y+3,1,1);r(hair,13,y+4,1,1); // worried eyebrows
  r(K,8,y+5,2,1);r(K,12,y+5,2,1);              // closed eyes
  r(K,10,y+7,2,1);r(K,9,y+8,1,1);r(K,12,y+8,1,1); // frown
  r(tear,8,y+6+k%4,1,2);r(tear,13,y+6+(k+2)%4,1,2);
  // the party hat, dropped on the floor
  r(K,0,26,2,4);r(K,2,27,2,3);r(K,4,28,2,2);r('#f03e3e',1,27,1,2);r('#ffd21f',2,28,1,1);r('#f03e3e',3,28,2,1);r('#ffd21f',0,27,1,1);
}
function startDefeat(){
  if(vicGid===S.gid)return;
  vicGid=S.gid;vicFrame=0;drawSad(0);
  if(!MUSIC.jingle('lose'))SFX.play('lose');
  if(!canAnim)return; // reduced motion: a still picture
  vicTimer=setInterval(function(){vicFrame=(vicFrame+1)%8;drawSad(vicFrame)},190);
}

/* ---------- end screen ---------- */
function renderEnd(){
  var you=S.you,o=S.over,sc=S.scores;
  var win=o.winner===you,lose=o.winner>=0&&!win,scene=win||lose;
  $('end').classList.toggle('win',scene);
  $('vic').classList.toggle('hidden',!scene);
  $('vbox').classList.toggle('lost',lose);
  $('vcanvas').setAttribute('aria-label',lose?'A sad boy crying under a rain cloud':'A boy in a birthday hat dancing');
  $('endWin').classList.toggle('hidden',scene);$('endScore').classList.toggle('hidden',scene);
  $('endTitle').textContent=win?'Victory!':lose?'You lose':(o.why==='solved'?'Puzzle solved!':'Game over');
  $('endWin').textContent=o.winner<0?'It’s a draw':(o.winner===you?'You win!':'You lose');
  $('endScore').textContent=S.names[0]+': '+stars(sc[0])+'  ·  '+S.names[1]+': '+stars(sc[1]);
  var t;
  if(o.why==='solved')t='The board was completed.';
  else{
    var me=o.failer===you,who=me?'You':S.names[o.failer];
    t=o.why==='afk'?who+' stopped responding.':who+' resigned.';
  }
  $('endWhy').textContent=t;
  renderAwards();
  if(win)startVictory();
  else if(lose){
    $('vicMe').textContent='YOU';$('vicOppName').textContent=S.names[1-you];
    $('vicMeN').textContent=sc[you];$('vicOppN').textContent=sc[1-you];
    $('vic').querySelector('.me').style.color=you?'var(--p2)':'var(--p1)';
    $('vic').querySelector('.opp').style.color=you?'var(--p1)':'var(--p2)';
    startDefeat();
  }
  var rb=$('rematch'),line=$('eloLine'),res=S.ranked&&S.ranked.result;
  var friendly=!!(S.ranked&&S.ranked.friend);
  wasRanked=!!S.ranked&&!friendly;
  line.classList.toggle('hidden',!S.ranked);
  line.textContent=res?'Elo '+res[you].elo+' ('+(res[you].change>0?'+':'')+res[you].change+')':'Saving your rating…';
  if(wasRanked){rb.textContent='Find new match';rb.disabled=false}
  else if(friendly&&!res){rb.textContent='Rematch';rb.disabled=true}
  else if(S.rematch[you]){rb.textContent='Waiting for opponent…';rb.disabled=true}
  else if(!S.connected[1-you]){rb.textContent='Opponent left';rb.disabled=true}
  else{rb.textContent=S.rematch[1-you]?'Accept rematch':'Rematch';rb.disabled=false}
}
$('rematch').addEventListener('click',function(){
  if(wasRanked){leaveRoom();startRanked()}else send({t:'rematch'});
});
$('toMenu').addEventListener('click',leaveRoom);