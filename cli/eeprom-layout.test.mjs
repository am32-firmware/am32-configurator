// Run with: node --test cli/eeprom-layout.test.mjs
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url, { alias: { '~': root } });
const { EepromLayout, isConfigImage, mergeConfigFile, supportsReceiverInput } = await jiti.import('../src/eeprom.ts');
const { default: bufferToSettings } = await jiti.import('../utils/buffer-to-settings.ts');
const { default: objectToSettingsArray } = await jiti.import('../utils/object-to-settings-array.ts');

// an eeprom image whose other fields all pass their sanitizers unchanged
function image (layout, channel, telemetry) {
    const bytes = new Uint8Array(192).fill(3);
    bytes[0x01] = layout;
    bytes[0x0F] = channel;
    bytes[0x10] = telemetry;
    bytes[0x28] = 10; // sine mode range
    bytes[0x2B] = 100; // temperature limit
    bytes[0x2E] = 7; // input type FBUS
    return bytes;
}

test('layout 4: throttle channel, telemetry protocol and input type survive a round trip', () => {
    const input = image(4, 16, 1);
    const settings = bufferToSettings(input, 4);
    assert.equal(settings.SBUS_CHANNEL, 16);
    assert.equal(settings.TELEMETRY_PROTOCOL, 1);
    assert.equal(settings.ESC_PROTOCOL, 7);

    // every field of the layout round-trips, every other byte stays erased
    const expected = new Uint8Array(192).fill(0xFF);
    for (const { offset, size } of Object.values(EepromLayout)) {
        expected.set(input.subarray(offset, offset + size), offset);
    }
    const written = objectToSettingsArray(settings, 4);
    assert.deepEqual(written, expected);
    assert.deepEqual(bufferToSettings(written, 4), settings);
});

test('values the firmware does not use read as 0', () => {
    for (const [raw, channel] of [[0, 0], [1, 1], [16, 16], [17, 0], [0x31, 0], [0xFF, 0]]) {
        assert.equal(bufferToSettings(image(4, raw, 0), 4).SBUS_CHANNEL, channel, `channel byte ${raw}`);
    }
    for (const [raw, protocol] of [[0, 0], [1, 1], [2, 0], [0x20, 0], [0xFF, 0]]) {
        assert.equal(bufferToSettings(image(4, 0, raw), 4).TELEMETRY_PROTOCOL, protocol, `telemetry byte ${raw}`);
    }
});

test('layout 3: both fields are absent and written erased', () => {
    const settings = bufferToSettings(image(3, 16, 1), 3);
    assert.ok(!('SBUS_CHANNEL' in settings));
    assert.ok(!('TELEMETRY_PROTOCOL' in settings));
    const written = objectToSettingsArray({ ...settings, SBUS_CHANNEL: 16, TELEMETRY_PROTOCOL: 1 }, 3);
    assert.equal(written[0x0F], 0xFF);
    assert.equal(written[0x10], 0xFF);
});

test('read without a layout version (as the app does): sanitized, erased on a layout 3 write', () => {
    const settings = bufferToSettings(image(3, 17, 2), undefined);
    assert.equal(settings.SBUS_CHANNEL, 0);
    assert.equal(settings.TELEMETRY_PROTOCOL, 0);
    const written = objectToSettingsArray(settings, 3);
    assert.equal(written[0x0F], 0xFF);
    assert.equal(written[0x10], 0xFF);
});

test('receiver input needs layout 4 and firmware 2.23', () => {
    const gate = (LAYOUT_REVISION, MAIN_REVISION, SUB_REVISION) =>
        supportsReceiverInput({ LAYOUT_REVISION, MAIN_REVISION, SUB_REVISION });
    assert.equal(gate(4, 2, 22), false);
    assert.equal(gate(4, 2, 23), true);
    assert.equal(gate(4, 3, 0), true);
    assert.equal(gate(4, 200, 22), false);
    assert.equal(gate(4, 200, 23), true);
    assert.equal(gate(4, 255, 255), false);
    assert.equal(gate(4, 2, 255), false);
    assert.equal(gate(3, 2, 23), false);
    assert.equal(gate(255, 2, 23), false);
    assert.equal(gate(64, 2, 23), true);
    assert.equal(gate(65, 2, 23), false);
    // erased CH32V203 flash reads 0xE339
    assert.equal(gate(227, 227, 57), false);
    assert.equal(gate(4, 199, 99), false);
    assert.equal(gate('4', '2', '23'), true);
    assert.equal(gate('4', '2', '22'), false);
    assert.equal(gate(4, undefined, 23), false);
    assert.equal(gate(4, 3, undefined), false);
});

test('config file check: length, boot byte and layout', () => {
    const header = (length, boot, layout) => {
        const bytes = new Uint8Array(length).fill(3);
        bytes.set([boot, layout].slice(0, length));
        return bytes;
    };
    assert.equal(isConfigImage(new Uint8Array(0)), false);
    assert.equal(isConfigImage(header(47, 1, 4)), false);
    assert.equal(isConfigImage(header(192, 2, 4)), false);
    assert.equal(isConfigImage(header(192, 1, 0)), false);
    assert.equal(isConfigImage(header(192, 1, 5)), false);
    assert.equal(isConfigImage(header(48, 1, 4)), true);
    assert.equal(isConfigImage(header(192, 0, 1)), true);
});

// settings as read from an ESC and from a saved file
const esc = (changes = {}) => ({
    ...bufferToSettings(image(4, 0, 0), 4),
    BOOT_BYTE: 1,
    BOOT_LOADER_REVISION: 12,
    MAIN_REVISION: 2,
    SUB_REVISION: 23,
    ESC_PROTOCOL: 1,
    ...changes
});
const file = (changes = {}) => ({
    ...bufferToSettings(image(4, 0, 0), 4),
    BOOT_BYTE: 0,
    LAYOUT_REVISION: 3,
    BOOT_LOADER_REVISION: 9,
    MAIN_REVISION: 1,
    SUB_REVISION: 99,
    ESC_PROTOCOL: 1,
    ...changes
});
const identity = s => [s.BOOT_BYTE, s.LAYOUT_REVISION, s.BOOT_LOADER_REVISION, s.MAIN_REVISION, s.SUB_REVISION];

test('apply config: a field the file lacks keeps the ESC value', () => {
    const fromFile = file({ TIMING_ADVANCE: 20 });
    delete fromFile.MOTOR_DIRECTION;
    const result = mergeConfigFile(esc({ MOTOR_DIRECTION: 1 }), fromFile);
    assert.equal(result.MOTOR_DIRECTION, 1);
    assert.equal(result.TIMING_ADVANCE, 20);
});

test('apply config: the ESC keeps its versions, boot byte and layout', () => {
    assert.deepEqual(identity(mergeConfigFile(esc(), file())), [1, 4, 12, 2, 23]);
});

test('apply config: an erased ESC takes boot byte and layout from the file', () => {
    const erased = esc({ BOOT_BYTE: 0xFF, LAYOUT_REVISION: 0xFF });
    assert.deepEqual(identity(mergeConfigFile(erased, file())), [0, 3, 12, 2, 23]);
});

test('apply config: SBUS and FBUS only reach firmware that knows them', () => {
    // erased: the firmware cannot be told, so the erased byte stays and the
    // ESC auto detects DShot or servo PWM (input_type >= 10)
    const erased = esc({ BOOT_BYTE: 0xFF, LAYOUT_REVISION: 0xFF, MAIN_REVISION: 0xFF, SUB_REVISION: 0xFF, ESC_PROTOCOL: 0xFF });
    for (const input of [6, 7]) {
        const fromFile = file({ ESC_PROTOCOL: input });
        assert.equal(mergeConfigFile(esc(), fromFile).ESC_PROTOCOL, input);
        assert.equal(mergeConfigFile(esc({ SUB_REVISION: 22 }), fromFile).ESC_PROTOCOL, 1);
        assert.equal(mergeConfigFile(erased, fromFile).ESC_PROTOCOL, 0xFF);
    }
});

test('apply config: other input types apply to older firmware', () => {
    assert.equal(mergeConfigFile(esc({ SUB_REVISION: 22, ESC_PROTOCOL: 2 }), file()).ESC_PROTOCOL, 1);
});

test('apply config: every ESC gets its own settings object', () => {
    const current = esc();
    const fromFile = file();
    const first = mergeConfigFile(current, fromFile);
    const second = mergeConfigFile(current, fromFile);
    assert.notEqual(first, second);
    assert.notEqual(first, current);
    assert.notEqual(first, fromFile);
    first.TIMING_ADVANCE = 30;
    assert.equal(second.TIMING_ADVANCE, 3);
    assert.equal(fromFile.TIMING_ADVANCE, 3);
});
