'use strict';

const native = require('../game-math.js');
const f = Math.fround;

// Keep the component's parsing, units and domain rules around the UCRT kernels.
// Methods not supplied by ucrt-math (including pow/atan2) use the shared helpers.
function createUcrtMath({ numberOrZero, nearlyEqual }, kernels = require('./ucrt-math.js')) {
  const radians = (input, useRadians) => {
    const value = numberOrZero(input);
    return useRadians ? value : f(value * (Math.PI / 180));
  };
  const degrees = (value, useRadians) => useRadians ? value : f(value * (180 / Math.PI));
  return Object.freeze({
    ...native,
    sin: (input, useRadians = false) => kernels.sinf(radians(input, useRadians)),
    cos: (input, useRadians = false) => kernels.cosf(radians(input, useRadians)),
    tan: (input, useRadians = false) => {
      const angle = radians(input, useRadians);
      return nearlyEqual(f(angle % f(Math.PI)), f(Math.PI / 2)) ? angle : kernels.tanf(angle);
    },
    asin: (input, useRadians = false) => {
      const value = numberOrZero(input);
      return value >= -1 && value <= 1 ? degrees(kernels.asinf(value), useRadians) : value;
    },
    acos: (input, useRadians = false) => {
      const value = numberOrZero(input);
      return value >= -1 && value <= 1 ? degrees(kernels.acosf(value), useRadians) : value;
    },
    atan: (input, useRadians = false) => degrees(kernels.atanf(numberOrZero(input)), useRadians),
    sinDouble: input => kernels.sin(input)
  });
}

module.exports = { createUcrtMath, native };
