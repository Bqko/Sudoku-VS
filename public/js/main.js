/* every load starts at the top, even after a refresh further down the page */
if('scrollRestoration' in history)history.scrollRestoration='manual';
window.scrollTo(0,0);

/* ---------- menu ---------- */
var forBot=false,pickSize=9;
$('friend').addEventListener('click',function(){forBot=false;enterRoom(genCode(),undefined,9)});
$('sizeBack').addEventListener('click',function(){show('playMenu')});
[9,16].forEach(function(size){$('size'+size).addEventListener('click',function(){
  pickSize=size;
  show('botMenu');
})});
$('play').addEventListener('click',function(){show('playMenu')});
$('playBack').addEventListener('click',function(){show('menu')});
$('vsBot').addEventListener('click',function(){forBot=true;show('sizeMenu')});
$('botBack').addEventListener('click',function(){show('sizeMenu')});
$('botEasy').addEventListener('click',function(){enterRoom(genCode(),'easy',pickSize)});
$('botMedium').addEventListener('click',function(){enterRoom(genCode(),'medium',pickSize)});
$('botHard').addEventListener('click',function(){enterRoom(genCode(),'hard',pickSize)});
$('cancel').addEventListener('click',leaveRoom);

/* ---------- how to play ---------- */
(function(){
  var o=$('howto'),opener=null;
  function open(){opener=document.activeElement;o.classList.remove('hidden');o.firstElementChild.scrollTop=0;$('howClose').focus()}
  function close(){o.classList.add('hidden');if(opener&&opener.focus)opener.focus()}
  $('how').addEventListener('click',open);
  $('howClose').addEventListener('click',close);
  o.addEventListener('click',function(e){if(e.target===o)close()});
  document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!o.classList.contains('hidden'))close()});
})();

/* ---------- start: opened through an invite link? ---------- */
var q=location.search.match(/[?&]room=([A-Za-z0-9]{4,12})/);
if(q)enterRoom(q[1].toUpperCase());else show('menu');