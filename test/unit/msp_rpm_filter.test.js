'use strict';
// MSP_RPM_FILTER_CONFIG (236) / MSP_SET_RPM_FILTER_CONFIG (237), MSP API 1.55.1.
// Layout from jcreynes-creator/EmuFlight a86576d, src/main/interface/msp.c:
//   u8 dshot_bidir, u8 motor_poles, u8 harmonics, u8 notch_min_hz, u16 notch_q (Q x 100), u16 lpf_hz
//   then, read only: u8 bidir_active, u8 filter_active
const test = require('node:test');
const assert = require('node:assert');
const { createContext, run } = require('./harness');

const FILES = ['libraries/semver.js', 'src/js/injected_methods.js', 'src/js/msp/MSPCodes.js', 'src/js/msp/MSPHelper.js'];

function freshConfig() {
    return {
        supported: false, dshot_bidir: 0, motor_poles: 14, harmonics: 3, notch_min_hz: 100,
        notch_q: 500, lpf_hz: 150, bidir_active: 0, filter_active: 0,
    };
}

function decode(bytes, unsupported) {
    const ctx = createContext(FILES, {
        MSP: {}, CONFIG: { apiVersion: '1.55.1' }, RPM_FILTER_CONFIG: freshConfig(),
        MOTOR_TELEMETRY_DATA: { rpm: [], invalidPercent: [] },
    });
    ctx.bytes = Uint8Array.from(bytes);
    ctx.unsupported = !!unsupported;
    run(ctx, `new MspHelper().process_data({
        code: MSPCodes.MSP_RPM_FILTER_CONFIG, dataView: new DataView(bytes.buffer),
        crcError: false, unsupported: unsupported, callbacks: [] });`);
    return run(ctx, 'RPM_FILTER_CONFIG');
}

test('MSP codes match the firmware numbers', () => {
    const ctx = createContext(['src/js/msp/MSPCodes.js']);
    assert.strictEqual(run(ctx, 'MSPCodes.MSP_RPM_FILTER_CONFIG'), 236);
    assert.strictEqual(run(ctx, 'MSPCodes.MSP_SET_RPM_FILTER_CONFIG'), 237);
    assert.strictEqual(run(ctx, 'MSPCodes.MSP_MOTOR_TELEMETRY'), 139);
});

test('decodes a full 236 reply, little-endian u16 fields', () => {
    // bidir 1, poles 12, harmonics 2, min 80 Hz, Q 750 (0x02EE), lpf 300 (0x012C), active 1, filter 1
    const cfg = decode([1, 12, 2, 80, 0xEE, 0x02, 0x2C, 0x01, 1, 1]);
    assert.strictEqual(cfg.supported, true);
    assert.strictEqual(cfg.dshot_bidir, 1);
    assert.strictEqual(cfg.motor_poles, 12);
    assert.strictEqual(cfg.harmonics, 2);
    assert.strictEqual(cfg.notch_min_hz, 80);
    assert.strictEqual(cfg.notch_q, 750);
    assert.strictEqual(cfg.lpf_hz, 300);
    assert.strictEqual(cfg.bidir_active, 1);
    assert.strictEqual(cfg.filter_active, 1);
});

test('an "unsupported" reply (non-H7 firmware) hides the feature', () => {
    assert.strictEqual(decode([], true).supported, false);
});

test('a short reply is not taken as support and leaves the defaults', () => {
    const cfg = decode([1, 12, 2, 80]);
    assert.strictEqual(cfg.supported, false);
    assert.strictEqual(cfg.dshot_bidir, 0);
    assert.strictEqual(cfg.motor_poles, 14);
});

test('encodes 237 with the writable fields only', () => {
    const cfg = freshConfig();
    Object.assign(cfg, { dshot_bidir: 1, motor_poles: 14, harmonics: 3, notch_min_hz: 200, notch_q: 3000, lpf_hz: 500, bidir_active: 1 });
    const ctx = createContext(FILES, { MSP: {}, CONFIG: { apiVersion: '1.55.1' }, RPM_FILTER_CONFIG: cfg });
    const out = Array.from(run(ctx, 'new MspHelper().crunch(MSPCodes.MSP_SET_RPM_FILTER_CONFIG)'));
    assert.deepStrictEqual(out, [1, 14, 3, 200, 0xB8, 0x0B, 0xF4, 0x01]);
});

test('decodes motor telemetry RPM and invalid percentage', () => {
    const ctx = createContext(FILES, {
        MSP: {}, CONFIG: { apiVersion: '1.55.1' }, RPM_FILTER_CONFIG: freshConfig(),
        MOTOR_TELEMETRY_DATA: { rpm: [], invalidPercent: [] },
    });
    const motor = (rpm, invalid) => [rpm & 0xFF, (rpm >> 8) & 0xFF, (rpm >> 16) & 0xFF, (rpm >>> 24) & 0xFF,
        invalid & 0xFF, invalid >> 8, 0, 0, 0, 0, 0, 0, 0];
    ctx.bytes = Uint8Array.from([2].concat(motor(21000, 150), motor(70000, 0)));
    run(ctx, `new MspHelper().process_data({
        code: MSPCodes.MSP_MOTOR_TELEMETRY, dataView: new DataView(bytes.buffer),
        crcError: false, unsupported: false, callbacks: [] });`);
    assert.deepStrictEqual(Array.from(run(ctx, 'MOTOR_TELEMETRY_DATA.rpm')), [21000, 70000]);
    assert.deepStrictEqual(Array.from(run(ctx, 'MOTOR_TELEMETRY_DATA.invalidPercent')), [1.5, 0]);
});
