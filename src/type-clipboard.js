    const TYPE_MARKER = 'pveToolkitTypeButton';
    const TYPE_ICON = 'fa fa-keyboard-o';
    const TYPE_WARNING = 'fa fa-exclamation-triangle';
    const TYPE_UNAVAILABLE = 'Typing unavailable: a connected noVNC display and browser clipboard reading are required';
    const TYPE_READ_TIMEOUT_MS = 15000;
    // One character per tick. QEMU's VNC server spaces queued key events itself;
    // this pace keeps that queue from growing during a long run.
    const TYPE_KEY_INTERVAL_MS = 50;
    const MAX_TYPE_LENGTH = 1024;
    const TYPE_SHIFT = { key: 'Shift', code: 'ShiftLeft', location: 1 };
    // A VM display has no text channel: each character becomes the physical
    // key of a US keyboard, as [KeyboardEvent.code, Shift held].
    const TYPE_KEYS = new Map([[' ', ['Space', false]]]);
    for (const letter of 'abcdefghijklmnopqrstuvwxyz') {
        const code = `Key${letter.toUpperCase()}`;
        TYPE_KEYS.set(letter, [code, false]).set(letter.toUpperCase(), [code, true]);
    }
    for (const [code, plain, shifted] of [
        ...[...')!@#$%^&*('].map((symbol, digit) => [`Digit${digit}`, String(digit), symbol]),
        ['Backquote', '`', '~'], ['Minus', '-', '_'], ['Equal', '=', '+'], ['BracketLeft', '[', '{'],
        ['BracketRight', ']', '}'], ['Backslash', '\\', '|'], ['Semicolon', ';', ':'], ['Quote', "'", '"'],
        ['Comma', ',', '<'], ['Period', '.', '>'], ['Slash', '/', '?']]) {
        TYPE_KEYS.set(plain, [code, false]).set(shifted, [code, true]);
    }
    const typingControls = new Map();
    let typingEnabled = false;
    let activeTyping = null;

    // Fixed messages only: never echo clipboard text, which may be a password.
    function prepareTyping(text) {
        if (typeof text !== 'string') return { error: 'Clipboard has no text; nothing typed' };
        // A copied line often ends with a line break. Never turn it into Enter.
        text = text.replace(/[\r\n]+$/u, '');
        if (!text.length) return { error: 'Clipboard has no text; nothing typed' };
        if (text.length > MAX_TYPE_LENGTH) return { error: 'Clipboard exceeds 1,024 characters; nothing typed' };
        if (/[\r\n]/u.test(text)) return { error: 'Clipboard has several lines; only one line can be typed; nothing typed' };
        const keys = [];
        for (const character of text) {
            const key = TYPE_KEYS.get(character);
            if (!key) return { error: 'Clipboard has characters a US keyboard cannot type; nothing typed' };
            keys.push({ key: character, code: key[0], shift: key[1] });
        }
        return { keys };
    }

    function canType(target) {
        try {
            return !!target?.canvas && typeof target.canvas.dispatchEvent === 'function' &&
                typeof target.frame.contentWindow.KeyboardEvent === 'function' &&
                typeof navigator !== 'undefined' && typeof navigator.clipboard?.readText === 'function' &&
                !!navigator.userActivation;
        } catch {
            return false;
        }
    }

    function typingValid(operation) {
        return activeTyping === operation && !document.hidden && operation.href === location.href &&
            !operation.state.button.destroyed && sameDisplay(resolveDisplay(operation.state.anchor), operation.target);
    }

    // noVNC reads key events from its display canvas. Press and release happen
    // in one synchronous pass, so no key or Shift is held between ticks or
    // left down when a run stops.
    function pressKey(target, { key, code, shift }) {
        const KeyEvent = target.frame.contentWindow.KeyboardEvent;
        const send = (type, init) => target.canvas.dispatchEvent(
            new KeyEvent(type, { bubbles: true, cancelable: true, ...init }));
        if (shift) send('keydown', { ...TYPE_SHIFT, shiftKey: true });
        try {
            send('keydown', { key, code, shiftKey: shift });
            send('keyup', { key, code, shiftKey: shift });
        } finally {
            if (shift) send('keyup', TYPE_SHIFT);
        }
    }

    function endTyping(operation, message, icon) {
        if (activeTyping !== operation) return;
        activeTyping = null;
        clearTimeout(operation.timer);
        operation.keys = null;
        operation.cancel();
        operation.state.busy = false;
        try { feedback(operation.state, message, icon); } catch { /* Destroyed UI. */ }
    }

    function cancelTyping() {
        const operation = activeTyping;
        if (!operation) return;
        // A pending clipboard read reports through its own continuation.
        if (!operation.keys) operation.cancel();
        else endTyping(operation, operation.typed ?
            `Typing stopped after ${operation.typed} of ${operation.keys.length} characters; inspect the VM before retrying` :
            'Typing cancelled; nothing typed', TYPE_WARNING);
    }

    function typeNext(operation) {
        if (activeTyping !== operation) return;
        operation.timer = null;
        let valid = false;
        try { valid = typingValid(operation); } catch { /* Native view may be tearing down. */ }
        if (!valid) {
            cancelTyping();
            return;
        }
        const total = operation.keys.length;
        try {
            pressKey(operation.target, operation.keys[operation.typed]);
        } catch {
            endTyping(operation, `Typing failed after ${operation.typed} of ${total} characters; inspect the VM before retrying`,
                TYPE_WARNING);
            return;
        }
        if (++operation.typed === total) {
            endTyping(operation, `Typed ${total} characters; no Enter appended; the VM cannot confirm them`, 'fa fa-check');
            return;
        }
        operation.timer = setTimeout(() => typeNext(operation), TYPE_KEY_INTERVAL_MS);
    }

    async function typeClipboard(state) {
        if (state.button.destroyed || state.button.destroying) return;
        if (activeTyping) {
            // The same button stops its own run; a second run never starts.
            if (activeTyping.state === state) cancelTyping();
            return;
        }
        if (clipboardBusy()) return;
        const clipboard = typeof navigator === 'undefined' ? null : navigator.clipboard;
        // A page-callable ExtJS callback is not itself proof of a user gesture.
        if (typeof clipboard?.readText !== 'function' || !navigator.userActivation?.isActive ||
            document.hidden || !document.hasFocus()) {
            feedback(state, 'Activate typing in the active tab; nothing typed', TYPE_WARNING);
            return;
        }
        let target;
        try { target = resolveDisplay(state.anchor); } catch { /* Native view may be tearing down. */ }
        if (!canType(target) || target.toolbar !== state.toolbar) {
            updateAction(state, false, false);
            feedback(state, TYPE_UNAVAILABLE, TYPE_WARNING);
            return;
        }
        if (!acquireClipboard()) return;
        const operation = { state, target, href: location.href, typed: 0, keys: null, timer: null };
        const cancelled = new Promise(resolve => { operation.cancel = () => resolve({ cancelled: true }); });
        activeTyping = operation;
        state.busy = true;
        clearTimeout(state.feedbackTimer);
        state.feedbackTimer = null;
        try {
            showClipboardBusy();
            state.button.setIconCls('fa fa-spinner');
            setTooltip(state, 'Reading clipboard; approve the browser Paste prompt if shown');
            operation.timer = setTimeout(cancelTyping, TYPE_READ_TIMEOUT_MS);
            // Start the read in the activation call stack. Never read during
            // polling, retry it, or export the clipboard promise to the page.
            const reading = Promise.resolve(clipboard.readText()).then(text => ({ text }));
            const result = await Promise.race([reading, cancelled]);
            clearTimeout(operation.timer);
            operation.timer = null;
            let message = 'Typing cancelled or expired; nothing typed';
            if (!result.cancelled && clipboardOwned() && document.hasFocus() && typingValid(operation)) {
                const prepared = prepareTyping(result.text);
                message = prepared.error;
                operation.keys = prepared.keys || null;
            }
            if (!operation.keys) endTyping(operation, message, TYPE_WARNING);
        } catch {
            endTyping(operation, 'Clipboard read failed or permission denied; nothing typed', TYPE_WARNING);
        } finally {
            // Typing itself does not use the clipboard; free it for other actions.
            releaseClipboard();
            installForCurrentConsole();
        }
        if (activeTyping !== operation) return;
        try { setTooltip(state, `Typing ${operation.keys.length} characters; click to stop`); } catch { /* Destroyed UI. */ }
        typeNext(operation);
    }

    function removeTypingControl(state) {
        if (typingControls.get(state.toolbar) !== state) return;
        typingControls.delete(state.toolbar);
        if (activeTyping?.state === state) cancelTyping();
        clearTimeout(state.feedbackTimer);
        if (!state.button.destroyed && !state.button.destroying) state.button.destroy();
    }

    function createTypingControl(Ext, anchor, toolbar) {
        for (const item of toolbar.items.items) {
            if (!item.destroyed && item[TYPE_MARKER]) return null;
        }
        const state = { anchor, toolbar, icon: TYPE_ICON, unavailable: TYPE_UNAVAILABLE,
            tooltip: 'Type one line of clipboard text into this VM as US-keyboard key presses; no Enter appended' };
        state.button = Ext.create('Ext.button.Button', pageOptions({
            text: 'Type Clipboard', iconCls: state.icon, tooltip: state.tooltip,
            handler: () => typeClipboard(state),
        }));
        typingControls.set(toolbar, state);
        try {
            state.button[TYPE_MARKER] = true;
            state.button.on('destroy', pageOptions({ handler: () => removeTypingControl(state) }).handler);
            // Keep Console, Screenshot, Type Clipboard order whichever is created first.
            let index = toolbar.items.items.indexOf(anchor) + 1;
            if (toolbar.items.items[index]?.pveToolkitScreenshotButton) index++;
            toolbar.insert(index, state.button);
            return state;
        } catch (error) {
            removeTypingControl(state);
            throw error;
        }
    }

    function installTypingControls(Ext, anchors) {
        const seen = new Set();
        for (const anchor of anchors) {
            try {
                const target = resolveDisplay(anchor, anchors);
                if (!target) continue;
                const { toolbar } = target;
                let state = typingControls.get(toolbar);
                if (state && (state.anchor !== anchor || state.button.destroyed)) {
                    removeTypingControl(state);
                    state = null;
                }
                state ||= createTypingControl(Ext, anchor, toolbar);
                if (!state) continue;
                if (activeTyping?.state === state && !sameDisplay(target, activeTyping.target)) cancelTyping();
                updateAction(state, canType(target));
                seen.add(toolbar);
            } catch {
                warnInstall();
            }
        }
        for (const [toolbar, state] of typingControls) {
            if (!seen.has(toolbar)) removeTypingControl(state);
        }
    }
