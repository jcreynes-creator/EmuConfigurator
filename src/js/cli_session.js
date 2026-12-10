'use strict';

// Runs a short CLI command sequence in the background, for tabs that need a setting or a
// command MSP does not offer (for example `dshotprog` or `motor_output_reordering`).
//
// Uses the same routing hook as the IMU-F flashing tab: while CONFIGURATOR.cliActive is set
// and CONFIGURATOR.cliActiveReader points at this session, serial_backend.js's read_serial()
// sends every byte here instead of to MSP, and update_live_status() stops its MSP polling.
//
// The firmware reboots when the CLI is left (`exit`) or a `save` runs. finish() sends one of
// them and hands the reconnect over to GUI.pendingAfterReconnect, like TABS.cli.cleanup().
const CliSession = function () {
    this._rxBuffer = '';
    this._inCliMode = false;
    this._timers = new Set();
    this._closed = false;
};

CliSession.ENTER_TIMEOUT_MS = 5000;
CliSession.RECONNECT_WATCHDOG_MS = 15000;

CliSession.prototype.read = function (readInfo) {
    const data = new Uint8Array(readInfo.data);
    let chunk = '';
    for (let i = 0; i < data.length; i++) {
        chunk += String.fromCharCode(data[i]);
    }
    this._rxBuffer += chunk;
    if (!this._inCliMode && this._rxBuffer.indexOf('CLI') !== -1) {
        this._inCliMode = true;
    }
};

CliSession.prototype._send = function (text, callback) {
    const bufferOut = new ArrayBuffer(text.length);
    const bufView = new Uint8Array(bufferOut);
    for (let i = 0; i < text.length; i++) {
        bufView[i] = text.charCodeAt(i);
    }
    serial.send(bufferOut, callback);
};

CliSession.prototype._poll = function (fn, intervalMs) {
    const self = this;
    const id = setInterval(function () {
        if (self._closed) {
            self._stopPoll(id);
            return;
        }
        fn(id);
    }, intervalMs);
    self._timers.add(id);
    return id;
};

CliSession.prototype._stopPoll = function (id) {
    clearInterval(id);
    this._timers.delete(id);
};

CliSession.prototype._stopAll = function () {
    this._timers.forEach(function (id) { clearInterval(id); });
    this._timers.clear();
};

// callback(ok)
CliSession.prototype.enter = function (callback) {
    const self = this;
    self._rxBuffer = '';
    self._inCliMode = false;
    self._closed = false;

    GUI.interval_kill_all();
    MSP.callbacks_cleanup();

    CONFIGURATOR.cliActive = true;
    CONFIGURATOR.cliActiveReader = self;

    const bufferOut = new ArrayBuffer(1);
    new Uint8Array(bufferOut)[0] = 0x23; // '#'
    serial.send(bufferOut);

    let waited = 0;
    self._poll(function (id) {
        waited += 100;
        if (self._inCliMode) {
            self._stopPoll(id);
            // let the welcome text and prompt arrive before the first command
            setTimeout(function () { callback(true); }, 200);
        } else if (waited >= CliSession.ENTER_TIMEOUT_MS) {
            self._stopPoll(id);
            callback(false);
        }
    }, 100);
};

// Sends one command and waits until the reply goes quiet after the prompt ('# ') comes back,
// or timeoutMs passes. callback(ok, replyText)
CliSession.prototype.command = function (line, timeoutMs, callback) {
    const self = this;
    const start = self._rxBuffer.length;
    self._send(line + '\n');
    let waited = 0;
    let lastLength = start;
    let quietFor = 0;
    self._poll(function (id) {
        waited += 20;
        const reply = self._rxBuffer.slice(start);
        if (self._rxBuffer.length !== lastLength) {
            lastLength = self._rxBuffer.length;
            quietFor = 0;
        } else {
            quietFor += 20;
        }
        // The echo of the command line comes first; the reply is done once a new prompt
        // ends the text and nothing more arrived for a moment.
        const body = reply.slice(reply.indexOf(line) >= 0 ? reply.indexOf(line) + line.length : 0);
        if (/\n#\s*$/.test(body) && quietFor >= 100) {
            self._stopPoll(id);
            callback(true, body);
        } else if (waited >= timeoutMs) {
            self._stopPoll(id);
            callback(false, body);
        }
    }, 20);
};

// Runs commands one after the other. callback(ok, replies)
CliSession.prototype.commands = function (lines, timeoutMs, callback) {
    const self = this;
    const replies = [];
    function next(index) {
        if (index >= lines.length) {
            callback(true, replies);
            return;
        }
        self.command(lines[index], timeoutMs, function (ok, reply) {
            replies.push(reply);
            if (!ok) {
                callback(false, replies);
                return;
            }
            next(index + 1);
        });
    }
    next(0);
};

// Leaves the CLI with `save` (keep changes) or `exit` (discard), both reboot the FC.
// afterReconnect runs once the new connection's handshake completes, on whatever tab the
// caller chooses (it gets no arguments).
CliSession.prototype.finish = function (save, afterReconnect) {
    const self = this;
    self._stopAll();
    self._closed = true;

    // A VCP board drops off USB while it reboots: finishOpen() runs the hook after the new
    // handshake. Other boards stay connected and reinitialiseConnection() reloads the tab.
    if (afterReconnect && FC.boardHasVcp()) {
        GUI.pendingAfterReconnect = afterReconnect;
        if (self._watchdog) {
            clearTimeout(self._watchdog);
        }
        self._watchdog = setTimeout(function () {
            if (GUI.pendingAfterReconnect === afterReconnect) {
                GUI.pendingAfterReconnect = null;
            }
        }, CliSession.RECONNECT_WATCHDOG_MS);
    }

    self._send((save ? 'save' : 'exit') + '\n', function () {
        CONFIGURATOR.cliActive = false;
        CONFIGURATOR.cliActiveReader = null;
        reinitialiseConnection(TABS[GUI.active_tab] || null);
    });
};

// Leaves the session without a reboot being possible to confirm: disconnect so that the
// user reconnects with a clean MSP stream.
CliSession.prototype.abandon = function () {
    this._stopAll();
    this._closed = true;
    CONFIGURATOR.cliActive = false;
    CONFIGURATOR.cliActiveReader = null;
    if (CONFIGURATOR.connectionValid && GUI.connected_to) {
        $('div.connect_controls a.connect').click();
    }
};
