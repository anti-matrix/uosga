// ================= CLOCK SYNC =================
// Every peer measures time with performance.now(), which starts at a different moment in each tab.
// Clients estimate the offset to the host's clock from ping/pong round trips (the samples with the
// shortest round trip are the most trustworthy), so a start time sent by the host means the same
// moment everywhere. On the host the offset is 0.
export const clock = {
  offset: 0,      // host time = performance.now() + offset
  rtt: 0,         // round-trip time to the host (ms)
  samples: [],
  now: () => performance.now() + clock.offset,
  reset() { clock.offset = 0; clock.rtt = 0; clock.samples = []; },
};

// c = our send time, h = the host's time when it answered
export function addPong(c, h) {
  const now = performance.now(), rtt = now - c;
  if (rtt < 0 || rtt > 10000) return;
  clock.samples.push({ rtt, off: h + rtt / 2 - now });
  if (clock.samples.length > 16) clock.samples.shift();
  const best = [...clock.samples].sort((a, b) => a.rtt - b.rtt).slice(0, 4);
  const off = best.reduce((s, x) => s + x.off, 0) / best.length;
  // first samples set the offset directly; later ones move it gently so race time never jumps
  clock.offset = clock.samples.length <= 3 ? off : clock.offset + (off - clock.offset) * 0.25;
  const recent = clock.samples.slice(-5).map(x => x.rtt).sort((a, b) => a - b);
  clock.rtt = recent[recent.length >> 1];
}
