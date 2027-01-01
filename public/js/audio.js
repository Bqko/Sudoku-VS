var $=function(i){return document.getElementById(i)};
// true: effects take turns (bonus, then combo, then star). false: they all play at once, as before.
var CALM=true;
var TURN=45,PREP=40,INTROMS=5000,DRAWMS=7500;

/* ---------- music: two original chiptune loops, synthesized in the browser (no audio files) ---------- */
var MUSIC=(function(){
  var ctx=null,out=null,timer=null,want=null,playing=null,step=0,next=0,on=true;
  try{on=localStorage.getItem('sd_music')!=='off'}catch(e){}
  // notes are MIDI numbers, 0 is a rest. Each chord lasts 8 steps (one bar).
  var TRACKS={
    lobby:{bpm:84, // slow and dreamy: C, Am, F, G
      bass:[48,45,41,43],
      chords:[[60,64,67,71],[57,60,64,67],[53,57,60,64],[55,59,62,65]],
      melody:[76,0,0,79,0,0,74,0, 72,0,0,0,76,0,0,0, 69,0,0,72,0,0,77,0, 74,0,0,0,71,0,0,0]},
    game:{bpm:108,drums:true, // steady and focused: Am, F, C, G
      bass:[45,41,48,43],
      chords:[[57,60,64,69],[53,57,60,65],[60,64,67,72],[55,59,62,67]],
      melody:[0,0,81,0,79,0,76,0, 0,0,77,0,76,0,72,0, 0,0,79,0,76,0,72,74, 0,0,74,0,71,0,0,0]}
  };
  function hz(n){return 440*Math.pow(2,(n-69)/12)}
  function note(type,n,t,dur,vol){
    var o=ctx.createOscillator(),g=ctx.createGain();
    o.type=type;o.frequency.value=hz(n);
    g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(vol,t+.02);g.gain.exponentialRampToValueAtTime(.0001,t+dur);
    o.connect(g);g.connect(out);o.start(t);o.stop(t+dur+.02);
  }
  // queues the notes a little ahead of time so the beat stays even
  function pump(){
    var tr=TRACKS[playing],len=60/tr.bpm/2;
    if(next<ctx.currentTime)next=ctx.currentTime+.05;
    while(next<ctx.currentTime+.4){
      var bar=Math.floor(step/8)%4,k=step%8,m=tr.melody[step%32];
      if(k===0||k===4)note('triangle',tr.bass[bar],next,len*3,.22);
      note(tr.drums?'square':'triangle',tr.chords[bar][[0,1,2,3,2,1,2,1][k]],next,len*1.6,tr.drums?.025:.08);
      if(m)note('square',m,next,len*2,.035);
      if(tr.drums&&k%2===1)note('square',108,next,.025,.012); // soft tick on the off-beat
      step++;next+=len;
    }
  }
  function stop(){
    if(timer){clearInterval(timer);timer=null}
    if(out){var old=out;old.gain.setTargetAtTime(.0001,ctx.currentTime,.1);setTimeout(function(){old.disconnect()},600);out=null}
    playing=null;
  }
  // short one-off tunes for the end screen: [start, length in beats, MIDI notes...]
  var JINGLES={
    win:{bpm:150,type:'square',vol:.05,notes:[[0,.5,72],[.5,.5,76],[1,.5,79],[1.5,1,84,48],[2.5,.5,79],[3,.5,81,53],[3.5,.5,83],[4,.5,84,55],[4.5,.5,83],[5,.5,84],[5.5,3,88,84,79,48]]},
    lose:{bpm:80,type:'triangle',vol:.16,notes:[[0,1,69,45],[1,1,67],[2,1,65,41],[3,.5,64],[3.5,.5,62],[4,1,60,40],[5,2.5,57,52,45]]}
  };
  var jg=null;
  function stopJingle(){if(jg){jg.disconnect();jg=null}}
  // returns false when music is off, so the caller can play a plain sound effect instead
  function jingle(name){
    if(!ctx||!on||document.hidden)return false;
    stopJingle();
    var j=JINGLES[name],len=60/j.bpm,t=ctx.currentTime+.05,loop=out;
    jg=ctx.createGain();jg.gain.value=.8;jg.connect(ctx.destination);
    out=jg;
    j.notes.forEach(function(n){for(var i=2;i<n.length;i++)note(j.type,n[i],t+n[0]*len,n[1]*len*1.1,j.vol)});
    out=loop;
    return true;
  }
  function update(){
    var target=on&&!document.hidden?want:null;
    if(want||!on||document.hidden)stopJingle(); // leaving the end screen or muting cuts the tune off
    if(!ctx||target===playing)return;
    stop();
    if(!target)return;
    playing=target;step=0;next=ctx.currentTime+.1;
    out=ctx.createGain();out.gain.value=.6;out.connect(ctx.destination);
    pump();timer=setInterval(pump,100);
  }
  // browsers only allow sound after a tap, click or key press
  function unlock(){
    var AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
    if(!ctx){try{ctx=new AC()}catch(e){return}}
    if(ctx.state==='suspended')ctx.resume();
    update();
  }
  ['pointerdown','keydown','click'].forEach(function(ev){document.addEventListener(ev,unlock,true)});
  document.addEventListener('visibilitychange',update);
  var btn=document.createElement('button');btn.id='musicBtn';btn.type='button';
  function label(){btn.textContent=on?'♪ Music on':'♪ Music off';btn.setAttribute('aria-pressed',on)}
  btn.addEventListener('click',function(){on=!on;try{localStorage.setItem('sd_music',on?'on':'off')}catch(e){}label();update()});
  label();document.body.appendChild(btn);
  return{jingle:jingle,set:function(name){want=name;update()},now:function(){return playing}};
})();

/* ---------- sound effects (synthesized with the Web Audio API, no audio files) ---------- */
var SFX=(function(){
  var ctx=null,master=null;
  function init(){
    if(!ctx){
      var AC=window.AudioContext||window.webkitAudioContext;
      if(!AC)return null;
      try{ctx=new AC();master=ctx.createGain();master.gain.value=.5;master.connect(ctx.destination)}catch(e){ctx=null;return null}
    }
    if(ctx.state==='suspended')ctx.resume();
    return ctx;
  }
  // one note: pitch f0 -> f1, quick fade in, exponential fade out
  function tone(type,f0,f1,t0,dur,vol){
    var o=ctx.createOscillator(),g=ctx.createGain();
    o.type=type;
    o.frequency.setValueAtTime(f0,t0);
    if(f1!==f0)o.frequency.exponentialRampToValueAtTime(f1,t0+dur);
    g.gain.setValueAtTime(.0001,t0);
    g.gain.exponentialRampToValueAtTime(vol,t0+.008);
    g.gain.exponentialRampToValueAtTime(.0001,t0+dur);
    o.connect(g);g.connect(master);
    o.start(t0);o.stop(t0+dur+.03);
  }
  // short burst of filtered noise (mechanical thunks and clacks)
  function noise(t,dur,vol,f){
    var n=Math.max(1,Math.floor(ctx.sampleRate*dur)),buf=ctx.createBuffer(1,n,ctx.sampleRate),d=buf.getChannelData(0);
    for(var i=0;i<n;i++)d[i]=Math.random()*2-1;
    var src=ctx.createBufferSource(),flt=ctx.createBiquadFilter(),g=ctx.createGain();
    src.buffer=buf;flt.type='bandpass';flt.frequency.value=f;flt.Q.value=.9;
    g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.0001,t+dur);
    src.connect(flt);flt.connect(g);g.connect(master);
    src.start(t);src.stop(t+dur+.02);
  }
  var sounds={
    // grace period announcement: two-note bell
    bell:function(t){tone('triangle',784,784,t,.3,.28);tone('triangle',1047,1047,t+.16,.5,.28);tone('sine',2094,2094,t+.16,.3,.08)},
    // slot machine: ratchet clicks as the lever is pulled down, then a clunk
    lever:function(t){for(var k=0;k<6;k++)tone('square',760-k*70,520-k*40,t+k*.04,.03,.1);tone('square',120,50,t+.28,.16,.3);noise(t+.28,.1,.5,350)},
    // slot machine: one tick for every symbol that passes the payline (u = 0..1 progress, pitch falls as the reel slows)
    tick:function(t,u){var f=1350+Math.random()*160-(u||0)*380;tone('square',f,f*.6,t,.03,.085)},
    // slot machine: the reel locks into place
    stop:function(t){tone('square',190,60,t,.22,.32);noise(t,.12,.6,280);tone('triangle',1568,1568,t+.05,.2,.12)},
    // slot machine: winner fanfare with a shower of coins
    win:function(t){
      [523,659,784,1047,1319,1568].forEach(function(f,k){tone('triangle',f,f,t+k*.09,.22,.22);tone('square',f*2,f*2,t+k*.09,.1,.05)});
      [1047,1319,1568].forEach(function(f){tone('triangle',f,f,t+.62,.7,.17)});
      for(var k=0;k<9;k++){var f=1800+Math.random()*1800;tone('sine',f,f*1.1,t+.7+k*.07,.12,.1)}
    },
    // power-up collected: electric zap, then a fast rising arpeggio
    power:function(t){tone('sawtooth',180,1800,t,.28,.16);noise(t,.22,.5,2500);[523,659,784,1047,1319].forEach(function(f,k){tone('square',f,f,t+.18+k*.055,.14,.12)});tone('triangle',2093,2093,t+.5,.4,.18)},
    // the power-up jumps to a new square: quick falling-then-rising whoosh
    warp:function(t){tone('sine',1400,300,t,.14,.14);tone('sine',300,1600,t+.14,.18,.14)},
    // stars are stolen: quick swish down, then a little rising "gotcha"
    steal:function(t){noise(t,.16,.35,1800);tone('sawtooth',900,200,t,.2,.1);tone('square',523,784,t+.22,.16,.12);tone('square',784,1047,t+.34,.2,.12)},
    // Second Chance saved the turn: soft two-note chime
    shield:function(t){tone('triangle',523,523,t,.14,.25);tone('triangle',784,784,t+.1,.3,.25)},
    // wrong answer / time is up: low double buzz
    wrong:function(t){tone('sawtooth',230,150,t,.18,.22);tone('sawtooth',170,100,t+.17,.32,.22)},
    // it is now your turn: friendly two-note ding
    turn:function(t){tone('triangle',880,880,t,.1,.2);tone('triangle',1175,1175,t+.09,.2,.2)},
    // victory: party horn blast, then the fanfare
    horn:function(t){tone('sawtooth',320,520,t,.28,.14);tone('square',640,1040,t,.28,.05);tone('sawtooth',420,420,t+.3,.35,.13)},
    // short soft "tick" for every button
    click:function(t){tone('square',950,520,t,.05,.12)},
    // combo: a rising run that gets higher and longer with the streak
    combo:function(t,c){var n=Math.min(c+1,8),b=440*Math.pow(1.12,Math.min(c,9)-2);for(var k=0;k<n;k++)tone('square',b*Math.pow(1.19,k),b*Math.pow(1.19,k),t+k*.05,.11,.1);if(c>=5){noise(t,.3,.45,1200);tone('sawtooth',160,1500,t,.45,.14)}},
    // losing: a slow, falling "wah wah wah"
    lose:function(t){[392,370,349].forEach(function(f,k){tone('sawtooth',f,f*.97,t+k*.34,.3,.09)});tone('sawtooth',330,247,t+1.02,.8,.1)},
    // the star hitting the box: a short low thump
    thud:function(t){tone('sine',190,50,t,.2,.5);noise(t,.09,.35,500)},
    // bright two-note ding: a correct number was placed
    correct:function(t){tone('triangle',659,659,t,.12,.32);tone('triangle',988,988,t+.1,.26,.32)},
    // rising sparkle: the star pops out of the square
    star:function(t){[1047,1319,1568,2093].forEach(function(f,k){tone('sine',f,f,t+k*.055,.16,.16)})},
    // coin "ching": the star lands in the player's box
    collect:function(t){tone('square',988,988,t,.07,.13);tone('square',1319,1319,t+.07,.3,.13)}
  };
  function play(name,delay,arg){
    try{
      if(!init())return;
      sounds[name](ctx.currentTime+(delay||0),arg);
    }catch(e){}
  }
  return {play:play,unlock:init};
})();
// browsers only allow sound after a user gesture, so unlock on the first touch/click/key
['pointerdown','keydown'].forEach(function(ev){document.addEventListener(ev,function(){SFX.unlock()},{passive:true})});
// click sound for every enabled button (menu, number pad, notes, resign, ...)
document.addEventListener('click',function(e){
  var b=e.target.closest&&e.target.closest('button');
  if(b&&!b.disabled)SFX.play('click');
},true);