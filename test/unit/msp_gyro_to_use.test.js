'use strict';
// MSP_ADVANCED_CONFIG tail after motorPoleCount, from EmuFlight src/main/interface/msp.c:
//   u8 motorPwmInversion, u8 gyro_to_use, u8 gyro_high_fsr, u8 gyroMovementCalibrationThreshold,
//   u16 gyroCalibrationDuration, u16 gyro_offset_yaw, u8 checkOverflow
// The SET handler reads the same fields back, the gyro block only when 8 bytes remain.
const test = require('node:test');
const assert = require('node:assert');
const { createContext, run } = require('./harness');

const FILES = ['libraries/semver.js', 'src/js/injected_methods.js', 'src/js/msp/MSPCodes.js', 'src/js/msp/MSPHelper.js'];
const HEAD = [1, 2, 0, 6, 0xE0, 0x01, 0xC2, 0x01, 0]; // denoms, unsynced, DSHOT600, 480 Hz, idle 4.50 %, 32k off
const POLES = [14];
const TAIL = [0, 1, 0, 48, 0x7D, 0x00, 0x00, 0x00, 2]; // inversion 0, gyro 2nd, fsr 0, thr 48, 125, 0, overflow 2

function decode(bytes, apiVersion) {
    const ctx = createContext(FILES, {
        MSP: {}, CONFIG: { apiVersion: apiVersion || '1.55.0' },
        PID_ADVANCED_CONFIG: { gyroToUseSupported: false },
    });
    ctx.bytes = Uint8Array.from(bytes);
    run(ctx, `new MspHelper().process_data({ code: MSPCodes.MSP_ADVANCED_CONFIG,
        dataView: new DataView(bytes.buffer), crcError: false, unsupported: false, callbacks: [] });`);
    return ctx;
}

test('decodes gyro_to_use when the FC sends the gyro block', () => {
    const ctx = decode(HEAD.concat(POLES, TAIL));
    const cfg = run(ctx, 'PID_ADVANCED_CONFIG');
    assert.strictEqual(cfg.gyroToUseSupported, true);
    assert.strictEqual(cfg.motorPoleCount, 14);
    assert.strictEqual(cfg.gyroToUse, 1);
    assert.strictEqual(cfg.gyroMovementCalibThreshold, 48);
    assert.strictEqual(cfg.gyroCalibDuration, 125);
    assert.strictEqual(cfg.gyroCheckOverflow, 2);
});

test('a reply that stops after motorPoleCount hides the selection', () => {
    const ctx = decode(HEAD.concat(POLES));
    assert.strictEqual(run(ctx, 'PID_ADVANCED_CONFIG.gyroToUseSupported'), false);
});

test('a truncated gyro block is not taken as support', () => {
    const ctx = decode(HEAD.concat(POLES, TAIL.slice(0, 5)));
    assert.strictEqual(run(ctx, 'PID_ADVANCED_CONFIG.gyroToUseSupported'), false);
});

test('encode echoes the block with the new gyro choice, other fields unchanged', () => {
    const ctx = decode(HEAD.concat(POLES, TAIL));
    run(ctx, 'PID_ADVANCED_CONFIG.gyroToUse = 2;');
    const out = Array.from(run(ctx, 'new MspHelper().crunch(MSPCodes.MSP_SET_ADVANCED_CONFIG)'));
    const expectedTail = TAIL.slice();
    expectedTail[1] = 2;
    assert.deepStrictEqual(out, HEAD.concat(POLES, expectedTail));
});

test('encode without the block stops after motorPoleCount', () => {
    const ctx = decode(HEAD.concat(POLES));
    const out = Array.from(run(ctx, 'new MspHelper().crunch(MSPCodes.MSP_SET_ADVANCED_CONFIG)'));
    assert.deepStrictEqual(out, HEAD.concat(POLES));
});
