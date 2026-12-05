// Which session goes on which key. Sessions stay where they are, so a key does not change under your finger.
const rank = (s) => (s.hidden ? 3 : s.state === 'needs' ? 0 : s.state === 'done' || s.state === 'stopped' ? 2 : 1);

/**
 * @param remembered session id each visible key showed last, in reading order
 * @param sessions all sessions, most urgent first
 * @returns the session id for each key
 */
function assignSlots(remembered, sessions) {
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const taken = new Set();
  const slots = remembered.map((id) => {
    if (!byId.has(id) || taken.has(id)) return undefined;
    taken.add(id);
    return id;
  });
  for (const s of sessions) {
    if (taken.has(s.id)) continue;
    let i = slots.indexOf(undefined);
    if (i < 0) {
      // full deck: only push out something that matters less
      const worst = Math.max(...slots.map((id) => rank(byId.get(id))));
      if (worst <= rank(s)) continue;
      i = slots.findLastIndex((id) => rank(byId.get(id)) === worst);
    }
    slots[i] = s.id;
    taken.add(s.id);
  }
  return slots;
}

/** The thread the overview key opens: blocked the longest, otherwise the latest failure. Terminal sessions cannot be opened. */
function urgent(sessions) {
  const open = sessions.filter((s) => !s.hidden && s.source !== 'terminal');
  return open.filter((s) => s.state === 'needs').sort((a, b) => a.at - b.at)[0] ?? open.find((s) => s.state === 'failed');
}

module.exports = { assignSlots, urgent };
