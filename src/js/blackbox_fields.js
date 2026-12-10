'use strict';

// Blackbox field selection (MSP API 1.55.5): MSP_BLACKBOX_CONFIG ends with a u32 fields_disabled_mask,
// a set bit means the field group is NOT logged. Bit numbers follow EmuFlight's FlightLogFieldSelect_e
// (src/main/blackbox/blackbox_fielddefs.h); Betaflight swaps GYROUNFILT and RPM, so map by name.
const BlackboxFields = (function () {
    const FIELDS = [
        { bit: 0, name: 'PID' },
        { bit: 1, name: 'RC_COMMANDS' },
        { bit: 2, name: 'SETPOINT' },
        { bit: 3, name: 'BATTERY' },
        { bit: 4, name: 'MAG' },
        { bit: 5, name: 'ALTITUDE' },
        { bit: 6, name: 'RSSI' },
        { bit: 7, name: 'GYRO' },
        { bit: 8, name: 'ACC' },
        { bit: 9, name: 'DEBUG' },
        { bit: 10, name: 'MOTOR' },
        { bit: 11, name: 'GPS' },
        { bit: 12, name: 'GYROUNFILT' },
        { bit: 13, name: 'RPM' },
    ];
    // bits the firmware keeps; it masks the rest off when saving
    const VALID_MASK = (1 << FIELDS.length) - 1;

    function isLogged(mask, bit) {
        return ((mask >>> bit) & 1) === 0;
    }

    function setLogged(mask, bit, logged) {
        const next = logged ? (mask & ~(1 << bit)) : (mask | (1 << bit));
        return (next & VALID_MASK) >>> 0;
    }

    function i18nKey(field) {
        return 'blackboxField_' + field.name;
    }

    // Builds one checkbox per field into container and keeps BLACKBOX.fieldsDisabledMask in sync.
    function render(container, blackbox) {
        container.empty();
        FIELDS.forEach(function (field) {
            const line = $('<label class="blackboxField"><input type="checkbox"/><span></span></label>');
            line.find('span').text(i18n.getMessage(i18nKey(field)));
            line.find('input')
                .attr('name', 'blackboxField_' + field.name)
                .prop('checked', isLogged(blackbox.fieldsDisabledMask, field.bit))
                .change(function () {
                    blackbox.fieldsDisabledMask = setLogged(blackbox.fieldsDisabledMask, field.bit, $(this).is(':checked'));
                });
            container.append(line);
        });
    }

    return { FIELDS, VALID_MASK, isLogged, setLogged, i18nKey, render };
})();
