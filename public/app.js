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
  let manualBoardFlip = false;
  let history = [];
  let positionSnapshots = [];
  let captured = {w:[],b:[]};
  let busy = false;
  let gameOver = false;
  let clockTimer = null;
  let toastTimer = null;
  let drawOffered = false;
  let roomReady = false;
  let eventPaused=false, activeRandomEvent=null;
  const tsunamiExiles = new Map();
  let queuedBoardEffects=[];
  const localEventProgress={w:0,b:0};
  let localEventSequence=0, localEventSavedColor='w';
  let timeReversalLocalChoices=[], timeReversalLocalScores={w:0,b:0}, timeReversalCursor=0, timeReversalPreviewActive=false;
  let unoReverseMovesLeft=0;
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
  const defaultAppearance={background:'#10130f',light:'#e9d6b6',dark:'#ad825f',accent:'#8fc34b'};
  function readAppearance(){try{return {...defaultAppearance,...JSON.parse(localStorage.getItem('abilityChessAppearance')||'{}')}}catch(_){return {...defaultAppearance}}}
  function applyAppearance(a){
    document.documentElement.style.setProperty('--match-bg',a.background);
    document.documentElement.style.setProperty('--square-light',a.light);
    document.documentElement.style.setProperty('--square-dark',a.dark);
    document.documentElement.style.setProperty('--match-accent',a.accent||defaultAppearance.accent);
  }
  let matchAppearance=readAppearance();applyAppearance(matchAppearance);
  function openAppearance(){
    showModal(`<div class="modal-kicker">YOUR MATCH · YOUR STYLE</div><h2 class="modal-title">Customize appearance</h2><p class="modal-copy">Choose your match background, board colours and interface accent (the green highlights, borders and active controls). These settings affect only your view.</p>
      <div class="appearance-grid">
        <label class="appearance-row"><span><strong>Match background</strong><small>Colour behind the board and panels</small></span><input type="color" id="appearanceBackground" value="${matchAppearance.background}"></label>
        <label class="appearance-row"><span><strong>Light board squares</strong><small>Colour of the lighter squares</small></span><input type="color" id="appearanceLight" value="${matchAppearance.light}"></label>
        <label class="appearance-row"><span><strong>Dark board squares</strong><small>Colour of the darker squares</small></span><input type="color" id="appearanceDark" value="${matchAppearance.dark}"></label>
        <label class="appearance-row"><span><strong>Interface accent</strong><small>Highlights, active clocks, borders and buttons</small></span><input type="color" id="appearanceAccent" value="${matchAppearance.accent||defaultAppearance.accent}"></label>
      </div><div class="appearance-actions"><button class="btn btn-soft" id="appearanceReset" type="button">Reset defaults</button><button class="btn btn-primary" id="appearanceDone" type="button">Done</button></div>`);
    const get=()=>({background:$('appearanceBackground').value,light:$('appearanceLight').value,dark:$('appearanceDark').value,accent:$('appearanceAccent').value});
    ['appearanceBackground','appearanceLight','appearanceDark','appearanceAccent'].forEach(id=>$(id).addEventListener('input',()=>applyAppearance(get())));
    $('appearanceReset').addEventListener('click',()=>{matchAppearance={...defaultAppearance};$('appearanceBackground').value=matchAppearance.background;$('appearanceLight').value=matchAppearance.light;$('appearanceDark').value=matchAppearance.dark;$('appearanceAccent').value=matchAppearance.accent;applyAppearance(matchAppearance);});
    $('appearanceDone').addEventListener('click',()=>{matchAppearance=get();applyAppearance(matchAppearance);try{localStorage.setItem('abilityChessAppearance',JSON.stringify(matchAppearance))}catch(_){}closeModal();showToast('Match appearance saved on this device.');});
  }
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
        const move=E.legalMoves(game,unoReverseMovesLeft>0?(game.turn==='w'?'b':'w'):game.turn).find(m=>m.from.r===data.move.from.r&&m.from.c===data.move.from.c&&m.to.r===data.move.to.r&&m.to.c===data.move.to.c);
        if(!move){showToast('Received an invalid move.');return;}
        commitMove(move,data.move.promotion||null,true);
      });
      socket.on('playerDisconnected',data=>{
        if(mode==='online'&&!gameOver){$('opponentStatus').textContent='Disconnected';showToast(`${names[data.color==='white'?'w':'b']} disconnected.`);}
      });
      socket.on('opponentGameEnd',payload=>{
        if(mode!=='online'||gameOver)return;
        const message=payload.title||'Your opponent resigned.';
        if(payload.effect==='resign-tumble') playResignTumble(message);
        else endGame(message);
      });
      socket.on('drawOffered',data=>{
        if(mode!=='online'||gameOver)return;
        showModal(`<div class="modal-kicker">DRAW OFFER</div><h2 class="modal-title">Your opponent offered a draw</h2><p class="modal-copy">Accepting ends the game as a draw.</p><div class="hero-actions"><button id="acceptDraw" class="btn btn-primary">Accept draw</button><button id="declineDraw" class="btn btn-outline">Decline</button></div>`);
        $('acceptDraw').onclick=()=>{socket.emit('drawResponse',{accept:true});endGame('Draw agreed.');closeModal();};
        $('declineDraw').onclick=()=>{socket.emit('drawResponse',{accept:false});closeModal();showToast('Draw declined.');};
      });
      socket.on('drawResponse',data=>{if(data.accept){endGame('Draw agreed.');showToast('Your opponent accepted the draw.');}else showToast('Your opponent declined the draw.');});
      socket.on('randomEventStart',data=>{if(mode!=='online'||!game)return;if(data.type==='uno-reverse')beginUnoReverseEvent(data);else if(data.type==='time-reversal')beginTimeReversalEvent(data);else if(data.type==='tsunami')beginTsunamiEvent(data);else if(data.type==='sacrifice')beginSacrificeEvent(data);else if(data.type==='gravity')beginGravityEvent(data);else beginRouletteEvent(data);});
      
      socket.on('clockSync',data=>{if(mode!=='online'||!data)return;clock.w=Math.max(0,Number(data.w)||0);clock.b=Math.max(0,Number(data.b)||0);clock.last=Date.now();updateUI();});
      socket.on('timeReversalRound',data=>{if(!activeRandomEvent||activeRandomEvent.id!==data.id)return;showTimeReversalRound(data);});
      socket.on('timeReversalResult',data=>{if(!activeRandomEvent||activeRandomEvent.id!==data.id)return;showTimeReversalResult(data);});
      socket.on('timeReversalReady',data=>{if(!activeRandomEvent||activeRandomEvent.id!==data.id)return;openTimeReversalPicker(data);});
      socket.on('timeReversalApplied',data=>{if(!activeRandomEvent||activeRandomEvent.id!==data.id)return;applyTimeReversal(data.index);});
      socket.on('rouletteSpin',data=>{if(!activeRandomEvent||activeRandomEvent.id!==data.id)return;playRouletteSpin(data);});
      socket.on('randomEventResolved',data=>{if(!activeRandomEvent||activeRandomEvent.id!==data.id)return;const squares=data.squares|| (data.square?[data.square]:[]);animateEventSquares(squares,'event-vanish',1050).then(()=>{for(const sq of squares){const removed=game.board[sq.r]?.[sq.c];if(removed&&removed.type==='p'){game.board[sq.r][sq.c]=null;captured[removed.color==='w'?'b':'w'].push(removed);}}renderBoard();updateUI();finishRandomEvent(data);});});
      socket.on('sacrificeResolved',data=>{if(!activeRandomEvent||activeRandomEvent.id!==data.id)return;applySacrificeResult(data);});
      socket.on('gravityTeleport',data=>{if(!activeRandomEvent||activeRandomEvent.id!==data.id)return;playGravityTeleport(data);});
      socket.on('gravityResolved',data=>{if(!activeRandomEvent||activeRandomEvent.id!==data.id)return;$('eventOutcome').textContent='GRAVITY COLLAPSED';$('eventMessage').textContent=data.reason==='no-pieces'?'No living piece was available to move.':'No empty square was available for the teleport.';setTimeout(()=>closeGravityEvent(data.id),2200);});
      socket.on('tsunamiStrike',data=>{if(!game||activeRandomEvent?.id!==data.id)return;playTsunamiStrike(data);});
      socket.on('tsunamiResolved',data=>{if(!activeRandomEvent||activeRandomEvent.id!==data.id)return;$('eventOutcome').textContent='NO ELIGIBLE PIECES';$('eventMessage').textContent='The wave passed without taking a piece.';setTimeout(()=>{$('eventCinema').classList.add('hidden');$('eventCinema').classList.remove('tsunami-mode');$('rouletteWheel').classList.remove('hidden');$('rouletteBall').classList.remove('hidden');eventPaused=false;activeRandomEvent=null;if(mode==='local')myColor=localEventSavedColor;clock.last=Date.now();updateUI();revealQueuedBoardEffects();},1800);});
      socket.on('tsunamiExile',data=>{if(!game||activeRandomEvent?.id!==data.id)return;finishTsunamiExile(data);});
      socket.on('tsunamiReturn',data=>{if(!game)return;returnTsunamiPiece(data);});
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
  function arrangePlayerClocks() {
    const column=ui.board?.parentElement;
    const boardWrap=ui.boardWrap;
    const opponentBar=$('opponentBar'), yourBar=$('yourBar');
    if(!column||!boardWrap||!opponentBar||!yourBar)return;
    // Online players always see their own clock above the board and the opponent below.
    // Local games keep the traditional Black-top / White-bottom arrangement.
    const ownBarFirst = mode==='online' && myColor==='w';
    const topBar = mode==='online' ? (ownBarFirst?yourBar:opponentBar) : opponentBar;
    const bottomBar = mode==='online' ? (ownBarFirst?opponentBar:yourBar) : yourBar;
    column.insertBefore(topBar,boardWrap);
    if(boardWrap.nextElementSibling!==bottomBar) column.insertBefore(bottomBar,boardWrap.nextElementSibling);
    topBar.style.marginTop='0'; topBar.style.marginBottom='11px';
    bottomBar.style.marginTop='11px'; bottomBar.style.marginBottom='0';
  }
  function startGame(nextMode='local',color='w',code=null,s={minutes:0,increment:0}) {
    mode=nextMode;myColor=color;roomCode=code;settings={minutes:Number(s.minutes)||0,increment:Number(s.increment)||0};
    game=E.initialState();selected=null;history=[];positionSnapshots=[];captured={w:[],b:[]};busy=false;gameOver=false;drawOffered=false;
    const initial=settings.minutes*60;clock={w:initial,b:initial,last:Date.now()};eventPaused=false;activeRandomEvent=null;unoReverseMovesLeft=0;localEventProgress.w=0;localEventProgress.b=0;localEventSequence=0;localEventSavedColor=color;tsunamiLocalExile=null;tsunamiExiles.clear();$('eventCinema').classList.add('hidden');
    ui.menu.classList.add('hidden');ui.game.classList.remove('hidden');
    ui.roomIndicator.textContent=mode==='online'?`ROOM ${roomCode}`:'LOCAL MATCH';
    ui.yourName.textContent=mode==='online'?`${names[myColor]} · You`:'White';
    ui.opponentName.textContent=mode==='online'?`${names[myColor==='w'?'b':'w']} · Opponent`:'Black';
    ui.opponentStatus.textContent=mode==='online'?(roomReady?'Connected':'Waiting'):'Ready to play';
    arrangePlayerClocks();
    ui.yourStatus.textContent=mode==='online'?'Online':'Local game';
    positionSnapshots.push(makePositionSnapshot());manualBoardFlip=false;ui.boardWrap.classList.toggle('rotated',boardIsRotated());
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
  function currentPlayerCanMove() { return !gameOver&&!busy&&!eventPaused&&(mode!=='online'||game.turn===myColor); }
  function boardIsRotated() { return (mode==='online'&&myColor==='b') !== manualBoardFlip; }
  function orderedSquares() {
    const arr=[];for(let r=0;r<8;r++)for(let c=0;c<8;c++)arr.push({r,c});
    return arr;
  }
  function animateEventSquares(squares, effect='event-vanish', duration=1050) {
    const list=(squares||[]).filter(Boolean);
    // Event cinematics cover the board. Queue the actual piece feedback so it
    // plays after the event screen closes, when both players can see the board.
    if(!$('eventCinema').classList.contains('hidden')){
      for(const sq of list){const piece=game?.board?.[sq.r]?.[sq.c];queuedBoardEffects.push({square:{r:sq.r,c:sq.c},effect,glyph:piece?GLYPH[piece.color][piece.type]:'',color:piece?.color||'w'});}
      return Promise.resolve();
    }
    const elements=[];
    for(const sq of list){const el=ui.board.querySelector(`.square[data-r="${sq.r}"][data-c="${sq.c}"]`);if(el){el.classList.remove('event-vanish','event-arrive','event-pulse');void el.offsetWidth;el.classList.add(effect);elements.push(el);}}
    return new Promise(resolve=>setTimeout(()=>{elements.forEach(el=>el.classList.remove(effect));resolve();},duration));
  }
  function showEventArrival(square){
    if(!$('eventCinema').classList.contains('hidden')){const piece=game?.board?.[square.r]?.[square.c];queuedBoardEffects.push({square:{r:square.r,c:square.c},effect:'event-arrive',glyph:'',color:piece?.color||'w'});return;}
    const el=ui.board.querySelector(`.square[data-r="${square.r}"][data-c="${square.c}"]`);
    if(el){el.classList.remove('event-arrive');void el.offsetWidth;el.classList.add('event-arrive');setTimeout(()=>el.classList.remove('event-arrive'),1200);}
  }
  function revealQueuedBoardEffects(){
    if(!queuedBoardEffects.length)return;
    const effects=queuedBoardEffects.splice(0);renderBoard();
    effects.forEach(item=>{const el=ui.board.querySelector(`.square[data-r="${item.square.r}"][data-c="${item.square.c}"]`);if(!el)return;
      if(item.effect==='event-vanish'&&item.glyph){const ghost=document.createElement('span');ghost.className='piece event-ghost-piece';ghost.textContent=item.glyph;el.append(ghost);ghost.addEventListener('animationend',()=>ghost.remove(),{once:true});}
      else {el.classList.remove('event-arrive','event-pulse');void el.offsetWidth;el.classList.add(item.effect);setTimeout(()=>el.classList.remove(item.effect),1250);}
    });
  }
  function renderBoard() {
    if(!game)return;
    const controlledColor=unoReverseMovesLeft>0?(game.turn==='w'?'b':'w'):game.turn;
    const moves=E.legalMoves(game,controlledColor);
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
    ui.boardWrap.classList.toggle('rotated',boardIsRotated());
  }
  function onSquareClick(r,c) {
    if(!currentPlayerCanMove()) {if(mode==='online'&&game.turn!==myColor)showToast('Wait for your opponent.');return;}
    const p=game.board[r][c];
    if(selected) {
      const controlledColor=unoReverseMovesLeft>0?(game.turn==='w'?'b':'w'):game.turn;
      const candidates=E.legalMoves(game,controlledColor).filter(m=>m.from.r===selected.r&&m.from.c===selected.c&&m.to.r===r&&m.to.c===c);
      if(candidates.length) {
        const moving=game.board[selected.r][selected.c];
        if(moving.type==='p'&&(r===0||r===7)) {showPromotion(candidates[0]);return;}
        executeMove(candidates[0]);return;
      }
    }
    if(p&&p.color===(unoReverseMovesLeft>0?(game.turn==='w'?'b':'w'):game.turn)) {selected={r,c};renderBoard();renderInspector(p);ui.turnSubtitle.textContent=`${names[p.color]} ${PIECE_NAME[p.type]} selected. Highlighted squares are legal moves.`;}
    else {selected=null;renderBoard();renderInspector(null);}
  }
  function showPromotion(move) {
    const options=['q','r','b','n'];
    showModal(`<div class="modal-kicker">PAWN PROMOTION</div><h2 class="modal-title">Choose a new form</h2><p class="modal-copy">Your piece keeps every ability it has already inherited, and gains the selected ability.</p><div class="promotion-options">${options.map(t=>`<button class="promotion-choice" data-promotion="${t}">${GLYPH[game.board[move.from.r][move.from.c].color][t]}<small>${PIECE_NAME[t]}</small></button>`).join('')}</div>`,false);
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
    const unoMove=unoReverseMovesLeft>0;
    const hadCapture=!!before.board[move.to.r][move.to.c]||move.special==='en-passant';
    if(hadCapture) await animateCapture(move.from,move.to,move);
    const result=E.applyMove(game,move,promotion);
    if(!result){busy=false;return;}
    game=result.state;
    if(unoMove) game.turn=player==='w'?'b':'w';
    if(mode==='local'&&tsunamiLocalExile&&tsunamiLocalExile.color===player){tsunamiLocalExile.ownMoves++;if(tsunamiLocalExile.ownMoves>=3){const saved=tsunamiExiles.get(tsunamiLocalExile.id);if(saved){await restoreTsunamiPiece(saved,saved.square,saved.id);showToast(`${names[saved.color]}'s ${PIECE_NAME[saved.piece.type]} has returned after three moves!`);tsunamiExiles.delete(tsunamiLocalExile.id);}tsunamiLocalExile=null;}}
    if(result.captured)captured[unoMove?(player==='w'?'b':'w'):player].push(result.captured);
    if(settings.minutes>0&&mode!=='online')clock[player]+=settings.increment;
    clock.last=Date.now();history.push({color:player,move,promotion,captured:result.captured,gained:result.gained,fen:E.fenLike(game)});positionSnapshots.push(makePositionSnapshot());
    selected=null;busy=false;
    if(unoMove){unoReverseMovesLeft=Math.max(0,unoReverseMovesLeft-1);if(!unoReverseMovesLeft)showToast('Uno Reverse ended. Normal piece control restored.');}
    if(result.captured) {
      const gained=result.gained.length?result.gained.map(a=>PIECE_NAME[a]).join(' + '):'no new movement type';
      showToast(`${PIECE_NAME[result.mover.type]} captured ${PIECE_NAME[result.captured.type]} · gained ${gained}`);
    }
    renderBoard();updateUI();
    if(mode==='online'&&!remote && socket) { /* relay already accepted */ }
    if(unoReverseMovesLeft>0)return;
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
  function emitEvent(name,data){
    if(mode==='online'){if(socket)socket.emit(name,data);return;}
    // Local matches run the same event rules without needing a server.
    const e=activeRandomEvent;if(!e||e.id!==data.id)return;
    const finish=(eventName,payload)=>{
      if(eventName==='rouletteSpin')playRouletteSpin(payload);
      else if(eventName==='randomEventResolved'){const squares=payload.squares||(payload.square?[payload.square]:[]);animateEventSquares(squares,'event-vanish',1050).then(()=>{for(const sq of squares){const removed=game.board[sq.r]?.[sq.c];if(removed&&removed.type==='p'){game.board[sq.r][sq.c]=null;captured[removed.color==='w'?'b':'w'].push(removed);}}renderBoard();updateUI();finishRandomEvent(payload);});}
      else if(eventName==='sacrificeResolved')applySacrificeResult(payload);
      else if(eventName==='gravityTeleport')playGravityTeleport(payload);
      else if(eventName==='gravityResolved'){$('eventOutcome').textContent='GRAVITY COLLAPSED';$('eventMessage').textContent=payload.reason==='no-pieces'?'No living piece was available to move.':'No empty square was available for the teleport.';setTimeout(()=>closeGravityEvent(payload.id),2200);}
      else if(eventName==='tsunamiStrike')playTsunamiStrike(payload);
      else if(eventName==='tsunamiResolved'){$('eventOutcome').textContent='NO ELIGIBLE PIECES';$('eventMessage').textContent='The wave passed without taking a piece.';setTimeout(()=>closeLocalEvent(payload.id,'tsunami-mode'),1800);}
      else if(eventName==='tsunamiExile')finishTsunamiExile(payload);
    };
    if(name==='rouletteChoose'){const choice=data.choice==='black'?'black':'red',result=Math.random()<.5?'red':'black';e.wager=Math.max(0,Math.min(8,Math.floor(Number(data.wager)||0)));e.won=choice===result;finish('rouletteSpin',{id:e.id,color:e.color,choice,result,won:e.won,wager:e.wager});if(e.wager===0)finish('randomEventResolved',{id:e.id,color:e.color,squares:[],reason:'zero-wager'});}
    else if(name==='rouletteResolvePawns'){const squares=data.squares||[];const targetColor=e.won?(e.color==='w'?'b':'w'):e.color;if(squares.length!==e.wager||squares.some(sq=>{const pawn=game.board[sq.r]?.[sq.c];return !pawn||pawn.type!=='p'||pawn.color!==targetColor;}))return;finish('randomEventResolved',{id:e.id,color:e.color,squares,reason:e.won?'reward':'penalty'});}
    else if(name==='sacrificeChoose'){const own=data.own,matching=(data.opponents||[]).filter(x=>x.type===data.pieceType);if(!matching.length)finish('sacrificeResolved',{id:e.id,color:e.color,ownSquare:null,opponentSquare:null,pieceType:data.pieceType});else{const target=matching[Math.floor(Math.random()*matching.length)];finish('sacrificeResolved',{id:e.id,color:e.color,ownSquare:own,opponentSquare:{r:target.r,c:target.c},pieceType:data.pieceType});}}
    else if(name==='gravityCandidates'){if(!data.pieces.length||!data.empty.length){finish('gravityResolved',{id:e.id,reason:!data.pieces.length?'no-pieces':'no-empty-squares'});return;}const piece=data.pieces[Math.floor(Math.random()*data.pieces.length)],to=data.empty[Math.floor(Math.random()*data.empty.length)];finish('gravityTeleport',{id:e.id,color:e.color,from:{r:piece.r,c:piece.c},to:{r:to.r,c:to.c},pieceType:piece.type});}
    else if(name==='tsunamiCandidates'){if(!data.pieces.length){finish('tsunamiResolved',{id:e.id});return;}const weights=[['p',50],['n',15],['b',15],['r',15],['q',5]],available=weights.filter(([t])=>data.pieces.some(x=>x.type===t)),total=available.reduce((a,x)=>a+x[1],0),roll=Math.random()*total;let acc=0,type=available[0][0];for(const [t,w] of available){acc+=w;if(roll<acc){type=t;break;}}const pool=data.pieces.filter(x=>x.type===type),piece=pool[Math.floor(Math.random()*pool.length)];e.phase='strike';e.square={r:piece.r,c:piece.c};e.pieceType=piece.type;finish('tsunamiStrike',{id:e.id,color:e.color,square:e.square,pieceType:e.pieceType});}
    else if(name==='tsunamiRemoved'){e.phase='exile';e.ownMoves=0;e.originalSquare=e.square;tsunamiLocalExile={id:e.id,color:e.color,ownMoves:0};finish('tsunamiExile',{id:e.id,color:e.color,square:e.square,pieceType:e.pieceType,returnAfterOwnMoves:3});}
  }
  let tsunamiLocalExile=null;
  function closeLocalEvent(id,modeClass){if(!activeRandomEvent||activeRandomEvent.id!==id)return;$('eventCinema').classList.add('hidden');if(modeClass)$('eventCinema').classList.remove(modeClass);$('rouletteWheel').classList.remove('hidden');$('rouletteBall').classList.remove('hidden');eventPaused=false;activeRandomEvent=null;if(mode==='local')myColor=localEventSavedColor;clock.last=Date.now();updateUI();revealQueuedBoardEffects();}
  function beginLocalRandomEvent(){
    const color=game.turn;localEventSavedColor=myColor;myColor=color;const roll=Math.random(),type=roll<1/6?'roulette':roll<2/6?'tsunami':roll<3/6?'sacrifice':roll<4/6?'gravity':roll<5/6?'time-reversal':'uno-reverse';const data={id:++localEventSequence,color,type};
    if(type==='roulette')beginRouletteEvent(data);else if(type==='tsunami')beginTsunamiEvent(data);else if(type==='sacrifice')beginSacrificeEvent(data);else if(type==='gravity')beginGravityEvent(data);else if(type==='uno-reverse')beginUnoReverseEvent(data);else beginTimeReversalEvent(data);
  }

  function makePositionSnapshot(){return {game:E.cloneState(game),captured:{w:captured.w.map(p=>({...p,abilities:[...p.abilities]})),b:captured.b.map(p=>({...p,abilities:[...p.abilities]}))},historyLength:history.length};}
  function beginTimeReversalEvent(data){
    eventPaused=true;activeRandomEvent={id:data.id,color:data.color,type:'time-reversal',phase:'rps'};
    $('eventCinema').classList.remove('hidden','tsunami-mode','sacrifice-mode','gravity-mode');$('rouletteWheel').classList.add('hidden');$('rouletteBall').classList.add('hidden');
    $('eventTitle').textContent='TIME REVERSAL';$('eventOutcome').textContent='FATE WILL BE DECIDED';$('eventMessage').textContent='Both players: best of three. Choose Rock, Paper or Scissors. Your choice stays hidden until both have locked in.';$('eventControls').innerHTML='';
    if(mode==='online'){timeReversalLocalScores={w:0,b:0};timeReversalLocalChoices=[];renderRpsChoices(data.id,0);}
    else {timeReversalLocalScores={w:0,b:0};timeReversalLocalChoices=[];renderLocalRpsChoice(data.id,'w',0);}
  }
  function renderRpsChoices(id,round){
    $('eventControls').innerHTML='';['rock','paper','scissors'].forEach(choice=>{const b=document.createElement('button');b.className='black-choice';b.textContent=({rock:'✊ ROCK',paper:'✋ PAPER',scissors:'✌️ SCISSORS'})[choice];b.onclick=()=>{if(!activeRandomEvent||activeRandomEvent.phase!=='rps')return;activeRandomEvent.phase='waiting-rps';$('eventControls').innerHTML='';$('eventOutcome').textContent=`ROUND ${round+1} · CHOICE LOCKED`;$('eventMessage').textContent='Your choice is hidden. Waiting for the other player…';socket.emit('timeReversalChoice',{id,choice,round});};$('eventControls').append(b);});
  }
  function showTimeReversalRound(data){activeRandomEvent.phase='rps';$('eventTitle').textContent='TIME REVERSAL · ROCK PAPER SCISSORS';$('eventOutcome').textContent=`ROUND ${data.round+1} OF 3`;$('eventMessage').textContent=`${names[data.color]} received the event. Both players choose secretly.`;renderRpsChoices(data.id,data.round);}
  function showTimeReversalResult(data){timeReversalLocalScores=data.scores;$('eventControls').innerHTML='';$('eventOutcome').textContent=`${data.winner==='draw'?'ROUND DRAW':names[data.winner].toUpperCase()+' WINS THE ROUND'} · ${data.scores.w}–${data.scores.b}`;$('eventMessage').textContent=`White: ${data.choices.w.toUpperCase()} · Black: ${data.choices.b.toUpperCase()}`;if(data.finished){if(data.eventWinner===data.color){$('eventOutcome').textContent='TIME REVERSAL UNLOCKED';$('eventMessage').textContent=`${names[data.color]} won the challenge and may choose a past position.`;if((mode==='online'&&myColor===data.color)||mode==='local')openTimeReversalPicker({id:data.id});else $('eventControls').textContent='Waiting for the rewind selection…';}else{ $('eventOutcome').textContent='THE TIMELINE HOLDS';$('eventMessage').textContent='The opponent won the challenge. No position was changed.';setTimeout(()=>closeLocalEvent(data.id),2100);}}else setTimeout(()=>{if(activeRandomEvent?.id===data.id){if(mode==='online'){activeRandomEvent.phase='rps';renderRpsChoices(data.id,data.round+1);}else renderLocalRpsChoice(data.id,'w',data.round+1);}},1250);}
  function renderLocalRpsChoice(id,color,round){
    const label=names[color];$('eventControls').innerHTML=`<div class="event-outcome">${label}: choose privately</div>`;['rock','paper','scissors'].forEach(choice=>{const b=document.createElement('button');b.className='black-choice';b.textContent=({rock:'✊ ROCK',paper:'✋ PAPER',scissors:'✌️ SCISSORS'})[choice];b.onclick=()=>{timeReversalLocalChoices[color]=choice;$('eventControls').innerHTML='';if(color==='w'){$('eventOutcome').textContent='WHITE LOCKED';$('eventMessage').textContent='Pass the device to Black. White’s choice is hidden.';setTimeout(()=>renderLocalRpsChoice(id,'b',round),800);}else{const w=timeReversalLocalChoices.w,bv=timeReversalLocalChoices.b;let winner='draw';if(w!==bv)winner=({rock:'scissors',paper:'rock',scissors:'paper'})[w]===bv?'w':'b';if(winner!=='draw')timeReversalLocalScores[winner]++;const finished=timeReversalLocalScores.w===2||timeReversalLocalScores.b===2||round===2;showTimeReversalResult({id,round,winner,scores:{...timeReversalLocalScores},choices:{w,b:bv},finished,eventWinner:timeReversalLocalScores.w===timeReversalLocalScores.b?null:(timeReversalLocalScores.w>timeReversalLocalScores.b?'w':'b'),color:activeRandomEvent.color});}};$('eventControls').append(b);});
  }
  function beginUnoReverseEvent(data){
    eventPaused=true;activeRandomEvent={id:data.id,color:data.color,type:'uno-reverse',phase:'announcement'};
    $('eventCinema').classList.remove('hidden','tsunami-mode','sacrifice-mode','gravity-mode');
    $('rouletteWheel').classList.add('hidden');$('rouletteBall').classList.add('hidden');
    $('eventTitle').textContent='UNO REVERSE';$('eventOutcome').textContent='CONTROL SWITCHED';
    $('eventMessage').textContent='For the next 3 moves, each player controls the opponent’s pieces. Choose and move the other side’s army!';
    $('eventControls').innerHTML='<div class="event-outcome">3 moves of reversed control</div>';
    setTimeout(()=>{if(!activeRandomEvent||activeRandomEvent.id!==data.id)return;unoReverseMovesLeft=3;$('eventCinema').classList.add('hidden');$('rouletteWheel').classList.remove('hidden');$('rouletteBall').classList.remove('hidden');eventPaused=false;activeRandomEvent=null;clock.last=Date.now();renderBoard();updateUI();showToast('UNO REVERSE: move the opponent’s pieces for 3 moves.');},2600);
  }
  function openTimeReversalPicker(data){
    if(!positionSnapshots.length)positionSnapshots.push(makePositionSnapshot());timeReversalCursor=positionSnapshots.length-1;activeRandomEvent.phase='rewind';timeReversalPreviewActive=true;
    $('eventTitle').textContent='CHOOSE YOUR TIMELINE';$('eventOutcome').textContent='REWIND THE MATCH';$('eventMessage').textContent='Press Reverse to step back one position at a time. Confirm with ✓ when ready.';drawTimeReversalPreview(data.id);
  }
  function drawTimeReversalPreview(id){
    const snap=positionSnapshots[timeReversalCursor];if(!snap)return;
    // Show the selected historical position on the REAL game board behind the event controls.
    // The rewind picker is a live visual preview, not just a move-number list.
    game=E.cloneState(snap.game);captured={w:snap.captured.w.map(p=>({...p,abilities:[...p.abilities]})),b:snap.captured.b.map(p=>({...p,abilities:[...p.abilities]}))};selected=null;renderBoard();updateUI();
    $('eventControls').innerHTML='';const info=document.createElement('div');info.textContent=`POSITION ${timeReversalCursor===0?'START':timeReversalCursor+' · '+(timeReversalCursor%2?'White':'Black')+' move'} / ${positionSnapshots.length-1}`;info.style.cssText='width:100%;font-weight:800;text-align:center;color:#f2d38b';$('eventControls').append(info);
    const preview=document.createElement('div');preview.className='time-reversal-preview';preview.style.cssText='display:grid;grid-template-columns:repeat(8,minmax(22px,1fr));width:min(82vw,390px);aspect-ratio:1;margin:10px auto;border:2px solid #a98b5c';preview.innerHTML=snap.game.board.map((row,r)=>row.map((piece,c)=>`<div style="background:${(r+c)%2?'#302a27':'#d7c4a5'};display:grid;place-items:center;font-size:clamp(17px,4vw,30px);color:${piece?(piece.color==='w'?'#fff':'#090909'):'transparent'};text-shadow:${piece?(piece.color==='w'?'0 1px 3px #000':'0 1px 2px #fff'):'none'}">${piece?GLYPH[piece.color][piece.type]:'.'}</div>`).join('')).join('');$('eventControls').append(preview);
    const row=document.createElement('div');row.style.cssText='display:flex;gap:10px;justify-content:center;flex-wrap:wrap;width:100%';const reverse=document.createElement('button');reverse.className='black-choice';reverse.textContent='↶ REVERSE';reverse.disabled=timeReversalCursor<=0;reverse.onclick=()=>{timeReversalCursor=Math.max(0,timeReversalCursor-1);drawTimeReversalPreview(id);};const confirm=document.createElement('button');confirm.className='black-choice';confirm.textContent='✓ CONFIRM POSITION';confirm.onclick=()=>{if(mode==='online'){activeRandomEvent.phase='confirming';$('eventControls').innerHTML='';$('eventMessage').textContent='Position locked. Restoring the shared timeline…';socket.emit('timeReversalConfirm',{id,index:timeReversalCursor});}else{applyTimeReversal(timeReversalCursor);}};row.append(reverse,confirm);$('eventControls').append(row);
  }
  function applyTimeReversal(index){
    const snap=positionSnapshots[index];if(!snap)return;timeReversalPreviewActive=false;game=E.cloneState(snap.game);captured={w:snap.captured.w.map(p=>({...p,abilities:[...p.abilities]})),b:snap.captured.b.map(p=>({...p,abilities:[...p.abilities]}))};history=history.slice(0,snap.historyLength);positionSnapshots=positionSnapshots.slice(0,index+1);selected=null;busy=false;gameOver=false;renderBoard();updateUI();$('eventOutcome').textContent='TIMELINE RESTORED';$('eventMessage').textContent='The match has returned to the selected position.';setTimeout(()=>closeLocalEvent(activeRandomEvent?.id),1900);
  }
  function beginSacrificeEvent(data){
    eventPaused=true;activeRandomEvent={id:data.id,color:data.color,type:'sacrifice',phase:'select'};
    const root=$('eventCinema');root.classList.remove('hidden','tsunami-mode');root.classList.add('sacrifice-mode');$('rouletteWheel').classList.add('hidden');$('rouletteBall').classList.add('hidden');
    $('eventTitle').textContent='THE BLOOD OATH';$('eventOutcome').textContent='THE ALTAR IS WAITING';$('eventMessage').textContent=data.color===myColor?'THE ALTAR DEMANDS A LIFE. Choose one of your pieces. An enemy piece of equal rank will be claimed in return.':'A blood oath has been invoked. '+names[data.color].toUpperCase()+' must choose a piece. One of your matching pieces will be taken.';
    $('eventControls').innerHTML='';
    if(data.color===myColor){const choices=[];for(let r=0;r<8;r++)for(let c=0;c<8;c++){const p=game.board[r][c];if(p&&p.color===myColor&&['p','n','b','r','q'].includes(p.type))choices.push({r,c,p});}if(!choices.length){$('eventOutcome').textContent='NO ELIGIBLE PIECES';return;}choices.forEach(({r,c,p})=>{const b=document.createElement('button');b.className='black-choice sacrifice-choice';b.innerHTML=`<span class="sacrifice-piece">${GLYPH[myColor][p.type]}</span><span>${PIECE_NAME[p.type].toUpperCase()}<small> ${String.fromCharCode(97+c)}${8-r} · OFFER THIS PIECE</small></span>`;b.onclick=()=>{if(!activeRandomEvent||activeRandomEvent.phase!=='select')return;activeRandomEvent.phase='waiting';$('eventControls').innerHTML='';$('eventOutcome').textContent='THE OATH HAS BEEN SEALED';$('eventMessage').textContent=`The ${PIECE_NAME[p.type]} has been offered. The altar is choosing its equal on the enemy side…`;const opponents=[];for(let y=0;y<8;y++)for(let x=0;x<8;x++){const q=game.board[y][x];if(q&&q.color!==myColor&&q.type===p.type)opponents.push({r:y,c:x,type:q.type});}emitEvent('sacrificeChoose',{id:data.id,own:{r,c},pieceType:p.type,opponents});};$('eventControls').append(b);});}
    updateUI();
  }
  function applySacrificeResult(data){
    if(data.ownSquare&&data.opponentSquare){
      $('eventOutcome').textContent='THE ALTAR CLAIMS BOTH';$('eventMessage').textContent='The chosen piece and its equal are being consumed…';
      animateEventSquares([data.ownSquare,data.opponentSquare],'event-vanish',1150).then(()=>{
        const a=game.board[data.ownSquare.r][data.ownSquare.c],b=game.board[data.opponentSquare.r][data.opponentSquare.c];
        if(a&&b){game.board[data.ownSquare.r][data.ownSquare.c]=null;game.board[data.opponentSquare.r][data.opponentSquare.c]=null;captured[data.color].push(a);captured[data.color==='w'?'b':'w'].push(b);renderBoard();updateUI();$('eventOutcome').textContent='EQUAL SACRIFICE COMPLETE';$('eventMessage').textContent=`${names[data.color]} sacrificed a ${PIECE_NAME[data.pieceType]}; an opposing ${PIECE_NAME[data.pieceType]} vanished with it.`;}
      });
    } else {$('eventOutcome').textContent='NO MATCHING PIECE';$('eventMessage').textContent='The opponent has no living piece of the same type, so no sacrifice was made.';}
    setTimeout(()=>{if(!activeRandomEvent||activeRandomEvent.id!==data.id)return;$('eventCinema').classList.add('hidden');$('eventCinema').classList.remove('sacrifice-mode');$('rouletteWheel').classList.remove('hidden');$('rouletteBall').classList.remove('hidden');eventPaused=false;activeRandomEvent=null;if(mode==='local')myColor=localEventSavedColor;clock.last=Date.now();updateUI();revealQueuedBoardEffects();},3600);
  }
  function beginGravityEvent(data){
    eventPaused=true;activeRandomEvent={id:data.id,color:data.color,type:'gravity',phase:'incoming'};
    const root=$('eventCinema');root.classList.remove('hidden','tsunami-mode','sacrifice-mode');root.classList.add('gravity-mode');
    $('rouletteWheel').classList.add('hidden');$('rouletteBall').classList.add('hidden');$('eventTitle').textContent='GRAVITY FAILURE';
    $('eventOutcome').textContent='EARTH IS LOSING ITS GRIP';$('eventMessage').textContent=data.color===myColor?'Gravity is collapsing around your army. One of your pieces will be torn from its square and pulled to a random empty location.':'Gravity is weakening around '+names[data.color]+'’s army. Watch as one of their pieces is pulled across the board.';
    $('eventControls').innerHTML='';
    if(data.color===myColor){const pieces=[],empty=[];for(let r=0;r<8;r++)for(let c=0;c<8;c++){const p=game.board[r][c];if(p&&p.color===myColor)pieces.push({r,c,type:p.type});else if(!p)empty.push({r,c});}emitEvent('gravityCandidates',{id:data.id,pieces,empty});}
    updateUI();
  }
  function playGravityTeleport(data){
    activeRandomEvent.phase='teleporting';$('eventOutcome').textContent='GRAVITY HAS RELEASED';$('eventMessage').textContent=`The ${PIECE_NAME[data.pieceType]} is lifting from ${String.fromCharCode(97+data.from.c)}${8-data.from.r} and tearing across the board…`;
    const card=document.querySelector('.event-card');card.classList.remove('gravity-surge');void card.offsetWidth;card.classList.add('gravity-surge');
    animateEventSquares([data.from],'event-vanish',1150).then(()=>{
      if(!activeRandomEvent||activeRandomEvent.id!==data.id)return;const piece=game.board[data.from.r][data.from.c];
      if(piece&&!game.board[data.to.r][data.to.c]){game.board[data.from.r][data.from.c]=null;game.board[data.to.r][data.to.c]=piece;renderBoard();updateUI();showEventArrival(data.to);$('eventOutcome').textContent='PIECE REAPPEARED';$('eventMessage').textContent=`The ${PIECE_NAME[data.pieceType]} has reappeared at ${String.fromCharCode(97+data.to.c)}${8-data.to.r}.`;}
      else{$('eventOutcome').textContent='GRAVITY DISTORTION';$('eventMessage').textContent='The piece could not be relocated because the board changed.';}
      setTimeout(()=>closeGravityEvent(data.id),2300);
    });
  }
  function closeGravityEvent(id){if(!activeRandomEvent||activeRandomEvent.id!==id)return;$('eventCinema').classList.add('hidden');$('eventCinema').classList.remove('gravity-mode');$('rouletteWheel').classList.remove('hidden');$('rouletteBall').classList.remove('hidden');eventPaused=false;activeRandomEvent=null;if(mode==='local')myColor=localEventSavedColor;clock.last=Date.now();updateUI();revealQueuedBoardEffects();}
  function beginTsunamiEvent(data){
    eventPaused=true;activeRandomEvent={id:data.id,color:data.color,type:'tsunami',phase:'incoming'};
    const root=$('eventCinema');root.classList.remove('hidden');root.classList.add('tsunami-mode');
    $('eventTitle').textContent='TSUNAMI · BOARD DEVASTATION';
    $('eventMessage').textContent=data.color===myColor?'A tsunami is approaching your army…':'A tsunami is approaching '+names[data.color]+'’s army. Watch closely.';
    $('eventOutcome').textContent='THE WAVE IS RISING…';$('eventControls').innerHTML='';$('rouletteWheel').classList.add('hidden');$('rouletteBall').classList.add('hidden');
    if(data.color===myColor){const pieces=[];for(let r=0;r<8;r++)for(let c=0;c<8;c++){const p=game.board[r][c];if(p&&p.color===data.color&&['p','n','b','r','q'].includes(p.type))pieces.push({r,c,type:p.type});}emitEvent('tsunamiCandidates',{id:data.id,pieces});}
    updateUI();
  }
  function playTsunamiStrike(data){
    activeRandomEvent.phase='impact';$('eventMessage').textContent='THE WAVE HAS REACHED THE BOARD!';$('eventOutcome').textContent='A piece is being swept away…';
    const card=document.querySelector('.event-card');card.classList.remove('tsunami-impact');void card.offsetWidth;card.classList.add('tsunami-impact');
    setTimeout(()=>{if(!activeRandomEvent||activeRandomEvent.id!==data.id)return;animateEventSquares([data.square],'event-vanish',1150).then(()=>{const piece=game.board[data.square.r][data.square.c];if(piece){tsunamiExiles.set(data.id,{piece:JSON.parse(JSON.stringify(piece)),square:data.square,color:data.color});game.board[data.square.r][data.square.c]=null;renderBoard();updateUI();}if(data.color===myColor)emitEvent('tsunamiRemoved',{id:data.id});});},1900);
  }
  function finishTsunamiExile(data){
    if(!activeRandomEvent||activeRandomEvent.id!==data.id)return;
    activeRandomEvent.phase='exile';$('eventOutcome').textContent='PIECE SWEPT AWAY · RETURNS AFTER 3 OF THEIR MOVES';
    $('eventMessage').textContent=`${names[data.color]}'s ${PIECE_NAME[data.pieceType]} is temporarily removed. It returns after ${data.returnAfterOwnMoves} moves by ${names[data.color]}.`;
    setTimeout(()=>{if(!activeRandomEvent||activeRandomEvent.id!==data.id)return;$('eventCinema').classList.add('hidden');$('eventCinema').classList.remove('tsunami-mode');$('rouletteWheel').classList.remove('hidden');$('rouletteBall').classList.remove('hidden');eventPaused=false;activeRandomEvent=null;if(mode==='local')myColor=localEventSavedColor;clock.last=Date.now();updateUI();revealQueuedBoardEffects();},2300);
  }
  // Restore to the original square. If occupied, nudge that piece into a free
  // square inside the surrounding 2x2 block; only expand to the nearest free
  // board square when the entire local block is full.
  async function restoreTsunamiPiece(saved, square, id){
    const r=square.r,c=square.c,occupant=game.board[r][c];let displacedTo=null;
    if(occupant){
      const top=Math.max(0,Math.min(6,r-1)),left=Math.max(0,Math.min(6,c-1));
      const nearby=[];
      for(let y=top;y<top+2;y++)for(let x=left;x<left+2;x++)if(!(y===r&&x===c)&&!game.board[y][x])nearby.push({r:y,c:x});
      nearby.sort((a,b)=>(Math.abs(a.r-r)+Math.abs(a.c-c))-(Math.abs(b.r-r)+Math.abs(b.c-c)));
      displacedTo=nearby[0]||null;
      if(!displacedTo){let best=null,dist=Infinity;for(let y=0;y<8;y++)for(let x=0;x<8;x++)if(!game.board[y][x]){const d=Math.abs(y-r)+Math.abs(x-c);if(d<dist){dist=d;best={r:y,c:x};}}displacedTo=best;}
      if(!displacedTo){showToast('The board is full. The returning piece remains in reserve.');return false;}
      await animateEventSquares([{r,c}],'event-pulse',650);
      game.board[displacedTo.r][displacedTo.c]=occupant;
      game.board[r][c]=null;
      renderBoard();showEventArrival(displacedTo);
    }
    game.board[r][c]=saved.piece;renderBoard();updateUI();showEventArrival({r,c});
    if(occupant&&displacedTo&&(Math.abs(displacedTo.r-r)>1||Math.abs(displacedTo.c-c)>1))showToast('The nearby 2×2 area was full, so the occupying piece moved to the nearest available square.');
    return true;
  }
  async function returnTsunamiPiece(data){
    const saved=tsunamiExiles.get(data.id);if(!saved)return;
    const restored=await restoreTsunamiPiece(saved,data.square,data.id);if(!restored)return;
    tsunamiExiles.delete(data.id);showToast(`${names[data.color]}'s ${PIECE_NAME[saved.piece.type]} has returned after three moves!`);
  }
  function beginRouletteEvent(data){
    eventPaused=true;activeRandomEvent={id:data.id,color:data.color,phase:'stake',wager:0};
    const root=$('eventCinema');root.classList.remove('hidden','tsunami-mode');$('rouletteWheel').classList.remove('hidden');$('rouletteBall').classList.remove('hidden');$('eventTitle').textContent='ROULETTE · RED OR BLACK';
    const ownPawns=game.board.flat().filter(p=>p&&p.color===data.color&&p.type==='p').length;
    $('eventMessage').textContent=data.color===myColor?`Choose how many of your ${ownPawns} pawns to gamble. You choose only the number, not the pawns.`:`${names[data.color]} is choosing how many pawns to gamble. You will choose the pawns if they lose.`;
    $('eventOutcome').textContent='Choose your stake';$('eventControls').innerHTML='';$('rouletteWheel').classList.remove('spinning');$('rouletteBall').classList.remove('spinning');
    if(data.color===myColor){
      const label=document.createElement('label');label.textContent='Pawns to gamble: ';label.style.color='#f4d17b';
      const select=document.createElement('select');select.id='rouletteWager';select.style.cssText='padding:12px;border-radius:9px;background:#171717;color:white;border:1px solid #b58b42;font-weight:800';
      for(let n=0;n<=ownPawns;n++){const opt=document.createElement('option');opt.value=n;opt.textContent=String(n);select.append(opt);}label.append(select);$('eventControls').append(label);
      for(const choice of ['red','black']){const b=document.createElement('button');b.textContent=choice.toUpperCase();b.className=choice==='black'?'black-choice':'';b.onclick=()=>{if(!activeRandomEvent||activeRandomEvent.phase!=='stake')return;const wager=Number(select.value);activeRandomEvent.phase='spinning';activeRandomEvent.wager=wager;$('eventControls').innerHTML='';$('eventMessage').textContent=`You gambled ${wager} pawn${wager===1?'':'s'}. Your prediction is locked…`;emitEvent('rouletteChoose',{id:data.id,choice,wager});};$('eventControls').append(b);}
    }
    updateUI();
  }
  function playRouletteSpin(data){
    activeRandomEvent.phase=data.wager===0?'waiting':(data.won?'winner-select':'loser-select');activeRandomEvent.wager=data.wager;$('eventMessage').textContent=`${names[data.color]} gambled ${data.wager} pawn${data.wager===1?'':'s'} and chose ${data.choice.toUpperCase()}. The ball is spinning…`;
    $('eventOutcome').textContent='';$('rouletteWheel').classList.remove('spinning');$('rouletteBall').classList.remove('spinning');void $('rouletteWheel').offsetWidth;$('rouletteWheel').classList.add('spinning');$('rouletteBall').classList.add('spinning');
    setTimeout(()=>{if(!activeRandomEvent||activeRandomEvent.id!==data.id)return;$('eventOutcome').textContent=`BALL LANDED ON ${data.result.toUpperCase()} · ${data.won?'CORRECT!':'WRONG!'}`;
      if(data.wager===0){$('eventMessage').textContent='Zero pawns were gambled. No pawns will be eliminated.';return;}
      const chooserColor=data.won?data.color:(data.color==='w'?'b':'w');const targetColor=data.won?(data.color==='w'?'b':'w'):data.color;
      const chooserIsMe=mode==='local'||myColor===chooserColor;
      $('eventMessage').textContent=data.won?`${names[data.color]} won! Choose ${data.wager} opponent pawn${data.wager===1?'':'s'} to eliminate.`:`${names[data.color]} lost! ${names[chooserColor]} chooses ${data.wager} pawn${data.wager===1?'':'s'} to eliminate.`;
      if(chooserIsMe){showRoulettePawnChoices(data,targetColor,'Choose exactly '+data.wager+' pawn'+(data.wager===1?'':'s')+' to eliminate.');}
      else {$('eventControls').innerHTML='';activeRandomEvent.phase='waiting';$('eventMessage').textContent=`Waiting for ${names[chooserColor]} to choose ${data.wager} pawns…`;}
    },3300);
  }
  function showRoulettePawnChoices(data,pawnColor,prompt){
    const pawns=[];for(let r=0;r<8;r++)for(let c=0;c<8;c++){const p=game.board[r][c];if(p&&p.color===pawnColor&&p.type==='p')pawns.push({r,c});}
    $('eventControls').innerHTML='';if(pawns.length<data.wager){activeRandomEvent.phase='waiting';$('eventMessage').textContent=`Only ${pawns.length} eligible pawns remain; event stake was ${data.wager}.`;emitEvent('rouletteResolvePawns',{id:data.id,squares:[]});return;}
    activeRandomEvent.phase='select-pawns';const selected=new Map();$('eventMessage').textContent=prompt;
    const count=document.createElement('div');count.style.cssText='width:100%;color:#f4d17b;font-weight:800';count.textContent=`Selected 0 / ${data.wager}`;$('eventControls').append(count);
    const grid=document.createElement('div');grid.style.cssText='display:flex;gap:8px;justify-content:center;flex-wrap:wrap;width:100%';$('eventControls').append(grid);
    pawns.forEach(sq=>{const b=document.createElement('button');b.className='black-choice';b.textContent=`${String.fromCharCode(97+sq.c)}${8-sq.r}`;b.onclick=()=>{if(!activeRandomEvent||activeRandomEvent.phase!=='select-pawns')return;const k=sq.r+','+sq.c;if(selected.has(k)){selected.delete(k);b.classList.remove('selected-pawn');}else if(selected.size<data.wager){selected.set(k,sq);b.classList.add('selected-pawn');}count.textContent=`Selected ${selected.size} / ${data.wager}`;confirm.disabled=selected.size!==data.wager;};grid.append(b);});
    const confirm=document.createElement('button');confirm.textContent='CONFIRM PAWNS';confirm.disabled=true;confirm.className='primary';confirm.onclick=()=>{if(!activeRandomEvent||selected.size!==data.wager)return;activeRandomEvent.phase='waiting';$('eventControls').innerHTML='';$('eventMessage').textContent='Pawn selection locked. Updating both boards…';emitEvent('rouletteResolvePawns',{id:data.id,squares:[...selected.values()]});};$('eventControls').append(confirm);
  }
  function finishRandomEvent(data){
    if(data.reason==='reward')$('eventOutcome').textContent='OPPONENT PAWNS ELIMINATED';else if(data.reason==='penalty')$('eventOutcome').textContent='PAWNS ELIMINATED';else if(data.reason==='zero-wager')$('eventOutcome').textContent='NO PAWNS WAGERED';else $('eventOutcome').textContent='No eligible pawns remained.';
    $('eventMessage').textContent='Event complete. Both boards are synchronized.';
    setTimeout(()=>{$('eventCinema').classList.add('hidden');eventPaused=false;activeRandomEvent=null;if(mode==='local')myColor=localEventSavedColor;clock.last=Date.now();updateUI();revealQueuedBoardEffects();},1700);
  }
  function formatClock(seconds) {
    if(!settings.minutes)return '∞';
    seconds=Math.max(0,seconds);const m=Math.floor(seconds/60),s=Math.floor(seconds%60);
    return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
  }
  function startClock() {
    stopClock();clock.last=Date.now();
    clockTimer=setInterval(()=>{
      if(!game||gameOver||busy||eventPaused)return;
      const now=Date.now(),elapsed=Math.min(1,(now-clock.last)/1000);clock.last=now;
      // Random events are based on each player's own elapsed turn time, even
      // when the match uses an unlimited chess clock. Only decrement the
      // visible chess clock when a finite time control is selected.
      if(mode==='online'&&socket&&game.turn===myColor)socket.emit('clockLoss',{seconds:elapsed});
      if(mode==='local'&&unoReverseMovesLeft===0){const side=game.turn;localEventProgress[side]+=elapsed;if(localEventProgress[side]>=30){localEventProgress[side]-=30;beginLocalRandomEvent();return;}}
      if(settings.minutes>0){
        clock[game.turn]=Math.max(0,clock[game.turn]-elapsed);
        if(clock[game.turn]<=0){clock[game.turn]=0;gameOver=true;stopClock();const winner=game.turn==='w'?'Black':'White';const msg=`Time out — ${winner} wins.`;updateUI();if(mode==='online'&&socket)socket.emit('gameEnd',{title:msg});showEndModal(msg);return;}
      }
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
  function playResignTumble(message){
    if(gameOver)return;
    gameOver=true;busy=true;selected=null;stopClock();updateUI();
    const wrap=ui.boardWrap;
    wrap.classList.remove('resign-tumble');
    const squares=[...ui.board.querySelectorAll('.square')];
    squares.forEach((sq,i)=>{const piece=sq.querySelector('.piece');if(piece){piece.style.setProperty('--fall-delay',`${0.55+(i%8)*0.055+Math.floor(i/8)*0.035}s`);piece.style.setProperty('--scatter-x',`${((i*37)%91)-45}px`);piece.classList.add('resign-falling-piece');}});
    void wrap.offsetWidth;
    wrap.classList.add('resign-tumble');
    // Let the board tip over first, then let the pieces scatter off it.
    setTimeout(()=>showEndModal(message),4300);
  }

  $('playLocalBtn').addEventListener('click',openLocalSetup);
  $('createRoomBtn').addEventListener('click',openCreateSetup);
  $('joinRoomBtn').addEventListener('click',()=>openJoinSetup());
  $('backToMenuBtn').addEventListener('click',()=>{if(mode==='online'&&socket)socket.emit('gameEnd',{title:'A player left the match.'});goMenu();});
  $('rulesBtn').addEventListener('click',showRules);
  $('gameRulesBtn').addEventListener('click',showRules);
  $('flipBoardBtn').addEventListener('click',()=>{manualBoardFlip=!manualBoardFlip;ui.boardWrap.classList.toggle('rotated',boardIsRotated());$('flipBoardBtn').setAttribute('aria-pressed',String(manualBoardFlip));showToast(boardIsRotated()?'Board rotated.':'Board returned to your side.');});
  $('appearanceBtn').addEventListener('click',openAppearance);
  function showRules(){showModal(`<div class="modal-kicker">HOW TO PLAY</div><h2 class="modal-title">Classic chess. Evolving pieces.</h2><p class="modal-copy">All standard chess movement and win conditions apply, with one new rule: a capturing piece inherits every movement ability its captured target has accumulated.</p><ul class="modal-list"><li>Abilities stack permanently for the rest of the game.</li><li>A pawn that reaches the last rank can promote and keeps all inherited abilities.</li><li>Inherited Pawn ability lets any piece use pawn-style forward movement and diagonal captures.</li><li>Inherited King ability grants one-square movement; only the actual King is the royal piece.</li><li>Check, checkmate, stalemate, castling and en passant remain active.</li></ul><button id="rulesClose" class="btn btn-primary modal-primary">Got it</button>`);$('rulesClose').onclick=closeModal;}
  ui.resign.addEventListener('click',()=>{
    if(gameOver)return;
    showModal(`<div class="modal-kicker">RESIGN MATCH</div><h2 class="modal-title">Are you sure?</h2><p class="modal-copy">Resigning immediately ends the game and awards the win to your opponent.</p><div class="hero-actions"><button id="resignYes" class="btn btn-danger">Resign</button><button id="resignNo" class="btn btn-outline">Keep playing</button></div>`);
    $('resignNo').onclick=closeModal;$('resignYes').onclick=()=>{const winner=mode==='online'?(myColor==='w'?'Black':'White'):(game.turn==='w'?'Black':'White');closeModal();const result=`You resigned — ${winner} wins.`;if(mode==='online'&&socket)socket.emit('gameEnd',{title:`${names[myColor]} resigned — ${winner} wins.`,effect:'resign-tumble'});playResignTumble(result);};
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
