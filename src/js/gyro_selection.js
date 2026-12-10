'use strict';

// Names for the gyro selection (gyro_to_use) on dual-gyro flight controllers.
// GYRO_HARDWARE_NAMES follows the firmware enum gyroSensor_e, as sent by MSP_GYRO_HARDWARE.
// Not the CLI table lookupTableGyroHardware, which swaps the first two entries.
const GyroSelection = (function () {
    const GYRO_HARDWARE_NAMES = [
        'NONE', 'AUTO', 'MPU6050', 'L3G4200D', 'MPU3050', 'L3GD20',
        'MPU6000', 'MPU6500', 'MPU9250', 'ICM20601', 'ICM20602', 'ICM20608G', 'ICM20649', 'ICM20689',
        'ICM42605', 'ICM42688P', 'BMI160', 'BMI270', 'IMUF9001', 'FAKE',
    ];
    const GYRO_AUTO = 1; // 0 NONE (not found) and 1 AUTO name no model

    function hardwareName(hardware) {
        if (hardware === undefined || hardware === null || hardware <= GYRO_AUTO) {
            return null;
        }
        return GYRO_HARDWARE_NAMES[hardware] || null;
    }

    // Labels for the options FIRST (0), SECOND (1) and BOTH (2).
    // hardware: [gyro 1, gyro 2] as gyroSensor_e values, or null when the FC does not report them.
    // fallback: the generic labels, used for a gyro whose model is unknown.
    // Two gyros of the same model get " 1" and " 2" after the name.
    function labels(hardware, fallback) {
        const result = fallback.slice();
        if (!hardware || hardware.length < 2) {
            return result;
        }
        const first = hardwareName(hardware[0]);
        const second = hardwareName(hardware[1]);
        const same = first && first === second;
        if (first) {
            result[0] = same ? first + ' 1' : first;
        }
        if (second) {
            result[1] = same ? second + ' 2' : second;
        }
        return result;
    }

    // Text for the detected gyro(s), shown on every board, single gyro included.
    // texts: { single, multi, unknown } i18n templates; single and multi take $1 = name, multi also $2 = number.
    function detectedText(hardware, texts) {
        if (!hardware || hardware.length === 0) {
            return null;
        }
        const name = function (value) {
            return hardwareName(value) || texts.unknown;
        };
        if (hardware.length === 1) {
            return texts.single.replace('$1', name(hardware[0]));
        }
        return hardware.map(function (value, index) {
            return texts.multi.replace('$2', index + 1).replace('$1', name(value));
        }).join(' · ');
    }

    return {
        GYRO_HARDWARE_NAMES: GYRO_HARDWARE_NAMES,
        hardwareName: hardwareName,
        labels: labels,
        detectedText: detectedText,
    };
})();
