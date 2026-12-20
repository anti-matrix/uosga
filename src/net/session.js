// ================= SESSION =================
// State of the current online room, shared by the host/client code and the lobby screens.
// session.api is the role's action table (setKart, setReady, start, leave...), filled by host.js or
// client.js. ui.* are callbacks the lobby module provides (redraw, messages, back to the title).
import { NET } from '../config.js';

export const session = {
  role: null,        // null | 'host' | 'client'
  peer: null,
  code: '',
  myId: '',          // 'host' on the host, the PeerJS id on a client
  players: [],       // { id, name, kart, ready, ping, host }
  track: 0, laps: 3, aiFill: true, aiLevel: 'medium',
  running: false,    // a race is in progress (joining is refused)
  api: null,
};

export const ui = {
  refresh() {},                 // lobby data changed
  message(title, text) {},      // show a message screen, then back to the online menu
  toast(text) {},
  toTitle() {},                 // leave everything online and show the title screen
  toLobby() {},                 // show the lobby (after joining, or back from a race)
  startRace(msg) {},            // build the track and start an online race
};

export function resetSession(role) {
  Object.assign(session, { role, peer: null, code: '', myId: '', players: [], track: 0, laps: 3, aiFill: true, aiLevel: 'medium', running: false, api: null });
}
export const me = () => session.players.find(p => p.id === session.myId);
export const freeKarts = (except = null) => {
  const taken = new Set(session.players.filter(p => p.id !== except).map(p => p.kart));
  return [...Array(8).keys()].filter(k => !taken.has(k));
};
export const roomFull = () => session.players.length >= NET.maxRacers;
