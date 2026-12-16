(function (root) {
  'use strict';
  const TYPES = ['p', 'n', 'b', 'r', 'q', 'k'];
  const LABELS = { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King' };
  const ICONS = { p: 'P', n: 'N', b: 'B', r: 'R', q: 'Q', k: 'K' };
  // Use the solid chess glyphs for White and outline glyphs for Black.
  // This compensates for the symbol-font rendering used by the match board,
  // so the bottom White army is visibly light and the top Black army dark.
  const GLYPHS = {
    w: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' },
    b: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' }
  };
  const knightSteps = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
  const kingSteps = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
  const bishopDirs = [[-1,-1],[-1,1],[1,-1],[1,1]];
  const rookDirs = [[-1,0],[1,0],[0,-1],[0,1]];
  const inside = (r,c) => r >= 0 && r < 8 && c >= 0 && c < 8;
  const indexName = (r,c) => 'abcdefgh'[c] + (8-r);
  const parseSquare = (s) => ({ r: 8 - Number(s[1]), c: 'abcdefgh'.indexOf(s[0]) });
  const clonePiece = p => p ? { color:p.color, type:p.type, abilities:[...p.abilities], moved:!!p.moved } : null;
  const cloneState = s => ({
    board:s.board.map(row => row.map(clonePiece)), turn:s.turn,
    enPassant:s.enPassant ? { ...s.enPassant } : null,
    halfmove:s.halfmove, fullmove:s.fullmove,
    lastMove:s.lastMove ? { ...s.lastMove } : null
  });
  const makePiece = (color,type) => ({ color, type, abilities:[type], moved:false });

  function initialState() {
    const board = Array.from({length:8}, () => Array(8).fill(null));
    const back = ['r','n','b','q','k','b','n','r'];
    for (let c=0;c<8;c++) {
      board[0][c] = makePiece('b', back[c]);
      board[1][c] = makePiece('b', 'p');
      board[6][c] = makePiece('w', 'p');
      board[7][c] = makePiece('w', back[c]);
    }
    return { board, turn:'w', enPassant:null, halfmove:0, fullmove:1, lastMove:null };
  }

  function addMove(out, from, to, extra={}) {
    const key = `${from.r},${from.c}-${to.r},${to.c}-${extra.special || ''}`;
    if (!out.some(m => m._key === key)) out.push({ from:{...from}, to:{...to}, ...extra, _key:key });
  }

  function pseudoMoves(state, color=state.turn) {
    const out = [], board = state.board;
    for (let r=0;r<8;r++) for (let c=0;c<8;c++) {
      const piece = board[r][c];
      if (!piece || piece.color !== color) continue;
      const from = {r,c};
      for (const ability of piece.abilities) {
        if (ability === 'p') {
          const dir = color === 'w' ? -1 : 1;
          const home = color === 'w' ? 6 : 1;
          const one = r + dir;
          if (inside(one,c) && !board[one][c]) {
            addMove(out,from,{r:one,c});
            const two = r + 2*dir;
            if (!piece.moved && r === home && inside(two,c) && !board[two][c]) addMove(out,from,{r:two,c},{special:'double'});
          }
          for (const dc of [-1,1]) {
            const tr=r+dir, tc=c+dc;
            if (!inside(tr,tc)) continue;
            const target=board[tr][tc];
            if (target && target.color !== color && target.type !== 'k') addMove(out,from,{r:tr,c:tc});
            else if (state.enPassant && state.enPassant.r===tr && state.enPassant.c===tc) addMove(out,from,{r:tr,c:tc},{special:'en-passant'});
          }
        } else if (ability === 'n') {
          for (const [dr,dc] of knightSteps) {
            const tr=r+dr,tc=c+dc;
            if (!inside(tr,tc)) continue;
            const target=board[tr][tc];
            if (!target || (target.color!==color && target.type!=='k')) addMove(out,from,{r:tr,c:tc});
          }
        } else {
          let dirs = ability==='b' ? bishopDirs : ability==='r' ? rookDirs : ability==='q' ? [...bishopDirs,...rookDirs] : ability==='k' ? kingSteps : [];
          for (const [dr,dc] of dirs) {
            let tr=r+dr,tc=c+dc;
            while (inside(tr,tc)) {
              const target=board[tr][tc];
              if (!target) addMove(out,from,{r:tr,c:tc});
              else {
                if (target.color!==color && target.type!=='k') addMove(out,from,{r:tr,c:tc});
                break;
              }
              if (ability==='k') break;
              tr+=dr;tc+=dc;
            }
          }
          if (ability==='k' && piece.type==='k' && !piece.moved && c===4 && r===(color==='w'?7:0) && !isInCheck(state,color)) {
            const rookKing=board[r][7], rookQueen=board[r][0];
            if (rookKing && rookKing.type==='r' && rookKing.color===color && !rookKing.moved && !board[r][5] && !board[r][6] && !isSquareAttacked(state,{r,c:5},opponent(color)) && !isSquareAttacked(state,{r,c:6},opponent(color))) addMove(out,from,{r,c:6},{special:'castle-king'});
            if (rookQueen && rookQueen.type==='r' && rookQueen.color===color && !rookQueen.moved && !board[r][1] && !board[r][2] && !board[r][3] && !isSquareAttacked(state,{r,c:3},opponent(color)) && !isSquareAttacked(state,{r,c:2},opponent(color))) addMove(out,from,{r,c:2},{special:'castle-queen'});
          }
        }
      }
    }
    return out.map(({_key,...m})=>m);
  }

  function opponent(color) { return color==='w'?'b':'w'; }
  function isSquareAttacked(state, square, byColor) {
    const b=state.board, {r:tr,c:tc}=square;
    for(let r=0;r<8;r++) for(let c=0;c<8;c++) {
      const p=b[r][c]; if(!p || p.color!==byColor) continue;
      for(const ability of p.abilities) {
        if(ability==='p') {
          const dir=byColor==='w'?-1:1;
          if(r+dir===tr && (c-1===tc || c+1===tc)) return true;
        } else if(ability==='n') {
          if(knightSteps.some(([dr,dc])=>r+dr===tr&&c+dc===tc)) return true;
        } else {
          const dirs=ability==='b'?bishopDirs:ability==='r'?rookDirs:ability==='q'?[...bishopDirs,...rookDirs]:ability==='k'?kingSteps:[];
          for(const [dr,dc] of dirs) {
            let rr=r+dr,cc=c+dc;
            while(inside(rr,cc)) {
              if(rr===tr&&cc===tc) return true;
              if(b[rr][cc]) break;
              if(ability==='k') break;
              rr+=dr;cc+=dc;
            }
          }
        }
      }
    }
    return false;
  }
  function isInCheck(state,color) {
    let king=null;
    for(let r=0;r<8;r++) for(let c=0;c<8;c++) if(state.board[r][c]?.color===color && state.board[r][c]?.type==='k') king={r,c};
    return king ? isSquareAttacked(state,king,opponent(color)) : false;
  }

  function applyMove(state, move, promotion=null) {
    const next=cloneState(state);
    const {from,to,special}=move;
    const piece=next.board[from.r][from.c];
    if(!piece) return null;
    let captured = next.board[to.r][to.c];
    if(special==='en-passant') {
      const capR = to.r + (piece.color==='w'?1:-1);
      captured = next.board[capR][to.c];
      next.board[capR][to.c]=null;
    }
    const gained = captured ? captured.abilities.filter(a=>!piece.abilities.includes(a)) : [];
    if(captured) for(const ability of captured.abilities) if(!piece.abilities.includes(ability)) piece.abilities.push(ability);
    next.board[from.r][from.c]=null;
    piece.moved=true;
    if(special==='castle-king') {
      const rook=next.board[from.r][7]; next.board[from.r][5]=rook; next.board[from.r][7]=null; if(rook) rook.moved=true;
    } else if(special==='castle-queen') {
      const rook=next.board[from.r][0]; next.board[from.r][3]=rook; next.board[from.r][0]=null; if(rook) rook.moved=true;
    }
    if(piece.type==='p' && promotion) {
      piece.type=promotion;
      if(!piece.abilities.includes(promotion)) piece.abilities.push(promotion);
    }
    next.board[to.r][to.c]=piece;
    next.enPassant=null;
    if(special==='double') next.enPassant={r:(from.r+to.r)/2,c:from.c};
    next.halfmove=(piece.type==='p'||captured)?0:next.halfmove+1;
    if(piece.color==='b') next.fullmove++;
    next.turn=opponent(piece.color);
    next.lastMove={from:{...from},to:{...to},capture:!!captured,special:special||null};
    return { state:next, captured:captured?clonePiece(captured):null, gained, mover:clonePiece(piece) };
  }

  function legalMoves(state,color=state.turn) {
    return pseudoMoves(state,color).filter(move=>{
      const result=applyMove(state,move, (state.board[move.from.r][move.from.c]?.type==='p' && (move.to.r===0||move.to.r===7)) ? 'q' : null);
      return result && !isInCheck(result.state,color);
    });
  }
  function status(state) {
    const moves=legalMoves(state), check=isInCheck(state,state.turn);
    if(!moves.length) return check ? {over:true,kind:'checkmate',winner:opponent(state.turn),text:`Checkmate — ${opponent(state.turn)==='w'?'White':'Black'} wins.`} : {over:true,kind:'stalemate',text:'Draw — stalemate.'};
    if(state.halfmove>=100) return {over:true,kind:'fifty-move',text:'Draw — 50-move rule.'};
    return {over:false,kind:check?'check':'playing',text:`${state.turn==='w'?'White':'Black'} to move${check?' · Check':''}.`};
  }
  function moveText(move) { return `${indexName(move.from.r,move.from.c)} → ${indexName(move.to.r,move.to.c)}`; }
  function abilityNames(piece) { return piece.abilities.map(a=>LABELS[a]); }
  function fenLike(state) {
    return state.board.map(row=>row.map(p=>p?`${p.color}${p.type}[${p.abilities.join('')}]${p.moved?'*':''}`:'.').join(' ')).join('\n');
  }

  const api={TYPES,LABELS,ICONS,GLYPHS,inside,indexName,parseSquare,initialState,cloneState,pseudoMoves,legalMoves,isInCheck,isSquareAttacked,applyMove,status,moveText,abilityNames,fenLike};
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
  else root.AbilityChess=api;
})(typeof window!=='undefined'?window:globalThis);
