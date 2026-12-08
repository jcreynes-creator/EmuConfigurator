'use strict';
// Gyro selection labels. Names follow lookupTableGyroHardware in EmuFlight settings.c.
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
    assert.strictEqual(run(ctx, 'GyroSelection.GYRO_HARDWARE_NAMES.length'), 20);
});

test('two different gyros show their names', () => {
    assert.deepStrictEqual(labels([15, 6]), ['ICM42688P', 'MPU6000', 'Both gyros']);
});

test('two gyros of the same model get 1 and 2', () => {
    assert.deepStrictEqual(labels([15, 15]), ['ICM42688P 1', 'ICM42688P 2', 'Both gyros']);
});

test('a missing or unknown gyro keeps the generic label', () => {
    assert.deepStrictEqual(labels([15, 1]), ['ICM42688P', 'Second gyro', 'Both gyros']);
    assert.deepStrictEqual(labels([0, 99]), FALLBACK);
});

test('no hardware report keeps all generic labels', () => {
    assert.deepStrictEqual(labels(null), FALLBACK);
    assert.deepStrictEqual(labels([15]), FALLBACK);
});
