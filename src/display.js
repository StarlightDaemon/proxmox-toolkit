    // Shared noVNC display discovery for the VM console actions.
    let displayScan = null;

    function findDisplay(anchor, anchors) {
        if (document.hidden || toolkitDialog || anchor.destroyed || anchor.consoleType !== 'kvm' ||
            !anchor.isVisible(true)) return null;
        const node = anchor.nodename;
        const vmid = String(anchor.vmid);
        if (typeof node !== 'string' || !node || !/^\d+$/.test(vmid)) return null;
        const toolbar = anchor.up('toolbar');
        const owner = toolbar?.ownerCt;
        const root = owner?.getEl()?.dom;
        if (!root || owner.destroyed || toolbar.destroyed || !toolbar.items?.items.includes(anchor)) return null;
        for (const candidate of anchors) {
            if (candidate !== anchor && !candidate.destroyed && candidate.up('toolbar') === toolbar) return null;
        }
        let target = null;
        for (const frame of root.querySelectorAll('iframe')) {
            if (!isVisibleElement(frame)) continue;
            let url, frameDocument;
            try {
                url = new URL(frame.contentWindow.location.href);
                const params = url.searchParams;
                if (url.origin !== location.origin || params.get('console') !== 'kvm' ||
                    params.get('node') !== node || params.get('vmid') !== vmid ||
                    params.get('novnc') !== '1' || params.has('xtermjs') || params.has('remote')) continue;
                frameDocument = frame.contentDocument;
            } catch {
                continue;
            }
            if (target) return null;
            target = { toolbar, frame, frameDocument, href: url.href, vmid };
        }
        if (target?.frameDocument?.documentElement?.classList.contains('noVNC_connected')) {
            const canvases = target.frameDocument.querySelectorAll('#noVNC_container > div > canvas');
            const canvas = canvases[0];
            if (canvases.length === 1 && canvas.width > 0 && canvas.height > 0 &&
                typeof canvas.toBlob === 'function' && isVisibleElement(canvas)) target.canvas = canvas;
        }
        return target;
    }

    function sameDisplay(current, original) {
        return !!current?.canvas && current.toolbar === original.toolbar && current.frame === original.frame &&
            current.frameDocument === original.frameDocument && current.canvas === original.canvas &&
            current.href === original.href;
    }

    // One synchronous installation scan shares each anchor's result between
    // the display actions. Handlers and asynchronous checks resolve afresh.
    function resolveDisplay(anchor, anchors) {
        if (displayScan?.has(anchor)) return displayScan.get(anchor);
        const target = findDisplay(anchor, anchors || page.Ext.ComponentQuery.query('pveConsoleButton'));
        displayScan?.set(anchor, target);
        return target;
    }
