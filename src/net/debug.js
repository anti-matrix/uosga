// ================= NET DEBUG OVERLAY =================
// Add ?netdebug to the address: role, room, ping, clock offset, packets per second and the
// interpolation delay of remote karts.
import { NET } from '../config.js';
import { session } from './session.js';
import { clock } from './clock.js';
import { stats, tickStats, SIM } from './peer.js';

export const DEBUG = new URLSearchParams(location.search).has('netdebug');
export const debugInfo = { buffered: 0, extra: '' };   // filled by the race code

export function initDebug() {
  if (!DEBUG) return;
  const el = document.createElement('div');
  el.id = 'netdebug';
  document.body.appendChild(el);
  setInterval(() => {
    tickStats();
    el.style.display = session.role ? 'block' : 'none';
    if (!session.role) return;
    el.textContent = [
      `net ${session.role} · room ${session.code} · ${session.players.length} players`,
      `ping ${session.role === 'host' ? '—' : Math.round(clock.rtt) + ' ms'} · clock offset ${Math.round(clock.offset)} ms`,
      `packets in ${stats.inPs}/s · out ${stats.outPs}/s`,
      `interp delay ${NET.interpMs} ms · buffered ${debugInfo.buffered}`,
      SIM.lag || SIM.loss ? `SIMULATED: +${SIM.lag} ms round trip · ${SIM.loss}% state packets lost` : '',
      debugInfo.extra,
    ].filter(Boolean).join('\n');
  }, 500);
}
