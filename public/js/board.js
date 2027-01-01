/* ---------- game ---------- */
var pending=false,notesMode=false,notes=zeros(),notesGid=null,lastBoard=null,lastGid=null;
var shown=[0,0],logSeen=0,logGid=null,animTok=0,chain=Promise.resolve(),holdEnd=false;
var canAnim=typeof Element.prototype.animate==='function'&&!(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches);
function zeros(){return new Array(NN).fill(0)}
function stars(n){return n+(n===1?' star':' stars')}

// Notes are private: they only live in this browser tab and are never sent to the server.
function syncNotes(gid){
  if(gid===notesGid)return;
  notesGid=gid;notes=zeros();sel=-1;
  try{
    var st=JSON.parse(sessionStorage.getItem('sd_notes_'+code)||'null');
    if(st&&st.gid===gid&&Array.isArray(st.n)&&st.n.length===NN)notes=st.n;
  }catch(e){}
}
// When a number is placed (by either player), that number can no longer be a candidate in
// the same row, column or 3x3 box, so those notes are removed.
function clearPeers(i,v){
  var r=Math.floor(i/N),c=i%N,br=r-r%BX,bc=c-c%BX,bit=1<<v,ch=false;
  for(var j=0;j<NN;j++){
    if(j===i||!(notes[j]&bit))continue;
    var rj=Math.floor(j/N),cj=j%N;
    if(rj===r||cj===c||(rj>=br&&rj<br+BX&&cj>=bc&&cj<bc+BX)){notes[j]&=~bit;ch=true}
  }
  return ch;
}
function pruneNotes(){
  var first=!lastBoard||lastGid!==S.gid,ch=false;
  for(var i=0;i<NN;i++){
    var v=S.board[i];
    if(v&&(first||!lastBoard[i]))ch=clearPeers(i,v)||ch;
  }
  lastBoard=S.board.slice();lastGid=S.gid;
  if(ch)saveNotes();
}
function saveNotes(){try{sessionStorage.setItem('sd_notes_'+code,JSON.stringify({gid:notesGid,n:notes}))}catch(e){}}

var boardEl=$('board'),padEl=$('pad'),padBtns=[];
var N=9,BX=3,NN=81;
// how a value is shown: Super Sudoku uses the hex digits 0-9 and A-F
function sym(v){return N===16?'0123456789ABCDEF'.charAt(v-1):String(v)}
function buildBoard(){
  boardEl.innerHTML='';padEl.innerHTML='';padBtns=[];
  for(var i=0;i<NN;i++){var d=document.createElement('div');d.className='c';d.dataset.i=i;d.tabIndex=i?-1:0;d.addEventListener('click',onCell);d.addEventListener('focus',function(e){if(+e.currentTarget.dataset.i!==sel)onCell(e)});boardEl.appendChild(d)}
  for(var n=1;n<=N;n++){(function(n){var b=document.createElement('button');b.textContent=sym(n);b.addEventListener('click',function(){enter(n)});padEl.appendChild(b);padBtns.push(b)})(n)}
}
function setSize(size){
  N=size;BX=Math.sqrt(N);NN=N*N;
  boardEl.className='x'+N;padEl.classList.toggle('x16',N===16);$('sky').className='x'+N;document.body.classList.toggle('big',N===16);
  buildBoard();buildPick();
  sel=-1;oppSel=-1;lastBoard=null;notesGid=null;
}
function isMyTurn(){return !!S&&S.phase==='playing'&&S.turn===S.you}
function canMove(){return isMyTurn()&&!pending}
function emptySel(){return !!S&&sel>=0&&!S.board[sel]&&!blocked(sel)}
function boxOf(i){return Math.floor(i/(N*BX))*BX+Math.floor((i%N)/BX)}
// is this square hidden from me by the opponent's clouds?
function blocked(i){return i>=0&&!!S&&!!S.cloud&&S.cloud.by!==S.you&&S.cloud.boxes.indexOf(boxOf(i))>=0}
function digitCount(n){var c=0;if(S)for(var i=0;i<NN;i++)if(S.board[i]===n)c++;return c}
function digitDone(n){return digitCount(n)>=N}
// Tell the opponent which empty cell I am about to fill (only on my own turn).
function reportSel(){send({t:'sel',i:(isMyTurn()&&emptySel())?sel:-1})}

function onCell(e){
  if(!S||(S.phase!=='playing'&&S.phase!=='grace'&&S.phase!=='intro'))return;
  if(blocked(+e.currentTarget.dataset.i)){toast('That box is hidden in clouds for this turn.');return}
  sel=+e.currentTarget.dataset.i;
  reportSel();render();
}
function place(n){
  if(!canMove()||!emptySel()||digitDone(n))return;
  pending=n; // remembered so the board can show what is being checked
  
  send({t:'move',i:sel,n:n});
  render();
}
function toggleNote(n){
  if(!emptySel()||digitDone(n))return;
  notes[sel]^=(1<<n);saveNotes();render();
}
// While the opponent is playing, numbers you enter are always notes.
function notesActive(){return notesMode||!isMyTurn()}
function enter(n){if(notesActive())toggleNote(n);else place(n)}
function setNotesMode(on){notesMode=on;render()}
function clearNotes(){if(emptySel()&&notes[sel]){notes[sel]=0;saveNotes();render()}}
$('notesBtn').addEventListener('click',function(){setNotesMode(!notesMode)});
$('clearN').addEventListener('click',clearNotes);