'use strict';
// HD OSD canvas over MSP DisplayPort (API 1.55.2), from jcreynes-creator/EmuFlight PR 2,
// src/main/interface/msp.c:
//   MSP_OSD_CANVAS (189) reply: u8 cols, u8 rows, u8 osd_displayport_device (0 AUTO, 1 MAX7456, 2 MSP)
//   MSP_SET_OSD_CANVAS (188): u8 cols, u8 rows[, u8 device]; with the device byte the FC only stores
// The canvas sets the HD grid only when the OSD goes to MSP DisplayPort; otherwise HDZero 50x18.
const test = require('node:test');
const assert = require('node:assert');
const { createContext, run } = require('./harness');

function chain() {
    const f = function () { return f; };
    return new Proxy(f, { get: (t, k) => (k === 'length' ? 0 : f) });
}

function load() {
    const ctx = createContext(
        ['libraries/semver.js', 'src/js/injected_methods.js', 'src/js/msp/MSPCodes.js', 'src/js/tabs/osd.js'],
        { TABS: {}, $: chain(), i18n: { getMessage: (k) => k }, CONFIG: { apiVersion: '1.55.2' }, FC: {}, GUI: {} });
    run(ctx, 'OSD.initData();');
    return ctx;
}

function decode(ctx, bytes) {
    ctx.bytes = Uint8Array.from(bytes);
    run(ctx, 'OSD.msp.decodeCanvas({ data: new DataView(bytes.buffer), length: bytes.length });');
}

test('MSP canvas codes match the firmware numbers', () => {
    const ctx = load();
    assert.strictEqual(run(ctx, 'MSPCodes.MSP_SET_OSD_CANVAS'), 188);
    assert.strictEqual(run(ctx, 'MSPCodes.MSP_OSD_CANVAS'), 189);
});

test('a canvas reply with MSP DisplayPort sets the HD grid to the canvas', () => {
    const ctx = load();
    decode(ctx, [53, 20, 2]);
    run(ctx, 'OSD.applyHdGrid();');
    assert.strictEqual(run(ctx, 'OSD.constants.VIDEO_COLS.HD'), 53);
    assert.strictEqual(run(ctx, 'OSD.constants.VIDEO_LINES.HD'), 20);
    assert.strictEqual(run(ctx, 'OSD.constants.VIDEO_BUFFER_CHARS.HD'), 1060);
});

test('with the analog chip or Auto, HD stays on the HDZero 50x18 grid', () => {
    for (const device of [0, 1]) {
        const ctx = load();
        decode(ctx, [53, 20, device]);
        run(ctx, 'OSD.applyHdGrid();');
        assert.strictEqual(run(ctx, 'OSD.constants.VIDEO_COLS.HD'), 50);
        assert.strictEqual(run(ctx, 'OSD.constants.VIDEO_LINES.HD'), 18);
    }
});

test('a short or missing reply keeps the HDZero grid and is not taken as support', () => {
    const ctx = load();
    decode(ctx, [53, 20]);
    assert.strictEqual(run(ctx, 'OSD.data.canvas.supported'), false);
    run(ctx, 'OSD.applyHdGrid();');
    assert.strictEqual(run(ctx, 'OSD.constants.VIDEO_COLS.HD'), 50);
});

test('the grid returns to 50x18 after a canvas board when the next one has none', () => {
    const ctx = load();
    decode(ctx, [60, 22, 2]);
    run(ctx, 'OSD.applyHdGrid(); OSD.initData(); OSD.applyHdGrid();');
    assert.strictEqual(run(ctx, 'OSD.constants.VIDEO_COLS.HD'), 50);
    assert.strictEqual(run(ctx, 'OSD.constants.VIDEO_BUFFER_CHARS.HD'), 900);
});

test('encode sends cols, rows and the device byte (store only, no reboot)', () => {
    const ctx = load();
    decode(ctx, [53, 20, 2]);
    assert.deepStrictEqual(Array.from(run(ctx, 'OSD.msp.encodeCanvas()')), [53, 20, 2]);
});

test('X positions above 31 use the XHD bit, as the firmware OSD_POS macro', () => {
    // OSD_POS(x, y) = (x & 0x1F) | ((x << 5) & 0x400) | ((y & 0x1F) << 5)
    const x = 52, y = 19;
    const packed = (x & 0x1F) | ((x << 5) & 0x400) | ((y & 0x1F) << 5);
    const xpos = ((packed >> 5) & 0x0020) | (packed & 0x001F);
    const ypos = (packed >> 5) & 0x001F;
    assert.deepStrictEqual([xpos, ypos], [x, y]);
});
