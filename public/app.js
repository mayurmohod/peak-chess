(function () {
  'use strict';
  const E = window.AbilityChess;
  const $ = id => document.getElementById(id);
  const ui = {
    menu:$('menuScreen'), game:$('gameScreen'), board:$('chessBoard'), modal:$('modalLayer'), modalContent:$('modalContent'),
    toast:$('toast'), roomIndicator:$('roomIndicator'),
    opponentName:$('opponentName'), yourName:$('yourName'), opponentStatus:$('opponentStatus'), yourStatus:$('yourStatus'),
    blackClock:$('blackClock'), whiteClock:$('whiteClock'), turnStatus:$('turnStatus'), turnSubtitle:$('turnSubtitle'),
    inspector:$('abilityInspector'), abilityKey:$('abilityKey'), whiteCaptured:$('whiteCaptured'), blackCaptured:$('blackCaptured'),
    moveHistory:$('moveHistory'), moveCount:$('moveCount'), resign:$('resignBtn'), draw:$('offerDrawBtn'), newGame:$('newGameBtn'),
    boardWrap:document.querySelector('.board-wrap')
  };
  const PIECE_NAME = E.LABELS;
  const GLYPH = E.GLYPHS;
  const DESC = {
    p:'Moves one square forward (or two from its starting rank if it has not moved); captures one square diagonally.',
    n:'Jumps in an L shape: two squares in one direction and one perpendicular.',
    b:'Slides diagonally any number of empty squares.',
    r:'Slides horizontally or vertically any number of empty squares.',
    q:'Slides diagonally, horizontally, or vertically any number of empty squares.',
    k:'Moves one square in any direction. Only the actual King is subject to check and castling rules.'
  };
  const ICON = {p:'♟',n:'♞',b:'♝',r:'♜',q:'♛',k:'♚'};
  let game = null;
  let mode = 'local';
  let myColor = 'w';
  let roomCode = null;
  let socket = null;
  let settings = { minutes:0, increment:0 };
  let clock = { w:0, b:0, last:Date.now() };
  let selected = null;
  let history = [];
  let captured = {w:[],b:[]};
  let busy = false;
  let gameOver = false;
  let clockTimer = null;
  let toastTimer = null;
  let drawOffered = false;
  let roomReady = false;
  const names = {w:'White',b:'Black'};

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }
  function showToast(message) {
    ui.toast.textContent = message; ui.toast.classList.remove('hidden');
    clearTimeout(toastTimer); toastTimer=setTimeout(()=>ui.toast.classList.add('hidden'),2600);
  }
  function showModal(html, closable=true) {
    ui.modalContent.innerHTML=html; ui.modal.classList.remove('hidden');
    $('modalCloseBtn').classList.toggle('hidden',!closable);
  }
  function closeModal() { ui.modal.classList.add('hidden'); }
  $('modalCloseBtn').addEventListener('click',closeModal);
  ui.modal.addEventListener('click',e=>{if(e.target===ui.modal)closeModal();});

  function setupMarkup(title, actionLabel, invite=false) {
    return `<div class="modal-kicker">MATCH SETTINGS</div><h2 class="modal-title">${title}</h2>
      <p class="modal-copy">Choose a clock. Set the increment to add time after each move.</p>
      <label class="field-label" for="minutesField">MINUTES PER PLAYER</label>
      <select class="field-control" id="minutesField"><option value="0">Unlimited</option><option value="1">1 minute</option><option value="3">3 minutes</option><option value="5" selected>5 minutes</option><option value="10">10 minutes</option><option value="15">15 minutes</option><option value="30">30 minutes</option></select>
      <label class="field-label" for="incrementField">INCREMENT IN SECONDS</label>
      <select class="field-control" id="incrementField"><option value="0" selected>0 seconds</option><option value="1">1 second</option><option value="2">2 seconds</option><option value="3">3 seconds</option><option value="5">5 seconds</option><option value="10">10 seconds</option></select>
      ${invite?`<label class="field-label">YOUR SIDE</label><div class="segmented" id="sideChoice"><button type="button" data-side="white" class="selected">Random</button><button type="button" data-side="white">White</button><button type="button" data-side="black">Black</button></div>`:''}
      <button class="btn btn-primary modal-primary" id="setupGo">${actionLabel} →</button>`;
  }
  function readSettings() {
    return {minutes:Number($('minutesField').value)||0,increment:Number($('incrementField').value)||0};
  }
  function wireSideChoice() {
    let side='random';
    $('sideChoice').addEventListener('click',e=>{
      const b=e.target.closest('button[data-side]'); if(!b)return;
      side=b=== $('sideChoice').children[0]?'random':b.dataset.side;
      [...$('sideChoice').children].forEach(x=>x.classList.toggle('selected',x===b));
    });
    return ()=>side;
  }
  function openLocalSetup() {
    showModal(setupMarkup('Start a local match','Start local game'));
    $('setupGo').addEventListener('click',()=>{settings=readSettings();closeModal();startGame('local','w',null,settings);});
  }
  function openCreateSetup() {
    showModal(setupMarkup('Challenge a friend','Create private room',true));
    const getSide=wireSideChoice();
    $('setupGo').addEventListener('click',()=>{const s=readSettings();const side=getSide();closeModal();createRoom(s,side);});
  }
  function openJoinSetup(code='') {
    showModal(`<div class="modal-kicker">JOIN A MATCH</div><h2 class="modal-title">Enter room code</h2><p class="modal-copy">Ask your friend for the six-character invitation code, or open their invite link.</p><label class="field-label" for="joinCode">ROOM CODE</label><input id="joinCode" class="field-control" maxlength="6" placeholder="ABC123" value="${escapeHtml(code)}" autocomplete="off"/><div id="joinError" class="modal-error"></div><button id="joinGo" class="btn btn-primary modal-primary">Join room →</button>`);
    $('joinGo').addEventListener('click',()=>joinRoom($('joinCode').value.trim().toUpperCase()));
    $('joinCode').addEventListener('keydown',e=>{if(e.key==='Enter')joinRoom($('joinCode').value.trim().toUpperCase());});
  }
  function getSocket() {
    if(!socket) {
      if(!window.io) throw new Error('Multiplayer connection library did not load.');
      socket=window.io({transports:['websocket','polling']});
      socket.on('roomReady',data=>{
        roomReady=true;
        if(mode==='online' && roomCode===data.code && ui.game.classList.contains('hidden')) startGame('online',myColor,roomCode,data.settings||settings);
        if(mode==='online' && roomCode===data.code) {
          closeModal();
          $('opponentStatus').textContent='Connected'; $('yourStatus').textContent='Online';
          showToast('Your friend joined. Game on!');
          updateUI();
        }
      });
      socket.on('opponentMove',data=>{
        if(mode!=='online'||gameOver)return;
        const move=E.legalMoves(game).find(m=>m.from.r===data.move.from.r&&m.from.c===data.move.from.c&&m.to.r===data.move.to.r&&m.to.c===data.move.to.c);
        if(!move){showToast('Received an invalid move.');return;}
        commitMove(move,data.move.promotion||null,true);
      });
      socket.on('playerDisconnected',data=>{
        if(mode==='online'&&!gameOver){$('opponentStatus').textContent='Disconnected';showToast(`${names[data.color==='white'?'w':'b']} disconnected.`);}
      });
      socket.on('opponentGameEnd',payload=>{
        if(mode!=='online'||gameOver)return;
        gameOver=true; stopClock(); updateUI(); showModal(`<div class="modal-kicker">MATCH ENDED</div><h2 class="modal-title">${escapeHtml(payload.title||'Game ended')}</h2><p class="modal-copy">Your opponent has ended the match.</p><button class="btn btn-primary modal-primary" id="endOk">Back to menu</button>`);
        $('endOk').onclick=()=>{closeModal();goMenu();};
      });
      socket.on('drawOffered',data=>{
        if(mode!=='online'||gameOver)return;
        showModal(`<div class="modal-kicker">DRAW OFFER</div><h2 class="modal-title">Your opponent offered a draw</h2><p class="modal-copy">Accepting ends the game as a draw.</p><div class="hero-actions"><button id="acceptDraw" class="btn btn-primary">Accept draw</button><button id="declineDraw" class="btn btn-outline">Decline</button></div>`);
        $('acceptDraw').onclick=()=>{socket.emit('drawResponse',{accept:true});endGame('Draw agreed.');closeModal();};
        $('declineDraw').onclick=()=>{socket.emit('drawResponse',{accept:false});closeModal();showToast('Draw declined.');};
      });
      socket.on('drawResponse',data=>{if(data.accept){endGame('Draw agreed.');showToast('Your opponent accepted the draw.');}else showToast('Your opponent declined the draw.');});
    }
    return socket;
  }
  function createRoom(s,side) {
    try { getSocket(); } catch(err) { showToast(err.message); return; }
    mode='online'; settings=s; roomReady=false; roomCode=null;
    socket.emit('createRoom',{minutes:s.minutes,increment:s.increment,side},res=>{
      if(!res||!res.ok){mode='local';showToast(res?.error||'Could not create room.');return;}
      roomCode=res.code;myColor=res.color==='black'?'b':'w';settings=res.settings||s;
      const invite=`${location.origin}${location.pathname}?room=${encodeURIComponent(roomCode)}`;
      showModal(`<div class="modal-kicker">PRIVATE ROOM CREATED</div><h2 class="modal-title">Invite your opponent</h2><p class="modal-copy">Share this code or invitation link. The game starts when the first friend joins.</p><div class="room-code">${roomCode}</div><button class="btn btn-primary" id="copyRoom" style="width:100%">Copy invitation link</button><input class="invite-url" id="inviteUrl" readonly value="${escapeHtml(invite)}"/><div class="waiting-dots"><i></i><i></i><i></i></div><p class="modal-copy" style="text-align:center;margin-bottom:0">Waiting for your friend to join…</p><button class="text-button" id="cancelRoom" style="display:block;margin:8px auto 0">Cancel room</button>`,false);
      $('copyRoom').onclick=async()=>{try{await navigator.clipboard.writeText(invite);showToast('Invitation link copied.');}catch(_){$('inviteUrl').select();document.execCommand('copy');showToast('Invitation link copied.');}};
      $('cancelRoom').onclick=()=>{socket.emit('leaveRoom');mode='local';roomCode=null;closeModal();};
    });
  }
  function joinRoom(code) {
    if(!code){$('joinError').textContent='Enter a room code.';return;}
    try { getSocket(); } catch(err) { $('joinError').textContent=err.message;return; }
    $('joinGo').disabled=true; $('joinGo').textContent='Joining…'; $('joinError').textContent='';
    mode='online'; roomCode=code;
    socket.emit('joinRoom',code,res=>{
      if(!res||!res.ok){mode='local';$('joinGo').disabled=false;$('joinGo').textContent='Join room →';$('joinError').textContent=res?.error||'Could not join room.';return;}
      myColor=res.color==='black'?'b':'w';settings=res.settings||{minutes:0,increment:0};
      closeModal(); startGame('online',myColor,roomCode,settings);
      $('opponentStatus').textContent='Connected';
    });
  }
  function startGame(nextMode='local',color='w',code=null,s={minutes:0,increment:0}) {
    mode=nextMode;myColor=color;roomCode=code;settings={minutes:Number(s.minutes)||0,increment:Number(s.increment)||0};
    game=E.initialState();selected=null;history=[];captured={w:[],b:[]};busy=false;gameOver=false;drawOffered=false;
    const initial=settings.minutes*60;clock={w:initial,b:initial,last:Date.now()};
    ui.menu.classList.add('hidden');ui.game.classList.remove('hidden');
    ui.roomIndicator.textContent=mode==='online'?`ROOM ${roomCode}`:'LOCAL MATCH';
    ui.yourName.textContent=mode==='online'?`${names[myColor]} · You`:'White';
    ui.opponentName.textContent=mode==='online'?`${names[myColor==='w'?'b':'w']} · Opponent`:'Black';
    ui.opponentStatus.textContent=mode==='online'?(roomReady?'Connected':'Waiting'):'Ready to play';
    ui.yourStatus.textContent=mode==='online'?'Online':'Local game';
    ui.boardWrap.classList.toggle('rotated',mode==='online'&&myColor==='b');
    ui.resign.disabled=false;ui.draw.disabled=false;ui.newGame.classList.toggle('hidden',mode!=='local');
    ui.board.setAttribute('aria-label','Ability Chess board');
    closeModal();renderBoard();updateUI();startClock();
  }
  function goMenu() {
    stopClock();ui.game.classList.add('hidden');ui.menu.classList.remove('hidden');
    if(socket&&mode==='online')socket.emit('leaveRoom');
    mode='local';roomCode=null;roomReady=false;game=null;selected=null;gameOver=false;
    const url=new URL(location.href);url.searchParams.delete('room');history.replaceState({},'',url);
  }
  function currentPlayerCanMove() { return !gameOver&&!busy&&(mode!=='online'||game.turn===myColor); }
  function orderedSquares() {
    const arr=[];for(let r=0;r<8;r++)for(let c=0;c<8;c++)arr.push({r,c});
    return mode==='online'&&myColor==='b'?arr.reverse():arr;
  }
  function renderBoard() {
    if(!game)return;
    const moves=E.legalMoves(game);
    const possible=selected?moves.filter(m=>m.from.r===selected.r&&m.from.c===selected.c):[];
    const check=E.isInCheck(game,game.turn);
    const kingSquare=(()=>{for(let r=0;r<8;r++)for(let c=0;c<8;c++){const p=game.board[r][c];if(p&&p.color===game.turn&&p.type==='k')return {r,c};}return null;})();
    ui.board.innerHTML=orderedSquares().map(({r,c})=>{
      const p=game.board[r][c],isLight=(r+c)%2===0,sel=selected&&selected.r===r&&selected.c===c;
      const target=possible.some(m=>m.to.r===r&&m.to.c===c);
      const last=game.lastMove&&(game.lastMove.from.r===r&&game.lastMove.from.c===c||game.lastMove.to.r===r&&game.lastMove.to.c===c);
      const inCheck=check&&kingSquare&&kingSquare.r===r&&kingSquare.c===c;
      const ability=p&&p.abilities.length>1?`<div class="ability-badges">${p.abilities.map(a=>`<span title="${PIECE_NAME[a]} ability">${E.ICONS[a]}</span>`).join('')}</div>`:'';
      const piece=p?`<span class="piece ${p.color==='w'?'white-piece':'black-piece'}" title="${names[p.color]} ${PIECE_NAME[p.type]} · ${p.abilities.map(a=>PIECE_NAME[a]).join(', ')}">${GLYPH[p.color][p.type]}</span>`:'';
      return `<button class="square ${isLight?'light':'dark'} ${sel?'selected':''} ${last?'last-move':''} ${inCheck?'check-square':''}" data-r="${r}" data-c="${c}" aria-label="${String.fromCharCode(97+c)}${8-r}${p?' '+names[p.color]+' '+PIECE_NAME[p.type]:''}">${piece}${ability}${target?(p?'<span class="capture-ring"></span>':'<span class="move-dot"></span>'):''}</button>`;
    }).join('');
    ui.board.querySelectorAll('.square').forEach(el=>el.addEventListener('click',()=>onSquareClick(Number(el.dataset.r),Number(el.dataset.c))));
    if(mode==='online'&&myColor==='b') ui.boardWrap.classList.add('rotated'); else ui.boardWrap.classList.remove('rotated');
  }
  function onSquareClick(r,c) {
    if(!currentPlayerCanMove()) {if(mode==='online'&&game.turn!==myColor)showToast('Wait for your opponent.');return;}
    const p=game.board[r][c];
    if(selected) {
      const candidates=E.legalMoves(game).filter(m=>m.from.r===selected.r&&m.from.c===selected.c&&m.to.r===r&&m.to.c===c);
      if(candidates.length) {
        const moving=game.board[selected.r][selected.c];
        if(moving.type==='p'&&(r===0||r===7)) {showPromotion(candidates[0]);return;}
        executeMove(candidates[0]);return;
      }
    }
    if(p&&p.color===game.turn) {selected={r,c};renderBoard();renderInspector(p);ui.turnSubtitle.textContent=`${names[p.color]} ${PIECE_NAME[p.type]} selected. Highlighted squares are legal moves.`;}
    else {selected=null;renderBoard();renderInspector(null);}
  }
  function showPromotion(move) {
    const options=['q','r','b','n'];
    showModal(`<div class="modal-kicker">PAWN PROMOTION</div><h2 class="modal-title">Choose a new form</h2><p class="modal-copy">Your piece keeps every ability it has already inherited, and gains the selected ability.</p><div class="promotion-options">${options.map(t=>`<button class="promotion-choice" data-promotion="${t}">${GLYPH[game.turn][t]}<small>${PIECE_NAME[t]}</small></button>`).join('')}</div>`,false);
    ui.modalContent.querySelectorAll('[data-promotion]').forEach(b=>b.addEventListener('click',()=>{closeModal();executeMove(move,b.dataset.promotion);}));
  }
  function executeMove(move,promotion=null) {
    if(!currentPlayerCanMove())return;
    if(mode==='online') {
      const payload={from:move.from,to:move.to,promotion};
      socket.emit('gameMove',payload,res=>{
        if(!res||!res.ok){showToast(res?.error||'Move could not be sent.');return;}
        commitMove(move,promotion,false);
      });
    } else commitMove(move,promotion,false);
  }
  function animateCapture(from,to,move) {
    const mover=game.board[from.r][from.c];
    let victim=game.board[to.r][to.c];
    if(!victim && move && move.special==='en-passant') victim=game.board[from.r][to.c];
    if(!mover||!victim)return Promise.resolve();
    if(window.AbilityCaptureCinema && typeof window.AbilityCaptureCinema.play==='function') {
      return window.AbilityCaptureCinema.play(mover,victim);
    }
    // Safe fallback for browsers without WebGL / the Three.js CDN.
    const fromEl=ui.board.querySelector(`.square[data-r="${from.r}"][data-c="${from.c}"]`);
    const toEl=ui.board.querySelector(`.square[data-r="${to.r}"][data-c="${to.c}"]`);
    if(!fromEl||!toEl)return Promise.resolve();
    const a=fromEl.getBoundingClientRect(),b=toEl.getBoundingClientRect();
    const flyer=document.createElement('div');flyer.className=`flying-piece ${mover.color==='w'?'white-piece':'black-piece'}`;flyer.textContent=GLYPH[mover.color][mover.type];
    flyer.style.left=`${a.left+a.width/2-24}px`;flyer.style.top=`${a.top+a.height/2-28}px`;
    document.body.appendChild(flyer);requestAnimationFrame(()=>{flyer.style.transform=`translate(${b.left-a.left}px,${b.top-a.top}px) scale(1.12) rotateY(180deg)`;});
    const victimEl=toEl.querySelector('.piece');if(victimEl)victimEl.classList.add('capture-pop');toEl.classList.add('capture-flash');
    return new Promise(resolve=>setTimeout(()=>{flyer.remove();resolve();},430));
  }
  async function commitMove(move,promotion=null,remote=false) {
    if(busy||gameOver)return;busy=true;
    const before=game,player=before.turn;
    const hadCapture=!!before.board[move.to.r][move.to.c]||move.special==='en-passant';
    if(hadCapture) await animateCapture(move.from,move.to,move);
    const result=E.applyMove(game,move,promotion);
    if(!result){busy=false;return;}
    game=result.state;
    if(result.captured)captured[player].push(result.captured);
    if(settings.minutes>0)clock[player]+=settings.increment;
    clock.last=Date.now();history.push({color:player,move,promotion,captured:result.captured,gained:result.gained,fen:E.fenLike(game)});
    selected=null;busy=false;
    if(result.captured) {
      const gained=result.gained.length?result.gained.map(a=>PIECE_NAME[a]).join(' + '):'no new movement type';
      showToast(`${PIECE_NAME[result.mover.type]} captured ${PIECE_NAME[result.captured.type]} · gained ${gained}`);
    }
    renderBoard();updateUI();
    if(mode==='online'&&!remote && socket) { /* relay already accepted */ }
    const st=E.status(game);
    if(st.over) {
      gameOver=true;stopClock();updateUI();
      if(mode==='online'&&socket)socket.emit('gameEnd',{title:st.text});
      showEndModal(st.text);
    }
  }
  function renderInspector(piece) {
    if(!piece){ui.inspector.innerHTML='<div class="inspector-empty">Select a piece on the board to inspect its movement abilities.</div>';return;}
    ui.inspector.innerHTML=`<div class="selected-piece-info"><div class="inspector-glyph" style="color:${piece.color==='w'?'#fff8e9':'#141812'}">${GLYPH[piece.color][piece.type]}</div><div><div class="inspector-name">${names[piece.color]} ${PIECE_NAME[piece.type]}</div><div class="inspector-base">${piece.abilities.length} movement ${piece.abilities.length===1?'ability':'abilities'}</div></div></div><div class="ability-chip-list">${piece.abilities.map(a=>`<span class="ability-chip">${ICON[a]} ${PIECE_NAME[a]}</span>`).join('')}</div><div class="movement-copy">${piece.abilities.map(a=>`<div><b>${PIECE_NAME[a]}:</b> ${DESC[a]}</div>`).join('')}</div>`;
  }
  function updateUI() {
    if(!game)return;
    const st=E.status(game),side=game.turn;
    ui.turnStatus.textContent=gameOver?'Game finished':st.text;
    if(gameOver) ui.turnSubtitle.textContent='Start another match or return to the menu.';
    else if(mode==='online') ui.turnSubtitle.textContent=side===myColor?'Your move.':'Waiting for your opponent.';
    else ui.turnSubtitle.textContent='Select a piece to see its legal moves.';
    ui.opponentStatus.textContent=mode==='online'?(side===myColor?'Your turn':'Thinking…'):'Local opponent';
    ui.yourStatus.textContent=mode==='online'?(side===myColor?'Your turn':'Opponent to move'):'Two-player local';
    ui.blackClock.textContent=formatClock(clock.b);ui.whiteClock.textContent=formatClock(clock.w);
    ui.blackClock.classList.toggle('active-clock',side==='b'&&!gameOver&&settings.minutes>0);
    ui.whiteClock.classList.toggle('active-clock',side==='w'&&!gameOver&&settings.minutes>0);
    ui.whiteCaptured.innerHTML=captured.w.length?captured.w.map(p=>`<span class="cap-glyph" title="${PIECE_NAME[p.type]}">${GLYPH.w[p.type]}</span>`).join(''):'—';
    ui.blackCaptured.innerHTML=captured.b.length?captured.b.map(p=>`<span class="cap-glyph" title="${PIECE_NAME[p.type]}">${GLYPH.b[p.type]}</span>`).join(''):'—';
    ui.moveCount.textContent=String(history.length);
    if(!history.length)ui.moveHistory.innerHTML='<span class="empty-moves">Your moves will appear here.</span>';
    else ui.moveHistory.innerHTML=history.map((h,i)=>`<div class="move-item"><b>${i+1}.</b><span>${names[h.color]}: ${h.move.from.r+1?E.moveText(h.move):''}${h.promotion?' = '+PIECE_NAME[h.promotion]:''}${h.captured?' ✦':''}</span></div>`).join('');
    ui.moveHistory.scrollTop=ui.moveHistory.scrollHeight;
    if(!selected)renderInspector(null);
    ui.resign.disabled=gameOver;ui.draw.disabled=gameOver||drawOffered;
  }
  function formatClock(seconds) {
    if(!settings.minutes)return '∞';
    seconds=Math.max(0,seconds);const m=Math.floor(seconds/60),s=Math.floor(seconds%60);
    return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
  }
  function startClock() {
    stopClock();clock.last=Date.now();
    clockTimer=setInterval(()=>{
      if(!game||gameOver||busy||!settings.minutes)return;
      const now=Date.now(),elapsed=Math.min(1,(now-clock.last)/1000);clock.last=now;
      clock[game.turn]-=elapsed;
      if(clock[game.turn]<=0){clock[game.turn]=0;gameOver=true;stopClock();const winner=game.turn==='w'?'Black':'White';const msg=`Time out — ${winner} wins.`;updateUI();if(mode==='online'&&socket)socket.emit('gameEnd',{title:msg});showEndModal(msg);return;}
      ui.blackClock.textContent=formatClock(clock.b);ui.whiteClock.textContent=formatClock(clock.w);
    },100);
  }
  function stopClock(){if(clockTimer){clearInterval(clockTimer);clockTimer=null;}}
  function showEndModal(message) {
    showModal(`<div class="modal-kicker">MATCH COMPLETE</div><h2 class="modal-title">${escapeHtml(message)}</h2><p class="modal-copy">The match has ended. You can start a new local game or return to the main menu.</p><button class="btn btn-primary modal-primary" id="endMenu">Back to menu</button>`,false);
    $('endMenu').onclick=()=>{closeModal();goMenu();};
  }
  function endGame(message) {
    if(gameOver)return;gameOver=true;stopClock();updateUI();showEndModal(message);
  }

  $('playLocalBtn').addEventListener('click',openLocalSetup);
  $('createRoomBtn').addEventListener('click',openCreateSetup);
  $('joinRoomBtn').addEventListener('click',()=>openJoinSetup());
  $('backToMenuBtn').addEventListener('click',()=>{if(mode==='online'&&socket)socket.emit('gameEnd',{title:'A player left the match.'});goMenu();});
  $('rulesBtn').addEventListener('click',showRules);
  $('gameRulesBtn').addEventListener('click',showRules);
  function showRules(){showModal(`<div class="modal-kicker">HOW TO PLAY</div><h2 class="modal-title">Classic chess. Evolving pieces.</h2><p class="modal-copy">All standard chess movement and win conditions apply, with one new rule: a capturing piece inherits every movement ability its captured target has accumulated.</p><ul class="modal-list"><li>Abilities stack permanently for the rest of the game.</li><li>A pawn that reaches the last rank can promote and keeps all inherited abilities.</li><li>Inherited Pawn ability lets any piece use pawn-style forward movement and diagonal captures.</li><li>Inherited King ability grants one-square movement; only the actual King is the royal piece.</li><li>Check, checkmate, stalemate, castling and en passant remain active.</li></ul><button id="rulesClose" class="btn btn-primary modal-primary">Got it</button>`);$('rulesClose').onclick=closeModal;}
  ui.resign.addEventListener('click',()=>{
    if(gameOver)return;
    showModal(`<div class="modal-kicker">RESIGN MATCH</div><h2 class="modal-title">Are you sure?</h2><p class="modal-copy">Resigning immediately ends the game and awards the win to your opponent.</p><div class="hero-actions"><button id="resignYes" class="btn btn-danger">Resign</button><button id="resignNo" class="btn btn-outline">Keep playing</button></div>`);
    $('resignNo').onclick=closeModal;$('resignYes').onclick=()=>{const winner=mode==='online'?(myColor==='w'?'Black':'White'):(game.turn==='w'?'Black':'White');closeModal();if(mode==='online'&&socket)socket.emit('gameEnd',{title:`${names[myColor]} resigned — ${winner} wins.`});endGame(`You resigned — ${winner} wins.`);};
  });
  ui.draw.addEventListener('click',()=>{
    if(gameOver||drawOffered)return;
    if(mode==='online'){
      socket.emit('offerDraw');drawOffered=true;ui.draw.disabled=true;showToast('Draw offer sent.');
    } else showToast('Draw offers are available in online rooms.');
  });
  ui.newGame.addEventListener('click',()=>openLocalSetup());

  const params=new URLSearchParams(location.search);if(params.has('room'))openJoinSetup(params.get('room').toUpperCase());
  window.addEventListener('beforeunload',()=>{if(socket&&mode==='online')socket.emit('leaveRoom');});
})();
