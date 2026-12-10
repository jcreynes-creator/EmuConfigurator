'use strict';
// Gyro selection labels. Values follow the firmware enum gyroSensor_e (0 NONE, 1 AUTO, ...),
// as sent by MSP_GYRO_HARDWARE (157, API 1.55.3) in jcreynes-creator/EmuFlight d9c7902.
const test = require('node:test');
const assert = require('node:assert');
const { createContext, run } = require('./harness');

const ctx = createContext(['src/js/gyro_selection.js']);
const FALLBACK = ['First gyro', 'Second gyro', 'Both gyros'];
const labels = (hw) => Array.from(run(ctx, `GyroSelection.labels(${JSON.stringify(hw)}, ${JSON.stringify(FALLBACK)})`));

test('table indices match the firmware enum', () => {
    assert.strictEqual(run(ctx, 'GyroSelection.GYRO_HARDWARE_NAMES[6]'), 'MPU6000');
    assert.strictEqual(run(ctx, 'GyroSelection.GYRO_HARDWARE_NAMES[15]'), 'ICM42688P');
    assert.strictEqual(run(ctx, 'GyroSelection.GYRO_HARDWARE_NAMES[17]'), 'BMI270');
    assert.strictEqual(run(ctx, 'GyroSelection.GYRO_HARDWARE_NAMES[0]'), 'NONE');
    assert.strictEqual(run(ctx, 'GyroSelection.GYRO_HARDWARE_NAMES[18]'), 'IMUF9001');
    assert.strictEqual(run(ctx, 'GyroSelection.GYRO_HARDWARE_NAMES.length'), 20);
});

test('two different gyros show their names', () => {
    assert.deepStrictEqual(labels([15, 6]), ['ICM42688P', 'MPU6000', 'Both gyros']);
});

test('two gyros of the same model get 1 and 2', () => {
    assert.deepStrictEqual(labels([15, 15]), ['ICM42688P 1', 'ICM42688P 2', 'Both gyros']);
});

test('a missing or unknown gyro keeps the generic label', () => {
    assert.deepStrictEqual(labels([15, 0]), ['ICM42688P', 'Second gyro', 'Both gyros']);
    assert.deepStrictEqual(labels([1, 15]), ['First gyro', 'ICM42688P', 'Both gyros']);
    assert.deepStrictEqual(labels([0, 99]), FALLBACK);
});

test('no hardware report keeps all generic labels', () => {
    assert.deepStrictEqual(labels(null), FALLBACK);
    assert.deepStrictEqual(labels([15]), FALLBACK);
});

function decode(bytes, unsupported) {
    const c = createContext(['libraries/semver.js', 'src/js/injected_methods.js', 'src/js/msp/MSPCodes.js', 'src/js/msp/MSPHelper.js'],
        { MSP: {}, CONFIG: { apiVersion: '1.55.3' }, GYRO_HARDWARE: [9] });
    c.bytes = Uint8Array.from(bytes);
    c.unsupported = !!unsupported;
    run(c, `new MspHelper().process_data({ code: MSPCodes.MSP_GYRO_HARDWARE, dataView: new DataView(bytes.buffer),
        crcError: false, unsupported: unsupported, callbacks: [] });`);
    return Array.from(run(c, 'GYRO_HARDWARE'));
}

test('MSP_GYRO_HARDWARE is 157 and decodes count then one byte per gyro', () => {
    const c = createContext(['src/js/msp/MSPCodes.js']);
    assert.strictEqual(run(c, 'MSPCodes.MSP_GYRO_HARDWARE'), 157);
    assert.deepStrictEqual(decode([2, 15, 6]), [15, 6]);
    assert.deepStrictEqual(decode([1, 17]), [17]);
});

test('a truncated or unsupported reply does not invent gyros', () => {
    assert.deepStrictEqual(decode([2, 15]), [15]);
    assert.deepStrictEqual(decode([]), []);
    assert.deepStrictEqual(decode([], true), []);
});

// Detected gyro text, shown on single-gyro boards too
const TEXTS = { single: 'Detected gyro: $1', multi: 'Gyro $2: $1', unknown: 'not detected' };
const detected = (hw) => run(ctx, `GyroSelection.detectedText(${JSON.stringify(hw)}, ${JSON.stringify(TEXTS)})`);

test('detectedText names the single gyro (BMI270 = 17)', () => {
    assert.strictEqual(detected([17]), 'Detected gyro: BMI270');
});

test('detectedText numbers two gyros and marks a missing one', () => {
    assert.strictEqual(detected([15, 7]), 'Gyro 1: ICM42688P · Gyro 2: MPU6500');
    assert.strictEqual(detected([6, 0]), 'Gyro 1: MPU6000 · Gyro 2: not detected');
});

test('detectedText is null when the FC reports no gyro list (API < 1.55.3)', () => {
    assert.strictEqual(detected([]), null);
    assert.strictEqual(detected(null), null);
});

test('detectedText does not name AUTO (1) or an out-of-table value', () => {
    assert.strictEqual(detected([1]), 'Detected gyro: not detected');
    assert.strictEqual(detected([200]), 'Detected gyro: not detected');
});
