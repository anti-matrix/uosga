// ================= ONLINE RACE =================
// Who decides what:
// - every player simulates their own kart (input, physics, walls, laps) and sends its state ~20x/s
//   to the host, which relays everyone's state (plus its own kart and the AI karts) to all clients;
// - the host decides item boxes, items, projectiles, hits, AI karts, race start and finish order.
// game.net (made here) is what the rest of the game sees: preStep/postStep around the simulation
// step, featureTime for hazards, and the item hooks items.js calls.
import * as THREE from 'three';
import { NET, KARTS } from '../config.js';
import { game, events } from '../game.js';
import { scene } from '../engine.js';
import { track } from '../track.js';
import { canvasTex, seeded } from '../utils.js';
import { allRacers, aiBase } from '../racer.js';
import { missiles, balls, mines, itemBoxes, makeProjMesh, trailFx, takeBox, setBox, boxStates, useItem, detonateBomb, applyHit, hitFx, explode, startSlow, SLOW_SECS, waveFx, applyShove } from '../items.js';
import { registerScreen, show, closeMenu, esc, hexc, podium } from '../menu.js';
import { toast, ordinal, fmtTime } from '../hud.js';
import { rumbleEnabled, toggleRumble } from '../rumble.js';
import { isMuted, toggleMute, whoosh, seekerSound, cannonSound } from '../audio.js';
import { stopConfetti } from '../results.js';
import { send } from './peer.js';
import { session, ui, me } from './session.js';
import { links, broadcast, broadcastLobby, raceHandlers, hostApi, hostHooks, allReady } from './host.js';
import { sendHost, sendState, clientHandlers, clientHooks, pingSoon } from './client.js';
import { clock } from './clock.js';
import { packRacer, F, orbsOf, withOrbs } from './protocol.js';
import { pushKart, sampleKart, applyKart, clearInterp, pushProj, sampleProj, dropProj, buffered } from './interp.js';
import { debugInfo } from './debug.js';
import { log } from './netlog.js';

let hooks = { startTrack() {}, results: () => null, toTitle() {} };
let sendT = 0, sentAim = 0;
const lastRow = new Map();     // host: kart -> newest state row from that client (relayed as is)
const projs = new Map();       // client: projectile id -> drawn copy
const byKart = k => allRacers[k];
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;

export function initRace(h) {
  hooks = h;
  hostApi.onStart = hostStart;
  clientHooks.onEnd = endRace;
  hostHooks.onLeave = playerLeft;
  // a client whose tab was hidden asks the host for the full race state when it comes back
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && game.net && game.net.client) { log('race', 'tab visible again, asking for a snapshot'); sendHost({ t: 'sync' }); pingSoon(); }
  });
  registerScreen('netpause', pauseScreen);
  registerScreen('netresults', resultsScreen);
  events.on('finish', r => {
    const net = game.net; if (!net) return;
    if (net.host) broadcast({ t: 'fin', k: r.kart, time: r.finishTime });
    else if (r === game.player) sendHost({ t: 'fin', time: r.finishTime });
  });
  Object.assign(raceHandlers, HOST);
  Object.assign(clientHandlers, CLIENT);
}

// ---------- start ----------
function hostStart() {
  if (!allReady() || session.running) return;
  const seed = (Math.random() * 2 ** 31) | 0, rng = seeded(seed);
  const humans = session.players.map(p => ({ kart: p.kart, name: p.name, id: p.id }));
  const order = humans.map(h => h.kart);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const ai = session.aiFill ? KARTS.map((_, k) => k).filter(k => !order.includes(k)) : [];
  const msg = { t: 'start', track: session.track, laps: session.laps, seed, grid: [...ai, ...order], humans, lvl: session.aiLevel, at: Math.round(clock.now() + 2500) };
  session.running = true;
  broadcastLobby();
  broadcast(msg);
  beginRace(msg);
}

function beginRace(m) {
  const host = session.role === 'host';
  const mine = m.humans.find(h => h.id === session.myId);
  if (!mine) return;
  endRace();
  log('race', `start: track ${m.track}, ${m.laps} laps, ${m.humans.length} players, clock offset ${Math.round(clock.offset)} ms, rtt ${Math.round(clock.rtt)} ms`);
  game.net = makeNet(host, m.at);
  closeMenu();
  hooks.startTrack(m.track, false, { seed: m.seed, laps: m.laps, lvl: m.lvl, grid: m.grid, humans: m.humans, localKart: mine.kart, hostSide: host });
  for (const r of game.racers) if (r.human && r !== game.player) addTag(r);
}

// host: a client left mid-race. Its kart carries on as an AI kart run by the host.
function playerLeft(p) {
  if (!game.net || !game.net.host) return;
  const r = game.racers.find(o => o.kart === p.kart && o.remote);
  if (!r) return;
  r.remote = false; r.human = false;
  r.maxSpeed = aiBase(r); r.aiTimer = 0; r.rolling = 0; r.hitCd = 0;
  if (r.tag) { r.mesh.remove(r.tag); r.tag = null; }
  lastRow.delete(r.kart);
  log('race', `${p.name} left mid-race, AI takes over kart ${r.kart}`);
  broadcast({ t: 'left', k: r.kart, name: p.name });
}

// back to a quiet state: no projectiles, no name tags, single-player logic
function endRace() {
  for (const P of projs.values()) removeProj(P, false);
  projs.clear(); clearInterp(); lastRow.clear();
  for (const r of allRacers) if (r.tag) { r.mesh.remove(r.tag); r.tag.material.map.dispose(); r.tag.material.dispose(); r.tag = null; }
  game.net = null; game.slow = null;
  stopConfetti();
}
function backToLobby() { log('race', 'back to the lobby'); endRace(); hooks.startTrack(session.track, true); show('lobby', 1); }
function hostToLobby() {
  session.running = false;
  for (const p of session.players) if (!p.host) p.ready = false;
  broadcast({ t: 'tolobby' });
  backToLobby();
  broadcastLobby();
}
function leaveRoom() { if (session.api) session.api.leave(); endRace(); hooks.toTitle(); show('online'); }

// ---------- game.net ----------
function makeNet(host, at) {
  const spawnMsg = P => ({ t: 'spawn', id: P.id, kind: P.kind, o: P.owner.kart, x: r2(P.pos.x), y: r2(P.pos.y), z: r2(P.pos.z), a: r3(P.ang || 0), tg: P.target ? P.target.kart : -1 });
  const net = {
    host, client: !host, at, spawnMsg,
    featureTime: () => Math.max(0, (clock.now() - at) / 1000),
    preStep, postStep,
    // client -> host requests (items.js)
    pickBox: i => sendHost({ t: 'pick', i }),
    useReq: it => sendHost({ t: 'use', it }),
    boom: () => sendHost({ t: 'boom' }),
    // host -> everyone (items.js)
    boxTaken: i => broadcast({ t: 'box', i, r: 2 }),
    spawned: P => broadcast(spawnMsg(P)),
    ended: (P, size) => broadcast({ t: 'end', id: P.id, x: r2(P.pos.x), y: r2(P.pos.y), z: r2(P.pos.z), size }),
    hit: (r, pop) => broadcast({ t: 'hit', k: r.kart, pop }),
    wave: (r, v) => broadcast({ t: 'wave', k: r.kart, v }),
    itemUsed: (r, it) => {
      if (it === 'clock') broadcast({ t: 'slow', k: r.kart, d: SLOW_SECS });
      else if (it === 'shield' || it === 'nitro' || it === 'guard') { broadcast({ t: 'fx', k: r.kart, it }); if (it === 'shield') r.shieldSetAt = clock.now(); if (it === 'guard') r.guardSetAt = clock.now(); }
    },
  };
  return net;
}

function preStep(dt) {
  const net = game.net, now = clock.now();
  // countdown and race clock come from the shared clock: the lights go green at the same moment everywhere
  if (game.state === 'countdown') game.countdown = 3.6 - (now - net.at) / 1000;
  else if (game.state === 'race') game.raceTime = Math.max(0, (now - net.at - 3000) / 1000);
  const T = now - NET.interpMs;
  for (const r of game.racers) if (r.remote) { r.hitCd -= dt; const s = sampleKart(r.kart, T); if (s) applyKart(r, s, dt, net.host); }
  if (net.host) {                       // AI rubber-banding follows the leading human
    let lead = null;
    for (const r of game.racers) if (r.human && !r.finished && (!lead || r.progress > lead.progress)) lead = r;
    game.bandRef = lead || game.player;
  } else {
    for (const P of projs.values()) {
      if (P.kind === 'mine') { P.t += dt; P.light.visible = Math.sin(P.t * 10) > 0; continue; }
      if (!sampleProj(P.id, T, P)) continue;
      P.m.position.copy(P.pos); P.m.rotation.y = P.ang;
      P.t += dt;
      if (P.kind === 'bomb') P.m.rotation.x += dt * 75;
      trailFx(P.kind, P.pos, P.ang, dt, P.m, P.t);
    }
  }
}

function postStep(dt) {
  if ((sendT -= dt) > 0) return;
  sendT = 1 / NET.sendHz;
  const net = game.net, now = clock.now();
  if (net.host) {
    const k = [];
    for (const r of game.racers) {
      if (!r.remote) { k.push(packRacer(r, now)); continue; }
      const row = lastRow.get(r.kart);
      if (row) { const c = row.slice(); c[8] = r.shield > 0 ? c[8] | F.SHIELD : c[8] & ~F.SHIELD; c[8] = withOrbs(c[8], r.orbs); k.push(c); }   // shields and orbs: host's word
    }
    const p = [...missiles, ...balls].map(P => [P.id, r2(P.pos.x), r2(P.pos.y), r2(P.pos.z), r3(P.ang)]);
    const msg = { t: 'S', ts: Math.round(now), k, p, sl: game.slow ? r2(Math.max(0, game.slow.t)) : 0 };
    for (const L of links.values()) if (L.player) send(L.st && L.st.open ? L.st : L.ev, msg);
  } else {
    sendState({ t: 's', r: packRacer(game.player, now) });
    const v = balls.some(b => b.owner === game.player) ? r2(game.player.input.aim || 0) : 0;   // steering of our bomb
    if (v !== sentAim) { sentAim = v; sendHost({ t: 'aim', v }); }
  }
  debugInfo.buffered = buffered();
}

// ---------- host: messages from clients ----------
const racerOf = L => game.net && L.player ? game.racers.find(r => r.kart === L.player.kart && r.remote) : null;
const HOST = {
  s(L, m) {
    const r = racerOf(L); if (!r) return;
    const row = m.r.slice(), now = clock.now();
    row[0] = r.kart;                                          // a client can only move its own kart
    if (Math.abs(row[1] - now) > 3000) row[1] = Math.round(now - (L.player.ping || 0) / 2);
    pushKart(row); lastRow.set(r.kart, row);
    // a client may report its shield gone (it blocked a hazard), never a new one
    if (!(row[8] & F.SHIELD) && r.shield > 0 && now - (r.shieldSetAt || 0) > 600) r.shield = 0;
    if (orbsOf(row[8]) < r.orbs && now - (r.guardSetAt || 0) > 600) r.orbs = orbsOf(row[8]);
  },
  pick(L, m) {
    const r = racerOf(L), b = itemBoxes[m.i];
    const near = r && b && game.state === 'race' && Math.hypot(r.pos.x - b.m.position.x, r.pos.z - b.m.position.z) < 14;   // lenient: the host sees the kart slightly late
    const res = near ? takeBox(m.i, r) : null;
    send(L.ev, { t: 'pickup', i: m.i, ok: !!res, it: res ? res.it : null });
    if (res) broadcast({ t: 'box', i: m.i, r: 2 });
  },
  use(L, m) { const r = racerOf(L); if (r && r.item === m.it) useItem(r); },
  aim(L, m) { const r = racerOf(L); if (r) r.input.aim = m.v; },
  boom(L) { const r = racerOf(L); if (r) detonateBomb(r); },
  fin(L, m) {
    const r = racerOf(L); if (!r || r.finished || game.state !== 'race') return;
    r.finished = true;
    r.finishTime = Math.abs(m.time - game.raceTime) < 5 ? m.time : game.raceTime;   // trust the client's own clock, within reason
    events.emit('finish', r, game.racers.filter(o => o.finished).length);
  },
  sync(L) { if (game.net) send(L.ev, snapMsg()); },
};
export function snapMsg() {
  const net = game.net;
  return {
    t: 'snap', boxes: boxStates().map(([i, s]) => [i, r2(s)]),
    proj: [...missiles, ...balls, ...mines].map(P => net.spawnMsg(P)),
    fins: game.racers.filter(r => r.finished).map(r => [r.kart, r.finishTime]),
    slow: game.slow ? { t: 'slow', k: game.slow.owner.kart, d: r2(game.slow.t) } : null,
  };
}

// ---------- client: messages from the host ----------
const CLIENT = {
  start: m => beginRace(m),
  S(m) {
    if (!game.net) return;
    for (const row of m.k) if (row[0] !== game.player.kart) pushKart(row);
    for (const p of m.p) if (projs.has(p[0])) pushProj(p[0], m.ts, p[1], p[2], p[3], p[4]);
    if (game.slow) { if (m.sl > 0) game.slow.t = m.sl; else if (game.slow.t < 1) game.slow = null; }
  },
  box: m => { if (game.net) setBox(m.i, m.r); },
  pickup(m) {
    const p = game.player;
    if (game.net && m.ok && m.it && !p.item && p.rolling <= 0) { p.rolling = 1.1; p.pending = m.it; }
  },
  spawn: m => { if (game.net && !projs.has(m.id)) addProj(m, true); },
  end(m) {
    const P = projs.get(m.id); if (P) removeProj(P);
    if (game.net && m.size > 0) explode({ x: m.x, y: m.y, z: m.z }, m.size);
  },
  hit(m) {
    if (!game.net) return;
    const r = byKart(m.k);
    if (r === game.player) applyHit(r, m.pop); else hitFx(r, m.pop);
  },
  slow: m => { if (game.net) startSlow(byKart(m.k), m.d); },
  wave(m) {
    if (!game.net) return;
    waveFx(byKart(m.k));
    for (const [k, v] of m.v) if (byKart(k) === game.player) applyShove(game.player, v);
  },
  fin(m) {
    const r = byKart(m.k);
    if (!game.net || r === game.player || r.finished || !game.racers.includes(r)) return;
    r.finished = true; r.finishTime = m.time;
    events.emit('finish', r, game.racers.filter(o => o.finished).length);
  },
  tolobby: () => { if (session.role === 'client') backToLobby(); },
  left(m) {
    toast(`${m.name} left: an AI kart takes over`);
    const r = byKart(m.k);
    if (r.tag) { r.mesh.remove(r.tag); r.tag = null; }
    r.human = false;
  },
  snap(m) {
    if (!game.net) return;
    for (const P of [...projs.values()]) removeProj(P);
    itemBoxes.forEach((_, i) => setBox(i, 0));
    for (const [i, s] of m.boxes) setBox(i, s);
    for (const p of m.proj) addProj(p, false);
    for (const [k, time] of m.fins) { const r = byKart(k); if (r !== game.player && !r.finished) { r.finished = true; r.finishTime = time; } }
    if (m.slow) game.slow = { owner: byKart(m.slow.k), t: m.slow.d }; else game.slow = null;
  },
};

// projectiles drawn on a client: same meshes as on the host, positions from the host's updates
function addProj(m, sound) {
  const mesh = makeProjMesh(m.kind); scene.add(mesh);
  const P = { id: m.id, kind: m.kind, m: mesh, g: mesh, pos: new THREE.Vector3(m.x, m.y, m.z), ang: m.a, target: m.tg >= 0 ? byKart(m.tg) : null, owner: byKart(m.o), t: 0, light: mesh.userData.light };
  mesh.position.copy(P.pos); mesh.rotation.y = P.ang;
  projs.set(m.id, P);
  (m.kind === 'mine' ? mines : m.kind === 'bomb' ? balls : missiles).push(P);
  if (!sound) return;
  if (m.kind === 'seeker') seekerSound();
  else if (m.kind === 'missile' && P.owner === game.player) whoosh();
  else if (m.kind === 'bomb') cannonSound(P.owner === game.player ? 1 : Math.max(0, 1 - P.pos.distanceTo(game.player.pos) / 80));
}
function removeProj(P, splice = true) {
  scene.remove(P.m); projs.delete(P.id); dropProj(P.id);
  if (!splice) return;
  for (const list of [missiles, balls, mines]) { const i = list.indexOf(P); if (i >= 0) list.splice(i, 1); }
}

// ---------- name tags over the other players' karts (canvas texture, no assets) ----------
function addTag(r) {
  const tex = canvasTex(256, 64, (g, w, h) => {
    g.font = 'bold 30px system-ui,sans-serif';
    const tw = Math.min(w - 44, g.measureText(r.name).width), x0 = (w - tw - 40) / 2;
    g.fillStyle = 'rgba(8,14,40,.72)'; g.beginPath(); g.roundRect ? g.roundRect(x0, 8, tw + 40, 48, 14) : g.rect(x0, 8, tw + 40, 48); g.fill();
    g.fillStyle = hexc(r.color); g.beginPath(); g.arc(x0 + 18, 32, 8, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText(r.name, x0 + 32, 33, tw);
  });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sp.scale.set(4.6, 1.15, 1); sp.position.set(0, 3.4, 0); sp.renderOrder = 5;
  r.mesh.add(sp); r.tag = sp;
}

// ---------- screens ----------
function pauseScreen() {
  const lap = game.player ? Math.max(1, Math.min(game.player.lap, track.laps)) : 1;
  return {
    title: 'Online race',
    text: `<b>${esc(track.def ? track.def.name : '')}</b> · lap ${lap}/${track.laps} · room <b>${esc(session.code)}</b><div class="hintline">Online races don't pause: the race keeps running behind this menu.</div>`,
    items: [
      { label: 'Resume', run: closeMenu },
      { label: session.role === 'host' ? 'Leave room (ends the race for everyone)' : 'Leave room', run: leaveRoom },
      { label: `Sound: ${isMuted() ? 'Off' : 'On'}`, run: () => { toggleMute(); show('netpause', 2); } },
      { label: `Rumble: ${rumbleEnabled() ? 'On' : 'Off'}`, run: () => { toggleRumble(); show('netpause', 3); } },
    ],
    back: closeMenu, onPause: closeMenu,
  };
}

function resultsScreen() {
  const R = hooks.results();
  if (!R || !game.net) return { title: 'Results', text: '', items: [{ label: 'Leave room', run: leaveRoom }] };
  const st = R.standings, place = st.findIndex(s => s.isPlayer) + 1, win = place === 1;
  const head = win ? 'VICTORY!' : place <= 3 ? `${ordinal(place)} PLACE!` : `${ordinal(place)} place`;
  const rows = st.map((s, i) => `<tr class="${s.isPlayer ? 'me' : ''}"><td>${i + 1}</td><td><i style="background:${hexc(s.color)}"></i>${esc(s.name)}</td><td>${s.finished ? fmtTime(s.time) : '<em>racing…</em>'}</td></tr>`).join('');
  const host = session.role === 'host';
  return {
    title: head, cls: win ? 'results win' : 'results',
    text: `<div class="podium">${podium(st)}</div>
      <div class="sub">${esc(track.def.name)} · Online · time <b>${fmtTime(R.time)}</b> · best lap <b>${R.bestLap ? fmtTime(R.bestLap) : '—'}</b></div>
      <table class="stand">${rows}</table>
      ${host ? '' : '<div class="hintline">Waiting for the host to go back to the lobby…</div>'}`,
    items: [
      ...(host ? [{ label: 'Back to the lobby (everyone)', run: hostToLobby }] : []),
      { label: 'Leave room', run: leaveRoom },
    ],
    hint: 'Enter / A select',
  };
}
