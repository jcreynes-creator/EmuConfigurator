'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createContext, run } = require('./harness');

const ctx = createContext(['src/js/tuning_sliders.js']);
const TS = (expr) => JSON.parse(JSON.stringify(run(ctx, expr)));

const ONES = '{ master: 1, tracking: 1, damping: 1, driftWobble: 1, pitchTracking: 1, pitchDamping: 1 }';
const BASE = '[[50, 70, 28], [58, 70, 30], [60, 70, 5]]';

test('all sliders at 1.00 leave the PIDs unchanged', () => {
    assert.deepEqual(TS(`TuningSliders.computePids(${BASE}, ${ONES})`), [[50, 70, 28], [58, 70, 30], [60, 70, 5]]);
});

test('master scales P, I and D on every axis; damping scales D only', () => {
    const s = `Object.assign(${ONES}, { master: 1.1, damping: 1.2 })`;
    // roll D: 28 * 1.1 * 1.2 = 36.96 -> 37; yaw D: 5 * 1.32 = 6.6 -> 7
    assert.deepEqual(TS(`TuningSliders.computePids(${BASE}, ${s})`), [[55, 77, 37], [64, 77, 40], [66, 77, 7]]);
});

test('tracking scales P and I, drift-wobble only I', () => {
    const s = `Object.assign(${ONES}, { tracking: 1.2, driftWobble: 0.5 })`;
    assert.deepEqual(TS(`TuningSliders.computePids(${BASE}, ${s})`), [[60, 42, 28], [70, 42, 30], [72, 42, 5]]);
});

test('pitch sliders only touch the pitch axis', () => {
    const s = `Object.assign(${ONES}, { pitchTracking: 1.5, pitchDamping: 0.5 })`;
    assert.deepEqual(TS(`TuningSliders.computePids(${BASE}, ${s})`), [[50, 70, 28], [87, 105, 15], [60, 70, 5]]);
});

test('gains stay within the 0..200 range of the PID inputs', () => {
    const s = `Object.assign(${ONES}, { master: 1.5, tracking: 1.5 })`;
    const out = TS(`TuningSliders.computePids([[150, 190, 100], [0, 0, 0], [1, 1, 1]], ${s})`);
    assert.deepEqual(out[0], [200, 200, 150]);
    assert.deepEqual(out[1], [0, 0, 0]);
});

test('a filter cutoff of 0 (off) stays off, others are scaled and clamped', () => {
    assert.equal(TS('TuningSliders.computeCutoff(0, 1.5, 16000)'), 0);
    assert.equal(TS('TuningSliders.computeCutoff(115, 1.25, 16000)'), 144);
    assert.equal(TS('TuningSliders.computeCutoff(200, 1.5, 255)'), 255);
    assert.equal(TS('TuningSliders.computeCutoff(1, 0.5, 16000)'), 1);
});

test('every slider range is centred on 1.00 and the warning band sits inside it', () => {
    for (const def of TS('TuningSliders.PID_SLIDERS.concat(TuningSliders.FILTER_SLIDERS)')) {
        assert.ok(def.min < 1 && def.max > 1, def.key);
        assert.ok(Math.abs((1 - def.min) - (def.max - 1)) < 1e-9, def.key);
    }
    assert.equal(TS('TuningSliders.isOutsideSafeRange({ a: 1, b: 1.3 })'), false);
    assert.equal(TS('TuningSliders.isOutsideSafeRange({ a: 1, b: 1.35 })'), true);
    assert.equal(TS('TuningSliders.isOutsideSafeRange({ a: 0.65 })'), true);
});
