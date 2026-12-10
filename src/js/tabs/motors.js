'use strict';

TABS.motors = {
        feature3DEnabled: false,
        escProtocolIsDshot: false,
        sensor: "gyro",
        sensorGyroRate: 20,
        sensorGyroScale: 2000,
        sensorAccelRate: 20,
        sensorAccelScale: 2,
        sensorSelectValues: {
            "gyroScale": {"50":50,"100":100,"200":200,"300":300,"400":400,"500":500,"1000":1000,"2000":2000},
            "accelScale": { "0.05":0.05,"0.1":0.1,"0.2":0.2,"0.3":0.3,"0.4":0.4,"0.5":0.5,"1":1,"2":2 }
        },
        // These are translated into proper Dshot values on the flight controller
        DSHOT_DISARMED_VALUE: 1000,
        DSHOT_MAX_VALUE: 2000,
        DSHOT_3D_NEUTRAL: 1500
};

TABS.motors.initialize = function (callback) {
    var self = this;

    self.armed = false;
    self.escProtocolIsDshot = false;

    if (GUI.active_tab !== 'motors') {
        GUI.active_tab = 'motors';
    }

    function get_arm_status() {
        MSP.send_message(MSPCodes.MSP_STATUS, false, false, load_feature_config);
    }

    function load_feature_config() {
        MSP.send_message(MSPCodes.MSP_FEATURE_CONFIG, false, false, load_motor_3d_config);
    }

    function load_motor_3d_config() {
        MSP.send_message(MSPCodes.MSP_MOTOR_3D_CONFIG, false, false, load_esc_protocol);
    }

    function load_esc_protocol() {
        MSP.send_message(MSPCodes.MSP_ADVANCED_CONFIG, false, false, load_motor_data);
    }

    function load_motor_data() {
        MSP.send_message(MSPCodes.MSP_MOTOR, false, false, load_mixer_config);
    }

    function load_mixer_config() {
        MSP.send_message(MSPCodes.MSP_MIXER_CONFIG, false, false, load_arming_config);
    }

    function load_arming_config() {
        MSP.send_message(MSPCodes.MSP_ARMING_CONFIG, false, false, load_rpm_filter_config);
    }

    function load_rpm_filter_config() {
        RPM_FILTER_CONFIG.supported = false;
        if (semver.gte(CONFIG.apiVersion, RPM_FILTER_API_VERSION)) {
            // answered "unsupported" by firmware without DShot telemetry (non-H7): the section stays hidden
            MSP.send_message(MSPCodes.MSP_RPM_FILTER_CONFIG, false, false, load_feedforward_idle);
        } else {
            load_feedforward_idle();
        }
    }

    // dynamic idle settings, to show when they replace the DShot idle value
    function load_feedforward_idle() {
        FEEDFORWARD_IDLE.supported = false;
        if (semver.gte(CONFIG.apiVersion, FEEDFORWARD_IDLE_API_VERSION)) {
            MSP.send_message(MSPCodes.MSP_FEEDFORWARD_IDLE, false, false, load_html);
        } else {
            load_html();
        }
    }

    function load_html() {
        $('#content').load("./tabs/motors.html", process_html);
    }

    // Get information from Emuflight
    MSP.send_message(MSPCodes.MSP_MOTOR_CONFIG, false, false, get_arm_status);

    function update_arm_status() {
        self.armed = bit_check(CONFIG.mode, 0);
    }

    function initSensorData() {
        for (var i = 0; i < 3; i++) {
            SENSOR_DATA.accelerometer[i] = 0;
            SENSOR_DATA.gyroscope[i] = 0;
        }
    }

    function initDataArray(length) {
        var data = new Array(length);
        for (var i = 0; i < length; i++) {
            data[i] = [];
            data[i].min = -1;
            data[i].max = 1;
        }
        return data;
    }

    function addSampleToData(data, sampleNumber, sensorData) {
        for (var i = 0; i < data.length; i++) {
            var dataPoint = sensorData[i];
            data[i].push([sampleNumber, dataPoint]);
            if (dataPoint < data[i].min) {
                data[i].min = dataPoint;
            }
            if (dataPoint > data[i].max) {
                data[i].max = dataPoint;
            }
        }
        while (data[0].length > 300) {
            for (i = 0; i < data.length; i++) {
                data[i].shift();
            }
        }
        return sampleNumber + 1;
    }

    var margin = {top: 20, right: 30, bottom: 10, left: 20};
    function updateGraphHelperSize(helpers) {
        helpers.width = helpers.targetElement.width() - margin.left - margin.right;
        helpers.height = helpers.targetElement.height() - margin.top - margin.bottom;

        helpers.widthScale.range([0, helpers.width]);
        helpers.heightScale.range([helpers.height, 0]);

        helpers.xGrid.tickSize(-helpers.height, 0, 0);
        helpers.yGrid.tickSize(-helpers.width, 0, 0);
    }

    function initGraphHelpers(selector, sampleNumber, heightDomain) {
        var helpers = {selector: selector, targetElement: $(selector), dynamicHeightDomain: !heightDomain};

        helpers.widthScale = d3.scale.linear()
        .clamp(true)
        .domain([(sampleNumber - 299), sampleNumber]);

        helpers.heightScale = d3.scale.linear()
        .clamp(true)
        .domain(heightDomain || [1, -1]);

        helpers.xGrid = d3.svg.axis();
        helpers.yGrid = d3.svg.axis();

        updateGraphHelperSize(helpers);

        helpers.xGrid
        .scale(helpers.widthScale)
        .orient("bottom")
        .ticks(5)
        .tickFormat("");

        helpers.yGrid
        .scale(helpers.heightScale)
        .orient("left")
        .ticks(5)
        .tickFormat("");

        helpers.xAxis = d3.svg.axis()
        .scale(helpers.widthScale)
        .ticks(5)
        .orient("bottom")
        .tickFormat(function (d) {return d;});

        helpers.yAxis = d3.svg.axis()
        .scale(helpers.heightScale)
        .ticks(5)
        .orient("left")
        .tickFormat(function (d) {return d;});

        helpers.line = d3.svg.line()
        .x(function (d) { return helpers.widthScale(d[0]); })
        .y(function (d) { return helpers.heightScale(d[1]); });

        return helpers;
    }

    function drawGraph(graphHelpers, data, sampleNumber) {

        var svg = d3.select(graphHelpers.selector);

        if (graphHelpers.dynamicHeightDomain) {
            var limits = [];
            $.each(data, function (idx, datum) {
                limits.push(datum.min);
                limits.push(datum.max);
            });
            graphHelpers.heightScale.domain(d3.extent(limits));
        }
        graphHelpers.widthScale.domain([(sampleNumber - 299), sampleNumber]);

        svg.select(".x.grid").call(graphHelpers.xGrid);
        svg.select(".y.grid").call(graphHelpers.yGrid);
        svg.select(".x.axis").call(graphHelpers.xAxis);
        svg.select(".y.axis").call(graphHelpers.yAxis);

        var group = svg.select("g.data");
        var lines = group.selectAll("path").data(data, function (d, i) {return i;});

        lines.enter().append("path").attr("class", "line");
        lines.attr('d', graphHelpers.line);
    }

    function update_model(mixer) {
        var reverse = "";

        reverse = MIXER_CONFIG.reverseMotorDir ? "_reversed" : "";

        $('.mixerPreview img').attr('src', '../resources/motor_order/' + mixerList[mixer - 1].image + reverse + '.svg');
    }

    function process_html() {
        self.feature3DEnabled = FEATURE_CONFIG.features.isEnabled('3D');

        if (PID_ADVANCED_CONFIG.fast_pwm_protocol >= TABS.configuration.DSHOT_PROTOCOL_MIN_VALUE) {
            self.escProtocolIsDshot = true;
        } else {
            self.escProtocolIsDshot = false;
        }

        self.setupMotorConfig();

        // translate to user-selected language
        i18n.localizePage();

        // after localizePage(): it sets the assistant note text
        self.setupAssistants();

        update_arm_status();

        $('#motorsEnableTestMode').prop('checked', false);

        update_model(MIXER_CONFIG.mixer);

        // Always start with default/empty sensor data array, clean slate all
        initSensorData();

        // Setup variables
        var samples_gyro_i = 0,
        gyro_data = initDataArray(3),
        gyro_helpers = initGraphHelpers('#graph', samples_gyro_i, [-2, 2]),
        gyro_max_read = [0, 0, 0];

        var samples_accel_i = 0,
        accel_data = initDataArray(3),
        accel_helpers = initGraphHelpers('#graph', samples_accel_i, [-2, 2]),
        accel_max_read = [0, 0, 0],
        accel_offset = [0, 0, 0],
        accel_offset_established = false;

        // cached elements
        var motor_voltage_e = $('.motors-bat-voltage'),
            motor_mah_drawing_e = $('.motors-bat-mah-drawing'),
            motor_mah_drawn_e = $('.motors-bat-mah-drawn');


        var raw_data_text_ements = {
                x: [],
                y: [],
                z: [],
                rms: []
        };

        $('.plot_control .x, .plot_control .y, .plot_control .z, .plot_control .rms').each(function () {
            var el = $(this);
            if (el.hasClass('x')) {
                raw_data_text_ements.x.push(el);
            } else if (el.hasClass('y')) {
                raw_data_text_ements.y.push(el);
            } else if (el.hasClass('z')) {
                raw_data_text_ements.z.push(el);
            } else if (el.hasClass('rms')) {
                raw_data_text_ements.rms.push(el);
            }
        });

        function loadScaleSelector(selectorValues, selectedValue) {
            $('.tab-motors select[name="scale"]').find('option').remove();

            $.each(selectorValues, function(key, val) {
                $('.tab-motors select[name="scale"]').append(new Option(key, val));
            });

            $('.tab-motors select[name="scale"]').val(selectedValue);
        }

        function selectRefresh(refreshValue){
            $('.tab-motors select[name="rate"]').val(refreshValue);
        }

        $('.tab-motors .sensor select').change(function(){
            TABS.motors.sensor = $('.tab-motors select[name="sensor_choice"]').val()
            ConfigStorage.set({'motors_tab_sensor_settings': {'sensor': TABS.motors.sensor}});

            switch(TABS.motors.sensor){
            case "gyro":
                loadScaleSelector(TABS.motors.sensorSelectValues.gyroScale,
                        TABS.motors.sensorGyroScale);
                selectRefresh(TABS.motors.sensorGyroRate);
                break;
            case "accel":
                loadScaleSelector(TABS.motors.sensorSelectValues.accelScale,
                        TABS.motors.sensorAccelScale);
                selectRefresh(TABS.motors.sensorAccelRate);
                break;
            }

            $('.tab-motors .rate select:first').change();
        });

        $('.tab-motors .rate select, .tab-motors .scale select').change(function () {
            var rate = parseInt($('.tab-motors select[name="rate"]').val(), 10);
            var scale = parseFloat($('.tab-motors select[name="scale"]').val());

            GUI.interval_kill_all(['motor_and_status_pull','motors_power_data_pull_slow']);

            switch(TABS.motors.sensor) {
            case "gyro":
                ConfigStorage.set({'motors_tab_gyro_settings': {'rate': rate, 'scale': scale}});
                TABS.motors.sensorGyroRate = rate;
                TABS.motors.sensorGyroScale = scale;

                gyro_helpers = initGraphHelpers('#graph', samples_gyro_i, [-scale, scale]);

                GUI.interval_add('IMU_pull', function imu_data_pull() {
                    MSP.send_message(MSPCodes.MSP_RAW_IMU, false, false, update_gyro_graph);
                }, rate, true);
                break;
            case "accel":
                ConfigStorage.set({'motors_tab_accel_settings': {'rate': rate, 'scale': scale}});
                TABS.motors.sensorAccelRate = rate;
                TABS.motors.sensorAccelScale = scale;
                accel_helpers = initGraphHelpers('#graph', samples_accel_i, [-scale, scale]);

                GUI.interval_add('IMU_pull', function imu_data_pull() {
                    MSP.send_message(MSPCodes.MSP_RAW_IMU, false, false, update_accel_graph);
                }, rate, true);
                break;
            }

            function update_accel_graph() {
                if (!accel_offset_established) {
                    for (var i = 0; i < 3; i++) {
                        accel_offset[i] = SENSOR_DATA.accelerometer[i] * -1;
                    }

                    accel_offset_established = true;
                }

                var accel_with_offset = [
                    accel_offset[0] + SENSOR_DATA.accelerometer[0],
                    accel_offset[1] + SENSOR_DATA.accelerometer[1],
                    accel_offset[2] + SENSOR_DATA.accelerometer[2]
                    ];

                updateGraphHelperSize(accel_helpers);
                samples_accel_i = addSampleToData(accel_data, samples_accel_i, accel_with_offset);
                drawGraph(accel_helpers, accel_data, samples_accel_i);
                for (var i = 0; i < 3; i++) {
                    if (Math.abs(accel_with_offset[i]) > Math.abs(accel_max_read[i])) { accel_max_read[i] = accel_with_offset[i]; }
                }
                computeAndUpdate(accel_with_offset, accel_data, accel_max_read);

            }

            function update_gyro_graph() {
                var gyro = [
                    SENSOR_DATA.gyroscope[0],
                    SENSOR_DATA.gyroscope[1],
                    SENSOR_DATA.gyroscope[2]
                    ];

                updateGraphHelperSize(gyro_helpers);
                samples_gyro_i = addSampleToData(gyro_data, samples_gyro_i, gyro);
                drawGraph(gyro_helpers, gyro_data, samples_gyro_i);
                for (var i = 0; i < 3; i++) {
                    if (Math.abs(gyro[i]) > Math.abs(gyro_max_read[i])) { gyro_max_read[i] = gyro[i]; }
                }
                computeAndUpdate(gyro, gyro_data, gyro_max_read);
            }

            function computeAndUpdate(sensor_data, data, max_read) {
                var sum = 0.0;
                for (var j = 0, jlength = data.length; j < jlength; j++) {
                    for (var k = 0, klength = data[j].length; k < klength; k++){
                        sum += data[j][k][1]*data[j][k][1];
                    }
                }
                var rms = Math.sqrt(sum/(data[0].length+data[1].length+data[2].length));

                raw_data_text_ements.x[0].text(sensor_data[0].toFixed(2) + ' (' + max_read[0].toFixed(2) + ')');
                raw_data_text_ements.y[0].text(sensor_data[1].toFixed(2) + ' (' + max_read[1].toFixed(2) + ')');
                raw_data_text_ements.z[0].text(sensor_data[2].toFixed(2) + ' (' + max_read[2].toFixed(2) + ')');
                raw_data_text_ements.rms[0].text(rms.toFixed(4));
            }
        });


        // set refresh speeds according to configuration saved in storage
        ConfigStorage.get(['motors_tab_sensor_settings', 'motors_tab_gyro_settings', 'motors_tab_accel_settings'], function (result) {
            if (result.motors_tab_sensor_settings) {
                var sensor = result.motors_tab_sensor_settings.sensor;
                $('.tab-motors select[name="sensor_choice"]').val(result.motors_tab_sensor_settings.sensor);
            }

            if (result.motors_tab_gyro_settings) {
                TABS.motors.sensorGyroRate = result.motors_tab_gyro_settings.rate;
                TABS.motors.sensorGyroScale = result.motors_tab_gyro_settings.scale;
            }

            if (result.motors_tab_accel_settings) {
                TABS.motors.sensorAccelRate = result.motors_tab_accel_settings.rate;
                TABS.motors.sensorAccelScale = result.motors_tab_accel_settings.scale;
            }
            $('.tab-motors .sensor select:first').change();
        });


        // Amperage
        function power_data_pull() {
            motor_voltage_e.text(i18n.getMessage('motorsVoltageValue', [ANALOG.voltage]));
            motor_mah_drawing_e.text(i18n.getMessage('motorsADrawingValue', [ANALOG.amperage.toFixed(2)]));
            motor_mah_drawn_e.text(i18n.getMessage('motorsmAhDrawnValue', [ANALOG.mAhdrawn]));

        }
        GUI.interval_add('motors_power_data_pull_slow', power_data_pull, 250, true); // 4 fps

        $('a.reset_max').click(function () {
            gyro_max_read = [0, 0, 0];
            accel_max_read = [0, 0, 0];
            accel_offset_established = false;
        });

        var number_of_valid_outputs = (MOTOR_DATA.indexOf(0) > -1) ? MOTOR_DATA.indexOf(0) : 8;
        var rangeMin;
        var rangeMax;
        var neutral3d;
        if (self.escProtocolIsDshot) {
            rangeMin = self.DSHOT_DISARMED_VALUE;
            rangeMax = self.DSHOT_MAX_VALUE;
            neutral3d = self.DSHOT_3D_NEUTRAL;
        } else {
            rangeMin = MOTOR_CONFIG.mincommand;
            rangeMax = MOTOR_CONFIG.maxthrottle;
            //Arbitrary sanity checks
            //Note: values may need to be revisited
            neutral3d = (MOTOR_3D_CONFIG.neutral > 1575 || MOTOR_3D_CONFIG.neutral < 1425) ? 1500 : MOTOR_3D_CONFIG.neutral;
        }

        var motors_wrapper = $('.motors .bar-wrapper'),
        servos_wrapper = $('.servos .bar-wrapper');

        for (var i = 0; i < 8; i++) {
            motors_wrapper.append('\
                    <div class="m-block motor-' + i + '">\
                    <div class="meter-bar">\
                    <div class="label"></div>\
                    <div class="indicator">\
                    <div class="label">\
                    <div class="label"></div>\
                    </div>\
                    </div>\
                    </div>\
                    </div>\
            ');

            servos_wrapper.append('\
                    <div class="m-block servo-' + (7 - i) + '">\
                    <div class="meter-bar">\
                    <div class="label"></div>\
                    <div class="indicator">\
                    <div class="label">\
                    <div class="label"></div>\
                    </div>\
                    </div>\
                    </div>\
                    </div>\
            ');
        }

        $('div.sliders input').prop('min', rangeMin)
        .prop('max', rangeMax);
        $('div.values li:not(:last)').text(rangeMin);

        // UI hooks
        function setSlidersDefault() {
            // change all values to default
            if (self.feature3DEnabled) {
                $('div.sliders input').val(neutral3d);
            } else {
                $('div.sliders input').val(rangeMin);
            }
        }

        function setSlidersEnabled(isEnabled) {
            if (isEnabled && !self.armed) {
                $('div.sliders input').slice(0, number_of_valid_outputs).prop('disabled', false);

                // unlock master slider
                $('div.sliders input:last').prop('disabled', false);
            } else {
                setSlidersDefault();

                // disable sliders / min max
                $('div.sliders input').prop('disabled', true);
            }

            $('div.sliders input').trigger('input');
        }

        setSlidersDefault();

        $('#motorsEnableTestMode').change(function () {
            var enabled = $(this).is(':checked');

            setSlidersEnabled(enabled);

            $('div.sliders input').trigger('input');

            mspHelper.setArmingEnabled(enabled, enabled);
        }).change();

        var buffering_set_motor = [],
        buffer_delay = false;
        $('div.sliders input:not(.master)').on('input', function () {
            var index = $(this).index(),
            buffer = [];

            $('div.values li').eq(index).text($(this).val());

            for (var i = 0; i < 8; i++) {
                var val = parseInt($('div.sliders input').eq(i).val());
                buffer.push16(val);
            }

            buffering_set_motor.push(buffer);

            if (!buffer_delay) {
                buffer_delay = setTimeout(function () {
                    buffer = buffering_set_motor.pop();

                    MSP.send_message(MSPCodes.MSP_SET_MOTOR, buffer);

                    buffering_set_motor = [];
                    buffer_delay = false;
                }, 10);
            }
        });

        $('div.sliders input.master').on('input', function () {
            var val = $(this).val();

            $('div.sliders input:not(:disabled, :last)').val(val);
            $('div.values li:not(:last)').slice(0, number_of_valid_outputs).text(val);
            $('div.sliders input:not(:last):first').trigger('input');
        });

        // check if motors are already spinning
        var motors_running = false;

        for (var i = 0; i < number_of_valid_outputs; i++) {
            if (!self.feature3DEnabled) {
                if (MOTOR_DATA[i] > rangeMin) {
                    motors_running = true;
                }
            } else {
                if ((MOTOR_DATA[i] < MOTOR_3D_CONFIG.deadband3d_low) || (MOTOR_DATA[i] > MOTOR_3D_CONFIG.deadband3d_high)) {
                    motors_running = true;
                }
            }
        }

        if (motors_running) {
            $('#motorsEnableTestMode').prop('checked', true).change();

            // motors are running adjust sliders to current values

            var sliders = $('div.sliders input:not(.master)');

            var master_value = MOTOR_DATA[0];
            for (var i = 0; i < MOTOR_DATA.length; i++) {
                if (MOTOR_DATA[i] > 0) {
                    sliders.eq(i).val(MOTOR_DATA[i]);

                    if (master_value !== MOTOR_DATA[i]) {
                        master_value = false;
                    }
                }
            }

            // only fire events when all values are set
            sliders.trigger('input');

            // slide master slider if condition is valid
            if (master_value) {
                $('div.sliders input.master').val(master_value)
                .trigger('input');
            }
        }

        // data pulling functions used inside interval timer

        function get_status() {
            // status needed for arming flag
            MSP.send_message(MSPCodes.MSP_STATUS, false, false, get_motor_data);
        }

        function get_motor_data() {
            MSP.send_message(MSPCodes.MSP_MOTOR, false, false, get_servo_data);
        }

        function get_servo_data() {
            MSP.send_message(MSPCodes.MSP_SERVO, false, false, update_ui);
        }

        var full_block_scale = rangeMax - rangeMin;

        function update_ui() {
            var previousArmState = self.armed;
            var block_height = $('div.m-block:first').height();

            for (var i = 0; i < MOTOR_DATA.length; i++) {
                var motorValue = MOTOR_DATA[i];
                var barHeight = motorValue - rangeMin,
                margin_top = block_height - (barHeight * (block_height / full_block_scale)).clamp(0, block_height),
                height = (barHeight * (block_height / full_block_scale)).clamp(0, block_height),
                color = parseInt(barHeight * 0.009);

                $('.motor-' + i + ' .label', motors_wrapper).text(motorValue);
                $('.motor-' + i + ' .indicator', motors_wrapper).css({
                    'margin-top' : margin_top + 'px',
                    'height' : height + 'px',
                    'background-color' : 'rgba(34,183,235,1.'+ color +')'
                });
            }

            // servo indicators are still using old (not flexible block scale), it will be changed in the future accordingly
            for (var i = 0; i < SERVO_DATA.length; i++) {
                var data = SERVO_DATA[i] - 1000,
                margin_top = block_height - (data * (block_height / 1000)).clamp(0, block_height),
                height = (data * (block_height / 1000)).clamp(0, block_height),
                color = parseInt(data * 0.009);

                $('.servo-' + i + ' .label', servos_wrapper).text(SERVO_DATA[i]);
                $('.servo-' + i + ' .indicator', servos_wrapper).css({'margin-top' : margin_top + 'px', 'height' : height + 'px', 'background-color' : 'rgba(34,183,235,1'+ color +')'});
            }
            //keep the following here so at least we get a visual cue of our motor setup
            update_arm_status();

            if (previousArmState !== self.armed) {
                console.log('arm state change detected');

                $('#motorsEnableTestMode').change();
            }
        }

        // enable Status and Motor data pulling
        GUI.interval_add('motor_and_status_pull', get_status, 50, true);

        GUI.content_ready(callback);
    }
};

TABS.motors.cleanup = function (callback) {
    TABS.motors.stopSpin();
    $('.tab-motors dialog').each(function () {
        if (this.open) {
            this.close();
        }
    });
    if  ($('#motorsEnableTestMode').is(':checked')) {
        console.log('reboot due arming enabled');
        GUI.log(i18n.getMessage('deviceRebooting'));
        MSP.send_message(MSPCodes.MSP_SET_REBOOT, false, false);
    }
    if (callback) { callback(); }
};

// Mixer, ESC/motor features and 3D settings, moved here from the Configuration tab so that
// everything about the motors sits on one tab. Saved with the tab's own Save button.
TABS.motors.setupMotorConfig = function () {
    const self = this;
    const root = $('.tab-motors .motorConfig');

    self.savedMixer = MIXER_CONFIG.mixer;
    self.savedReverseMotorDir = MIXER_CONFIG.reverseMotorDir;

    // Mixer
    const mixer_list_e = $('select.mixerList', root);
    for (let selectIndex = 0; selectIndex < mixerList.length; selectIndex++) {
        mixerList.forEach(function (mixerEntry, mixerIndex) {
            if (mixerEntry.pos === selectIndex) {
                mixer_list_e.append('<option value="' + (mixerIndex + 1) + '">' + mixerEntry.name + '</option>');
            }
        });
    }

    function refreshMixerPreview() {
        const reverse = MIXER_CONFIG.reverseMotorDir ? '_reversed' : '';
        $('.tab-motors .mixerPreview img').attr('src', '../resources/motor_order/' + mixerList[MIXER_CONFIG.mixer - 1].image + reverse + '.svg');
        self.updateAssistantButtons();
    }

    $('#reverseMotorSwitch').change(function () {
        MIXER_CONFIG.reverseMotorDir = $(this).prop('checked') ? 1 : 0;
        refreshMixerPreview();
    }).prop('checked', MIXER_CONFIG.reverseMotorDir !== 0);

    mixer_list_e.change(function () {
        MIXER_CONFIG.mixer = parseInt($(this).val());
        refreshMixerPreview();
    }).val(MIXER_CONFIG.mixer);

    // ESC/motor and 3D features
    const features_e = $('.features', root);
    FEATURE_CONFIG.features.generateElements(features_e);

    function checkShowDisarmDelay() {
        $('div.disarmdelay', root).toggle(FEATURE_CONFIG.features.isEnabled('MOTOR_STOP'));
    }

    function checkUpdate3dControls() {
        $('._3dSettings', root).toggle(FEATURE_CONFIG.features.isEnabled('3D'));
    }

    $('input.feature', features_e).change(function () {
        const element = $(this);
        FEATURE_CONFIG.features.updateData(element);
        updateTabList(FEATURE_CONFIG.features);
        if (element.attr('name') === 'MOTOR_STOP') {
            checkShowDisarmDelay();
        } else if (element.attr('name') === '3D') {
            checkUpdate3dControls();
        }
    });

    // ESC protocol
    const escprotocols = ['PWM', 'ONESHOT125', 'ONESHOT42', 'MULTISHOT', 'BRUSHED', 'DSHOT150', 'DSHOT300', 'DSHOT600', 'DSHOT1200'];
    if (semver.gte(CONFIG.apiVersion, "1.48.0")) {
        escprotocols.push('DSHOT2400');
        escprotocols.push('DSHOT4800');
    }
    escprotocols.push('PROSHOT1000');

    const esc_protocol_e = $('select.escprotocol', root);
    for (let i = 0; i < escprotocols.length; i++) {
        esc_protocol_e.append('<option value="' + (i + 1) + '">' + escprotocols[i] + '</option>');
    }

    $('#unsyncedPWMSwitch').change(function () {
        $('div.unsyncedpwmfreq', root).toggle($(this).is(':checked'));
    }).prop('checked', PID_ADVANCED_CONFIG.use_unsyncedPwm !== 0);
    $('input[name="unsyncedpwmfreq"]', root).val(PID_ADVANCED_CONFIG.motor_pwm_rate);
    $('input[name="digitalIdlePercent"]', root).val(PID_ADVANCED_CONFIG.digitalIdlePercent.toFixed(2));

    if (semver.gte(CONFIG.apiVersion, "1.54.0")) {
        $('input[name="motorPoleCount"]', root).val(PID_ADVANCED_CONFIG.motorPoleCount);
        $('div.motorPoleCount', root).show();
    } else {
        $('div.motorPoleCount', root).hide();
    }

    self.setupRpmFilter(root);

    esc_protocol_e.val(PID_ADVANCED_CONFIG.fast_pwm_protocol + 1);
    esc_protocol_e.change(function () {
        const protocol = parseInt($(this).val()) - 1;
        const isDshot = protocol >= TABS.configuration.DSHOT_PROTOCOL_MIN_VALUE;
        $('div.minthrottle, div.maxthrottle, div.mincommand, div.checkboxPwm', root).toggle(!isDshot);
        $('div.digitalIdlePercent', root).toggle(isDshot);
        if (isDshot) {
            $('div.unsyncedpwmfreq', root).hide();
        } else {
            $('#unsyncedPWMSwitch').change();
        }
        self.updateRpmFilterProtocol(root, protocol);
        updateDigitalIdleState();
    }).change();

    // With bidirectional DShot and dynamic idle, the firmware ignores the DShot idle value
    function updateDigitalIdleState() {
        const protocol = parseInt(esc_protocol_e.val()) - 1;
        const replaced = FeedforwardIdle.replacesDshotIdle(FEEDFORWARD_IDLE,
            RPM_FILTER_CONFIG.supported && $('#dshotBidirSwitch').is(':checked'),
            protocol >= TABS.configuration.DSHOT_PROTOCOL_MIN_VALUE,
            FEATURE_CONFIG.features.isEnabled('3D'));
        $('input[name="digitalIdlePercent"]', root).prop('disabled', replaced);
        $('div.digitalIdlePercent', root).toggleClass('replacedByDynIdle', replaced);
        $('p.digitalIdleReplaced', root).toggle(replaced)
            .text(replaced ? i18n.getMessage('motorsDigitalIdleReplacedByDynIdle', [FEEDFORWARD_IDLE.dyn_idle_min_rpm * 100]) : '');
    }
    $('#dshotBidirSwitch').change(updateDigitalIdleState);
    $('input.feature[name="3D"]', features_e).change(updateDigitalIdleState);
    updateDigitalIdleState();

    // Disarm
    $('input[name="autodisarmdelay"]', root).val(ARMING_CONFIG.auto_disarm_delay);
    $('#disarmkillswitch').prop('checked', ARMING_CONFIG.disarm_kill_switch !== 0);
    $('div.disarm', root).show();
    if (!isExpertModeEnabled()) {
        $('#disarmkillswitch').prop('checked', true);
        $('div.disarm', root).hide();
    }

    // Throttle and 3D
    $('input[name="minthrottle"]', root).val(MOTOR_CONFIG.minthrottle);
    $('input[name="maxthrottle"]', root).val(MOTOR_CONFIG.maxthrottle);
    $('input[name="mincommand"]', root).val(MOTOR_CONFIG.mincommand);
    $('input[name="3ddeadbandlow"]', root).val(MOTOR_3D_CONFIG.deadband3d_low);
    $('input[name="3ddeadbandhigh"]', root).val(MOTOR_3D_CONFIG.deadband3d_high);
    $('input[name="3dneutral"]', root).val(MOTOR_3D_CONFIG.neutral);

    checkShowDisarmDelay();
    checkUpdate3dControls();

    $('.tab-motors a.save').click(function () {
        if ($('#motorsEnableTestMode').is(':checked')) {
            $('#motorsEnableTestMode').prop('checked', false).change();
        }

        const protectedSaveToken = MSP.beginProtectedSave();

        ARMING_CONFIG.auto_disarm_delay = parseInt($('input[name="autodisarmdelay"]', root).val());
        ARMING_CONFIG.disarm_kill_switch = $('#disarmkillswitch').is(':checked') ? 1 : 0;

        MOTOR_CONFIG.minthrottle = parseInt($('input[name="minthrottle"]', root).val());
        MOTOR_CONFIG.maxthrottle = parseInt($('input[name="maxthrottle"]', root).val());
        MOTOR_CONFIG.mincommand = parseInt($('input[name="mincommand"]', root).val());

        MOTOR_3D_CONFIG.deadband3d_low = parseInt($('input[name="3ddeadbandlow"]', root).val());
        MOTOR_3D_CONFIG.deadband3d_high = parseInt($('input[name="3ddeadbandhigh"]', root).val());
        MOTOR_3D_CONFIG.neutral = parseInt($('input[name="3dneutral"]', root).val());

        PID_ADVANCED_CONFIG.fast_pwm_protocol = parseInt(esc_protocol_e.val()) - 1;
        PID_ADVANCED_CONFIG.use_unsyncedPwm = $('#unsyncedPWMSwitch').is(':checked') ? 1 : 0;
        PID_ADVANCED_CONFIG.motor_pwm_rate = parseInt($('input[name="unsyncedpwmfreq"]', root).val());
        PID_ADVANCED_CONFIG.digitalIdlePercent = parseFloat($('input[name="digitalIdlePercent"]', root).val());
        if (semver.gte(CONFIG.apiVersion, "1.54.0")) {
            PID_ADVANCED_CONFIG.motorPoleCount = parseInt($('input[name="motorPoleCount"]', root).val());
        }

        const steps = [
            MSPCodes.MSP_SET_FEATURE_CONFIG,
            MSPCodes.MSP_SET_MIXER_CONFIG,
            MSPCodes.MSP_SET_MOTOR_CONFIG,
            MSPCodes.MSP_SET_MOTOR_3D_CONFIG,
            MSPCodes.MSP_SET_ADVANCED_CONFIG,
            MSPCodes.MSP_SET_ARMING_CONFIG,
        ];
        if (RPM_FILTER_CONFIG.supported) {
            self.readRpmFilterInputs(root);
            steps.push(MSPCodes.MSP_SET_RPM_FILTER_CONFIG);
        }

        function next(index) {
            if (index < steps.length) {
                MSP.send_message(steps[index], mspHelper.crunch(steps[index]), false, function () { next(index + 1); });
                return;
            }
            MSP.send_message(MSPCodes.MSP_EEPROM_WRITE, false, false, function () {
                GUI.log(i18n.getMessage('configurationEepromSaved'));
                GUI.tab_switch_cleanup(function () {
                    MSP.send_message(MSPCodes.MSP_SET_REBOOT, false, false);
                    reinitialiseConnection(self);
                });
                MSP.endProtectedSave(protectedSaveToken);
            });
        }
        next(0);
    });
};

// ---------------------------------------------------------------------------------------------
// Bidirectional DShot and RPM filter (MSP API 1.55.1, H7 firmware only)
//
// Shown only when the FC answers MSP_RPM_FILTER_CONFIG. The settings take effect after the
// save and reboot. Motor RPM is polled at 4 Hz, and only while bidirectional DShot runs, to
// keep the extra MSP load on the FC low.
// ---------------------------------------------------------------------------------------------

TABS.motors.RPM_FILTER_DSHOT_PROTOCOLS = [5, 6, 7]; // DSHOT150, DSHOT300, DSHOT600
TABS.motors.RPM_TELEMETRY_INTERVAL_MS = 250;

TABS.motors.setupRpmFilter = function (root) {
    const self = this;
    const box = $('div.rpmFilter', root);

    if (!RPM_FILTER_CONFIG.supported) {
        box.hide();
        return;
    }
    box.show();

    $('#dshotBidirSwitch').prop('checked', RPM_FILTER_CONFIG.dshot_bidir !== 0).change(function () {
        $('div.rpmFilterSettings', root).toggle($(this).is(':checked'));
    }).change();

    $('input[name="rpmHarmonics"]', root).val(RPM_FILTER_CONFIG.harmonics);
    $('input[name="rpmNotchMin"]', root).val(RPM_FILTER_CONFIG.notch_min_hz);
    $('input[name="rpmNotchQ"]', root).val((RPM_FILTER_CONFIG.notch_q / 100).toFixed(2));
    $('input[name="rpmLpf"]', root).val(RPM_FILTER_CONFIG.lpf_hz);

    // Same firmware setting (motor_poles) as the pole count field above
    $('input[name="motorPoleCount"]', root).val(RPM_FILTER_CONFIG.motor_poles);

    let statusKey;
    if (!RPM_FILTER_CONFIG.dshot_bidir) {
        statusKey = 'motorsRpmFilterStatusOff';
    } else if (!RPM_FILTER_CONFIG.bidir_active) {
        statusKey = 'motorsRpmFilterStatusBidirInactive';
    } else if (!RPM_FILTER_CONFIG.filter_active) {
        statusKey = 'motorsRpmFilterStatusFilterInactive';
    } else {
        statusKey = 'motorsRpmFilterStatusActive';
    }
    $('div.rpmFilterStatus', root).text(i18n.getMessage(statusKey))
        .toggleClass('active', statusKey === 'motorsRpmFilterStatusActive');

    if (RPM_FILTER_CONFIG.bidir_active) {
        GUI.interval_add('motor_telemetry_pull', function () {
            MSP.send_message(MSPCodes.MSP_MOTOR_TELEMETRY, false, false, function () {
                self.renderMotorTelemetry(root);
            });
        }, self.RPM_TELEMETRY_INTERVAL_MS, true);
    }
};

TABS.motors.updateRpmFilterProtocol = function (root, protocol) {
    if (!RPM_FILTER_CONFIG.supported) {
        return;
    }
    const compatible = this.RPM_FILTER_DSHOT_PROTOCOLS.indexOf(protocol) > -1;
    $('div.rpmFilterProtocolWarning', root).toggle(!compatible);
    if (!compatible) {
        $('#dshotBidirSwitch').prop('checked', false).change();
    }
    $('#dshotBidirSwitch').prop('disabled', !compatible);
};

TABS.motors.readRpmFilterInputs = function (root) {
    function clampedInt(name, min, max, fallback) {
        const value = parseInt($('input[name="' + name + '"]', root).val());
        return isNaN(value) ? fallback : Math.min(max, Math.max(min, value));
    }

    RPM_FILTER_CONFIG.dshot_bidir = $('#dshotBidirSwitch').is(':checked') ? 1 : 0;
    RPM_FILTER_CONFIG.harmonics = clampedInt('rpmHarmonics', 0, 3, RPM_FILTER_CONFIG.harmonics);
    RPM_FILTER_CONFIG.notch_min_hz = clampedInt('rpmNotchMin', 50, 200, RPM_FILTER_CONFIG.notch_min_hz);
    RPM_FILTER_CONFIG.lpf_hz = clampedInt('rpmLpf', 100, 500, RPM_FILTER_CONFIG.lpf_hz);
    const q = parseFloat($('input[name="rpmNotchQ"]', root).val());
    if (!isNaN(q)) {
        RPM_FILTER_CONFIG.notch_q = Math.min(3000, Math.max(250, Math.round(q * 100)));
    }
    const poles = parseInt($('input[name="motorPoleCount"]', root).val());
    if (!isNaN(poles)) {
        RPM_FILTER_CONFIG.motor_poles = Math.min(255, Math.max(4, poles)); // firmware constrains to 4..255
    }
};

TABS.motors.renderMotorTelemetry = function (root) {
    const parts = MOTOR_TELEMETRY_DATA.rpm.map(function (rpm, i) {
        return i18n.getMessage('motorsRpmTelemetryMotor', [i + 1, rpm, MOTOR_TELEMETRY_DATA.invalidPercent[i].toFixed(1)]);
    });
    $('div.rpmTelemetry', root).text(parts.join('   '));
};

// ---------------------------------------------------------------------------------------------
// Motor order and motor direction assistants
//
// Both spin one motor at a time with MSP_SET_MOTOR (props off), and apply the result through a
// short background CLI session, since EmuFlight has no MSP message for either setting:
//   order:     set motor_output_reordering = ...  then save
//   direction: dshotprog <motor> 7|8  then dshotprog <motor> 12 (ESC saves it), then exit
// ---------------------------------------------------------------------------------------------

TABS.motors.ASSISTANT_SPIN_MS = 2000;
TABS.motors.ASSISTANT_SPIN_THROTTLE = 0.06; // share of the motor range, a slow spin

TABS.motors.assistantMotorCount = function () {
    const layoutCount = MotorLayout.motorCount(this.savedMixer);
    const outputs = (MOTOR_DATA.indexOf(0) > -1) ? MOTOR_DATA.indexOf(0) : 8;
    return Math.min(layoutCount, outputs || layoutCount);
};

TABS.motors.updateAssistantButtons = function () {
    const supported = MotorLayout.isSupported(this.savedMixer);
    const unsaved = MIXER_CONFIG.mixer !== this.savedMixer || MIXER_CONFIG.reverseMotorDir !== this.savedReverseMotorDir;
    let note = 'motorsAssistantsNote';
    if (unsaved) {
        note = 'motorsAssistantsSaveFirst';
    } else if (!supported) {
        note = 'motorsAssistantsUnsupportedMixer';
    }
    $('.motorAssistantsNote').text(i18n.getMessage(note));
    $('#motorOrderAssistant, #motorDirectionAssistant').toggleClass('disabled', unsaved || !supported);
    $('#motorDirectionAssistant').toggleClass('disabled', unsaved || !supported || !this.escProtocolIsDshot);
    if (!this.escProtocolIsDshot && supported && !unsaved) {
        $('.motorAssistantsNote').text(i18n.getMessage('motorsAssistantsDirectionNeedsDshot'));
    }
};

TABS.motors.spinValue = function () {
    const span = this.escProtocolIsDshot ? (this.DSHOT_MAX_VALUE - this.DSHOT_DISARMED_VALUE) : (MOTOR_CONFIG.maxthrottle - MOTOR_CONFIG.minthrottle);
    if (this.feature3DEnabled) {
        const neutral = this.escProtocolIsDshot ? this.DSHOT_3D_NEUTRAL : MOTOR_3D_CONFIG.neutral;
        return Math.round(neutral + span / 2 * this.ASSISTANT_SPIN_THROTTLE + (this.escProtocolIsDshot ? 0 : (MOTOR_3D_CONFIG.deadband3d_high - neutral)));
    }
    const low = this.escProtocolIsDshot ? this.DSHOT_DISARMED_VALUE : MOTOR_CONFIG.minthrottle;
    return Math.round(low + span * this.ASSISTANT_SPIN_THROTTLE);
};

TABS.motors.stopValue = function () {
    if (this.feature3DEnabled) {
        return this.escProtocolIsDshot ? this.DSHOT_3D_NEUTRAL : MOTOR_3D_CONFIG.neutral;
    }
    return this.escProtocolIsDshot ? this.DSHOT_DISARMED_VALUE : MOTOR_CONFIG.mincommand;
};

TABS.motors.sendMotorValues = function (spinIndex) {
    const buffer = [];
    for (let i = 0; i < 8; i++) {
        buffer.push16(i === spinIndex ? this.spinValue() : this.stopValue());
    }
    MSP.send_message(MSPCodes.MSP_SET_MOTOR, buffer);
};

// Spins one motor for ASSISTANT_SPIN_MS. done() runs once it has stopped.
TABS.motors.spinMotor = function (index, done) {
    const self = this;
    self.stopSpin();
    mspHelper.setArmingEnabled(true, true, function () {
        self.sendMotorValues(index);
        // MSP_SET_MOTOR values time out in the firmware after a while: keep them fresh
        self._spinRefresh = setInterval(function () { self.sendMotorValues(index); }, 250);
        self._spinTimer = setTimeout(function () {
            self.stopSpin();
            if (done) { done(); }
        }, self.ASSISTANT_SPIN_MS);
    });
};

TABS.motors.stopSpin = function () {
    const wasSpinning = !!(this._spinTimer || this._spinRefresh);
    clearTimeout(this._spinTimer);
    clearInterval(this._spinRefresh);
    this._spinTimer = null;
    this._spinRefresh = null;
    if (wasSpinning && CONFIGURATOR.connectionValid && !CONFIGURATOR.cliActive) {
        this.sendMotorValues(-1);
        mspHelper.setArmingEnabled(false, false);
    }
};

// Draws the craft seen from above with one button per motor.
TABS.motors.drawAssistantDiagram = function (dialog, options) {
    const self = this;
    const diagram = $('.motorAssistantDiagram', dialog);
    diagram.find('.assistantMotor').remove();
    const count = self.assistantMotorCount();
    // Same drawing as the mixer preview, behind the motor buttons, when its motor positions are known
    const image = mixerList[self.savedMixer - 1].image;
    const onImage = MotorLayout.imagePositions(image, count);
    const positions = onImage || MotorLayout.positions(self.savedMixer);
    const reverse = self.savedReverseMotorDir ? '_reversed' : '';
    $('.motorAssistantCraft', diagram).toggle(!!onImage)
        .attr('src', onImage ? '../resources/motor_order/' + image + reverse + '.svg' : '');
    diagram.toggleClass('withCraft', !!onImage);
    for (let i = 0; i < count; i++) {
        const dir = MotorLayout.direction(self.savedMixer, i, self.savedReverseMotorDir);
        const button = $('<a href="#" class="assistantMotor"></a>')
            .attr('data-index', i)
            .css({ left: positions[i].x + '%', top: positions[i].y + '%' })
            .append($('<span class="assistantMotorLabel"></span>').text(options.label(i)));
        if (options.showDirection && dir) {
            button.addClass(dir).append($('<span class="assistantMotorArrow"></span>').text(dir === 'cw' ? '↻' : '↺'));
        }
        diagram.append(button);
    }
    diagram.find('.assistantMotor').click(function (e) {
        e.preventDefault();
        options.click(parseInt($(this).attr('data-index')), $(this));
    });
};

TABS.motors.setupAssistants = function () {
    const self = this;

    self.updateAssistantButtons();

    function openDialog(dialog) {
        if ($('#motorsEnableTestMode').is(':checked')) {
            $('#motorsEnableTestMode').prop('checked', false).change();
        }
        $('.propsRemoved', dialog).prop('checked', false).change();
        dialog[0].showModal();
    }

    function closeDialog(dialog) {
        self.stopSpin();
        if (dialog[0].open) {
            dialog[0].close();
        }
    }

    function propsRemoved(dialog) {
        if (!$('.propsRemoved', dialog).is(':checked')) {
            $('.motorAssistantStatus', dialog).text(i18n.getMessage('motorsAssistantConfirmProps'));
            return false;
        }
        return true;
    }

    // Applies CLI commands, then reconnects to this tab. Shows failures in the dialog.
    function runCli(dialog, buildCommands, save, onSuccess) {
        $('.motorAssistantStatus', dialog).text(i18n.getMessage('motorsAssistantApplying'));
        $('a', dialog).addClass('disabled');
        self.stopSpin();
        const session = new CliSession();
        session.enter(function (ok) {
            if (!ok) {
                session.abandon();
                closeDialog(dialog);
                GUI.log(i18n.getMessage('motorsAssistantCliFailed'));
                return;
            }
            buildCommands(session, function (commands) {
                session.commands(commands, 3000, function (allOk, replies) {
                    const failed = !allOk || replies.some(function (r) { return /###ERROR|Invalid|Parse error|Unknown command/i.test(r); });
                    if (failed) {
                        console.log('[motors assistant] CLI replies', replies);
                        GUI.log(i18n.getMessage('motorsAssistantCliFailed'));
                    } else {
                        GUI.log(i18n.getMessage('motorsAssistantApplied'));
                        if (onSuccess) {
                            onSuccess();
                        }
                    }
                    closeDialog(dialog);
                    // a failed command sequence must not be saved
                    session.finish(save && !failed, function () {
                        $('#tabs .tab_motors a').click();
                    });
                });
            });
        });
    }

    // ---- Motor order ----
    const orderDialog = $('.motorOrderDialog');
    let observed = [];
    let current = 0;

    function orderStatus() {
        const count = self.assistantMotorCount();
        if (current < count) {
            $('.motorAssistantStatus', orderDialog).text(i18n.getMessage('motorsOrderAssistantStep', [current + 1, count]));
        } else {
            $('.motorAssistantStatus', orderDialog).text(i18n.getMessage('motorsOrderAssistantDone'));
        }
        $('.assistantApply', orderDialog).toggleClass('disabled', current < count);
        $('.assistantSpinAgain', orderDialog).toggleClass('disabled', current >= count);
        $('.assistantStart', orderDialog).parent().toggle(!self._orderStarted);
        $('.assistantSpinAgain, .assistantRestart', orderDialog).parent().toggle(!!self._orderStarted);
    }

    function orderDraw() {
        self.drawAssistantDiagram(orderDialog, {
            showDirection: false,
            label: function (i) {
                const spun = observed.indexOf(i);
                return spun >= 0 ? String(spun + 1) : '?';
            },
            click: function (position) {
                const count = self.assistantMotorCount();
                if (!self._orderStarted || current >= count || observed.indexOf(position) >= 0) {
                    return;
                }
                self.stopSpin();
                observed[current] = position;
                current++;
                orderDraw();
                orderStatus();
                if (current < count) {
                    self.spinMotor(current);
                }
            },
        });
        $('.assistantMotor', orderDialog).each(function () {
            $(this).toggleClass('assigned', observed.indexOf(parseInt($(this).attr('data-index'))) >= 0);
        });
    }

    function orderReset() {
        observed = [];
        current = 0;
        self._orderStarted = false;
        orderDraw();
        $('a', orderDialog).removeClass('disabled');
        orderStatus();
        $('.motorAssistantStatus', orderDialog).text(i18n.getMessage('motorsOrderAssistantHelp'));
    }

    $('#motorOrderAssistant').click(function (e) {
        e.preventDefault();
        if ($(this).hasClass('disabled')) {
            return;
        }
        openDialog(orderDialog);
        orderReset();
    });

    $('.assistantStart, .assistantRestart', orderDialog).click(function (e) {
        e.preventDefault();
        if (!propsRemoved(orderDialog)) {
            return;
        }
        orderReset();
        self._orderStarted = true;
        orderStatus();
        self.spinMotor(0);
    });

    $('.assistantSpinAgain', orderDialog).click(function (e) {
        e.preventDefault();
        if ($(this).hasClass('disabled') || !self._orderStarted || current >= self.assistantMotorCount()) {
            return;
        }
        self.spinMotor(current);
    });

    $('.assistantCancel', orderDialog).click(function (e) {
        e.preventDefault();
        closeDialog(orderDialog);
    });

    $('.assistantApply', orderDialog).click(function (e) {
        e.preventDefault();
        if ($(this).hasClass('disabled')) {
            return;
        }
        const count = self.assistantMotorCount();
        runCli(orderDialog, function (session, proceed) {
            session.command('get motor_output_reordering', 3000, function (ok, reply) {
                const currentOrder = ok ? MotorLayout.parseReordering(reply) : null;
                const newOrder = currentOrder ? MotorLayout.computeReordering(currentOrder, observed, count) : null;
                if (!newOrder) {
                    console.log('[motors assistant] could not read motor_output_reordering', reply);
                    proceed(['set motor_output_reordering = INVALID']); // reported as a failure, nothing saved
                    return;
                }
                proceed(['set motor_output_reordering = ' + newOrder.join(',')]);
            });
        }, true);
    });

    // ---- Motor direction ----
    const directionDialog = $('.motorDirectionDialog');
    let toFlip = [];

    function directionDraw() {
        const count = self.assistantMotorCount();
        self.drawAssistantDiagram(directionDialog, {
            showDirection: true,
            label: function (i) { return String(i + 1); },
            click: function (i) {
                if (propsRemoved(directionDialog)) {
                    $('.motorAssistantStatus', directionDialog).text(i18n.getMessage('motorsDirectionAssistantSpinning', [i + 1]));
                    self.spinMotor(i, function () {
                        $('.motorAssistantStatus', directionDialog).text(i18n.getMessage('motorsDirectionAssistantHelp'));
                    });
                }
            },
        });
        const list = $('.motorDirectionList', directionDialog).empty();
        for (let i = 0; i < count; i++) {
            const dir = MotorLayout.direction(self.savedMixer, i, self.savedReverseMotorDir);
            const row = $('<tr></tr>');
            row.append($('<td></td>').text(i18n.getMessage('motorsDirectionAssistantMotor', [i + 1])));
            row.append($('<td></td>').text(dir ? i18n.getMessage(dir === 'cw' ? 'motorsAssistantCw' : 'motorsAssistantCcw') : '-'));
            const spin = $('<a href="#" class="assistantSpin"></a>').text(i18n.getMessage('motorsDirectionAssistantSpin'));
            spin.click(function (e) {
                e.preventDefault();
                directionDialog.find('.assistantMotor[data-index="' + i + '"]').click();
            });
            row.append($('<td class="default_btn"></td>').append(spin));
            const flip = $('<input type="checkbox" class="togglesmall"/>').prop('checked', toFlip[i] === true);
            flip.change(function () {
                toFlip[i] = $(this).is(':checked');
                $('.assistantApply', directionDialog).toggleClass('disabled', toFlip.indexOf(true) < 0);
            });
            row.append($('<td></td>').append($('<label></label>').append(flip).append($('<span></span>').text(' ' + i18n.getMessage('motorsDirectionAssistantWrong')))));
            list.append(row);
        }
    }

    $('#motorDirectionAssistant').click(function (e) {
        e.preventDefault();
        if ($(this).hasClass('disabled')) {
            return;
        }
        toFlip = [];
        openDialog(directionDialog);
        $('a', directionDialog).removeClass('disabled');
        $('.assistantApply', directionDialog).addClass('disabled');
        $('.motorAssistantStatus', directionDialog).text(i18n.getMessage('motorsDirectionAssistantHelp'));
        directionDraw();
    });

    $('.assistantCancel', directionDialog).click(function (e) {
        e.preventDefault();
        closeDialog(directionDialog);
    });

    $('.assistantApply', directionDialog).click(function (e) {
        e.preventDefault();
        if ($(this).hasClass('disabled')) {
            return;
        }
        const motors = [];
        toFlip.forEach(function (flip, i) {
            if (flip) {
                motors.push(i);
            }
        });
        const storageKey = 'motors_esc_direction_' + (CONFIG.name || CONFIG.boardIdentifier || 'fc');

        ConfigStorage.get(storageKey, function (result) {
            const remembered = (result && result[storageKey]) || {};
            const targets = {};
            runCli(directionDialog, function (session, proceed) {
                const commands = [];
                // Read each ESC's stored direction when ESC telemetry can answer (BLHeli_32,
                // KISS); otherwise fall back to the direction this assistant last set, and
                // assume 'normal' the first time. A wrong guess leaves the motor unchanged, and
                // a second pass flips it.
                function readNext(k) {
                    if (k >= motors.length) {
                        proceed(commands);
                        return;
                    }
                    const motor = motors[k];
                    const useInfo = FEATURE_CONFIG.features.isEnabled('ESC_SENSOR');
                    const decide = function (known) {
                        const currentDir = known || remembered[motor] || 'normal';
                        const target = currentDir === 'reversed' ? 'normal' : 'reversed';
                        targets[motor] = target;
                        commands.push('dshotprog ' + motor + ' ' + (target === 'reversed' ? 8 : 7));
                        commands.push('dshotprog ' + motor + ' 12');
                        readNext(k + 1);
                    };
                    if (useInfo) {
                        session.command('dshotprog ' + motor + ' 6', 3000, function (ok, reply) {
                            decide(ok ? MotorLayout.parseEscDirection(reply) : null);
                        });
                    } else {
                        decide(null);
                    }
                }
                readNext(0);
            }, false, function () {
                // remember what each ESC was set to, only once the FC accepted the commands
                const update = {};
                update[storageKey] = Object.assign({}, remembered, targets);
                ConfigStorage.set(update);
            });
        });
    });
};
