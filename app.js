// Bank's own screens. Connections, joining, saved games and seats come from game-kit.
"use strict";
const APP = {
  key: 'bank', name: 'Bank Dice Game', least: 2, ordered: true,
  invite: 'Join our Bank Dice Game!',
  lastStep: 'From the third roll on, tap Bank to take the pot before someone rolls a 7.',
  describe: () => `${plural(state.rounds, 'round')}. Most points wins.`,
  enterFor: id => act('bank', { id, n: state.rolls, round: state.round }),
  turn: s => s.turn ? { now: s.turn, next: seatAfter(s, s.turn, p => !p.out), label: 'Rolling now' } : null,
  onState: s => { waitUntil = Date.now() + s.wait; },
  onHome: () => { shownRoll = ''; },
};
let waitUntil = 0, waitTimer, shownRoll = '';

function moveOldSave() {
  const old = store.get('bank-host');
  if (!old?.room) return;
  const game = old.room;
  game.gameId = game.gameId || game.peerToken;
  remember(Game.view(game, game.players.find(p => p.id === game.host)), game);
  store.del('bank-host');
}

function drawLast(last) {
  const key = last ? state.round + '/' + last.n : 'none' + state.round;
  if (key === shownRoll) return;
  shownRoll = key;
  const box = $('last');
  box.textContent = last ? last.sum ?? 'Dbl' : '–';
  box.classList.remove('pop');
  if (last) { void box.offsetWidth; box.classList.add('pop'); }
}

// Kept to one line so the buttons below never shift under someone's thumb.
function news(s, me, roller) {
  if (s.phase === 'over') {
    const top = Math.max(...s.players.map(p => p.score));
    const names = s.players.filter(p => p.score === top).map(p => p.name);
    return `${names.join(' and ')} ${names.length > 1 ? 'tie' : 'wins'} with ${top.toLocaleString()}!`;
  }
  const banked = me.gained ? ` You banked ${me.gained.toLocaleString()}.` : '';
  if (s.phase === 'roundEnd')
    return (s.last?.effect === 'bust' ? `Seven! ${s.last.lost.toLocaleString()} gone.` : 'Everyone banked.') + (banked || ' You got nothing.');
  const roll = !s.last ? '' : s.last.effect === 'doubled' ? 'Doubles! ' : s.last.effect + '. ';
  return roll + (roller.id === me.id ? 'Your turn to roll.' : `${roller.name} rolls next.`);
}

function drawControls(s, me, roller) {
  const playing = s.phase === 'playing', host = s.host === s.me;
  const canRoll = playing && host;
  const waiting = Date.now() < waitUntil;
  $('bank').hidden = !playing;
  $('bank').disabled = me.out || s.rolls < 3 || (!room && !link);
  $('bank').textContent = me.out ? (me.gained === 0 ? 'Got nothing' : me.gained != null ? `Banked ${me.gained.toLocaleString()}` : 'Sitting out')
    : s.rolls < 3 ? `Bank opens in ${3 - s.rolls}` : `Bank ${s.pot.toLocaleString()}`;
  $('pad').hidden = $('padTitle').hidden = !canRoll;
  $('padTitle').textContent = waiting ? 'Last chance to bank…' : 'Tap the roll';
  if (!$('pad').hidden) {
    const late = s.rolls >= 3;
    if ($('pad').dataset.late !== String(late)) {
      $('pad').dataset.late = late;
      $('pad').replaceChildren();
      for (let n = late ? 3 : 2; n <= (late ? 11 : 12); n++) {
        const b = el('button', n, n === 7 ? 'seven' : ''); b.dataset.sum = n; $('pad').append(b);
      }
      if (late) { const b = el('button', 'Doubles', 'wide'); b.dataset.double = 1; $('pad').append(b); }
    }
    for (const b of $('pad').children) b.disabled = waiting;
  }
  clearTimeout(waitTimer);
  if (waiting) waitTimer = setTimeout(render, waitUntil - Date.now() + 20);
  $('next').hidden = !(host && s.phase === 'roundEnd');
}

function playerStatus(s, p) {
  const notes = [];
  if (s.phase === 'playing') {
    if (p.gained != null) notes.push(p.gained ? `Banked ${p.gained.toLocaleString()}` : 'Got nothing');
    else if (p.out) notes.push('In next round');
    else if (p.id === s.turn) notes.push('Rolls next');
    else if (p.online) notes.push('Still in');
  } else if (s.phase === 'roundEnd') {
    if (p.gained != null) notes.push(p.gained ? `Banked ${p.gained.toLocaleString()}` : 'Got nothing');
  } else if (s.phase === 'lobby') {
    if (p.id === s.host) notes.push('Host');
    if (p.noPhone) notes.push('No phone');
  }
  if (!p.online) notes.push('Offline');
  return notes.join(', ');
}

function drawPlayers(s) {
  const host = s.host === s.me, lobby = s.phase === 'lobby', playing = s.phase === 'playing', over = s.phase === 'over';
  if (!host || over) editing = false;
  // Between rounds the ranked cards show everyone, unless there are too many to fit.
  const ranked = !lobby && !playing && !editing && s.players.length <= 10;
  $('players').hidden = $('listTitle').parentElement.hidden = ranked; $('standings').hidden = !ranked; if (ranked) drawStandings(s);
  const top = Math.max(...s.players.map(p => p.score));
  // Seats stay put during a round so nobody taps the wrong person. Between rounds, highest score first.
  const list = lobby || playing || editing ? s.players : [...s.players].sort((a, b) => b.score - a.score);
  $('listTitle').textContent = editing ? 'Rolling order' : lobby ? `Players (${s.players.length})` : 'Scores';
  const inRound = s.players.filter(p => p.gained != null || !p.out);
  $('tally').textContent = playing && !editing ? `${inRound.filter(p => p.gained).length} of ${inRound.length} banked` : '';
  $('players').className = editing ? 'edit' : list.length > 8 ? 'many' : '';
  $('players').replaceChildren(...list.map((p, i) => {
    const gold = over ? p.score === top : !lobby && p.gained > 0;
    const li = el('li', null, 'p' + (p.id === s.me ? ' me' : '') + (gold ? ' banked' : '') + (s.phase === 'roundEnd' && p.gained === 0 ? ' busted' : ''));
    const who = el('div', null, 'who'), proxy = host && playing && !editing && s.rolls >= 3 && !p.out && p.id !== s.me && (p.noPhone || !p.online);
    who.append(el('span', p.id === s.me ? 'You' : p.name, 'n'));
    const status = playerStatus(s, p);
    const line = proxy ? `${p.score.toLocaleString()} pts${p.id === s.turn ? ', next' : ''}` : status;
    if (line) who.append(el('small', line));
    li.append(who); li.dataset.face = p.id;
    if (editing) editButtons(li, s, p, i, list.length);
    else if (proxy) {
      const b = el('button', 'Bank', 'proxy');
      b.setAttribute('aria-label', `Bank ${s.pot.toLocaleString()} for ${p.name}`);
      b.dataset.enter = p.id;
      li.append(b);
    } else if (!lobby) li.append(el('b', p.score.toLocaleString()));
    if (host && !lobby && !editing) canFix(li, p);
    return li;
  }));
}

function drawStandings(s) {
  const list = [...s.players].sort((a, b) => b.score - a.score), over = s.phase === 'over';
  $('standings').replaceChildren(...list.map(p => {
    const place = list.findIndex(x => x.score === p.score) + 1, li = el('li', null, `${place === 1 && p.score ? 'lead ' : ''}${p.id === s.me ? 'me' : ''}`), top = el('div', null, 'top');
    const note = [!p.online && 'Offline', !over && p.gained != null && (p.gained ? `+${p.gained.toLocaleString()}` : '0')].filter(Boolean).join(', ');
    top.append(el('span', place, 'rank'), el('b', p.id === s.me ? 'You' : p.name), el('span', note, 'sub'), el('span', p.score.toLocaleString(), 'pts')); li.append(top); li.dataset.face = p.id;
    if (s.host === s.me) canFix(li, p);
    return li;
  }));
}

// Everyone ranked, with a bar for what they banked each round.
function drawSheet() {
  const s = state, nameOf = p => p.id === s.me ? 'You' : p.name;
  const all = s.log.flatMap(h => s.players.filter(p => h.gained[p.id]).map(p => ({ p, n: h.gained[p.id] }))), most = Math.max(0, ...all.map(x => x.n));
  const who = [...new Set(all.filter(x => x.n === most).map(x => nameOf(x.p)))], lost = s.log.reduce((a, h) => h.lost > (a?.lost || 0) ? h : a, null);
  const fact = (label, value) => { const d = el('div'); d.append(el('span', label), el('b', value)); return d; };
  $('facts').replaceChildren(fact('Biggest bank', most ? `${most.toLocaleString()}, ${who.length > 2 ? `${who.length} people` : who.join(' and ')}` : 'None yet'), fact('Biggest pot lost', lost ? `${lost.lost.toLocaleString()}, round ${lost.round}` : 'None yet'));
  const ranked = [...s.players].sort((a, b) => b.score - a.score);
  $('ranks').replaceChildren(...ranked.map(p => {
    // People with the same score share a place.
    const place = ranked.findIndex(x => x.score === p.score) + 1, li = el('li', null, `${place === 1 && p.score ? 'lead ' : ''}${p.id === s.me ? 'me' : ''}`), top = el('div', null, 'top'), bars = el('div', null, 'bars');
    const played = s.log.filter(h => h.gained[p.id] != null), banked = played.filter(h => h.gained[p.id]);
    top.append(el('span', place, 'rank'), el('b', nameOf(p)), el('span', p.score.toLocaleString(), 'pts'));
    li.append(top, el('div', played.length ? `Banked ${banked.length} of ${played.length}${banked.length ? `, best ${Math.max(...banked.map(h => h.gained[p.id])).toLocaleString()}` : ''}` : 'Just joined', 'sub under'));
    for (let n = 1; n <= s.rounds; n++) {
      const h = s.log.find(x => x.round === n), got = h?.gained[p.id], bar = el('i', null, got ? '' : got === 0 ? 'bust' : 'todo');
      if (got) bar.style.height = `${got / most * 100}%`;
      bars.append(bar);
    }
    li.append(bars);
    return li;
  }));
}

function render() {
  const s = state;
  if (!s) return;
  const me = s.players.find(p => p.id === s.me), roller = s.players.find(p => p.id === s.turn);
  drawPlayers(s);
  drawFixing(s);
  if ($('sheet').open) { if (s.log.length) drawSheet(); else $('sheet').close(); }
  const more = drawShell(s, { title: s.phase === 'over' ? 'Final scores' : `Round ${s.round} of ${s.rounds}`, undo: s.host === s.me && s.canUndo, sheet: s.log.length > 0 });
  if (!more) return;
  const over = s.phase === 'over', between = s.phase === 'roundEnd';
  document.querySelector('.stats').hidden = over || between; $('news').hidden = over; $('news').className = between ? 'card' : ''; $('winner').hidden = !over;
  document.body.classList.toggle('over', over);
  if (over) {
    const top = Math.max(...s.players.map(p => p.score)), won = s.players.filter(p => p.score === top), names = won.map(p => p.id === s.me ? 'You' : p.name);
    $('winnerName').textContent = won.length > 3 ? `${won.length} people tied!` : won.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)} tied!` : won[0].id === s.me ? 'You win!' : `${names[0]} wins!`;
    $('winnerText').textContent = `${top.toLocaleString()} points after ${plural(s.rounds, 'round')}`;
  }
  drawLast(s.last);
  $('pot').textContent = s.pot.toLocaleString();
  const text = news(s, me, roller);
  if ($('news').textContent !== text) $('news').textContent = text;
  $('mine').textContent = me.score.toLocaleString();
  drawControls(s, me, roller);
}

$('bank').onclick = () => act('bank', { n: state.rolls, round: state.round });
$('pad').onclick = e => {
  const b = e.target.closest('button');
  if (b) act('roll', b.dataset.double ? { n: state.rolls, double: true } : { n: state.rolls, sum: Number(b.dataset.sum) });
};
$('next').onclick = () => act('next');
$('undo').onclick = () => act('undo');
$('openSheet').onclick = () => { drawSheet(); $('sheet').showModal(); $('sheet').scrollTop = 0; };
$('openRules').onclick = () => { $('rulesRounds').textContent = `Most points after ${plural(state.rounds, 'round')} wins.`; $('rules').showModal(); $('rules').scrollTop = 0; };
// ---- Setup, in the lobby ----
let own = false;   // typing a number instead of picking 10, 15 or 20
function drawSetup() {
  const n = Number($('rounds').value);
  $('roundPick').replaceChildren(...[10, 15, 20, 'Custom'].map(x => { const b = el('button', x); b.type = 'button'; b.setAttribute('aria-pressed', x === 'Custom' ? own : !own && n === x); b.onclick = () => { own = x === 'Custom'; if (!own) $('rounds').value = x; drawSetup(); }; return b; }));
  $('roundsRow').hidden = !own;
  $('roundsText').textContent = n ? `Play ${plural(n, 'round')}. Most points wins.` : 'Type 1 to 99 rounds.';
}
$('openSetup').onclick = () => { $('rounds').value = state.rounds; own = ![10, 15, 20].includes(state.rounds); drawSetup(); $('setup').showModal(); $('setup').scrollTop = 0; };
$('rounds').oninput = () => { $('rounds').value = $('rounds').value.replace(/\D/g, ''); drawSetup(); };
for (const [id, by] of [['roundsLess', -1], ['roundsMore', 1]]) $(id).onclick = () => { $('rounds').value = Math.max(1, Math.min(99, (Number($('rounds').value) || 0) + by)); drawSetup(); };
$('setupForm').onsubmit = e => { e.preventDefault(); if (act('setup', { rounds: Number($('rounds').value) })) $('setup').close(); };

// ---- Fixing a score, for the host ----
let fixId = null;
function canFix(li, p) {
  li.classList.add('fixable');
  li.onclick = e => { if (!e.target.closest('button')) openFixing(p.id); };
}
function openFixing(id) {
  if (!$('fix')) {
    const form = el('form'), take = el('button', null, 'takeBack'), label = el('label', 'Score'), input = el('input'), save = el('button', 'Save', 'gold');
    newDialog('fix', ''); take.id = 'takeBack'; take.type = 'button'; label.htmlFor = input.id = 'fixScore'; input.inputMode = 'numeric'; input.maxLength = 7; input.autocomplete = 'off';
    take.onclick = () => { if (act('fix', { id: fixId, take: true, round: state.round })) $('fix').close(); };
    input.oninput = () => { input.value = input.value.replace(/\D/g, ''); };
    form.onsubmit = e => { e.preventDefault(); if (act('fix', { id: fixId, score: input.value ? Number(input.value) : NaN })) $('fix').close(); };
    form.append(take, label, input, save); $('fixBody').append(form);
  }
  fixId = id; $('fixScore').value = state.players.find(p => p.id === id).score;
  openPanel('fix'); drawFixing(state);
}
function drawFixing(s) {
  if (!$('fix')?.open) return;
  const p = s.players.find(x => x.id === fixId);
  if (!p) return $('fix').close();
  $('fixTitle').textContent = p.id === s.me ? 'You' : p.name;
  $('takeBack').hidden = !p.gained; $('takeBack').textContent = `Take back ${(p.gained || 0).toLocaleString()}`;
}

moveOldSave();
boot();
