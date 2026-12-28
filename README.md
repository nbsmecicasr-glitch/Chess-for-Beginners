# Licurici

Joc de șah original, în limba română: online cu un cod sau link de invitație, doi pe același ecran sau contra computerului. Fiecare jucător are 5 hinturi pe meci.

- `public/`: pagina jocului, regulile (chess.js), motorul (Stockfish) și legătura online (`net.js`)
- `src/worker.js`: serverul de camere, pe Cloudflare Workers cu Durable Objects

Varianta pentru GitHub Pages este pe ramura `gh-pages`: fără server, browserele jucătorilor se leagă direct prin [PeerJS](https://github.com/peers/peerjs) (MIT).

Local: `npm install`, apoi `npm run dev`. Publicare: `npm run deploy` sau automat, din depozitul conectat la Cloudflare.

Motorul este [stockfish.js 10](https://github.com/niklasf/stockfish.js), sub licența GPLv3 (`public/LICENTA-stockfish.txt`). Regulile folosesc [chess.js](https://github.com/jhlywa/chess.js), sub licența BSD-2-Clause.
