'use strict';

// Feedforward and dynamic idle settings (MSP API 1.55.4, ported from Betaflight 4.5).
// MSP_FEEDFORWARD_IDLE (158) and MSP_SET_FEEDFORWARD_IDLE (159), for the current PID profile.
// The section of the PID tuning tab is built from FIELDS; the HTML holds one input per field.
const FeedforwardIdle = (function () {
    // name: FEEDFORWARD_IDLE key and input name; min/max as clamped by the firmware
    const FIELDS = [
        { name: 'f_roll', min: 0, max: 2000, group: 'ff' },
        { name: 'f_pitch', min: 0, max: 2000, group: 'ff' },
        { name: 'f_yaw', min: 0, max: 2000, group: 'ff' },
        { name: 'transition', min: 0, max: 100, group: 'ff' },
        { name: 'averaging', min: 0, max: 3, group: 'ff', select: true },
        { name: 'smooth_factor', min: 0, max: 95, group: 'ff' },
        { name: 'jitter_factor', min: 0, max: 20, group: 'ff' },
        { name: 'boost', min: 0, max: 50, group: 'ff' },
        { name: 'max_rate_limit', min: 0, max: 200, group: 'ff' },
        { name: 'dyn_idle_min_rpm', min: 0, max: 200, group: 'idle' },
        { name: 'dyn_idle_p_gain', min: 1, max: 250, group: 'idle' },
        { name: 'dyn_idle_i_gain', min: 1, max: 250, group: 'idle' },
        { name: 'dyn_idle_d_gain', min: 0, max: 250, group: 'idle' },
        { name: 'dyn_idle_max_increase', min: 10, max: 255, group: 'idle' },
        { name: 'dyn_idle_start_increase', min: 10, max: 255, group: 'idle' },
    ];
    const FLAG_FEEDFORWARD = 1 << 0;
    const FLAG_DYN_IDLE = 1 << 1;

    function clamp(field, value, fallback) {
        if (isNaN(value)) {
            return fallback;
        }
        return Math.min(field.max, Math.max(field.min, Math.round(value)));
    }

    // Fills the section from FEEDFORWARD_IDLE and shows the parts the firmware has built in.
    // onChange is called when the user edits a value (marks the tab dirty).
    function attach(root, onChange) {
        const box = $('.feedforwardIdle', root);
        if (!FEEDFORWARD_IDLE.supported) {
            box.hide();
            return;
        }
        const hasFf = (FEEDFORWARD_IDLE.flags & FLAG_FEEDFORWARD) !== 0;
        const hasIdle = (FEEDFORWARD_IDLE.flags & FLAG_DYN_IDLE) !== 0;
        box.toggle(hasFf || hasIdle);
        $('.feedforwardIdleFf', box).toggle(hasFf);
        $('.feedforwardIdleIdle', box).toggle(hasIdle);

        FIELDS.forEach(function (field) {
            const input = $('[name="ffi_' + field.name + '"]', box);
            if (field.name === 'transition') {
                input.val((FEEDFORWARD_IDLE.transition / 100).toFixed(2));
            } else {
                input.val(FEEDFORWARD_IDLE[field.name]);
            }
            input.off('change.ffi').on('change.ffi', function () {
                if (onChange) {
                    onChange();
                }
            });
        });
    }

    // Reads the inputs back into FEEDFORWARD_IDLE, clamped to the firmware ranges.
    function readInputs(root) {
        if (!FEEDFORWARD_IDLE.supported) {
            return;
        }
        const box = $('.feedforwardIdle', root);
        FIELDS.forEach(function (field) {
            let value = parseFloat($('[name="ffi_' + field.name + '"]', box).val());
            if (field.name === 'transition') {
                value = value * 100;
            }
            FEEDFORWARD_IDLE[field.name] = clamp(field, value, FEEDFORWARD_IDLE[field.name]);
        });
    }

    return {
        FIELDS: FIELDS,
        FLAG_FEEDFORWARD: FLAG_FEEDFORWARD,
        FLAG_DYN_IDLE: FLAG_DYN_IDLE,
        clamp: clamp,
        attach: attach,
        readInputs: readInputs,
    };
})();
