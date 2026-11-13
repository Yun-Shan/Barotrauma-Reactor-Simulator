'use strict';

/*
 * Math kernels adapted to JavaScript from AMD AOCL-LibM reference routines.
 * Copyright (C) 2008-2022 Advanced Micro Devices, Inc. All rights reserved.
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions are met:
 * 1. Redistributions of source code must retain the above copyright notice,
 *    this list of conditions and the following disclaimer.
 * 2. Redistributions in binary form must reproduce the above copyright notice,
 *    this list of conditions and the following disclaimer in the documentation
 *    and/or other materials provided with the distribution.
 * 3. Neither the name of the copyright holder nor the names of its contributors
 *    may be used to endorse or promote products derived from this software
 *    without specific prior written permission.
 *
 * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
 * AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
 * IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
 * ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE
 * LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR
 * CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF
 * SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
 * INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN
 * CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)
 * ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE
 * POSSIBILITY OF SUCH DAMAGE.
 */

const f = Math.fround;
const view = new DataView(new ArrayBuffer(8));
const fp = (a, b) => f(a + b), fm = (a, b) => f(a * b), fs = (a, b) => f(a - b), fd = (a, b) => f(a / b);
function binary(value) {
  view.setFloat64(0, value);
  const raw = view.getBigUint64(0), exp = Number((raw >> 52n) & 2047n);
  let mantissa = raw & ((1n << 52n) - 1n);
  if (exp) mantissa |= 1n << 52n;
  if (raw >> 63n) mantissa = -mantissa;
  return { mantissa, exponent: exp ? exp - 1075 : -1074 };
}
function fused(a, b, c, precision = 53) {
  if (![a, b, c].every(Number.isFinite)) return precision === 24 ? f(a * b + c) : a * b + c;
  const x = binary(a), y = binary(b), z = binary(c);
  const productExponent = x.exponent + y.exponent, exponent = Math.min(productExponent, z.exponent);
  let sum = ((x.mantissa * y.mantissa) << BigInt(productExponent - exponent)) + (z.mantissa << BigInt(z.exponent - exponent));
  if (sum === 0n) return a * b === 0 && Object.is(a * b, -0) && Object.is(c, -0) ? -0 : 0;
  const negative = sum < 0n; if (negative) sum = -sum;
  const cut = Math.max(sum.toString(2).length - precision, (precision === 24 ? -149 : -1074) - exponent, 0);
  let rounded = sum >> BigInt(cut);
  if (cut > 0) {
    const half = 1n << BigInt(cut - 1), remainder = sum - (rounded << BigInt(cut));
    if (remainder > half || remainder === half && rounded % 2n) rounded++;
  }
  const result = Number(rounded) * 2 ** (exponent + cut);
  return (negative ? -1 : 1) * (precision === 24 ? f(result) : result);
}
const ffma = (a, b, c) => fused(a, b, c, 24);
function truncatedHead(value) { view.setFloat32(0, value); view.setUint32(0, view.getUint32(0) & 0xffff0000); return view.getFloat32(0); }
function rational(r) {
  let p = ffma(-f(0.00396137437848476485201154797087), r, f(-0.0133819288943925804214011424456));
  p = ffma(p, r, f(-0.0565298683201845211985026327361));
  p = ffma(p, r, f(0.184161606965100694821398249421));
  return fd(fm(p, r), ffma(-f(0.836411276854206731913362287293), r, f(1.10496961524520294485512696706)));
}
function asinf(x) {
  x = f(x); const a = Math.abs(x);
  if (a < 2 ** -14) return x;
  if (a >= 1) return a === 1 ? f(Math.sign(x) * Math.PI / 2) : NaN;
  const transformed = a >= 0.5, r = transformed ? fm(0.5, fs(1, a)) : fm(a, a), s = transformed ? f(Math.sqrt(r)) : a;
  const u = rational(r);
  let result;
  if (transformed) {
    const s1 = truncatedHead(s), c = fd(fs(r, fm(s1, s1)), fp(s, s1));
    const p = ffma(fm(2, s), u, -fs(f(7.5497894159e-8), fm(2, c)));
    const q = fs(f(7.8539812565e-1), fm(2, s1));
    result = fs(f(7.8539812565e-1), fs(p, q));
  } else result = ffma(a, u, a);
  return x < 0 ? -result : result;
}
function acosf(x) {
  x = f(x); const a = Math.abs(x);
  if (a < 2 ** -26) return f(Math.PI / 2);
  if (a >= 1) return x === 1 ? 0 : x === -1 ? f(Math.PI) : NaN;
  const transformed = a >= 0.5, r = transformed ? fm(0.5, fs(1, a)) : fm(a, a), s = transformed ? f(Math.sqrt(r)) : a;
  const u = rational(r);
  if (transformed) {
    if (x < 0) return f(Math.PI - 2 * (s + (fm(s, u) - 6.123233995736766e-17)));
    const s1 = truncatedHead(s), c = fd(fs(r, fm(s1, s1)), fp(s, s1));
    return fp(fm(2, s1), ffma(fm(2, s), u, fm(2, c)));
  }
  return f(Math.PI / 2 - (x - (6.123233995736766e-17 - fm(x, u))));
}

function atanf(input) {
  input = f(input); const v = Math.abs(input);
  if (v < 2 ** -19 || Number.isNaN(input)) return input;
  if (v > 2 ** 26) return f(input < 0 ? -Math.PI / 2 : Math.PI / 2);
  let x, c;
  if (v < 7 / 16) { x = v; c = 0; }
  else if (v < 11 / 16) { x = (2 * v - 1) / (2 + v); c = 0.4636476090008061; }
  else if (v < 19 / 16) { x = (v - 1) / (1 + v); c = Math.PI / 4; }
  else if (v < 39 / 16) { x = (v - 1.5) / (1 + 1.5 * v); c = 0.982793723247329; }
  else { x = -1 / v; c = Math.PI / 2; }
  const s = x * x;
  const p = fused(fused(0.004706779342861492, s, 0.19232454640210858), s, 0.2965285988192392);
  const q = fused(fused(0.2993096999596597, s, 1.1107249999539955), s, 0.8895857968624323);
  const result = c - (p * (x * s) / q - x);
  return f(input < 0 ? -result : result);
}

const PI_FIXED = 0x3243f6a8885a308d313198a2e03707344a4093822299f31d0082efa98ec4e6c89452821e638d01377be5466cf34e90c6cc0ac29b7c97c50dd3f84d5b5b54709179216n;
const PI_HEAD = 1.5707963267341256, PI_TAIL = 6.077100506506192e-11;
function reduce(x, accurate = false) {
  if (x >= (accurate ? 20000000 : 16779436)) {
    const b = binary(x), exact = b.mantissa << BigInt(b.exponent + 528), halfPi = PI_FIXED >> 1n;
    const n = (exact + (halfPi >> 1n)) / halfPi, remainder = exact - n * halfPi;
    return { r: Number(remainder) * 2 ** -528, rr: 0, region: Number(n & 3n) };
  }
  const n = Math.trunc(fused(x, 0.6366197723675814, 0.5));
  let head = fused(-n, PI_HEAD, x), tail = n * PI_TAIL;
  let r = head - tail;
  if (accurate && Math.floor(Math.log2(x)) - Math.floor(Math.log2(Math.abs(r))) > 15) {
    const t = head; tail = n * 6.077100506303966e-11; head = t - tail;
    tail = fused(n, 2.0222662487959506e-21, -((t - head) - tail)); r = head - tail;
  }
  return { r, rr: (head - r) - tail, region: n & 3 };
}
function polynomial(x, coefficients) {
  let result = coefficients.at(-1);
  for (let i = coefficients.length - 2; i >= 0; i--) result = fused(result, x, coefficients[i]);
  return result;
}
const FAST_SIN = [-0.16666666666666666, 0.008333333333333333, -0.0001984126984126984, 2.7557319223985893e-6];
const FAST_COS = [0.041666666666666664, -0.0013888888888888887, 2.4801587301587298e-5, -2.755731922398589e-7];
function fastSin(r) { const z = r * r; return fused(r * z, polynomial(z, FAST_SIN), r); }
function fastCos(r) { const z = r * r; return fused(z * z, polynomial(z, FAST_COS), 1 - z * 0.5); }
function sinf(x) {
  x = f(x); const a = Math.abs(x); if (!Number.isFinite(x)) return NaN;
  if (a <= f(Math.PI / 4)) return a < 2 ** -13 ? x : a < 2 ** -7 ? f(fused(-(x * x * x), 1 / 6, x)) : f(fastSin(x));
  const { r, region } = reduce(a); let result = region & 1 ? fastCos(r) : fastSin(r);
  if (region >= 2) result = -result;
  return f(x < 0 ? -result : result);
}
function cosf(x) {
  x = f(x); const a = Math.abs(x); if (!Number.isFinite(x)) return NaN;
  if (a <= f(Math.PI / 4)) return a < 2 ** -13 ? 1 : a < 2 ** -7 ? f(fused(-x * 0.5, x, 1)) : f(fastCos(x));
  const { r, region } = reduce(a);
  const result = region & 1 ? fastSin(r) : fastCos(r);
  return f(region === 1 || region === 2 ? -result : result);
}
function tanCore(r) {
  const z = r * r;
  const numerator = fused(-0.017203248047148168, z, 0.3852960712639954);
  const denominator = fused(fused(0.01844239256901656, z, -0.5139650547885454), z, 1.1558882143468838);
  return fused(z * r, numerator / denominator, r);
}
function tanf(x) {
  x = f(x); const a = Math.abs(x); if (!Number.isFinite(x)) return NaN;
  if (a <= f(Math.PI / 4)) return a < 2 ** -26 ? x : a < 2 ** -13 ? f(fused(x * x * x, 1 / 3, x)) : f(tanCore(x));
  const { r, region } = reduce(a); let result = tanCore(r); if (region & 1) result = -1 / result;
  return f(x < 0 ? -result : result);
}
const PRECISE_SIN = [-0.16666666666666666, 0.00833333333333095, -0.00019841269836761127, 2.7557316103728802e-6, -2.5051132068021698e-8, 1.5918144304485914e-10];
const PRECISE_COS = [0.041666666666666664, -0.0013888888888887398, 2.4801587298767044e-5, -2.755731727234489e-7, 2.0876146382372144e-9, -1.138263981623609e-11];
function sin(x) {
  const a = Math.abs(x); if (!Number.isFinite(x)) return NaN;
  if (a < Math.PI / 4) return a < 2 ** -27 ? x : a < 2 ** -13 ? fused(-(x * x * x), 1 / 6, x) : fused(x * (x * x), polynomial(x * x, PRECISE_SIN), x);
  const { r, rr, region } = reduce(a, true), z = r * r;
  let result;
  if (region & 1) {
    const half = z * 0.5, t = 1 - half;
    const correction = fused(-r, rr, (1 - t) - half);
    result = fused(z * z, polynomial(z, PRECISE_COS), correction) + t;
  } else {
    const x3 = r * z;
    let correction = z * (rr * 0.5 - x3 * polynomial(z, PRECISE_SIN.slice(1))) - rr;
    correction = fused(-x3, PRECISE_SIN[0], correction); result = r - correction;
  }
  if (region >= 2) result = -result;
  return x < 0 ? -result : result;
}

module.exports = { asinf, acosf, atanf, sinf, cosf, tanf, sin, fused, ffma };
