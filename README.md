# Ability Chess — Random Events update

## Deploy on Render
- Create a **Web Service** from this repository.
- Build command: `npm install`
- Start command: `npm start`
- Root directory: blank (the `package.json` and `server.js` are at the repository root).

The server serves the game from `public/` and uses Socket.IO for private rooms and synchronized gameplay.

## Random event scheduler (V2.1)
- Online rooms: the server accumulates active turn time separately for each player. Every 30 seconds of that player's own active time, it starts a random event for both players.
- Local matches: the browser independently tracks each side's own active turn time and starts a random event after every 30 seconds, including when the chess clock is set to Unlimited.
- Both players see the event cinematic/interface. The affected player makes any required choice.
- Both players see the same roulette animation and result. Only the affected player can choose red/black.
- A correct prediction lets that player choose an opposing pawn to remove. An incorrect prediction causes a random own pawn to be removed.
- Both clients receive the same server-authorized board-square update. The event pauses both local clocks while it is active.

## Local development
`npm install && npm start`, then open `http://localhost:3000`.


## Random event 2: Tsunami
- The random event scheduler selects equally among Roulette, Tsunami, Blood Oath (Sacrifice), and Gravity Failure (25% each).
- Both players see the tsunami cinematic. The affected player loses one eligible piece temporarily.
- Piece selection is weighted: Pawn 50%, Knight 15%, Bishop 15%, Rook 15%, Queen 5%. Kings are never selected.
- The affected piece returns after that same player's next three completed moves; opponent moves do not count.
- The event pauses both clocks and blocks moves until the tsunami animation finishes.


## Tsunami event odds (V1.5.1)

When a tsunami targets a player's army, the server selects an eligible piece type using these weights: Pawn 50%, Knight 15%, Bishop 15%, Rook 15%, Queen 5%. The selected piece is temporarily removed and returns after three moves by its owner (the opponent's moves do not count). If a type is absent from that player's board, the remaining available type weights are normalized so an existing eligible piece is still selected without falling back to an unrelated random type.

## V3.1 — Time Reversal random event
- Adds a fifth random event (20% chance each across five events).
- Rock Paper Scissors is played best-of-three; online choices remain hidden until both players lock in each round.
- If the affected player wins, they can step backward through recorded positions and confirm a past board state. The opponent observes the shared result.
- Local matches use private pass-the-device RPS selection and the same rewind picker.
- Rewind restores board state, turn, captured pieces, ability inheritance, and truncates the future move history.
