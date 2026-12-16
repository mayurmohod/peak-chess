# Ability Chess

A browser chess game in which a capturing piece inherits **all** movement abilities of the captured piece. Abilities stack permanently, so a pawn can become a pawn+knight+rook, for example.

## Play locally

Open `index.html` in a modern browser and choose **Play local game**. Local two-player play needs no server.

## Run online rooms

1. Install Node.js 18 or newer.
2. Open a terminal in this folder.
3. Run `npm install`.
4. Run `npm start`.
5. Open `http://localhost:3000` and choose **Create room**.
6. Share the invitation URL or room code with your friend.

For friends outside your local network, deploy this folder to a Node hosting service or expose port 3000 through a secure public tunnel. The host must support WebSockets.

## Features

- Standard 8×8 chess board and piece setup.
- Cumulative ability inheritance on captures.
- Multiple movement patterns are available to each piece.
- Legal-move filtering keeps your own king out of check.
- Castling, en passant, pawn promotion, check, checkmate and stalemate.
- Selectable clocks and increments.
- Full-screen 3D capture cinematics: animated chess-warrior characters clash in a miniature arena, the defeated piece falls, impact effects play, and the winner reveals all inherited abilities. The 3D characters and arena are generated procedurally with Three.js geometry.
- Local two-player mode, online invite rooms, move history, undo (local), draw offer and resignation.

## Notes

Online room state is relayed by the included Socket.IO server. This starter implementation is intended for friendly play and prototyping; the server relays client positions and is not an authoritative anti-cheat chess server.


## Capture cinematics

Captures play a full-screen, approximately five-second 3D battle sequence before the chess move resolves. The attacker and captured piece are represented as stylized 3D warrior figures with distinct silhouettes for Pawn, Knight, Bishop, Rook, Queen and King. The scene includes a miniature arena, cinematic lighting, character wind-up/charge/impact/recoil/fall animations, particles, camera shake, and an inherited-abilities reveal. Use **Skip Cutscene** to return to the board immediately. Three.js is loaded from jsDelivr; if the browser cannot load Three.js or create a WebGL renderer, the game uses its lightweight CSS capture fallback.


## Cinematic capture battles (Build 1.2)

Captures now trigger a full-screen 3D battle scene rather than a piece wobble. Each side is represented by a stylized, piece-specific armored character built from procedural Three.js geometry. The attacker charges, weapons clash with a bright impact burst and camera shake, the captured fighter recoils and falls, and the winner reveals its combined movement powers. The arena includes a raised chess battlefield, pillars, torches, dust, lighting and particles. The sequence runs for about five seconds and can be skipped.

The cinematic implementation is in `public/cinematic.js`. It uses Three.js from jsDelivr; when Three.js or WebGL is unavailable, a CSS duel fallback is shown instead.
