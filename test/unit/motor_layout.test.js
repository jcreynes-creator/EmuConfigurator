'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ROOT, createContext, run } = require('./harness');

const ctx = createContext(['src/js/motor_layout.js']);
const ML = (expr) => run(ctx, expr);
const plain = (value) => JSON.parse(JSON.stringify(value));

// Mixer numbers follow mixerMode_e: mixerList index + 1 in src/js/model.js.
const QUAD_X = 3;
const QUAD_X_1234 = 26;

test('Quad X layout matches the firmware mixer table (rear right, front right, rear left, front left)', () => {
    const pos = plain(ML(`MotorLayout.positions(${QUAD_X})`));
    assert.equal(pos.length, 4);
    // motor 1 rear right: right of centre, below centre (rear)
    assert.ok(pos[0].x > 50 && pos[0].y > 50);
    // motor 2 front right
    assert.ok(pos[1].x > 50 && pos[1].y < 50);
    // motor 3 rear left
    assert.ok(pos[2].x < 50 && pos[2].y > 50);
    // motor 4 front left
    assert.ok(pos[3].x < 50 && pos[3].y < 50);
});

test('Quad X props-in directions: rear right CW, front right CCW; reversed swaps them', () => {
    assert.equal(ML(`MotorLayout.direction(${QUAD_X}, 0, false)`), 'cw');
    assert.equal(ML(`MotorLayout.direction(${QUAD_X}, 1, false)`), 'ccw');
    assert.equal(ML(`MotorLayout.direction(${QUAD_X}, 0, true)`), 'ccw');
    assert.equal(ML(`MotorLayout.direction(${QUAD_X}, 3, 1)`), 'ccw');
});

test('Tricopter motors take no part in yaw: no direction', () => {
    assert.equal(ML('MotorLayout.direction(1, 0, false)'), null);
});

test('unsupported mixers have no layout', () => {
    assert.equal(ML('MotorLayout.isSupported(23)'), false); // custom
    assert.equal(ML('MotorLayout.motorCount(8)'), 0); // flying wing
    assert.deepEqual(plain(ML('MotorLayout.positions(8)')), []);
    assert.equal(ML(`MotorLayout.motorCount(${QUAD_X_1234})`), 4);
});

test('every mixer table in motor_layout.js matches EmuFlight mixer.c motor counts', () => {
    const counts = { 1: 3, 2: 4, 3: 4, 6: 6, 7: 6, 9: 4, 10: 6, 11: 8, 12: 8, 13: 8, 17: 4, 18: 6, 22: 4, 26: 4 };
    for (const [mixer, count] of Object.entries(counts)) {
        assert.equal(ML(`MotorLayout.motorCount(${mixer})`), count, `mixer ${mixer}`);
    }
});

test('coaxial motors do not sit on top of each other', () => {
    for (const mixer of [6, 9, 11]) {
        const pos = plain(ML(`MotorLayout.positions(${mixer})`));
        for (let i = 0; i < pos.length; i++) {
            for (let j = i + 1; j < pos.length; j++) {
                const d = Math.hypot(pos[i].x - pos[j].x, pos[i].y - pos[j].y);
                assert.ok(d > 8, `mixer ${mixer} motors ${i + 1} and ${j + 1} overlap`);
            }
        }
    }
});

test('computeReordering: identity stays identity', () => {
    assert.deepEqual(plain(ML('MotorLayout.computeReordering([0,1,2,3,4,5,6,7], [0,1,2,3], 4)')), [0, 1, 2, 3, 4, 5, 6, 7]);
});

test('computeReordering: logical motor spun is seen at another position', () => {
    // Spinning logical 0 (slot 0) turned the motor at mixer position 3, and so on.
    // Position 3 must now be driven by slot 0: new[3] = current[0].
    const result = plain(ML('MotorLayout.computeReordering([0,1,2,3,4,5,6,7], [3,0,1,2], 4)'));
    assert.deepEqual(result, [1, 2, 3, 0, 4, 5, 6, 7]);
});

test('computeReordering composes with an existing reordering', () => {
    // current maps logical -> slot as [2,3,0,1]; spinning logical i used slot current[i]
    const result = plain(ML('MotorLayout.computeReordering([2,3,0,1,4,5,6,7], [1,0,3,2], 4)'));
    // position 1 saw slot 2, position 0 saw slot 3, position 3 saw slot 0, position 2 saw slot 1
    assert.deepEqual(result, [3, 2, 1, 0, 4, 5, 6, 7]);
});

test('computeReordering refuses a position given twice, out of range or missing', () => {
    assert.equal(ML('MotorLayout.computeReordering([0,1,2,3], [0,0,1,2], 4)'), null);
    assert.equal(ML('MotorLayout.computeReordering([0,1,2,3], [0,1,2,4], 4)'), null);
    assert.equal(ML('MotorLayout.computeReordering([0,1,2,3], [0,1,2], 4)'), null);
    assert.equal(ML('MotorLayout.computeReordering([0,1], [0,1,2,3], 4)'), null);
});

test('parseReordering reads the CLI get output', () => {
    const reply = '\r\nmotor_output_reordering = 0,1,2,3,4,5,6,7\r\nAllowed range: 0 - 7\r\n\r\n# ';
    assert.deepEqual(plain(ML(`MotorLayout.parseReordering(${JSON.stringify(reply)})`)), [0, 1, 2, 3, 4, 5, 6, 7]);
    assert.equal(ML('MotorLayout.parseReordering("Invalid name")'), null);
});

test('parseEscDirection reads the dshotprog ESC info reply', () => {
    assert.equal(ML('MotorLayout.parseEscDirection("Rotation Direction: reversed\\r\\n3D: off")'), 'reversed');
    assert.equal(ML('MotorLayout.parseEscDirection("Rotation Direction: normal")'), 'normal');
    assert.equal(ML('MotorLayout.parseEscDirection("No Info.")'), null);
});

test('the CLI commands the assistants send exist in the firmware', () => {
    // dshotprog and motor_output_reordering are firmware CLI features (no MSP); keep the names in one place.
    const motors = fs.readFileSync(path.join(ROOT, 'src/js/tabs/motors.js'), 'utf8');
    assert.match(motors, /'dshotprog '/);
    assert.match(motors, /motor_output_reordering/);
});

test('mixer drawing positions agree with the firmware layout quadrant by quadrant', () => {
    const ctx = createContext(['src/js/model.js', 'src/js/motor_layout.js']);
    const results = run(ctx, `mixerList.map(function (m, i) {
        const count = MotorLayout.motorCount(i + 1);
        const onImage = count ? MotorLayout.imagePositions(m.image, count) : null;
        return { image: m.image, onImage: onImage, layout: MotorLayout.positions(i + 1) };
    })`);
    let checked = 0;
    results.forEach(function (r) {
        if (!r.onImage) {
            return;
        }
        checked++;
        r.onImage.forEach(function (p, i) {
            const l = r.layout[i];
            // same side of the centre lines (a motor on a centre line may sit anywhere near it)
            if (Math.abs(l.x - 50) > 8) {
                assert.strictEqual(Math.sign(p.x - 50), Math.sign(l.x - 50), r.image + ' motor ' + (i + 1) + ' x');
            }
            if (Math.abs(l.y - 50) > 8) {
                assert.strictEqual(Math.sign(p.y - 50), Math.sign(l.y - 50), r.image + ' motor ' + (i + 1) + ' y');
            }
        });
    });
    assert.ok(checked >= 10);
});

test('drawings whose numbering differs from the firmware are not used', () => {
    const ctx = createContext(['src/js/motor_layout.js']);
    assert.strictEqual(run(ctx, 'MotorLayout.imagePositions("octo_flat_p", 8)'), null);
    assert.strictEqual(run(ctx, 'MotorLayout.imagePositions("atail_quad", 4)'), null);
    assert.strictEqual(run(ctx, 'MotorLayout.imagePositions("custom", 6)'), null);
});
