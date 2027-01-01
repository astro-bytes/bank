const VERSION = '24, Dec 31, 2026';   // set when publishing
// The rules of Bank. This runs on the host's phone, which is the only copy of the game that counts.
const Game = (() => {
const SAFE_ROLLS = 3;        // first three rolls of a round can't bust
const BANK_WINDOW = 1500;    // ms after each roll before the next can be entered, so people can bank
const MAX_PLAYERS = 30;
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';

class GameError extends Error {}
const need = (ok, msg) => { if (!ok) throw new GameError(msg); };
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');

function cleanName(value) {
  const name = String(value || '').replace(/\s+/g, ' ').trim().slice(0, 16);
  need(name, 'Enter your name first.');
  return name;
}

function join(room, rawName, noPhone = false) {
  const name = cleanName(rawName);
  const same = room.players.find(p => p.name.toLowerCase() === name.toLowerCase());
  // Someone whose phone lost its place, or who was playing without one, can get in by typing the same name.
  if (same && !noPhone && (same.noPhone || !same.online) && same.id !== room.host) { same.noPhone = false; same.token = newId(); return same; }
  need(!same || !noPhone, `${same?.name} is already in the game. They can get back in on their own phone.`);
  need(!same, `${same?.name} is already playing. If that's you, close your other tab and try again. If not, pick another name.`);
  need(room.players.length < MAX_PLAYERS, 'This game is full.');
  // Someone who joins mid-round sits out until the next one.
  const player = { id: newId(), token: newId(), name, score: 0, out: room.phase === 'playing', gained: null, online: true, noPhone };
  room.players.push(player);
  return player;
}

function create(name, rounds = 20) {
  const code = Array.from(crypto.getRandomValues(new Uint32Array(4)), n => LETTERS[n % LETTERS.length]).join('');
  const room = {
    code, phase: 'lobby', rounds, round: 0, pot: 0, rolls: 0, last: null,
    turn: 0, rollAt: 0, players: [], host: null, undo: null, peerToken: newId(), gameId: newId(),
  };
  room.host = join(room, name).id;
  return room;
}

function startRound(room) {
  room.phase = 'playing';
  room.round++;
  room.pot = 0; room.rolls = 0; room.last = null; room.undo = null; room.rollAt = 0;
  for (const p of room.players) { p.out = false; p.gained = null; }
  room.turn %= room.players.length;
}

function nextTurn(room) {
  for (let i = 1; i <= room.players.length; i++) {
    const t = (room.turn + i) % room.players.length;
    if (!room.players[t].out) { room.turn = t; return; }
  }
}

function endRound(room) {
  // Keep what everyone banked, for the score sheet. Someone who sat the round out has no entry.
  (room.log ||= []).push({ round: room.round, lost: room.last?.effect === 'bust' ? room.last.lost : 0, gained: Object.fromEntries(room.players.filter(p => p.gained !== null).map(p => [p.id, p.gained])) });
  room.phase = room.round >= room.rounds ? 'over' : 'roundEnd';
  room.turn = (room.turn + 1) % room.players.length;
}

const saved = room => JSON.stringify({
  phase: room.phase, pot: room.pot, rolls: room.rolls, last: room.last,
  logged: (room.log || []).length,
  turn: room.players[room.turn].id, // by id, since the host can reorder players before undoing
  players: room.players.map(p => [p.id, p.score, p.out, p.gained]),
});

function applyRoll(room, roll) {
  room.undo = saved(room);
  room.rolls++;
  const safe = room.rolls <= SAFE_ROLLS;
  let effect;
  if (roll.sum === 7) {
    if (!safe) {
      room.last = { ...roll, effect: 'bust', lost: room.pot, n: room.rolls };
      room.pot = 0;
      for (const p of room.players) if (!p.out) { p.out = true; p.gained = 0; }
      return endRound(room);
    }
    room.pot += 70; effect = '+70';
  } else if (roll.double && !safe) {
    room.pot *= 2; effect = 'doubled';
  } else {
    room.pot += roll.sum; effect = '+' + roll.sum;
  }
  room.last = { ...roll, effect, n: room.rolls };
  room.rollAt = room.rolls >= SAFE_ROLLS ? Date.now() + BANK_WINDOW : 0;
  nextTurn(room);
}

const actions = {
  start(room, me) {
    need(room.host === me.id, 'Only the host can start.');
    need(room.phase === 'lobby', 'The game has already started.');
    need(room.players.length >= 2, 'You need at least two players.');
    startRound(room);
  },
  roll(room, me, body) {
    need(room.phase === 'playing', 'The round is over.');
    need(body.n === room.rolls, 'That roll was already taken.');
    need(room.host === me.id, 'Only the host enters the dice.');
    need(Date.now() >= room.rollAt, 'Give people a second to bank.');
    if (body.double === true) {
      need(room.rolls >= SAFE_ROLLS, 'Enter the total for the first three rolls.');
      return applyRoll(room, { sum: null, double: true });
    }
    need(Number.isInteger(body.sum) && body.sum >= 2 && body.sum <= 12, 'Enter a total from 2 to 12.');
    applyRoll(room, { sum: body.sum, double: body.sum === 2 || body.sum === 12 });
  },
  setup(room, me, body) {
    need(room.host === me.id, 'Only the host can change the setup.');
    need(room.phase === 'lobby', "The setup can't change once the game starts.");
    need(Number.isInteger(body.rounds) && body.rounds >= 1 && body.rounds <= 99, 'Type 1 to 99 rounds.');
    room.rounds = body.rounds;
  },
  add(room, me, body) {
    need(room.host === me.id, 'Only the host can add players.');
    need(room.phase !== 'over', 'Start a new game first.');
    join(room, body.name, true);
  },
  bank(room, me, body) {
    if (body.id && body.id !== me.id) {
      // The host banks for people without a phone, or whose phone has dropped off.
      need(room.host === me.id, 'Only the host can bank for someone else.');
      me = room.players.find(p => p.id === body.id && (p.noPhone || !p.online));
      need(me, 'They can bank from their own phone.');
    }
    need(room.phase === 'playing' && !me.out, 'Already out of this round.');
    need(room.rolls >= SAFE_ROLLS, 'You can bank after the third roll.');
    need(body.n === room.rolls && body.round === room.round, 'Too late, the dice were already rolled.');
    me.score += room.pot; me.gained = room.pot; me.out = true;
    if (room.players.every(p => p.out)) endRound(room);
    else if (room.players[room.turn].id === me.id) nextTurn(room);
  },
  // The host puts a score right, or takes back a bank that came after the dice. Undo keeps the fix.
  fix(room, me, body) {
    need(room.host === me.id, 'Only the host can change scores.');
    need(room.phase !== 'lobby', "The game hasn't started.");
    const p = room.players.find(x => x.id === body.id), before = room.undo && JSON.parse(room.undo), old = before?.players.find(x => x[0] === body.id);
    need(p, 'They left the game.');
    if (body.take) {
      need(body.round === room.round && p.gained > 0, 'There is no bank to take back.');
      p.score -= p.gained; p.gained = 0;
      if (old?.[3] > 0) { old[1] -= old[3]; old[3] = 0; }
      const logged = room.phase !== 'playing' && room.log?.find(h => h.round === room.round);
      if (logged) logged.gained[p.id] = 0;
    } else {
      need(Number.isInteger(body.score) && body.score >= 0 && body.score <= 9999999, 'Type a score from 0 to 9,999,999.');
      if (old) old[1] = Math.max(0, old[1] + body.score - p.score);
      p.score = body.score;
    }
    if (before) room.undo = JSON.stringify(before);
  },
  next(room, me) {
    need(room.host === me.id, 'Only the host can start the next round.');
    need(room.phase === 'roundEnd', 'The round is still going.');
    startRound(room);
  },
  undo(room, me) {
    need(room.host === me.id, 'Only the host can undo.');
    need(room.undo, 'There is nothing to undo.');
    const { players, logged, ...rest } = JSON.parse(room.undo);
    room.log = (room.log || []).slice(0, logged);
    rest.turn = Math.max(0, room.players.findIndex(p => p.id === rest.turn));
    Object.assign(room, rest, { undo: null, rollAt: 0 });
    for (const [id, score, out, gained] of players) {
      const p = room.players.find(x => x.id === id);
      if (p) Object.assign(p, { score, out, gained });
    }
  },
  move(room, me, body) {
    need(room.host === me.id, 'Only the host can change the order.');
    const from = room.players.findIndex(p => p.id === body.id), to = from + (body.up ? -1 : 1);
    need(from >= 0 && to >= 0 && to < room.players.length, "They can't move any further.");
    const roller = room.players[room.turn];
    [room.players[from], room.players[to]] = [room.players[to], room.players[from]];
    // Mid-game it stays the same person's turn. In the lobby, whoever is first starts.
    if (room.phase !== 'lobby') room.turn = room.players.indexOf(roller);
  },
  remove(room, me, body) {
    need(room.host === me.id, 'Only the host can remove players.');
    const i = room.players.findIndex(p => p.id === body.id);
    need(i >= 0 && body.id !== me.id, "You can't remove that player.");
    room.players.splice(i, 1);
    room.undo = null;
    if (i < room.turn) room.turn--;
    room.turn %= room.players.length;
    if (room.phase === 'playing') {
      if (room.players.every(p => p.out)) endRound(room);
      else if (room.players[room.turn].out) nextTurn(room);
    }
  },
  again(room, me) {
    need(room.host === me.id, 'Only the host can restart.');
    need(room.phase === 'over', 'The game is still going.');
    for (const p of room.players) { p.score = 0; p.out = false; p.gained = null; }
    Object.assign(room, { gameId: newId(), phase: 'lobby', round: 0, pot: 0, rolls: 0, last: null, turn: 0, undo: null, log: [] });
  },
};

function view(room, me) {
  return {
    gameId: room.gameId, code: room.code, phase: room.phase, round: room.round, rounds: room.rounds, progress: `round ${room.round} of ${room.rounds}`,
    pot: room.pot, rolls: room.rolls, last: room.last, wait: Math.max(0, room.rollAt - Date.now()),
    log: room.log || [], canUndo: !!room.undo, me: me.id, host: room.host,
    turn: room.phase === 'playing' ? room.players[room.turn].id : null,
    players: room.players.map(p => ({ id: p.id, name: p.name, score: p.score, out: p.out, gained: p.gained, online: p.online, noPhone: !!p.noPhone })),
  };
}

function act(room, me, name, body) {
  need(Object.hasOwn(actions, name), 'Unknown action.');
  actions[name](room, me, body || {});
}

return { create, join, act, view, GameError };
})();
