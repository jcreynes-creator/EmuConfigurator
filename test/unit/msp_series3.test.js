'use strict';
// MSP API 1.55.5, from jcreynes-creator/EmuFlight 1e69e93 src/main/interface/msp.c:
// MSP_RX_CONFIG (44) / MSP_SET_RX_CONFIG (45): after sbus_baud_fast, u8 usb type, then the Betaflight
//   RC smoothing bytes: u8 auto_factor_rpy, u8 auto_factor_throttle, u8 setpoint_cutoff,
//   u8 throttle_cutoff, u8 feedforward_cutoff. The set reads them when >= 5 bytes remain.
// MSP_BLACKBOX_CONFIG (80) / MSP_SET_BLACKBOX_CONFIG (81): after p_ratio, u8 sample_rate (0),
//   u32 fields_disabled_mask. The set reads them when >= 5 bytes remain.
const test = require('node:test');
const assert = require('node:assert');
const { createContext, run } = require('./harness');

const FILES = ['libraries/semver.js', 'src/js/injected_methods.js', 'src/js/msp/MSPCodes.js',
    'src/js/msp/MSPHelper.js', 'src/js/blackbox_fields.js'];

const GATES = { RC_SMOOTHING_BF_API_VERSION: '1.55.5', BLACKBOX_FIELDS_API_VERSION: '1.55.5' };

// provider 9, max 1900 (0x076C), mid 1500 (0x05DC), min 1100 (0x044C), sat 0, cinematic 0,
// rx_min 885 (0x0375), rx_max 2115 (0x0843), interp 2, interval 19, airmode 1025 (0x0401),
// spi proto 0, spi id 0, spi ch 0, fpv 0, channels 2, type 2, input cutoff 0, 0, input type 1, 0,
// sbus fast 0, usb type 1, auto 45, auto thr 20, setpoint 0, throttle 40, ff 33
const RX_HEAD = [9, 0x6C, 0x07, 0xDC, 0x05, 0x4C, 0x04, 0, 0, 0x75, 0x03, 0x43, 0x08, 2, 19, 0x01, 0x04,
    0, 0, 0, 0, 0, 0, 0, 2, 2, 0, 0, 1, 0, 0];
const RX_REPLY = RX_HEAD.concat([1, 45, 20, 0, 40, 33]);

function context(apiVersion, extra) {
    return createContext(FILES, Object.assign({ MSP: {}, CONFIG: { apiVersion }, i18n: {} }, GATES, extra));
}

function decode(ctx, code, bytes, name) {
    ctx.bytes = Uint8Array.from(bytes);
    run(ctx, `new MspHelper().process_data({ code: MSPCodes.${code}, dataView: new DataView(bytes.buffer),
        crcError: false, unsupported: false, callbacks: [] });`);
    return JSON.parse(run(ctx, `JSON.stringify(${name})`));
}

function encode(ctx, code) {
    run(ctx, `var out = new MspHelper().crunch(MSPCodes.${code});`);
    return Array.from(run(ctx, 'Array.from(out)'));
}

test('codes match the firmware numbers', () => {
    const ctx = context('1.55.5');
    assert.deepStrictEqual([run(ctx, 'MSPCodes.MSP_RX_CONFIG'), run(ctx, 'MSPCodes.MSP_SET_RX_CONFIG'),
        run(ctx, 'MSPCodes.MSP_BLACKBOX_CONFIG'), run(ctx, 'MSPCodes.MSP_SET_BLACKBOX_CONFIG')], [44, 45, 80, 81]);
});

test('RX_CONFIG 1.55.5 reply: usb type then the Betaflight smoothing bytes', () => {
    const rx = decode(context('1.55.5', { RX_CONFIG: {} }), 'MSP_RX_CONFIG', RX_REPLY, 'RX_CONFIG');
    assert.strictEqual(rx.rcSmoothingType, 2);
    assert.strictEqual(rx.rcSmoothingInputType, 1);
    assert.strictEqual(rx.sbus_baud_fast, 0);
    assert.strictEqual(rx.usbType, 1);
    assert.deepStrictEqual([rx.rcSmoothingAutoFactor, rx.rcSmoothingAutoFactorThrottle, rx.rcSmoothingSetpointCutoff,
        rx.rcSmoothingThrottleCutoff, rx.rcSmoothingFeedforwardCutoff], [45, 20, 0, 40, 33]);
});

test('RX_CONFIG set round-trips to the same bytes the firmware sent (37 bytes)', () => {
    const ctx = context('1.55.5', { RX_CONFIG: {} });
    decode(ctx, 'MSP_RX_CONFIG', RX_REPLY, 'RX_CONFIG');
    const out = encode(ctx, 'MSP_SET_RX_CONFIG');
    assert.strictEqual(out.length, 37);
    // the firmware writes airModeActivateThreshold*10+1000 and reads it back the same way, so a round trip is exact
    assert.deepStrictEqual(out, RX_REPLY);
});

test('RX_CONFIG on 1.55.4 neither reads nor sends the new bytes', () => {
    const ctx = context('1.55.4', { RX_CONFIG: { rcSmoothingAutoFactor: 30 } });
    const rx = decode(ctx, 'MSP_RX_CONFIG', RX_HEAD.concat([0]), 'RX_CONFIG');
    assert.strictEqual(rx.rcSmoothingAutoFactor, 30);
    assert.strictEqual(rx.usbType, undefined);
    assert.strictEqual(encode(ctx, 'MSP_SET_RX_CONFIG').length, RX_HEAD.length);
});

test('RX_CONFIG 1.55.5 reply cut short keeps the defaults instead of reading past the end', () => {
    const ctx = context('1.55.5', { RX_CONFIG: { rcSmoothingAutoFactor: 30 } });
    const rx = decode(ctx, 'MSP_RX_CONFIG', RX_HEAD.concat([1, 45]), 'RX_CONFIG');
    assert.strictEqual(rx.rcSmoothingAutoFactor, 30);
});

// supported 1, device 1, rate num 1, denom 2, p_ratio 32 (0x0020), sample rate 0, mask 0x2081 (PID, GYRO, RPM off)
const BB_REPLY = [1, 1, 1, 2, 0x20, 0x00, 0, 0x81, 0x20, 0x00, 0x00];

test('BLACKBOX_CONFIG 1.55.5 decodes the field mask and sends it back', () => {
    const ctx = context('1.55.5', { BLACKBOX: {} });
    const bb = decode(ctx, 'MSP_BLACKBOX_CONFIG', BB_REPLY, 'BLACKBOX');
    assert.strictEqual(bb.fieldsSupported, true);
    assert.strictEqual(bb.fieldsDisabledMask, 0x2081);
    assert.strictEqual(bb.blackboxPDenom, 32);
    // set layout: device, rate num, rate denom, u16 p_ratio, u8 sample rate, u32 mask
    assert.deepStrictEqual(encode(ctx, 'MSP_SET_BLACKBOX_CONFIG'), [1, 1, 2, 0x20, 0x00, 0, 0x81, 0x20, 0x00, 0x00]);
});

test('BLACKBOX_CONFIG from older firmware: no field selection, set stays 5 bytes', () => {
    const ctx = context('1.55.4', { BLACKBOX: {} });
    const bb = decode(ctx, 'MSP_BLACKBOX_CONFIG', BB_REPLY.slice(0, 6), 'BLACKBOX');
    assert.strictEqual(bb.fieldsSupported, false);
    assert.strictEqual(encode(ctx, 'MSP_SET_BLACKBOX_CONFIG').length, 5);
});

test('field bits follow EmuFlight (GYROUNFILT 12, RPM 13), not Betaflight', () => {
    const ctx = context('1.55.5');
    const fields = JSON.parse(run(ctx, 'JSON.stringify(BlackboxFields.FIELDS)'));
    const bit = name => fields.find(f => f.name === name).bit;
    assert.strictEqual(fields.length, 14);
    assert.strictEqual(bit('PID'), 0);
    assert.strictEqual(bit('DEBUG'), 9);
    assert.strictEqual(bit('MOTOR'), 10);
    assert.strictEqual(bit('GYROUNFILT'), 12);
    assert.strictEqual(bit('RPM'), 13);
});

test('setLogged clears or sets one bit and never sets bits the firmware does not have', () => {
    const ctx = context('1.55.5');
    assert.strictEqual(run(ctx, 'BlackboxFields.setLogged(0, 13, false)'), 0x2000);
    assert.strictEqual(run(ctx, 'BlackboxFields.setLogged(0x2081, 0, true)'), 0x2080);
    assert.strictEqual(run(ctx, 'BlackboxFields.setLogged(0xFFFFFFFF, 7, true)'), 0x3F7F);
    assert.strictEqual(run(ctx, 'BlackboxFields.isLogged(0x2081, 7)'), false);
    assert.strictEqual(run(ctx, 'BlackboxFields.isLogged(0x2081, 8)'), true);
});
