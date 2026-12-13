    const SCREENSHOT_MARKER = 'pveToolkitScreenshotButton';
    const SCREENSHOT_ICON = 'fa fa-camera';
    const SCREENSHOT_UNAVAILABLE = 'Waiting for the noVNC display';
    const SCREENSHOT_COPY_FAILED = 'Couldn’t copy screenshot. Use Download PNG from the arrow.';
    const SCREENSHOT_TIMEOUT_MS = 5000;
    const screenshotControls = new Map();
    let screenshotsEnabled = false;
    let activeScreenshot = null;

    function finishScreenshot(operation) {
        if (activeScreenshot !== operation) return false;
        activeScreenshot = null;
        clearTimeout(operation.timer);
        if (operation.copy) releaseClipboard();
        return true;
    }

    function cancelScreenshot() {
        const operation = activeScreenshot;
        if (operation && finishScreenshot(operation)) operation.abort();
    }

    async function takeScreenshot(state, copy) {
        if (activeScreenshot || state.button.destroyed || state.button.destroying) return;
        let target;
        try { target = resolveDisplay(state.anchor); } catch { /* Native view may be tearing down. */ }
        if (!target?.canvas || target.toolbar !== state.toolbar) {
            updateAction(state, false, false);
            feedback(state, SCREENSHOT_UNAVAILABLE, 'fa fa-exclamation-triangle');
            return;
        }
        const clipboard = typeof navigator === 'undefined' ? null : navigator.clipboard;
        if (copy && (typeof ClipboardItem !== 'function' || typeof clipboard?.write !== 'function')) {
            feedback(state, SCREENSHOT_COPY_FAILED, 'fa fa-exclamation-triangle');
            return;
        }
        if (copy && !acquireClipboard()) {
            feedback(state, 'Clipboard is busy. Try again or use Download PNG.', 'fa fa-info-circle');
            return;
        }
        const operation = { state, target, copy, href: location.href };
        activeScreenshot = operation;
        operation.timer = setTimeout(() => {
            cancelScreenshot();
            feedback(state, copy ? 'Clipboard completion unconfirmed. Use Download PNG from the arrow.' :
                'Screenshot capture timed out', 'fa fa-exclamation-triangle');
        }, SCREENSHOT_TIMEOUT_MS);
        const cancelled = new Promise((_, reject) => {
            operation.abort = () => reject(new Error('Screenshot cancelled'));
        });
        const encoding = new Promise((resolve, reject) => {
            target.canvas.toBlob(blob => {
                if (activeScreenshot !== operation) return;
                try {
                    if (operation.href !== location.href || (copy && !clipboardOwned()) ||
                        !sameDisplay(resolveDisplay(state.anchor), target)) {
                        cancelScreenshot();
                        return;
                    }
                    if (!blob?.size) throw new Error('PNG encoding failed');
                    resolve(blob);
                } catch (error) {
                    reject(error);
                }
            }, 'image/png');
        });
        const png = Promise.race([encoding, cancelled]);
        // The browser checks the click when write() is called. Supply a promise
        // so PNG encoding can finish later. Observe it even if write throws.
        png.catch(() => {});
        try {
            if (copy) {
                const written = clipboard.write([new ClipboardItem({ 'image/png': png })]);
                showClipboardBusy();
                // A browser write can remain pending after encoding finishes.
                // Stop waiting on teardown without claiming to revoke the OS write.
                await Promise.race([Promise.all([png, written]), cancelled]);
                if (activeScreenshot === operation) feedback(state, 'Screenshot copied', 'fa fa-check');
            } else {
                const blob = await png;
                if (activeScreenshot !== operation) return;
                const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
                downloadBlob(blob, `proxmox-vm-${target.vmid}-${stamp}.png`);
                feedback(state, 'Download requested', 'fa fa-info-circle');
            }
        } catch {
            if (activeScreenshot === operation) feedback(state, copy ? SCREENSHOT_COPY_FAILED :
                'Screenshot download failed', 'fa fa-exclamation-triangle');
        } finally {
            if (finishScreenshot(operation)) {
                operation.abort();
                if (copy) installForCurrentConsole();
            }
        }
    }

    function removeScreenshotControl(state) {
        if (screenshotControls.get(state.toolbar) !== state) return;
        screenshotControls.delete(state.toolbar);
        if (activeScreenshot?.state === state) cancelScreenshot();
        clearTimeout(state.feedbackTimer);
        for (const component of [state.button, state.menu]) {
            if (component && !component.destroyed && !component.destroying) component.destroy();
        }
    }

    function createScreenshotControl(Ext, anchor, toolbar) {
        for (const item of toolbar.items.items) {
            if (!item.destroyed && item[SCREENSHOT_MARKER]) return null;
        }
        const state = { anchor, toolbar, icon: SCREENSHOT_ICON, unavailable: SCREENSHOT_UNAVAILABLE,
            tooltip: 'Copy the VM display to the clipboard' };
        screenshotControls.set(toolbar, state);
        try {
            state.menu = Ext.create('Ext.menu.Menu', pageOptions({}));
            state.menu.add(Ext.create('Ext.menu.Item', pageOptions({
                text: 'Download PNG', iconCls: 'fa fa-download', handler: () => takeScreenshot(state, false),
            })));
            state.button = Ext.create('Ext.button.Split', pageOptions({
                text: 'Screenshot', iconCls: state.icon, tooltip: state.tooltip, arrowTooltip: 'Screenshot options',
                handler: () => takeScreenshot(state, true),
            }));
            state.button[SCREENSHOT_MARKER] = true;
            state.button.setMenu(state.menu);
            state.button.on('destroy', pageOptions({ handler: () => removeScreenshotControl(state) }).handler);
            toolbar.insert(toolbar.items.items.indexOf(anchor) + 1, state.button);
            return state;
        } catch (error) {
            removeScreenshotControl(state);
            throw error;
        }
    }

    function installScreenshotControls(Ext, anchors) {
        const seen = new Set();
        for (const anchor of anchors) {
            try {
                const target = resolveDisplay(anchor, anchors);
                if (!target) continue;
                const { toolbar } = target;
                let state = screenshotControls.get(toolbar);
                if (state && (state.anchor !== anchor || state.button.destroyed)) {
                    removeScreenshotControl(state);
                    state = null;
                }
                state ||= createScreenshotControl(Ext, anchor, toolbar);
                if (!state) continue;
                if (activeScreenshot?.state === state && !sameDisplay(target, activeScreenshot.target)) {
                    cancelScreenshot();
                }
                updateAction(state, !!target.canvas, false);
                seen.add(toolbar);
            } catch {
                warnInstall();
            }
        }
        for (const [toolbar, state] of screenshotControls) {
            if (!seen.has(toolbar)) removeScreenshotControl(state);
        }
    }
