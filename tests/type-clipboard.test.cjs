const { test } = require('node:test');
const assert = require('node:assert/strict');
const { host, consoleView, element } = require('./helpers.cjs');
const { manifest, buildEdition } = require('../tools/build.cjs');

const LOCK = 'data-proxmox-toolkit-clipboard';
const flush = () => new Promise(resolve => setImmediate(resolve));

// A connected noVNC frame whose display canvas records the key events it receives.
function display({ vmid = 104, connected = true } = {}) {
    const view = consoleView({ type: 'kvm', vmid, label: 'Console' });
    const keys = [];
    const canvas = element({
        width: 640, height: 480, toBlob() {},
        dispatchEvent(event) { keys.push(event); return true; },
    });
    const canvases = [canvas];
    let frameQueries = 0;
    view.root.querySelectorAll = () => { frameQueries++; return view.frames; };
    view.connected = connected;
    view.frame.contentWindow.location.href = `https://pve.example:8006/?console=kvm&novnc=1&node=pve&vmid=${vmid}`;
    view.frame.contentWindow.KeyboardEvent = class KeyboardEvent {
        constructor(type, init) { Object.assign(this, { type, ...init }); }
    };
    view.frame.contentDocument = {
        documentElement: { classList: { contains: name => name === 'noVNC_connected' && view.connected } },
        querySelectorAll(selector) {
            assert.equal(selector, '#noVNC_container > div > canvas');
            return canvases;
        },
    };
    return { ...view, view, canvas, canvases, keys, frameQueries: () => frameQueries };
}

const setup = (views, text = 'echo', options = {}) => host({ views, enabledFeatures: ['TYPE_CLIPBOARD'],
    readClipboard: typeof text === 'function' ? text : () => Promise.resolve(text), ...options });
const summary = keys => keys.map(k => `${k.type === 'keydown' ? '+' : '-'}${k.code}${k.shiftKey ? '^' : ''}`).join(' ');
const typed = keys => keys.filter(k => k.type === 'keydown' && k.key !== 'Shift').map(k => k.key).join('');
function balanced(keys) {
    const down = new Set();
    for (const k of keys) k.type === 'keydown' ? down.add(k.code) : down.delete(k.code);
    return down.size === 0;
}
async function run(h, button, characters) {
    const started = button.handler();
    await started;
    for (let n = 1; n < characters; n++) h.advance(50);
    return started;
}

test('Type Clipboard is opt-in, follows Console and Screenshot, and needs a connected display', () => {
    const target = display({ connected: false });
    assert.equal(host({ views: [target], freshSettings: true }).action('Type Clipboard'), undefined);
    const h = setup([target]);
    const button = h.action('Type Clipboard');
    assert.equal(button.type, 'Ext.button.Button');
    assert.deepEqual(target.toolbar.items.items.map(item => item.text), ['Console', 'Type Clipboard']);
    assert.equal(button.disabled, true);
    assert.match(button.tooltip, /^Typing unavailable/);
    assert.equal(h.intervals.length, 1);
    target.view.connected = true;
    h.scan();
    assert.equal(button.disabled, false);
    assert.match(button.tooltip, /US-keyboard key presses; no Enter appended$/);
    assert.equal(target.keys.length, 0);

    const both = display();
    const h2 = host({ views: [both], enabledFeatures: ['SCREENSHOT', 'TYPE_CLIPBOARD'] });
    assert.deepEqual(both.toolbar.items.items.map(item => item.text), ['Console', 'Screenshot', 'Type Clipboard']);
    assert.equal(h2.Ext.queries, 1);
});

test('both display actions share one frame lookup per scan', () => {
    const target = display();
    const h = host({ views: [target], enabledFeatures: ['SCREENSHOT', 'TYPE_CLIPBOARD'] });
    const before = target.frameQueries();
    h.scan();
    assert.equal(target.frameQueries() - before, 1);
});

test('types each character as a US key press, one per tick, without Enter', async () => {
    const target = display();
    const h = setup([target], 'aB1! ~\r\n');
    const button = h.action('Type Clipboard');
    const started = button.handler();
    assert.equal(button.iconCls, 'fa fa-spinner');
    assert.match(button.tooltip, /^Reading clipboard/);
    assert.equal(h.document.documentElement.hasAttribute(LOCK), true);
    await started;
    // The clipboard is free again while keys are still being typed.
    assert.equal(h.document.documentElement.hasAttribute(LOCK), false);
    assert.equal(button.tooltip, 'Typing 6 characters; click to stop');
    assert.equal(summary(target.keys), '+KeyA -KeyA');
    h.advance(49);
    assert.equal(target.keys.length, 2);
    h.advance(1);
    assert.equal(summary(target.keys), '+KeyA -KeyA +ShiftLeft^ +KeyB^ -KeyB^ -ShiftLeft');
    for (let n = 0; n < 4; n++) h.advance(50);
    assert.equal(summary(target.keys), '+KeyA -KeyA +ShiftLeft^ +KeyB^ -KeyB^ -ShiftLeft +Digit1 -Digit1 ' +
        '+ShiftLeft^ +Digit1^ -Digit1^ -ShiftLeft +Space -Space +ShiftLeft^ +Backquote^ -Backquote^ -ShiftLeft');
    assert.equal(typed(target.keys), 'aB1! ~');
    assert.equal(target.keys.some(k => k.code === 'Enter' || k.key === 'Enter'), false);
    assert.deepEqual(target.keys.filter(k => k.key === 'Shift').map(k => k.location), [1, 1, 1, 1, 1, 1]);
    assert.equal(target.keys.every(k => k.bubbles && k.cancelable), true);
    assert.equal(button.tooltip, 'Typed 6 characters; no Enter appended; the VM cannot confirm them');
    assert.equal(button.iconCls, 'fa fa-check');
    h.advance(1500);
    assert.equal(button.iconCls, 'fa fa-keyboard-o');
    h.advance(5000);
    assert.equal(target.keys.length, 18);
});

test('every printable ASCII character maps to one US key and nothing else is typed', async () => {
    const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');
    const target = display();
    const h = setup([target], ascii);
    await run(h, h.action('Type Clipboard'), 95);
    assert.equal(typed(target.keys), ascii);
    assert.equal(balanced(target.keys), true);
    const press = Object.fromEntries(target.keys.filter(k => k.type === 'keydown' && k.key !== 'Shift')
        .map(k => [k.key, `${k.code}${k.shiftKey ? '^' : ''}`]));
    assert.deepEqual([press['@'], press['2'], press['"'], press["'"], press['\\'], press['|'], press['~'], press['`'],
        press[')'], press['0'], press['_'], press['?'], press['z'], press['Z']],
    ['Digit2^', 'Digit2', 'Quote^', 'Quote', 'Backslash', 'Backslash^', 'Backquote^', 'Backquote',
        'Digit0^', 'Digit0', 'Minus^', 'Slash^', 'KeyZ', 'KeyZ^']);
    assert.equal(new Set(Object.values(press)).size, 95);
    assert.equal(target.keys.filter(k => k.key === 'Shift').length, 2 * 47);
});

for (const [name, text, message] of [
    ['several lines', 'first\nsecond', 'Clipboard has several lines; only one line can be typed; nothing typed'],
    ['a tab', 'a\tb', 'Clipboard has characters a US keyboard cannot type; nothing typed'],
    ['non-US characters', 'pässword', 'Clipboard has characters a US keyboard cannot type; nothing typed'],
    ['control characters', 'a\x1bb', 'Clipboard has characters a US keyboard cannot type; nothing typed'],
    ['no text', '\r\n', 'Clipboard has no text; nothing typed'],
    ['a non-string', null, 'Clipboard has no text; nothing typed'],
    ['more than 1,024 characters', 'x'.repeat(1025), 'Clipboard exceeds 1,024 characters; nothing typed'],
]) {
    test(`refuses ${name} before any key is sent and never echoes the text`, async () => {
        const target = display();
        const h = setup([target], text);
        const button = h.action('Type Clipboard');
        await button.handler();
        assert.equal(target.keys.length, 0);
        assert.equal(button.tooltip, message);
        assert.equal(button.iconCls, 'fa fa-exclamation-triangle');
        assert.equal(h.document.documentElement.hasAttribute(LOCK), false);
        h.advance(60000);
        assert.equal(target.keys.length, 0);
        assert.equal(button.disabled, false);
    });
}

test('exactly 1,024 characters are accepted', async () => {
    const target = display();
    const h = setup([target], 'x'.repeat(1024));
    await run(h, h.action('Type Clipboard'), 1024);
    assert.equal(typed(target.keys).length, 1024);
});

test('clicking the button again stops the run and leaves no key held', async () => {
    const target = display();
    const reads = [];
    const h = setup([target], () => { reads.push(1); return Promise.resolve('ABCDE'); });
    const button = h.action('Type Clipboard');
    await button.handler();
    h.advance(50);
    assert.equal(typed(target.keys), 'AB');
    await button.handler();
    assert.equal(button.tooltip, 'Typing stopped after 2 of 5 characters; inspect the VM before retrying');
    assert.equal(balanced(target.keys), true);
    h.advance(10000);
    assert.equal(typed(target.keys), 'AB');
    assert.equal(reads.length, 1, 'the stopping click does not read the clipboard');
    await run(h, button, 5);
    assert.equal(typed(target.keys), 'ABABCDE');
    assert.equal(reads.length, 2);
});

for (const [name, interrupt] of [
    ['the display disconnecting', ({ target, h }) => { target.view.connected = false; h.scan(); }],
    ['the display disconnecting between scans', ({ target }) => { target.view.connected = false; }],
    ['a second matching frame', ({ target }) => { target.frames.push({ ...target.frame }); }],
    ['navigation', ({ h }) => h.events.hashchange()],
    ['page teardown', ({ h }) => h.events.pagehide()],
    ['the tab being hidden', ({ h }) => { h.document.hidden = true; h.events.visibilitychange(); }],
    ['opening Toolkit settings', ({ h }) => h.header.items.items[0].handler()],
]) {
    test(`${name} stops typing`, async () => {
        const target = display();
        const h = setup([target], 'abcdef');
        const button = h.action('Type Clipboard');
        await button.handler();
        h.advance(50);
        assert.equal(typed(target.keys), 'ab');
        interrupt({ target, h });
        h.advance(50);
        assert.equal(button.tooltip, 'Typing stopped after 2 of 6 characters; inspect the VM before retrying');
        assert.equal(button.iconCls, 'fa fa-exclamation-triangle');
        h.advance(10000);
        assert.equal(typed(target.keys), 'ab');
        assert.equal(balanced(target.keys), true);
    });
}

test('leaving the VM removes the button and stops typing', async () => {
    const target = display();
    const h = setup([target], 'abcdef');
    const button = h.action('Type Clipboard');
    await button.handler();
    target.anchor.visible = false;
    h.scan();
    assert.equal(button.destroyed, true);
    h.advance(10000);
    assert.equal(typed(target.keys), 'a');
    assert.equal(h.action('Type Clipboard'), undefined);
});

test('a failed, denied or expired clipboard read types nothing and frees the clipboard', async () => {
    let target = display();
    let h = setup([target], () => Promise.reject(new Error('Denied')));
    let button = h.action('Type Clipboard');
    await button.handler();
    assert.equal(button.tooltip, 'Clipboard read failed or permission denied; nothing typed');
    assert.equal(h.document.documentElement.hasAttribute(LOCK), false);

    target = display();
    h = setup([target], () => { throw new Error('Blocked'); });
    button = h.action('Type Clipboard');
    await button.handler();
    assert.equal(button.tooltip, 'Clipboard read failed or permission denied; nothing typed');
    assert.equal(h.document.documentElement.hasAttribute(LOCK), false);

    let release;
    target = display();
    h = setup([target], () => new Promise(resolve => { release = resolve; }));
    button = h.action('Type Clipboard');
    const pending = button.handler();
    h.advance(14999);
    assert.match(button.tooltip, /^Reading clipboard/);
    h.advance(1);
    await pending;
    assert.equal(button.tooltip, 'Typing cancelled or expired; nothing typed');
    assert.equal(h.document.documentElement.hasAttribute(LOCK), false);
    release('late text');
    await flush();
    h.advance(10000);
    assert.equal(target.keys.length, 0);
});

test('a click while the clipboard prompt is open cancels the read', async () => {
    const target = display();
    let release;
    const h = setup([target], () => new Promise(resolve => { release = resolve; }));
    const button = h.action('Type Clipboard');
    const pending = button.handler();
    await button.handler();
    await pending;
    assert.equal(button.tooltip, 'Typing cancelled or expired; nothing typed');
    release('late text');
    await flush();
    assert.equal(target.keys.length, 0);
});

test('focus lost or display changed during the clipboard read types nothing', async () => {
    for (const change of [({ h }) => { h.document.focused = false; }, ({ target }) => { target.view.connected = false; }]) {
        const target = display();
        let release;
        const h = setup([target], () => new Promise(resolve => { release = resolve; }));
        const button = h.action('Type Clipboard');
        const pending = button.handler();
        change({ target, h });
        release('secret');
        await pending;
        assert.equal(target.keys.length, 0);
        assert.equal(button.tooltip, 'Typing cancelled or expired; nothing typed');
    }
});

test('requires a user gesture, focus and a free clipboard before reading', async () => {
    let target = display();
    let reads = 0;
    const read = () => { reads++; return Promise.resolve('x'); };
    let h = setup([target], read, { globals: { navigator: { clipboard: { readText: read }, userActivation: { isActive: false } } } });
    let button = h.action('Type Clipboard');
    await button.handler();
    assert.equal(button.tooltip, 'Activate typing in the active tab; nothing typed');

    target = display();
    h = setup([target], read);
    button = h.action('Type Clipboard');
    h.document.focused = false;
    await button.handler();
    assert.equal(button.tooltip, 'Activate typing in the active tab; nothing typed');

    target = display();
    h = setup([target], read);
    button = h.action('Type Clipboard');
    h.document.documentElement.setAttribute(LOCK, 'another-edition');
    await button.handler();
    h.scan();
    assert.equal(button.disabled, true);
    assert.equal(reads, 0);
    assert.equal(target.keys.length, 0);

    target = display();
    h = setup([target], read, { globals: { navigator: { clipboard: {}, userActivation: { isActive: true } } } });
    assert.equal(h.action('Type Clipboard').disabled, true);
});

test('a second installation does not add another button to the same toolbar', () => {
    const target = display();
    const first = setup([target]);
    const second = setup([target]);
    assert.equal(second.action('Type Clipboard'), undefined);
    assert.deepEqual(target.toolbar.items.items.map(item => item.text), ['Console', 'Type Clipboard']);
    first.scan();
    second.scan();
    assert.equal(target.toolbar.items.items.length, 2);
});

test('a key that cannot be delivered ends the run and still releases Shift', async () => {
    const target = display();
    const h = setup([target], 'aBc');
    target.canvas.dispatchEvent = event => {
        if (event.type === 'keydown' && event.key === 'B') throw new Error('Detached');
        target.keys.push(event);
        return true;
    };
    const button = h.action('Type Clipboard');
    await button.handler();
    h.advance(50);
    assert.equal(button.tooltip, 'Typing failed after 1 of 3 characters; inspect the VM before retrying');
    assert.equal(summary(target.keys), '+KeyA -KeyA +ShiftLeft^ -ShiftLeft');
    h.advance(10000);
    assert.equal(target.keys.length, 4);
});

test('xterm consoles and other VMs never receive typed keys', async () => {
    const target = display();
    const other = display({ vmid: 105 });
    other.anchor.visible = false;
    const serial = consoleView({ type: 'kvm', vmid: 112 });
    const h = setup([target, other, serial], 'abc');
    assert.equal(h.created.filter(b => b.text === 'Type Clipboard').length, 1);
    await run(h, h.action('Type Clipboard'), 3);
    assert.equal(typed(target.keys), 'abc');
    assert.equal(other.keys.length, 0);
    assert.deepEqual(serial.term.sent, []);
});

test('Copy & Paste omits Type Clipboard and Toolkit makes no request for it', async () => {
    const companion = buildEdition(manifest.editions.find(e => e.id === 'copy-paste'));
    assert.doesNotMatch(companion, /pveToolkitTypeButton|Type Clipboard|KeyboardEvent|resolveDisplay/);
    let fetched = 0;
    const target = display();
    const h = setup([target], 'abc', { globals: { fetch() { fetched++; } } });
    await run(h, h.action('Type Clipboard'), 3);
    assert.equal(fetched, 0);
    assert.deepEqual(h.copied, []);
});
