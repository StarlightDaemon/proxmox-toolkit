const { test } = require('node:test');
const assert = require('node:assert/strict');
const { host, consoleView, element } = require('./helpers.cjs');

function display({ vmid = 104, connected = true } = {}) {
    const view = consoleView({ type: 'kvm', vmid, label: 'Console' });
    const callbacks = [];
    const canvas = element({
        width: 640, height: 480,
        toBlob(callback, type) { assert.equal(type, 'image/png'); callbacks.push(callback); },
    });
    const canvases = [canvas];
    const frameDocument = {
        documentElement: { classList: { contains: name => name === 'noVNC_connected' && view.connected } },
        querySelectorAll(selector) {
            assert.equal(selector, '#noVNC_container > div > canvas');
            return canvases;
        },
    };
    view.connected = connected;
    view.frame.contentWindow.location.href = `https://pve.example:8006/?console=kvm&novnc=1&node=pve&vmid=${vmid}`;
    view.frame.contentDocument = frameDocument;
    return { ...view, view, canvas, canvases, callbacks };
}

const png = new Blob(['fixture image'], { type: 'image/png' });
const setup = (views, globals = {}) => host({ views, enabledFeatures: ['SCREENSHOT'], globals });
class ClipboardItem {
    constructor(types) { this.types = types; }
}

test('Screenshot is opt-in and next to Console even when other console actions are disabled', () => {
    const target = display({ connected: false });
    assert.equal(host({ views: [target], freshSettings: true }).action('Screenshot'), undefined);
    const h = setup([target]);
    const button = h.action('Screenshot');
    assert.equal(button.type, 'Ext.button.Split');
    assert.deepEqual(target.toolbar.items.items.map(item => item.text), ['Console', 'Screenshot']);
    assert.deepEqual(button.menu.items.items.map(item => item.text), ['Download PNG']);
    assert.equal(button.disabled, true);
    assert.equal(h.intervals.length, 1);
    assert.equal(h.Ext.queries, 1);
    target.view.connected = true;
    h.scan();
    assert.equal(h.action('Screenshot'), button);
    assert.equal(button.disabled, false);
    target.view.connected = false;
    h.scan();
    assert.equal(button.disabled, true);
    assert.equal(target.callbacks.length, 0);
});

test('Screenshot rejects unrelated, hidden and ambiguous consoles and canvases', () => {
    const target = display();
    const href = target.frame.contentWindow.location.href;
    const shell = consoleView();
    const serial = consoleView({ type: 'kvm', vmid: 112 });
    const h = setup([target, shell, serial]);
    for (const unowned of [href.replace('vmid=104', 'vmid=105'), href.replace('node=pve', 'node=other'),
        href.replace('https://pve.example', 'https://other.example'), href + '&remote=1', href + '&xtermjs=1']) {
        target.frame.contentWindow.location.href = unowned;
        h.scan();
        assert.equal(h.action('Screenshot'), undefined);
    }
    target.frame.contentWindow.location.href = href;
    target.frame.visible = false;
    h.scan();
    assert.equal(h.action('Screenshot'), undefined);
    target.frame.visible = true;
    target.frames.push({ ...target.frame, contentDocument: null });
    h.scan();
    assert.equal(h.action('Screenshot'), undefined);
    target.frames.pop();
    target.canvases.push({ ...target.canvas });
    h.scan();
    assert.equal(h.action('Screenshot').disabled, true);
    target.canvases.pop();
    target.canvas.width = 0;
    h.scan();
    assert.equal(h.action('Screenshot').disabled, true);
    target.canvas.width = 640;
    h.scan();
    assert.equal(h.action('Screenshot').disabled, false);
});

test('primary action starts an image clipboard write during the click and suppresses duplicates', async () => {
    const target = display();
    const writes = [];
    const h = setup([target], { ClipboardItem,
        navigator: { clipboard: { write([item]) { writes.push(item); return item.types['image/png']; } } } });
    const button = h.action('Screenshot');
    const copy = button.handler();
    assert.equal(writes.length, 1);
    assert.equal(target.callbacks.length, 1);
    await button.handler();
    assert.equal(writes.length, 1);
    target.callbacks.shift()(png);
    await copy;
    assert.equal(await writes[0].types['image/png'], png);
    assert.equal(button.tooltip, 'Screenshot copied');
    assert.equal(h.downloads.length, 0);
});

for (const clipboard of ['missing', 'blocked']) {
    test(`Download PNG stays available when image clipboard access is ${clipboard}`, async () => {
        const target = display();
        const h = setup([target], clipboard === 'blocked' ? { ClipboardItem,
            navigator: { clipboard: { write: () => Promise.reject(new Error('Denied')) } } } : {});
        const button = h.action('Screenshot');
        await button.handler();
        assert.match(button.tooltip, /Use Download PNG/);
        assert.equal(button.disabled, false);
        assert.equal(h.downloads.length, 0);
        if (clipboard === 'blocked') target.callbacks.shift()(png);
        const download = button.menu.items.items[0].handler();
        target.callbacks.shift()(png);
        await download;
        assert.equal(h.downloads[0].filename, 'proxmox-vm-104-20261102T183000Z.png');
        assert.equal(h.downloads[0].blob, png);
        assert.equal(h.domAnchors[0].isConnected, false);
        h.advance(1000);
        assert.deepEqual(h.revoked, [h.downloads[0].href]);
    });
}

test('navigation cancels image copy and frees the clipboard for another VM', async () => {
    const target = display();
    const next = display({ vmid: 105 });
    next.anchor.visible = false;
    const writes = [];
    const h = setup([target, next], { ClipboardItem,
        navigator: { clipboard: { write([item]) { writes.push(item); return item.types['image/png']; } } } });
    const old = h.action('Screenshot');
    const copy = old.handler();
    target.anchor.visible = false;
    next.anchor.visible = true;
    h.events.hashchange();
    h.scan();
    assert.equal(old.destroyed, true);
    assert.equal(old.menu.destroyed, true);
    target.callbacks.shift()(png);
    await copy;
    await assert.rejects(writes[0].types['image/png'], /cancelled/);
    const subsequent = h.action('Screenshot').handler();
    next.callbacks.shift()(png);
    await subsequent;
    assert.equal(await writes[1].types['image/png'], png);
});

test('replacing the iframe document while encoding does not download a stale image', async () => {
    const target = display();
    const h = setup([target]);
    const button = h.action('Screenshot');
    const download = button.menu.items.items[0].handler();
    target.frame.contentDocument = { ...target.frame.contentDocument };
    target.callbacks.shift()(png);
    await download;
    assert.equal(h.downloads.length, 0);
});

test('encoding timeout permits a fresh capture and ignores the late callback', async () => {
    const target = display();
    const h = setup([target]);
    const button = h.action('Screenshot');
    const capture = button.menu.items.items[0].handler();
    h.advance(5000);
    await capture;
    assert.equal(button.tooltip, 'Screenshot capture timed out');
    const retry = button.menu.items.items[0].handler();
    target.callbacks.shift()(png);
    assert.equal(h.downloads.length, 0);
    target.callbacks.shift()(png);
    await retry;
    assert.equal(h.downloads.length, 1);
});

test('an image write pending after encoding releases the handler at the deadline', async () => {
    const target = display();
    let supplied, completeWrite;
    const h = setup([target], { ClipboardItem, navigator: { clipboard: {
        write([item]) {
            supplied = item.types['image/png'];
            return new Promise(resolve => { completeWrite = resolve; });
        },
    } } });
    const button = h.action('Screenshot');
    const capture = button.handler();
    target.callbacks.shift()(png);
    assert.equal(await supplied, png);
    h.advance(5000);
    await capture;
    assert.match(button.tooltip, /completion unconfirmed/);
    assert.equal(h.document.documentElement.hasAttribute('data-proxmox-toolkit-clipboard'), false);
    completeWrite();
    await Promise.resolve();
    assert.match(button.tooltip, /completion unconfirmed/);
});
