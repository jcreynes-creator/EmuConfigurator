'use strict';

// Motor positions and spin directions for the multirotor mixers, used by the motor order and
// motor direction assistants of the Motors tab.
//
// The tables are the motor mixer tables of the EmuFlight firmware (src/main/flight/mixer.c),
// copied as { roll, pitch, yaw } per motor, keyed by the mixer number (MIXER_CONFIG.mixer,
// the mixerMode_e value, which is the mixerList index + 1).
// Position on the drawing: x = -roll (right is positive), y = pitch (rear is positive, so it
// is drawn lower). Spin direction: yaw -1 is clockwise and yaw +1 counter-clockwise seen from
// above, with props-in (MIXER_CONFIG.reverseMotorDir = 0). Reversed motor direction swaps them.
// Mixers driven only by servos, or whose motor table is not fixed (custom), are left out.
const MotorLayout = (function () {
    const C30 = 0.866025;
    const S45 = 0.707107;
    const T22 = 0.414178;

    // Coaxial motors share a position. The lower motor (second half of the table) is drawn
    // shifted so that both stay clickable.
    const COAX_SHIFT = 0.35;

    const tables = {
        1: [ // Tricopter
            { roll: 0, pitch: 1.333333, yaw: 0, name: 'REAR' },
            { roll: -1, pitch: -0.666667, yaw: 0, name: 'RIGHT' },
            { roll: 1, pitch: -0.666667, yaw: 0, name: 'LEFT' },
        ],
        2: [ // Quad +
            { roll: 0, pitch: 1, yaw: -1, name: 'REAR' },
            { roll: -1, pitch: 0, yaw: 1, name: 'RIGHT' },
            { roll: 1, pitch: 0, yaw: 1, name: 'LEFT' },
            { roll: 0, pitch: -1, yaw: -1, name: 'FRONT' },
        ],
        3: [ // Quad X
            { roll: -1, pitch: 1, yaw: -1, name: 'REAR_R' },
            { roll: -1, pitch: -1, yaw: 1, name: 'FRONT_R' },
            { roll: 1, pitch: 1, yaw: 1, name: 'REAR_L' },
            { roll: 1, pitch: -1, yaw: -1, name: 'FRONT_L' },
        ],
        6: [ // Y6
            { roll: 0, pitch: 1.333333, yaw: 1, name: 'REAR' },
            { roll: -1, pitch: -0.666667, yaw: -1, name: 'RIGHT' },
            { roll: 1, pitch: -0.666667, yaw: -1, name: 'LEFT' },
            { roll: 0, pitch: 1.333333, yaw: -1, name: 'UNDER_REAR', coax: true },
            { roll: -1, pitch: -0.666667, yaw: 1, name: 'UNDER_RIGHT', coax: true },
            { roll: 1, pitch: -0.666667, yaw: 1, name: 'UNDER_LEFT', coax: true },
        ],
        7: [ // Hex +
            { roll: -C30, pitch: 0.5, yaw: 1, name: 'REAR_R' },
            { roll: -C30, pitch: -0.5, yaw: -1, name: 'FRONT_R' },
            { roll: C30, pitch: 0.5, yaw: 1, name: 'REAR_L' },
            { roll: C30, pitch: -0.5, yaw: -1, name: 'FRONT_L' },
            { roll: 0, pitch: -1, yaw: 1, name: 'FRONT' },
            { roll: 0, pitch: 1, yaw: -1, name: 'REAR' },
        ],
        9: [ // Y4
            { roll: 0, pitch: 1, yaw: -1, name: 'REAR_TOP' },
            { roll: -1, pitch: -1, yaw: 0, name: 'FRONT_R' },
            { roll: 0, pitch: 1, yaw: 1, name: 'REAR_BOTTOM', coax: true },
            { roll: 1, pitch: -1, yaw: 0, name: 'FRONT_L' },
        ],
        10: [ // Hex X
            { roll: -0.5, pitch: C30, yaw: 1, name: 'REAR_R' },
            { roll: -0.5, pitch: -C30, yaw: 1, name: 'FRONT_R' },
            { roll: 0.5, pitch: C30, yaw: -1, name: 'REAR_L' },
            { roll: 0.5, pitch: -C30, yaw: -1, name: 'FRONT_L' },
            { roll: -1, pitch: 0, yaw: -1, name: 'RIGHT' },
            { roll: 1, pitch: 0, yaw: 1, name: 'LEFT' },
        ],
        11: [ // Octo X8
            { roll: -1, pitch: 1, yaw: -1, name: 'REAR_R' },
            { roll: -1, pitch: -1, yaw: 1, name: 'FRONT_R' },
            { roll: 1, pitch: 1, yaw: 1, name: 'REAR_L' },
            { roll: 1, pitch: -1, yaw: -1, name: 'FRONT_L' },
            { roll: -1, pitch: 1, yaw: 1, name: 'UNDER_REAR_R', coax: true },
            { roll: -1, pitch: -1, yaw: -1, name: 'UNDER_FRONT_R', coax: true },
            { roll: 1, pitch: 1, yaw: -1, name: 'UNDER_REAR_L', coax: true },
            { roll: 1, pitch: -1, yaw: 1, name: 'UNDER_FRONT_L', coax: true },
        ],
        12: [ // Octo Flat +
            { roll: S45, pitch: -S45, yaw: 1, name: 'FRONT_L' },
            { roll: -S45, pitch: -S45, yaw: 1, name: 'FRONT_R' },
            { roll: -S45, pitch: S45, yaw: 1, name: 'REAR_R' },
            { roll: S45, pitch: S45, yaw: 1, name: 'REAR_L' },
            { roll: 0, pitch: -1, yaw: -1, name: 'FRONT' },
            { roll: -1, pitch: 0, yaw: -1, name: 'RIGHT' },
            { roll: 0, pitch: 1, yaw: -1, name: 'REAR' },
            { roll: 1, pitch: 0, yaw: -1, name: 'LEFT' },
        ],
        13: [ // Octo Flat X
            { roll: 1, pitch: -T22, yaw: 1, name: 'MIDFRONT_L' },
            { roll: -T22, pitch: -1, yaw: 1, name: 'FRONT_R' },
            { roll: -1, pitch: T22, yaw: 1, name: 'MIDREAR_R' },
            { roll: T22, pitch: 1, yaw: 1, name: 'REAR_L' },
            { roll: T22, pitch: -1, yaw: -1, name: 'FRONT_L' },
            { roll: -1, pitch: -T22, yaw: -1, name: 'MIDFRONT_R' },
            { roll: -T22, pitch: 1, yaw: -1, name: 'REAR_R' },
            { roll: 1, pitch: T22, yaw: -1, name: 'MIDREAR_L' },
        ],
        17: [ // V-tail Quad
            { roll: -0.58, pitch: 0.58, yaw: 1, name: 'REAR_R' },
            { roll: -0.46, pitch: -0.39, yaw: -0.5, name: 'FRONT_R' },
            { roll: 0.58, pitch: 0.58, yaw: -1, name: 'REAR_L' },
            { roll: 0.46, pitch: -0.39, yaw: 0.5, name: 'FRONT_L' },
        ],
        18: [ // Hex H
            { roll: -1, pitch: 1, yaw: -1, name: 'REAR_R' },
            { roll: -1, pitch: -1, yaw: 1, name: 'FRONT_R' },
            { roll: 1, pitch: 1, yaw: 1, name: 'REAR_L' },
            { roll: 1, pitch: -1, yaw: -1, name: 'FRONT_L' },
            { roll: -1, pitch: 0, yaw: 0, name: 'RIGHT' },
            { roll: 1, pitch: 0, yaw: 0, name: 'LEFT' },
        ],
        22: [ // A-tail Quad
            { roll: -0.58, pitch: 0.58, yaw: -1, name: 'REAR_R' },
            { roll: -0.46, pitch: -0.39, yaw: 0.5, name: 'FRONT_R' },
            { roll: 0.58, pitch: 0.58, yaw: 1, name: 'REAR_L' },
            { roll: 0.46, pitch: -0.39, yaw: -0.5, name: 'FRONT_L' },
        ],
        26: [ // Quad X 1234
            { roll: 1, pitch: -1, yaw: -1, name: 'FRONT_L' },
            { roll: -1, pitch: -1, yaw: 1, name: 'FRONT_R' },
            { roll: -1, pitch: 1, yaw: -1, name: 'REAR_R' },
            { roll: 1, pitch: 1, yaw: 1, name: 'REAR_L' },
        ],
    };

    function getMotors(mixer) {
        return tables[mixer] || null;
    }

    function isSupported(mixer) {
        return !!tables[mixer];
    }

    function motorCount(mixer) {
        const motors = getMotors(mixer);
        return motors ? motors.length : 0;
    }

    // Positions in percent of a square drawing (0..100), front at the top.
    function positions(mixer) {
        const motors = getMotors(mixer);
        if (!motors) {
            return [];
        }
        let extent = 0;
        motors.forEach(function (m) {
            extent = Math.max(extent, Math.abs(m.roll), Math.abs(m.pitch));
        });
        extent = extent || 1;
        return motors.map(function (m) {
            let x = -m.roll / extent;
            let y = m.pitch / extent;
            if (m.coax) {
                x += COAX_SHIFT * (x >= 0 ? -1 : 1) * 0.5;
                y += COAX_SHIFT * 0.5;
            }
            return {
                x: 50 + x * 36,
                y: 50 + y * 36,
            };
        });
    }

    // 'cw', 'ccw' or null (the motor does not take part in yaw, e.g. a tricopter).
    function direction(mixer, motorIndex, reversed) {
        const motors = getMotors(mixer);
        if (!motors || !motors[motorIndex] || motors[motorIndex].yaw === 0) {
            return null;
        }
        let cw = motors[motorIndex].yaw < 0;
        if (reversed) {
            cw = !cw;
        }
        return cw ? 'cw' : 'ccw';
    }

    // motor_output_reordering maps logical motor N to output slot reorder[N].
    // While testing, logical motor `spun` (driving slot current[spun]) was seen at the
    // position of mixer motor `seenAt`. Returns the new mapping, or null when the
    // observations are not a permutation.
    //   current:  current motor_output_reordering, at least `count` entries
    //   observed: observed[spun] = seenAt, for spun = 0..count-1
    function computeReordering(current, observed, count) {
        if (!Array.isArray(current) || !Array.isArray(observed) || observed.length !== count || current.length < count) {
            return null;
        }
        const result = current.slice();
        const used = new Array(count).fill(false);
        for (let spun = 0; spun < count; spun++) {
            const seenAt = observed[spun];
            if (!Number.isInteger(seenAt) || seenAt < 0 || seenAt >= count || used[seenAt]) {
                return null;
            }
            used[seenAt] = true;
            result[seenAt] = current[spun];
        }
        return result;
    }

    // Parses the value printed by `get motor_output_reordering` in the CLI.
    function parseReordering(text) {
        const match = /motor_output_reordering\s*=\s*([0-9 ,]+)/.exec(text || '');
        if (!match) {
            return null;
        }
        const values = match[1].split(',').map(function (v) { return parseInt(v.trim(), 10); });
        if (values.length === 0 || values.some(function (v) { return !Number.isInteger(v) || v < 0; })) {
            return null;
        }
        return values;
    }

    // Motor hub centres in the mixer drawings (resources/motor_order/<image>.svg), in percent,
    // indexed by motor number - 1. Measured from the digit glyphs of each drawing. Only drawings
    // whose numbering matches the firmware mixer are listed: octo_flat_p and atail_quad number
    // their motors differently from mixer.c, so the assistant draws them without the picture.
    const IMAGE_POSITIONS = {
        tri:          [[50, 79], [80, 19], [20, 19]],
        quad_p:       [[50, 79], [80, 49], [20, 49], [50, 19]],
        quad_x:       [[75, 75], [75, 25], [25, 75], [25, 25]],
        quad_x_1234:  [[20, 19], [80, 19], [80, 79], [20, 79]],
        y6:           [[50, 64], [73, 32], [28, 32], [50, 91], [85, 9], [15, 9]],
        hex_p:        [[76, 64], [76, 34], [24, 64], [24, 34], [50, 19], [50, 79]],
        y4:           [[50, 64], [80, 19], [50, 91], [20, 19]],
        hex_x:        [[65, 75], [65, 23], [35, 75], [35, 23], [80, 49], [20, 49]],
        octo_x8:      [[75, 69], [75, 30], [25, 69], [25, 30], [89, 91], [89, 9], [10, 91], [10, 9]],
        octo_flat_x:  [[17, 36], [64, 17], [82, 62], [37, 81], [37, 17], [83, 36], [64, 81], [18, 62]],
        vtail_quad:   [[70, 79], [80, 19], [30, 79], [20, 19]],
    };

    // Positions on the mixer drawing, or null when the drawing cannot be used.
    function imagePositions(image, count) {
        const table = IMAGE_POSITIONS[image];
        if (!table || table.length < count) {
            return null;
        }
        return table.slice(0, count).map(function (p) {
            return { x: p[0], y: p[1] };
        });
    }

    // Parses the reply of `dshotprog <index> 6` (ESC info) for the rotation direction.
    // Returns 'normal', 'reversed' or null when the ESC sent no information.
    function parseEscDirection(text) {
        const match = /Rotation Direction:\s*(normal|reversed)/i.exec(text || '');
        return match ? match[1].toLowerCase() : null;
    }

    return {
        getMotors: getMotors,
        isSupported: isSupported,
        motorCount: motorCount,
        positions: positions,
        imagePositions: imagePositions,
        direction: direction,
        computeReordering: computeReordering,
        parseReordering: parseReordering,
        parseEscDirection: parseEscDirection,
    };
})();
