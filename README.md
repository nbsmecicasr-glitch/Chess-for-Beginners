# Chess for Beginners

An original chess game: online with a friend through an invite link, two players on one screen, or against the computer. Each player gets 5 hints per game, and every hint explains why the move is good.

- `gh-pages` branch: the published GitHub Pages site. It has no server; players' browsers connect directly through [PeerJS](https://github.com/peers/peerjs) (MIT).
- `main` branch: a version with its own room server for Cloudflare Workers (`src/worker.js`). Run `npm install`, then `npm run dev`.

The engine is [stockfish.js 10](https://github.com/niklasf/stockfish.js), GPLv3 (`public/LICENTA-stockfish.txt`). Rules come from [chess.js](https://github.com/jhlywa/chess.js), BSD-2-Clause.
