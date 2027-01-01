/* ----- star log + animations ----- */
function resetAnim(){
  stopVictory();vicGid=null;
  stopDraw();drawGid=null;stopIntro();graceGid=null;closeMystery();cloudKey='';$('sky').innerHTML='';$('pick').classList.add('hidden');$('cloudBar').classList.add('hidden');[].forEach.call(document.querySelectorAll('.comboel'),function(el){el.remove()});$('fail').classList.add('hidden');
  animTok++;logGid=null;logSeen=0;holdEnd=false;shown=[0,0];chain=Promise.resolve();lastBoard=null;lastGid=null;
  for(var p=0;p<2;p++){var u=$('log'+p);if(u)u.innerHTML='';var t=$('ps'+p);if(t)t.textContent='0'}
}
function paintScore(p){$('ps'+p).textContent=shown[p]}
function lineEl(e,n){
  var li=document.createElement('li');
  if(e.why==='ok'){li.className='ok';li.innerHTML='Turn '+n+': earned <b>'+stars(e.pts)+'</b> <i class="px"></i>'+puLog(e)}
  else{li.className='zero';li.textContent='Turn '+n+': '+(e.why==='wrong'?(e.saved?'wrong number, but Second Chance kept the turn':'wrong number'):'ran out of time')+(e.saved?'':', 0 stars')}
  return li;
}
function addLine(e,n,animate){
  var ul=$('log'+e.slot),li=lineEl(e,n);
  ul.appendChild(li);ul.scrollTop=ul.scrollHeight;
  if(animate&&canAnim)li.animate([{opacity:0,transform:'translateY(-8px)'},{opacity:1,transform:'none'}],{duration:260,easing:'cubic-bezier(.22,1,.36,1)'});
}
function rebuildLogs(log){
  var c=[0,0];
  for(var p=0;p<2;p++)$('log'+p).innerHTML='';
  log.forEach(function(e){c[e.slot]++;addLine(e,c[e.slot],false)});
}
function pulseCell(i){
  var c=boardEl.children[i];
  if(canAnim&&c)c.animate([{boxShadow:'inset 0 0 0 40px rgba(255,200,0,.75)'},{boxShadow:'inset 0 0 0 0 rgba(255,200,0,0)'}],{duration:800,easing:'ease-out'});
}
function pulseBox(slot){
  if(!canAnim)return;
  $('box'+slot).animate([{transform:'scale(1)'},{transform:'scale(1.05)'},{transform:'scale(1)'}],{duration:400,easing:'cubic-bezier(.34,1.56,.64,1)'});
  $('star'+slot).animate([{transform:'scale(1) rotate(0deg)'},{transform:'scale(1.6) rotate(20deg)'},{transform:'scale(1) rotate(0deg)'}],{duration:450,easing:'cubic-bezier(.34,1.56,.64,1)'});
}
// The star lands: the box is knocked down and springs back, with a flash, a ring and sparks.
// Bigger combos hit a bit harder, but the shaking stays small.
function impact(slot,combo){
  var box=$('box'+slot),star=$('star'+slot);
  if(!canAnim||!box||!star)return;
  var p=Math.min(Math.max(combo,1),6),side=combo>=2?Math.min(1+p,6):0;
  function t(x,y,sc){return {transform:'translate('+x+'px,'+y+'px) scale('+sc+')'}}
  box.animate([t(0,0,1),t(side,6+p*.6,.955),t(-side*.7,-4,1.025),t(side*.4,2,.99),t(-side*.2,-1,1.005),t(0,0,1)],{duration:420,easing:'ease-out'});
  star.animate([{transform:'scale(1)'},{transform:'scale('+(1.7+p*.08)+')',offset:.2},{transform:'scale(.85)',offset:.6},{transform:'scale(1)'}],{duration:420});
  function add(cls,x,y){var el=comboEl(cls);el.style.left=x+'px';el.style.top=y+'px';return el}
  function play(el,frames,ms){el.animate(frames,{duration:ms,easing:'cubic-bezier(.15,.8,.4,1)',fill:'forwards'}).onfinish=function(){el.remove()}}
  var a=box.getBoundingClientRect(),s=star.getBoundingClientRect(),x=s.left+s.width/2,y=s.top+s.height/2;
  var fl=add('hitflash',a.left,a.top);fl.style.width=a.width+'px';fl.style.height=a.height+'px';
  play(fl,[{opacity:.75},{opacity:0}],260);
  play(add('hitring',x,y),[{transform:'scale(.3)',opacity:1},{transform:'scale('+(2+p*.25)+')',opacity:0}],380);
  for(var k=0,n=8+p;k<n;k++){
    var ang=k/n*Math.PI*2+Math.random()*.4,r=38+Math.random()*30+p*4;
    play(add('hitbit',x,y),[{transform:'translate(0,0) scale(1.3)',opacity:1},{transform:'translate('+Math.cos(ang)*r+'px,'+Math.sin(ang)*r+'px) scale(.4)',opacity:0}],420);
  }
}

// A big pixel-art star pops out of the square, hovers for a beat, then flies to the
// player's box along a curve: it rises a little first and then sweeps left/right.
// Easing: ease-out-back for the pop (slight overshoot), ease-in-out cubic along the curve.
function flyStar(i,slot,pts,done,label){
  var cell=boardEl.children[i],tgt=$('star'+slot);
  if(!canAnim||!cell||!tgt){done();return}
  var a=cell.getBoundingClientRect(),b=tgt.getBoundingClientRect();
  if(!b.width){done();return}
  var sx=a.left+a.width/2,sy=a.top+a.height/2,dx=b.left+b.width/2-sx,dy=b.top+b.height/2-sy;
  var el=document.createElement('div');el.className='flystar';
  el.innerHTML='<i class="px"></i><span>'+(label||'+'+pts)+'</span>';
  el.style.left=sx+'px';el.style.top=sy+'px';
  document.body.appendChild(el);
  function tf(x,y,sc,r){return 'translate('+x+'px,'+y+'px) translate(-50%,-50%) scale('+sc+') rotate('+r+'deg)'}
  function ease(u){return Math.pow(u,2.3)} // keeps speeding up, so it slams into the box
  // quadratic curve: the control point sits above the start, so the star climbs first
  var H=Math.max(70,Math.min(150,Math.sqrt(dx*dx+dy*dy)*.25));
  var cx=dx*.15,cy=Math.min(0,dy)-H;
  var kfs=[
    {offset:0,  transform:tf(0,0,.2,-20),opacity:0,easing:'cubic-bezier(.34,1.56,.64,1)'}, // pop (ease-out-back)
    {offset:.28,transform:tf(0,0,2.8,0), opacity:1,easing:'linear'},
    {offset:.36,transform:tf(0,0,2.8,0), opacity:1,easing:'linear'}                       // hover
  ];
  var N=24;
  for(var k=1;k<=N;k++){
    var u=k/N,t=ease(u),mt=1-t;
    var x=2*mt*t*cx+t*t*dx,y=2*mt*t*cy+t*t*dy;
    kfs.push({offset:k===N?1:.36+.64*u,transform:tf(x.toFixed(1),y.toFixed(1),(2.8-1.6*t).toFixed(3),0),opacity:1,easing:'linear'});
  }
  var anim=el.animate(kfs,{duration:1500,fill:'forwards'});
  var lab=el.querySelector('span');
  if(lab)lab.animate([{opacity:1,offset:0},{opacity:1,offset:.36},{opacity:0,offset:.6},{opacity:0,offset:1}],{duration:1500,fill:'forwards'});
  var gone=false;
  function cleanup(){if(gone)return;gone=true;el.remove();done()}
  anim.onfinish=cleanup;
  setTimeout(cleanup,2100);
}
var PU={
  steal:{name:'Steal Stars',short:'take 15 stars from your opponent',tip:'get this square right to take 15 stars from your opponent.'},
  mystery:{name:'Mystery Box',short:'spin for a random bonus',tip:'get this square right to spin for a random bonus.'},
  chance:{name:'Second Chance',short:'your next wrong answer is forgiven',tip:'get this square right and your next wrong answer won’t cost you the turn.'},
  stars2:{name:'Double Stars',short:'this answer earns double stars',tip:'get this square right to earn double stars for the answer.'},
  cloud:{name:'Cloud',short:'hide a box from your opponent for one turn',tip:'get this square right to cover a box with clouds.'},
  double:{name:'Double Turn',short:'the opponent skips and you play again',tip:'the opponent skips a turn, so you play again.'}
};
var PU_ORDER=['steal','mystery','chance','stars2','cloud','double'];
// text for the star log (HTML) and for the status line (plain)
function puLog(e){
  if(!e.pu)return '';
  var eff=e.got||e.pu,h='<br><i class="pui pu-'+e.pu+'"></i> '+(e.got?'Mystery Box gave <b>'+PU[eff].name+'</b>':'<b>'+PU[eff].name+'</b>');
  if(eff==='steal')h+=e.steal?': stole <b>'+stars(e.steal)+'</b>':': nothing to steal';
  else if(eff==='stars2')h+=': '+(e.pts/2)+' × 2';
  else if(eff==='chance')h+=': next wrong answer is forgiven';
  else if(eff==='double')h+=': plays again';
  else if(eff==='cloud')h+=e.noroom?': no box left to cover':': clouds on the board';
  return h;
}
function puSentence(l,you){
  if(!l.pu)return '';
  var eff=l.got||l.pu,me=l.slot===you,t=l.got?' (Mystery Box)':'';
  if(eff==='steal')t+=l.steal?' and '+(me?'stole '+stars(l.steal)+' from the opponent':'lost '+stars(l.steal)+' to a steal'):' (nothing to steal)';
  else if(eff==='stars2')t+=' (Double Stars!)';
  else if(eff==='chance')t+=' and a Second Chance';
  else if(eff==='cloud')t+=l.noroom?' (Cloud, but no box left to cover)':' and a Cloud';
  else if(eff==='double')t+=' and a Double Turn: '+(me?'the opponent skips and you play again':'you skip and they play again');
  return t;
}
function wait(ms){return new Promise(function(r){setTimeout(r,ms)})}
// The Mystery Box takes over the screen: it shakes, opens, spins through the prizes and lands on one.
// The server keeps the game paused while this runs (see MYSTERY_MS in src/index.js).
function closeMystery(){$('mys').className='hidden';document.documentElement.classList.remove('mblur')}
var skipSpin=null;
// endAt: when the box has to be gone (the server's pause, minus the star flights that follow)
function mysterySpin(eff,slot,tok,endAt){
  return new Promise(function(res){
    var left=endAt?endAt-performance.now():1e9;
    if(left<800){res();return} // too late: go straight to the stars
    var speed=Math.max(.3,Math.min(1,left/5330)),closed=false; // 5330 ms = full length
    function done(){if(closed)return;closed=true;skipSpin=null;closeMystery();res()}
    skipSpin=done;
    var box=$('mys'),ic=$('mysIcon'),lb=$('mysLabel'),ds=$('mysDesc');
    lb.textContent='';ds.textContent='';
    $('mysWho').textContent=S&&slot===S.you?'You opened it!':(S?S.names[slot]:'Your opponent')+' opened it!';
    box.className='';document.documentElement.classList.add('mblur');
    function alive(){if(closed)return false;if(tok===animTok&&S)return true;done();return false}
    function land(){
      ic.className='pui pu-'+eff;
      lb.textContent=PU[eff].name.toUpperCase()+'!';
      ds.textContent=eff==='stars2'?'This answer is worth twice the stars.'
        :eff==='steal'?'15 stars are taken from the opponent.'
        :eff==='chance'?'The next wrong answer is forgiven.'
        :eff==='cloud'?'Choose a box to hide from the opponent.'
        :'The opponent skips a turn.';
      SFX.play('stop');SFX.play('win',.3);
      if(canAnim)ic.animate([{transform:'scale(1)'},{transform:'scale(1.4)'},{transform:'scale(1)'}],{duration:500,easing:'cubic-bezier(.34,1.56,.64,1)'});
      setTimeout(done,1500*speed);
    }
    if(!canAnim){box.className='open';land();return} // reduced motion: just show the prize
    var seq=[],last='',k;
    for(k=0;k<14;k++){var c;do{c=PU_ORDER[Math.floor(Math.random()*PU_ORDER.length)]}while(c===last||(k===13&&c===eff));seq.push(c);last=c}
    seq.push(eff);
    var i=0,d=70*speed;
    function step(){
      if(!alive())return;
      if(i<seq.length-1){
        ic.className='pui pu-'+seq[i];
        SFX.play('tick',0,i/seq.length);
        i++;d*=1.14;setTimeout(step,d);
      }else land();
    }
    box.className='shake';
    [0,.4,.8].forEach(function(t){SFX.play('lever',t)});
    setTimeout(function(){
      if(!alive())return;
      box.className='open';SFX.play('power');step();
    },1200*speed);
  });
}
// Stolen stars fly from the victim's box to the thief's box, then the scores change.
function stealFx(e,tok){
  return new Promise(function(res){
    var fired=false;
    function apply(){
      if(fired)return;fired=true;
      if(tok===animTok&&e.steal){countUp(e.slot,e.steal);countUp(1-e.slot,-e.steal);pulseBox(e.slot);pulseBox(1-e.slot)}
      res();
    }
    if(!canAnim||!e.steal){apply();return}
    var a=$('star'+(1-e.slot)).getBoundingClientRect(),b=$('star'+e.slot).getBoundingClientRect();
    if(!a.width||!b.width){apply();return}
    SFX.play('steal');
    var sx=a.left+a.width/2,sy=a.top+a.height/2,dx=b.left+b.width/2-sx,dy=b.top+b.height/2-sy,n=5,done=0;
    function tf(x,y,sc){return 'translate('+x+'px,'+y+'px) translate(-50%,-50%) scale('+sc+')'}
    for(var k=0;k<n;k++){(function(k){
      var el=document.createElement('div');el.className='flystar';
      el.innerHTML='<i class="px"></i>'+(k===0?'<span>-'+e.steal+'</span>':'');
      el.style.left=sx+'px';el.style.top=sy+'px';
      document.body.appendChild(el);
      var an=el.animate([
        {transform:tf(0,0,.8),opacity:1,offset:0},
        {transform:tf((dx*.5).toFixed(1),(dy*.5-60).toFixed(1),1.1),opacity:1,offset:.5},
        {transform:tf(dx.toFixed(1),dy.toFixed(1),.8),opacity:1,offset:1}
      ],{duration:700,delay:k*90,easing:'ease-in-out',fill:'both'});
      an.onfinish=function(){el.remove();if(++done===n)apply()};
    })(k)}
    setTimeout(apply,1800);
  });
}

/* ----- combos: several right answers in a row, each under 3 seconds (looks only, no extra stars) ----- */
function comboEl(cls){
  var el=document.createElement('div');el.className=cls+' comboel';
  document.body.appendChild(el);return el;
}
// random jolts that get weaker until the element is still again
function shake(el,power,ms){
  if(!canAnim||!el)return;
  var k=[{transform:'translate(0,0) rotate(0deg)'}],n=Math.round(ms/45);
  for(var i=1;i<n;i++){
    var p=power*(1-i/n),s=i%2?1:-1;
    k.push({transform:'translate('+(s*p).toFixed(1)+'px,'+((Math.random()-.5)*p).toFixed(1)+'px) rotate('+(s*p*.08).toFixed(2)+'deg)'});
  }
  k.push({transform:'translate(0,0) rotate(0deg)'});
  el.animate(k,{duration:ms});
}
function flash(times,strength){
  var el=comboEl('comboflash'),k=[{opacity:0}];
  for(var i=0;i<times;i++)k.push({opacity:strength},{opacity:0});
  el.animate(k,{duration:380*times}).onfinish=function(){el.remove()};
}
function burst(x,y,n,power){
  for(var i=0;i<n;i++){(function(){
    var el=comboEl('confbit'),a=Math.random()*Math.PI*2,r=(60+Math.random()*180)*power;
    var dx=Math.cos(a)*r,dy=Math.sin(a)*r-60*power,spin=(Math.random()-.5)*900;
    el.style.left=x+'px';el.style.top=y+'px';
    el.style.background=CONF_COLORS[Math.floor(Math.random()*CONF_COLORS.length)];
    el.animate([
      {transform:'translate(0,0) rotate(0deg)',opacity:1,offset:0,easing:'cubic-bezier(.15,.8,.4,1)'},
      {transform:'translate('+dx+'px,'+dy+'px) rotate('+spin*.6+'deg)',opacity:1,offset:.5,easing:'ease-in'},
      {transform:'translate('+dx*1.1+'px,'+(dy+220)+'px) rotate('+spin+'deg)',opacity:0,offset:1}
    ],{duration:1100+Math.random()*700}).onfinish=function(){el.remove()};
  })()}
}
// 2x: the number pops up. 3x: + shake and flash. 4x: + confetti. 5x and up: all of it, much bigger.
function comboFx(i,combo){
  var cell=boardEl.children[i];
  if(!cell||combo<2)return;
  var a=cell.getBoundingClientRect(),x=a.left+a.width/2,y=a.top+a.height/2;
  var max=combo>=5,extra=Math.min(combo,10)-5; // keeps growing a little until 10x
  var size=max?58+extra*4:[30,38,46][combo-2];
  var el=comboEl('combopop'+(max?' max':combo>=3?' hot':''));
  el.textContent=combo+'x';
  var sm=document.createElement('small');sm.textContent=max?'UNSTOPPABLE!':'COMBO!';el.appendChild(sm);
  el.style.fontSize=size+'px';
  // above the square, but never off the screen
  var w=el.offsetWidth/2+12,h=el.offsetHeight;
  el.style.left=Math.max(w,Math.min(innerWidth-w,x))+'px';
  el.style.top=Math.max(h/2+12,y-a.height/2-h/2-30)+'px';
  el.style.transform='translate(-50%,-50%)';
  SFX.play('combo',0,combo);
  if(!canAnim){setTimeout(function(){el.remove()},1500);return} // reduced motion: just the number
  function tf(sc,r,up){return 'translate(-50%,-50%) translateY('+(-up)+'px) scale('+sc+') rotate('+r+'deg)'}
  var tilt=max?14:6;
  el.animate([
    {transform:tf(.2,-tilt,0),opacity:0,offset:0},
    {transform:tf(max?1.7:1.3,tilt,8),opacity:1,offset:.15},
    {transform:tf(1,-tilt/2,12),opacity:1,offset:.3},
    {transform:tf(max?1.25:1,tilt/2,16),opacity:1,offset:.5},
    {transform:tf(1,0,20),opacity:1,offset:.75},
    {transform:tf(.9,0,44),opacity:0,offset:1}
  ],{duration:max?1900:1400,easing:'ease-out',fill:'forwards'}).onfinish=function(){el.remove()};
  if(combo>=3){
    shake(document.querySelector('main'),max?22+extra*2:combo===4?11:8,max?800:450);
    flash(max?2:1,max?.75:.5);
  }
  if(combo>=4)burst(x,y,max?90+extra*8:40,max?1.7:1);
  if(max){ // a second and third wave from the sides
    var tok=animTok;
    [220,440].forEach(function(t,k){setTimeout(function(){if(tok===animTok)burst(innerWidth*(k?.82:.18),innerHeight*.4,45,1.4)},t)});
  }
}

// A missed turn (wrong number or time ran out) gets a clear signal: buzzer, banner, shaking board.
var failTok=0;
function failFx(e){
  if(!S)return;
  var me=e.slot===S.you,who=S.names[e.slot],next=S.names[1-e.slot],wrong=e.why==='wrong',cls='',title,sub;
  if(e.saved){
    cls='save';title=me?'WRONG… BUT SAVED!':'WRONG, BUT SAVED';
    sub=me?'Second Chance kept your turn. Try again!':who+' guessed wrong, but Second Chance kept their turn.';
    SFX.play('shield');
  }else{
    title=wrong?(me?'WRONG!':'WRONG ANSWER'):'TIME’S UP!';
    if(!wrong)cls='warn';
    sub=wrong?(me?'That number doesn’t fit. It’s '+next+'’s turn.':who+' guessed wrong. Your turn!')
             :(me?'You ran out of time. It’s '+next+'’s turn.':who+' ran out of time. Your turn!');
    SFX.play('wrong');
  }
  var tok=++failTok,o=$('fail'),b=$('failBox');
  b.className='failbox '+cls;
  $('failTitle').textContent=title;$('failSub').textContent=sub;
  o.classList.remove('hidden');
  if(canAnim){
    b.animate([{opacity:0,transform:'translateY(-16px) scale(.9)',offset:0},{opacity:1,transform:'none',offset:.12},{opacity:1,transform:'none',offset:.85},{opacity:0,transform:'translateY(-8px)',offset:1}],{duration:2300,easing:'ease-out'});
    if(!e.saved){
      boardEl.animate([{transform:'translateX(0)'},{transform:'translateX(-10px)'},{transform:'translateX(9px)'},{transform:'translateX(-7px)'},{transform:'translateX(5px)'},{transform:'translateX(0)'}],{duration:420});
      $('box'+e.slot).animate([{transform:'translateX(0)'},{transform:'translateX(-8px)'},{transform:'translateX(8px)'},{transform:'translateX(-5px)'},{transform:'translateX(0)'}],{duration:380});
    }
    var c=e.cell>=0?boardEl.children[e.cell]:null;
    if(c)c.animate([{boxShadow:'inset 0 0 0 40px rgba(224,49,49,.8)'},{boxShadow:'inset 0 0 0 0 rgba(224,49,49,0)'}],{duration:900,easing:'ease-out'});
  }
  setTimeout(function(){if(tok===failTok)o.classList.add('hidden')},2300);
}

// A power-up pops out of its square, grows towards the middle of the screen and fades out.
function powerPop(i,kind){
  var cell=boardEl.children[i];
  if(!cell||!canAnim)return;
  var a=cell.getBoundingClientRect(),el=document.createElement('div');
  el.className='pupop';
  el.innerHTML='<i class="pui pu-'+kind+'"></i><span>'+PU[kind].name.toUpperCase()+'!</span>';
  el.style.left=(a.left+a.width/2)+'px';el.style.top=(a.top+a.height/2)+'px';
  document.body.appendChild(el);
  var dy=window.innerHeight*.5-(a.top+a.height/2),dx=window.innerWidth*.5-(a.left+a.width/2);
  function tf(x,y,sc){return 'translate('+x+'px,'+y+'px) translate(-50%,-50%) scale('+sc+')'}
  var an=el.animate([
    {transform:tf(0,0,.3),opacity:0,offset:0,easing:'cubic-bezier(.34,1.56,.64,1)'},
    {transform:tf(0,0,1.6),opacity:1,offset:.22},
    {transform:tf(dx*.5,dy*.5,2),opacity:1,offset:.7},
    {transform:tf(dx,dy,2.3),opacity:0,offset:1}
  ],{duration:1900,easing:'ease-in-out',fill:'forwards'});
  var gone=false;function rm(){if(!gone){gone=true;el.remove()}}
  an.onfinish=rm;setTimeout(rm,2400);
}
function countUp(slot,add){
  var from=shown[slot],to=from+add,t0=performance.now(),dur=500;
  function step(now){
    var k=Math.min(1,(now-t0)/dur),e=1-Math.pow(1-k,3); // ease-out-cubic
    shown[slot]=Math.round(from+(to-from)*e);paintScore(slot);
    if(k<1)requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
  setTimeout(function(){shown[slot]=to;paintScore(slot)},dur+120);
}
function enqueue(log,k){
  var tok=animTok,e=log[k],n=0;
  var pauseEnd=S.phase==='mystery'?S.at:S.phase==='cloudpick'?S.at-S.cloudPick.ms:0;
  for(var j=0;j<=k;j++)if(log[j].slot===e.slot)n++;
  chain=chain.then(function(){return new Promise(function(res){
    if(tok!==animTok){res();return}
    var fin=false;function end(){if(!fin){fin=true;res()}}
    var eff=e.got||e.pu;
    var box=e.pu==='mystery';
    // a safety net in case an animation never reports that it finished
    setTimeout(end,box?14000:eff==='steal'?7500:e.pu?6000:5000);
    if(e.why==='ok'){
      pulseCell(e.i);SFX.play('correct');
      // a star flies from the square to the player's box and adds `pts`
      var combo=e.combo||0;
      var fly=function(pts,label){
        return new Promise(function(r){
          if(tok!==animTok){r();return}
          SFX.play('star',.18);
          flyStar(e.i,e.slot,pts,function(){
            if(tok===animTok){
              SFX.play('thud');SFX.play('collect',.04);countUp(e.slot,pts);
              impact(e.slot,combo);
            }
            r();
          },label);
        });
      };
      var line=function(){if(tok===animTok)addLine(e,n,true)};
      var run;
      function pause(ms){return new Promise(function(r){setTimeout(r,CALM?ms:0)})}
      // show the combo and give it a moment before anything else moves
      function comboStep(){
        if(tok!==animTok)return;
        comboFx(e.i,combo);
        if(combo>=2)return pause(combo>=5?1200:900);
      }
      if(box){
        // the Mystery Box plays first; Double Stars then pays out as two stars so you can see it
        var twice=eff==='stars2',base=twice?e.pts/2:e.pts;
        var after=(twice?3000:1500)+(eff==='steal'?1000:0)+(combo>=2?1200:0);
        run=mysterySpin(eff,e.slot,tok,pauseEnd&&pauseEnd-after)
          .then(comboStep)
          .then(function(){return fly(base)})
          .then(function(){return twice?fly(base,'×2  +'+base):null})
          .then(function(){line();if(eff==='chance'&&tok===animTok)pulseBox(e.slot)});
      }else{
        run=Promise.resolve();
        if(e.pu&&eff!=='steal')run=run.then(function(){
          if(tok!==animTok)return;
          powerPop(e.i,eff);SFX.play('power');return pause(900);
        });
        run=run.then(comboStep).then(function(){return fly(e.pts)}).then(line);
      }
      // stolen stars only move once the star has landed
      run.then(function(){return eff==='steal'?stealFx(e,tok):null}).then(end,end);
    }else{
      addLine(e,n,true);
      if(e.saved)pulseBox(e.slot);
      failFx(e);
      end();
    }
  })});
}
// Compare the server's turn history with what is already shown. Returns true if a star will fly.
function syncLog(){
  var log=S.log||[],n=log.length;
  if(logGid!==S.gid||n<logSeen||n-logSeen>3){
    animTok++;chain=Promise.resolve();
    logGid=S.gid;logSeen=n;shown=S.scores.slice();
    rebuildLogs(log);paintScore(0);paintScore(1);
    return false;
  }
  var any=false;
  for(var k=logSeen;k<n;k++){enqueue(log,k);if(log[k].why==='ok')any=true}
  logSeen=n;
  return any;
}

function notesHtml(m){
  var h='<div class="nts">';
  for(var d=1;d<=N;d++)h+='<span>'+(((m>>d)&1)?sym(d):'')+'</span>';
  return h+'</div>';
}
function renderGame(){
  document.body.classList.toggle('myturn',isMyTurn());$('pad').classList.toggle('busy',!!pending);$('board').setAttribute('aria-busy',!!pending);
  var you=S.you,opp=1-you,mine=isMyTurn(),cells=boardEl.children;
  var sv=sel>=0?S.board[sel]:0,dirty=false,cnt=new Array(N+1).fill(0);
  for(var i=0;i<NN;i++){
    var el=cells[i],v=S.board[i],cl='c';
    if(v)cnt[v]++;
    if(v&&notes[i]){notes[i]=0;dirty=true}
    var wait=!!pending&&i===sel&&!v;
    var sig=wait?'p'+pending:v?'v'+v:(notes[i]?'n'+notes[i]:'');
    if(el._sig!==sig){
      el._sig=sig;
      if(wait)el.textContent=sym(pending);else if(v)el.textContent=sym(v);else if(notes[i])el.innerHTML=notesHtml(notes[i]);else el.textContent='';
    }
    if(S.given[i])cl+=' g';else if(S.owner[i]>=0)cl+=' o'+S.owner[i];
    if(!v&&S.pu&&S.pu[i])cl+=' pu pu-'+S.pu[i]+(notes[i]?' hasn':'');
    if(sel>=0){
      if(i===sel)cl+=' sel';
      else if(sv&&v===sv)cl+=' same'; // other copies of the clicked number (their own lines are NOT shown)
      else if(Math.floor(i/N)===Math.floor(sel/N)||i%N===sel%N||boxOf(i)===boxOf(sel))cl+=' peer'; // row, column and box of the clicked cell only
    }
    if(!mine&&oppSel===i)cl+=' os'+S.turn;
    el.className=cl+(wait?' wait':'');
    el.tabIndex=i===Math.max(sel,0)?0:-1;
  }
  // keyboard focus travels with the selection
  if(sel>=0&&boardEl.contains(document.activeElement)&&document.activeElement!==cells[sel])cells[sel].focus({preventScroll:true});
  $('keyNums').textContent=N===16?'0–9 A–F':'1–9';
  if(dirty)saveNotes();
  for(var p=0;p<2;p++){
    $('pn'+p).textContent=S.names[p]+(p===you?' (you)':'')+(S.ranked?' · '+S.ranked.elo[p]:'');
    paintScore(p);
    $('box'+p).classList.toggle('a',S.phase==='playing'&&S.turn===p);
    $('badge'+p).classList.toggle('hidden',!(S.shield&&S.shield[p])||(S.phase==='mystery'&&S.last&&S.last.got==='chance'&&S.last.slot===p));
  }
  var paused=S.phase==='mystery'||S.phase==='cloudpick';
  if(blocked(sel))sel=-1;
  var grace=S.phase==='grace'||S.phase==='intro',drawing=S.phase==='draw',pre=grace||drawing;
  $('graceBar').classList.toggle('hidden',!grace);
  var rows=[];
  if(S.bonus)S.bonus.forEach(function(b){
    if(S.board[b.cell])return;
    rows.push('<div class="lrow"><i class="pui pu-'+b.type+'"></i> <b>'+PU[b.type].name+'</b>: '+PU[b.type].short+' <span class="lleft">('+(b.left===1?'moves after the next turn':'moves in '+b.left+' turns')+')</span></div>');
  });
  var lh=rows.join('');
  if($('legend')._h!==lh){$('legend')._h=lh;$('legend').innerHTML=lh}
  $('legend').classList.toggle('hidden',!rows.length);
  $('turnTxt').textContent=paused?'Game paused':grace?'Get ready: write your notes':drawing?'Choosing who goes first…':mine?'▶ Your turn':'⏳ '+S.names[S.turn]+'’s turn';
  document.body.classList.toggle('theirturn',S.phase==='playing'&&!mine);
  $('turnTxt').style.color=pre||paused?'var(--ink)':(S.turn?'var(--p2)':'var(--p1)');
  $('fill').style.background=pre?'#f0a500':(S.turn?'var(--p2)':'var(--p1)');
  var empty=0;for(i=0;i<NN;i++)if(!S.board[i])empty++;
  $('left').textContent=empty+' left';
  var act=notesActive(),ok=emptySel()&&(act||canMove());
  $('pad').classList.toggle('notes',act);
  var nb=$('notesBtn');
  nb.classList.toggle('on',act);nb.setAttribute('aria-pressed',act);
  nb.textContent='✏️ Notes: '+(act?'on':'off');
  nb.disabled=(S.phase==='playing'&&!mine)||pre||paused; // while waiting, numbers are always notes
  nb.title=nb.disabled?(pre?'Numbers can’t be entered until the game starts':'While your opponent plays, numbers you enter are saved as notes'):'';
  // hint: which numbers are still missing from the selected square's grid (rows and columns are not checked)
  var inBox={},hint=emptySel();
  if(hint)for(i=0;i<NN;i++)if(S.board[i]&&boxOf(i)===boxOf(sel))inBox[S.board[i]]=true;
  padBtns.forEach(function(b,k){
    b.classList.toggle('can',hint&&!inBox[k+1]);
    var done=cnt[k+1]>=N; // every copy of this number is on the board
    b.classList.toggle('done',done);
    b.title=done?'Every '+sym(k+1)+' is placed':'';
    b.disabled=done||!ok;
  });
  $('clearN').disabled=!(emptySel()&&notes[sel]);

  var t='';
  if(!S.connected[opp])t='Opponent disconnected. Waiting for them to reconnect…';
  else{
    if(S.last){
      var who=S.last.slot===you?'You':S.names[S.last.slot];
      t=S.last.why==='ok'?who+' earned '+stars(S.last.pts)+puSentence(S.last,you)+'. '
        :S.last.why==='wrong'?who+' entered a wrong number'+(S.last.saved?', but Second Chance kept the turn. ':' (0 stars). ')
        :who+' ran out of time (0 stars). ';
    }
    if(pre)t='Grace period: write notes in any empty cell. Numbers can’t be entered until the game starts.';
    else t+=mine?'Pick an empty cell, then enter a number.':'Waiting for '+S.names[S.turn]+'… you can write notes meanwhile.';
  }
  if(paused){ // the clock stands still
    t='Bonus time! The game continues in a moment.';
    $('fill').style.width='100%';$('fill').style.background='#9b5de5';$('secs').textContent='';
  }
  if(pending)t='⏳ Checking your '+sym(pending)+'…';
  $('msg').textContent=t;
  renderClouds();
  tick();
}
// the tag and star value follow whoever's turn it is
function turnMarks(){
  var live=!!S&&S.phase==='playing';
  for(var p=0;p<2;p++){
    var tag=$('tag'+p),val=$('live'+p),mine=live&&S.turn===p;
    if(!tag){
      tag=document.createElement('div');tag.id='tag'+p;tag.className='turntag';$('box'+p).appendChild(tag);
      val=document.createElement('div');val.id='live'+p;val.className='livestar';val.innerHTML='<i class="px"></i><b></b>';$('box'+p).appendChild(val);
    }
    tag.classList.toggle('hidden',!mine);val.classList.toggle('hidden',!mine);
    if(!mine)continue;
    tag.textContent=p===S.you?'YOUR TURN':'THEIR TURN';
    // what a right answer is worth right now (same sum as the server, before Double Stars)
    var worth=Math.min(90,Math.max(2,2*Math.ceil((S.at-performance.now())/1000)));
    val.lastChild.textContent=worth;val.classList.toggle('low',worth<=20);
  }
}
function tick(){
  turnMarks();
  if(S&&S.phase==='cloudpick'){cloudTick();return}
  if(!S||(S.phase!=='playing'&&S.phase!=='grace'&&S.phase!=='intro'))return;
  var rem=Math.max(0,(S.at-performance.now())/1000);
  if(S.phase==='intro'){ // the message is showing: the grace timer has not started yet
    $('fill').style.width='100%';$('secs').textContent=PREP+'s';$('graceSecs').textContent=PREP;
    $('introSecs').textContent='The '+PREP+'-second timer starts in '+Math.ceil(rem)+'…';
    return;
  }
  $('fill').style.width=(rem/(S.phase==='grace'?PREP:TURN)*100)+'%';
  $('secs').textContent=Math.ceil(rem)+'s';
  if(S.phase==='grace')$('graceSecs').textContent=Math.ceil(rem);
}
setInterval(tick,100);

/* ---------- cloud bonus ---------- */
var pickEl=$('pick'),cloudKey='',hoverBox=-1;
function buildPick(){
  pickEl.innerHTML='';pickEl.className='hidden x'+N;
  for(var b=0;b<N;b++){(function(b){
    var btn=document.createElement('button');btn.setAttribute('aria-label','Cover box '+(b+1));
    btn.addEventListener('click',function(){btn.disabled=true;btn.classList.add('chosen');send({t:'cloud',b:b})});
    pickEl.appendChild(btn);
  })(b)}
}
buildBoard();buildPick();
// the picker opens once the last 5 seconds of the pause begin (the animations play before that)
function cloudTick(){
  var p=S.cloudPick;if(!p)return;
  var rem=Math.max(0,(S.at-performance.now())/1000),open=rem<=p.ms/1000,me=p.by===S.you,bar=$('cloudBar');
  bar.classList.toggle('hidden',!open);
  pickEl.classList.toggle('hidden',!(open&&me));
  if(!open)return;
  if(skipSpin)skipSpin(); // time to choose: nothing may cover the boxes
  var left=p.need-p.chosen.length,what=left>1?left+' boxes':p.need>1?'1 more box':'a box';
  bar.textContent=me?'Choose '+what+' to cover: '+Math.ceil(rem)+'s':S.names[p.by]+' is choosing where the clouds go: '+Math.ceil(rem)+'s';
  [].forEach.call(pickEl.children,function(btn,b){var got=p.chosen.indexOf(b)>=0;btn.classList.toggle('chosen',got);btn.disabled=got||p.boxes.indexOf(b)<0});
}
// A new random pile every time. Each cloud rests fully inside the box; they fly in from the left, right or above.
function cloudLayout(){
  var out=[],N=11,EDGE=3; // EDGE leaves room for the drifting, so nothing crosses the box's border
  function rnd(a,b){return a+Math.random()*(b-a)}
  for(var k=0;k<N;k++){
    var w=k<4?rnd(52,66):rnd(30,50),ht=w*9/13,best=null,far=-1;
    // try a few random spots and keep the one furthest from the others, so there are no big bare patches
    for(var t=0;t<6;t++){
      var x=rnd(EDGE,100-EDGE-w),y=rnd(0,100-ht),near=1e9;
      out.forEach(function(o){near=Math.min(near,Math.hypot(x+w/2-o.x-o.w/2,y+ht/2-o.y-o.h/2))});
      if(near>far){far=near;best={x:x,y:y,w:w,h:ht}}
    }
    out.push(best);
  }
  // one extra cloud at every corner and side, nudged a little so they don't line up
  [[0,0],[.5,0],[1,0],[0,.5],[1,.5],[0,1],[.5,1],[1,1]].forEach(function(p){
    var w=rnd(32,44),ht=w*9/13;
    function place(f,size){ // f: 0 = near side, .5 = middle, 1 = far side
      var room=100-2*EDGE-size,at=f===0?rnd(0,7):f===1?room-rnd(0,7):room/2+rnd(-10,10);
      return EDGE+at;
    }
    out.push({x:place(p[0],w),y:place(p[1],ht),w:w,h:ht});
  });
  return out.sort(function(){return Math.random()-.5}); // random stacking order
}
function buildCover(box){
  function rnd(a,b){return a+Math.random()*(b-a)}
  var cover=document.createElement('div');cover.className='cover';cover.dataset.box=box;
  cover.style.left=(box%BX)*100/BX+'%';cover.style.top=Math.floor(box/BX)*100/BX+'%';
  cloudLayout().forEach(function(c,k){
    var el=document.createElement('div');el.className='puff';
    el.style.left=c.x+'%';el.style.top=c.y+'%';el.style.width=c.w+'%';
    if(Math.random()<.5)el.style.scale='-1 1'; // mirrored
    cover.appendChild(el);
    if(!canAnim)return;
    // fly in from the direction the cloud ends up in: every side and every corner
    var ax=c.x+c.w/2-50+rnd(-8,8),ay=c.y+c.h/2-50+rnd(-8,8),len=Math.hypot(ax,ay)||1;
    var from='translate('+(ax/len*180).toFixed(0)+'%,'+(ay/len*250).toFixed(0)+'%)';
    var delay=Math.random()*450;
    el.animate([{opacity:0,transform:from},{opacity:1,transform:'none'}],{duration:650+Math.random()*350,delay:delay,easing:'cubic-bezier(.22,1,.36,1)',fill:'backwards'});
    var d=(.8+Math.random()*1.7)*(Math.random()<.5?-1:1);
    el.animate([{translate:-d+'% 0'},{translate:d+'% 0'}],{duration:1600+Math.random()*1600,direction:'alternate',iterations:Infinity,easing:'ease-in-out'});
  });
  return cover;
}
function renderClouds(){
  [].forEach.call(boardEl.children,function(cell,i){cell.classList.toggle('hid',blocked(i))});
  var sky=$('sky'),c=S.cloud,key=c?S.gid+':'+c.id+':'+c.boxes.join(','):'';
  if(S.phase!=='cloudpick'){$('cloudBar').classList.add('hidden');pickEl.classList.add('hidden')}
  if(key!==cloudKey){
    cloudKey=key;
    [].slice.call(sky.children).forEach(function(old){ // the old clouds fade away
      if(!canAnim){old.remove();return}
      old.animate([{opacity:getComputedStyle(old).opacity},{opacity:0,transform:'translateY(-30%)'}],{duration:500,fill:'forwards'}).onfinish=function(){old.remove()};
    });
    if(c){c.boxes.forEach(function(x){sky.appendChild(buildCover(x))});SFX.play('warp')}
  }
  seeThrough();
}
// Only the player who made the clouds can look through them: hover the box, or tap a square in it.
function seeThrough(){
  var c=S&&S.cloud;
  [].forEach.call($('sky').children,function(el){
    var box=+el.dataset.box,mine=!!c&&c.by===S.you&&c.boxes.indexOf(box)>=0;
    el.classList.toggle('clear',mine&&(hoverBox===box||(sel>=0&&boxOf(sel)===box)));
  });
}
boardEl.addEventListener('pointerover',function(e){
  if(e.pointerType!=='mouse')return;
  var cell=e.target.closest('.c');hoverBox=cell?boxOf(+cell.dataset.i):-1;seeThrough();
});
boardEl.addEventListener('pointerleave',function(){hoverBox=-1;seeThrough()});

/* ---------- grace period announcement ---------- */
var graceGid=null,introTok=0;
function stopIntro(){introTok++;var o=$('intro');if(o)o.classList.add('hidden')}
function announceGrace(){
  if(graceGid===S.gid)return;
  graceGid=S.gid;
  var ms=Math.max(0,S.remaining);
  if(ms<900)return; // joined right at the end of the message
  var tok=++introTok,o=$('intro'),box=o.firstElementChild;
  o.classList.remove('hidden');
  SFX.play('bell');
  if(canAnim){
    var f=Math.min(.9,Math.max(.5,(ms-500)/ms)); // fade out during the last half second
    box.animate([
      {opacity:0,transform:'scale(.6)',offset:0},
      {opacity:1,transform:'scale(1.08)',offset:Math.min(.15,150/ms)},
      {opacity:1,transform:'scale(1)',offset:Math.min(.25,300/ms)},
      {opacity:1,transform:'scale(1)',offset:f},
      {opacity:0,transform:'scale(.95)',offset:1}
    ],{duration:ms,easing:'ease-out'});
  }
  setTimeout(function(){if(tok===introTok)o.classList.add('hidden')},ms);
}