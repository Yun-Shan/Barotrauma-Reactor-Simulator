'use strict';

// At the game's float32 step of 1/60 s, a timer reset by a wired reading
// stops increasing at 524288 s. This window preserves continuous output
// from the last reading and uses the configured fallback before the first.
function latchedBelow(limit) {
  return { TimeFrame: '600000', Value1: String(limit), Value2: String(limit) };
}

module.exports = { latchedBelow };
