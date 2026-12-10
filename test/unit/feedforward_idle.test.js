'use strict';
// MSP_FEEDFORWARD_IDLE (158) / MSP_SET_FEEDFORWARD_IDLE (159), API 1.55.4, from
// jcreynes-creator/EmuFlight 8a5d232 src/main/interface/msp.c:
//   u16 f_roll, u16 f_pitch, u16 f_yaw, u8 transition, u8 averaging, u8 smooth_factor,
//   u8 jitter_factor, u8 boost, u8 max_rate_limit, u8 dyn_idle_min_rpm, u8 dyn_idle_p_gain,
//   u8 dyn_idle_i_gain, u8 dyn_idle_d_gain, u8 dyn_idle_max_increase, u8 dyn_idle_start_increase,
//   then (reply only) u8 flags: bit0 feedforward built in, bit1 dynamic idle built in.
const test = require('node:test');
const assert = require('node:assert');
const { createContext, run } = require('./harness');

const FILES = ['libraries/semver.js', 'src/js/injected_methods.js', 'src/js/msp/MSPCodes.js',
    'src/js/msp/MSPHelper.js', 'src/js/feedforward_idle.js'];
// F 120/130/0x0190(400), transition 50, averaging 2, smooth 25, jitter 7, boost 15, rate 90,
// min rpm 30, P 50, I 50, D 50, max 150, start 50, flags 3
const REPLY = [120, 0, 130, 0, 0x90, 0x01, 50, 2, 25, 7, 15, 90, 30, 50, 50, 50, 150, 50, 3];

function context() {
    return createContext(FILES, { MSP: {}, CONFIG: { apiVersion: '1.55.4' }, FEEDFORWARD_IDLE: { supported: false } });
}

function decode(ctx, bytes, unsupported) {
    ctx.bytes = Uint8Array.from(bytes);
    ctx.unsupported = !!unsupported;
    run(ctx, `new MspHelper().process_data({ code: MSPCodes.MSP_FEEDFORWARD_IDLE, dataView: new DataView(bytes.buffer),
        crcError: false, unsupported: unsupported, callbacks: [] });`);
    return JSON.parse(run(ctx, 'JSON.stringify(FEEDFORWARD_IDLE)'));
}

test('codes match the firmware numbers', () => {
    const ctx = context();
    assert.strictEqual(run(ctx, 'MSPCodes.MSP_FEEDFORWARD_IDLE'), 158);
    assert.strictEqual(run(ctx, 'MSPCodes.MSP_SET_FEEDFORWARD_IDLE'), 159);
});

test('decodes the 19-byte reply', () => {
    const v = decode(context(), REPLY);
    assert.strictEqual(v.supported, true);
    assert.deepStrictEqual([v.f_roll, v.f_pitch, v.f_yaw], [120, 130, 400]);
    assert.deepStrictEqual([v.transition, v.averaging, v.smooth_factor, v.jitter_factor, v.boost, v.max_rate_limit],
        [50, 2, 25, 7, 15, 90]);
    assert.deepStrictEqual([v.dyn_idle_min_rpm, v.dyn_idle_p_gain, v.dyn_idle_i_gain, v.dyn_idle_d_gain,
        v.dyn_idle_max_increase, v.dyn_idle_start_increase], [30, 50, 50, 50, 150, 50]);
    assert.strictEqual(v.flags, 3);
});

test('a short or unsupported reply hides the section', () => {
    assert.strictEqual(decode(context(), REPLY.slice(0, 18)).supported, false);
    assert.strictEqual(decode(context(), [], true).supported, false);
});

test('encode round-trips the first 18 bytes, without the flags', () => {
    const ctx = context();
    decode(ctx, REPLY);
    const out = Array.from(run(ctx, 'new MspHelper().crunch(MSPCodes.MSP_SET_FEEDFORWARD_IDLE)'));
    assert.deepStrictEqual(out, REPLY.slice(0, 18));
});

test('clamp keeps values inside the firmware ranges', () => {
    const ctx = context();
    const clamp = (name, value) => run(ctx, `FeedforwardIdle.clamp(FeedforwardIdle.FIELDS.find(f => f.name === '${name}'), ${value}, -1)`);
    assert.strictEqual(clamp('f_roll', 2500), 2000);
    assert.strictEqual(clamp('dyn_idle_p_gain', 0), 1);
    assert.strictEqual(clamp('dyn_idle_max_increase', 3), 10);
    assert.strictEqual(clamp('averaging', 7), 3);
    assert.strictEqual(clamp('transition', 'NaN'), -1);
    assert.strictEqual(clamp('transition', 49.6), 50);
});

test('the field list covers the 18 writable bytes in wire order', () => {
    const ctx = context();
    const names = Array.from(run(ctx, 'FeedforwardIdle.FIELDS.map(f => f.name)'));
    assert.strictEqual(names.length, 15); // 3 u16 + 12 u8 = 18 bytes
    assert.deepStrictEqual(names.slice(0, 4), ['f_roll', 'f_pitch', 'f_yaw', 'transition']);
    assert.strictEqual(names[names.length - 1], 'dyn_idle_start_increase');
});

test('global dynamic idle gain writes P, I and D together', () => {
    const ctx = context();
    run(ctx, 'var v = { dyn_idle_p_gain: 50, dyn_idle_i_gain: 60, dyn_idle_d_gain: 0 };');
    assert.strictEqual(run(ctx, 'FeedforwardIdle.gainsEqual(v)'), false);
    run(ctx, 'FeedforwardIdle.applyGlobalGain(v, 80);');
    assert.deepStrictEqual(JSON.parse(run(ctx, 'JSON.stringify(v)')), { dyn_idle_p_gain: 80, dyn_idle_i_gain: 80, dyn_idle_d_gain: 80 });
    assert.strictEqual(run(ctx, 'FeedforwardIdle.gainsEqual(v)'), true);
});

test('dynamic idle replaces the DShot idle value only with all firmware conditions met', () => {
    const ctx = context();
    run(ctx, 'var on = { supported: true, flags: 3, dyn_idle_min_rpm: 30 };');
    const replaces = (expr, bidir, dshot, is3d) => run(ctx, `FeedforwardIdle.replacesDshotIdle(${expr}, ${bidir}, ${dshot}, ${is3d})`);
    assert.strictEqual(replaces('on', true, true, false), true);
    assert.strictEqual(replaces('on', false, true, false), false);   // bidirectional DShot off
    assert.strictEqual(replaces('on', true, false, false), false);   // not a DShot protocol
    assert.strictEqual(replaces('on', true, true, true), false);     // 3D
    assert.strictEqual(replaces('Object.assign({}, on, { dyn_idle_min_rpm: 0 })', true, true, false), false);
    assert.strictEqual(replaces('Object.assign({}, on, { flags: 1 })', true, true, false), false); // not built in
    assert.strictEqual(replaces('Object.assign({}, on, { supported: false })', true, true, false), false);
});
