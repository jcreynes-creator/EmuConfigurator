'use strict';

// Optional sliders on the PID Tuning tab, after the Betaflight PID and filter tuning sliders,
// adapted to EmuFlight's P, I and D terms and its gyro and D-term lowpass filters.
//
// The sliders scale a base tune: the values the tab showed when the sliders were first used.
// They write into the tab's own number inputs (and fire their change events), so saving still
// goes through the tab's Save button, unchanged. The base and the slider positions are kept in
// ConfigStorage per craft and PID profile; when the FC values no longer match what the stored
// sliders produce (edited elsewhere), the sliders start again from 1.00 on the current values.
const TuningSliders = (function () {
    const AXES = ['ROLL', 'PITCH', 'YAW'];
    const PITCH = 1;
    const PID_MAX = 200;

    const PID_SLIDERS = [
        { key: 'master', min: 0.5, max: 1.5 },
        { key: 'tracking', min: 0.5, max: 1.5 },      // P and I
        { key: 'damping', min: 0.5, max: 1.5 },       // D
        { key: 'driftWobble', min: 0.5, max: 1.5 },   // I
        { key: 'pitchTracking', min: 0.5, max: 1.5 }, // pitch P and I against roll
        { key: 'pitchDamping', min: 0.5, max: 1.5 },  // pitch D against roll
    ];

    const FILTER_SLIDERS = [
        { key: 'gyro', min: 0.5, max: 1.5 },
        { key: 'dterm', min: 0.5, max: 1.5 },
    ];

    const FILTER_INPUTS = {
        // per-axis lowpass inputs (MSP 1.44 and later), then the single-value ones
        gyro: ['gyroLowpassFrequencyRoll', 'gyroLowpassFrequencyPitch', 'gyroLowpassFrequencyYaw',
            'gyroLowpass2FrequencyRoll', 'gyroLowpass2FrequencyPitch', 'gyroLowpass2FrequencyYaw'],
        dterm: ['dtermLowpassFrequencyRoll', 'dtermLowpassFrequencyPitch', 'dtermLowpassFrequencyYaw',
            'dtermLowpass2FrequencyRoll', 'dtermLowpass2FrequencyPitch', 'dtermLowpass2FrequencyYaw'],
    };
    const FILTER_INPUTS_LEGACY = {
        gyro: ['gyroLowpassFrequency', 'gyroLowpass2Frequency'],
        dterm: ['dtermLowpassFrequency', 'dtermLowpass2Frequency'],
    };

    // Positions outside this band get a caution note, like Betaflight's slider warning.
    const SAFE_LOW = 0.7;
    const SAFE_HIGH = 1.3;

    function defaults(list) {
        const values = {};
        list.forEach(function (s) { values[s.key] = 1; });
        return values;
    }

    function clamp(value, min, max) {
        return Math.min(max, Math.max(min, value));
    }

    // base: [[P, I, D] for roll, pitch, yaw]. Returns the scaled gains, rounded and kept in range.
    function computePids(base, s) {
        return base.map(function (gains, axis) {
            const pitchPi = axis === PITCH ? s.pitchTracking : 1;
            const pitchD = axis === PITCH ? s.pitchDamping : 1;
            const p = gains[0] * s.master * s.tracking * pitchPi;
            const i = gains[1] * s.master * s.tracking * s.driftWobble * pitchPi;
            const d = gains[2] * s.master * s.damping * pitchD;
            return [p, i, d].map(function (v) { return clamp(Math.round(v), 0, PID_MAX); });
        });
    }

    // A cutoff of 0 means the filter is off: it stays off.
    function computeCutoff(base, multiplier, max) {
        if (!base) {
            return 0;
        }
        return clamp(Math.round(base * multiplier), 1, max);
    }

    function isOutsideSafeRange(values) {
        return Object.keys(values).some(function (k) { return values[k] < SAFE_LOW || values[k] > SAFE_HIGH; });
    }

    function sameNumbers(a, b) {
        return JSON.stringify(a) === JSON.stringify(b);
    }

    // ---- UI ----

    function storageKey(kind) {
        const craft = CONFIG.name || CONFIG.boardIdentifier || 'fc';
        // gyro filters are global, the rest belongs to the PID profile
        return kind === 'gyro' ? 'tuning_sliders_' + craft + '_gyro' : 'tuning_sliders_' + craft + '_profile' + CONFIG.profile;
    }

    function readPidInputs() {
        return AXES.map(function (axis) {
            return ['p', 'i', 'd'].map(function (name) {
                return parseInt($('#pid_main .' + axis + ' input[name="' + name + '"]').val()) || 0;
            });
        });
    }

    function writePidInputs(gains) {
        AXES.forEach(function (axis, a) {
            ['p', 'i', 'd'].forEach(function (name, n) {
                $('#pid_main .' + axis + ' input[name="' + name + '"]').val(gains[a][n]).change();
            });
        });
    }

    function filterInputs(kind) {
        const perAxis = semver.gte(CONFIG.apiVersion, '1.44.0');
        const names = perAxis ? FILTER_INPUTS[kind] : FILTER_INPUTS_LEGACY[kind];
        return names.map(function (name) {
            return $('.pid_filter input[name="' + name + '"]');
        }).filter(function (input) {
            return input.length === 1;
        });
    }

    function readFilterInputs(kind) {
        return filterInputs(kind).map(function (input) {
            return input.prop('disabled') ? 0 : (parseInt(input.val()) || 0);
        });
    }

    function writeFilterInputs(kind, base, multiplier) {
        filterInputs(kind).forEach(function (input, k) {
            if (!input.prop('disabled') && base[k]) {
                input.val(computeCutoff(base[k], multiplier, parseInt(input.attr('max')) || 16000));
            }
        });
        // change events only once every value is set: the roll inputs copy themselves to
        // pitch and yaw when the per-axis fields are hidden (non-expert mode)
        filterInputs(kind).forEach(function (input) { input.change(); });
    }

    // One group of sliders (the PID ones, or one filter multiplier) bound to its inputs.
    function Group(options) {
        this.options = options;
        this.values = defaults(options.sliders);
        this.base = null;
    }

    Group.prototype.restore = function (stored) {
        const current = this.options.read();
        if (stored && stored.base && stored.values && sameNumbers(this.options.compute(stored.base, stored.values), current)) {
            this.base = stored.base;
            this.values = Object.assign(defaults(this.options.sliders), stored.values);
        } else {
            this.base = current;
            this.values = defaults(this.options.sliders);
        }
    };

    Group.prototype.state = function () {
        return { base: this.base, values: this.values };
    };

    function attach() {
        const pidBox = $('.tab-pid_tuning .tuningSlidersPid');
        const filterBox = $('.tab-pid_tuning .tuningSlidersFilter');
        if (pidBox.length === 0 || filterBox.length === 0) {
            return;
        }

        const groups = {
            pid: new Group({
                sliders: PID_SLIDERS,
                read: readPidInputs,
                compute: computePids,
                write: writePidInputs,
                inputs: function () { return $('#pid_main tr.ROLL input, #pid_main tr.PITCH input, #pid_main tr.YAW input').filter('[name="p"], [name="i"], [name="d"]'); },
            }),
            gyro: new Group({
                sliders: [FILTER_SLIDERS[0]],
                read: function () { return readFilterInputs('gyro'); },
                compute: function (base, v) { return base.map(function (b) { return computeCutoff(b, v.gyro, 16000); }); },
                write: function (base, v) { writeFilterInputs('gyro', base, v.gyro); },
                inputs: function () { return $(filterInputs('gyro').map(function (i) { return i[0]; })); },
            }),
            dterm: new Group({
                sliders: [FILTER_SLIDERS[1]],
                read: function () { return readFilterInputs('dterm'); },
                compute: function (base, v) { return base.map(function (b) { return computeCutoff(b, v.dterm, 16000); }); },
                write: function (base, v) { writeFilterInputs('dterm', base, v.dterm); },
                inputs: function () { return $(filterInputs('dterm').map(function (i) { return i[0]; })); },
            }),
        };

        function save(kind) {
            const update = {};
            if (kind === 'gyro') {
                update[storageKey('gyro')] = groups.gyro.state();
            } else {
                update[storageKey('profile')] = { pid: groups.pid.state(), dterm: groups.dterm.state() };
            }
            ConfigStorage.set(update);
        }

        function apply(name) {
            const group = groups[name];
            if (name === 'pid') {
                group.options.write(group.options.compute(group.base, group.values));
            } else {
                group.options.write(group.base, group.values);
            }
            save(name === 'gyro' ? 'gyro' : 'profile');
        }

        function refreshWarning(box, names) {
            const outside = names.some(function (n) { return isOutsideSafeRange(groups[n].values); });
            $('.tuningSlidersWarning', box).toggle(outside);
        }

        function bindSliders(box, names) {
            names.forEach(function (name) {
                const group = groups[name];
                group.options.sliders.forEach(function (def) {
                    const row = $('.tuningSlider[data-slider="' + def.key + '"]', box);
                    const range = $('input[type="range"]', row);
                    const output = $('.tuningSliderValue', row);
                    range.attr({ min: def.min, max: def.max, step: 0.05 }).val(group.values[def.key]);
                    output.text(Number(group.values[def.key]).toFixed(2));
                    range.off('input').on('input', function () {
                        group.values[def.key] = parseFloat($(this).val());
                        output.text(group.values[def.key].toFixed(2));
                        apply(name);
                        refreshWarning(box, names);
                    });
                });
            });
            refreshWarning(box, names);
        }

        function setEnabled(box, names, enabled) {
            $('.tuningSlidersBody', box).toggle(enabled);
            names.forEach(function (name) {
                groups[name].options.inputs().prop('readonly', enabled).toggleClass('tuningSlidersLocked', enabled);
            });
        }

        function setup(box, names, enabledKey) {
            const toggle = $('.tuningSlidersEnable', box);
            ConfigStorage.get(enabledKey, function (result) {
                const enabled = !!result[enabledKey];
                // attach() runs before GUI.content_ready() turns the checkbox into a switch,
                // which then picks up this state
                toggle.prop('checked', enabled);
                setEnabled(box, names, enabled);
            });
            toggle.off('change').on('change', function () {
                const enabled = $(this).is(':checked');
                const update = {};
                update[enabledKey] = enabled;
                ConfigStorage.set(update);
                if (enabled) {
                    // start from what the inputs show now (they may have been edited by hand)
                    names.forEach(function (name) { groups[name].restore(null); });
                    names.forEach(function (name) { save(name === 'gyro' ? 'gyro' : 'profile'); });
                    bindSliders(box, names);
                }
                setEnabled(box, names, enabled);
            });

            $('.tuningSlidersReset', box).off('click').on('click', function (e) {
                e.preventDefault();
                names.forEach(function (name) {
                    groups[name].values = defaults(groups[name].options.sliders);
                    apply(name);
                });
                bindSliders(box, names);
            });
        }

        const profileKey = storageKey('profile');
        const gyroKey = storageKey('gyro');
        ConfigStorage.get([profileKey, gyroKey], function (result) {
            const stored = result[profileKey] || {};
            groups.pid.restore(stored.pid);
            groups.dterm.restore(stored.dterm);
            groups.gyro.restore(result[gyroKey]);
            bindSliders(pidBox, ['pid']);
            bindSliders(filterBox, ['gyro', 'dterm']);
            setup(pidBox, ['pid'], 'tuning_sliders_pid_enabled');
            setup(filterBox, ['gyro', 'dterm'], 'tuning_sliders_filter_enabled');
        });
    }

    return {
        PID_SLIDERS: PID_SLIDERS,
        FILTER_SLIDERS: FILTER_SLIDERS,
        computePids: computePids,
        computeCutoff: computeCutoff,
        isOutsideSafeRange: isOutsideSafeRange,
        attach: attach,
    };
})();
