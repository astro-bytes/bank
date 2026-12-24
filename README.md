# Bank Dice Game

A web app for the push-your-luck dice game Bank. Roll real dice; the host enters each total and everyone banks from their own phone. The host can add people without a phone and bank for them.

The host's phone runs the game and saves it. Other phones connect straight to it using WebRTC. PeerJS's free public server is used only to introduce them, so everyone needs internet to load the page and join. The host needs to keep the page open.

- `index.html`: the screens and the connections between phones
- `game.js`: the rules
- `peerjs.min.js` (PeerJS 1.5.4) and `qrcode.js` (qrcode-generator 1.4.4): MIT-licensed libraries

There is no build step. Host these files on any static HTTPS site, such as GitHub Pages.

© 2026 Astrobytes. All rights reserved. Included open-source libraries are listed in `THIRD-PARTY.txt`.
