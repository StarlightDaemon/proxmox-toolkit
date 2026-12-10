// Local, explicitly collected evidence. No upload or persistent report history.
const SupportBundle = (() => {
    const sections = ['versions', 'configurations', 'network', 'storage', 'diagnostics', 'task'];
    const scalar = v => typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) ? v : null;
    const pick = (v, keys) => Object.fromEntries(keys.map(k => [k, scalar(v?.[k])]));
    async function collect(ctx) {
        const { report, get, guests, nodes, config, each, identity, options, safeConfig, part } = ctx;
        const selected = new Set((options.supportSections || ['versions', 'configurations', 'diagnostics']).filter(s => sections.includes(s)));
        report.bundle = { sections: [...selected], subjects: guests.map(identity), nodes: [...nodes] };
        const evidence = report.bundle.evidence = {};
        const add = (section, subject, data, state = data === null ? 'unavailable' : 'collected') => {
            (evidence[section] ||= []).push({ subject, state, data });
            report.rows.push({ section, subject, state });
        };
        if (selected.has('versions')) await each(nodes, async node => {
            const data = await get(`/nodes/${part(node)}/apt/versions`);
            add('versions', node, data === null ? null : data.map(p => pick(p, ['Package', 'OldVersion', 'Version', 'CurrentState', 'RunningKernel', 'ManagerVersion'])));
        });
        if (selected.has('configurations')) await each(guests, async g => {
            const data = await config(g);
            add('configurations', `${g.type}/${g.vmid}`, data === null ? null : safeConfig(data));
        });
        if (selected.has('network')) await each(nodes, async node => {
            const data = await get(`/nodes/${part(node)}/network`);
            add('network', node, data === null ? null : data.map(n => pick(n, ['iface', 'type', 'address', 'netmask', 'gateway', 'cidr', 'mtu', 'bridge_ports', 'slaves', 'bond_slaves', 'bridge_vlan_aware', 'vlan-id'])));
        });
        if (selected.has('storage')) {
            const data = await get('/storage');
            add('storage', 'cluster', data === null ? null : data.map(s => pick(s, ['storage', 'type', 'content', 'nodes', 'shared', 'path', 'server', 'export', 'pool', 'vgname', 'thinpool'])));
        }
        if (selected.has('diagnostics')) add('diagnostics', 'Toolkit', pick(options.toolkit, ['version', 'edition', 'manager', 'clipboardRead', 'clipboardWrite', 'secureContext']));
        if (selected.has('task')) {
            const upid = String(options.upid || '').trim(), node = upid.match(/^UPID:([^:]+):.+/)?.[1];
            if (!node || !nodes.includes(node)) {
                report.issues.push({ path: 'task', reason: 'Task owner is not visible in the selected scope; no task collected' });
            } else {
                const base = `/nodes/${part(node)}/tasks/${part(upid)}`;
                const status = await get(`${base}/status`, {}, 'object');
                const log = await get(`${base}/log`, { start: 0, limit: 5000 });
                add('task', upid, { status: status === null ? null : pick(status, ['status', 'exitstatus', 'type', 'starttime', 'endtime']),
                    log: log === null ? null : log.slice(0, 5000).map(l => pick(l, ['n', 't'])) },
                    status === null && log === null ? 'unavailable' : status === null || log === null ? 'partial' : 'collected');
                if (log?.length >= 5000) report.issues.push({ path: 'task', reason: '5,000-line limit reached; log may be incomplete' });
            }
        }
        report.notes.push('Review the prepared preview before sharing. Assisted redaction cannot identify every secret in task logs or free text.');
        report.notes.push('Selected structured evidence only; not a complete pvereport, host backup or automatic support submission. No console text or clipboard content is collected.');
    }
    function prepare(report, options = {}) {
        const symptoms = String(options.symptoms || ''), steps = String(options.steps || '');
        const custom = String(options.replacements || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
        if (symptoms.length + steps.length > 65536 || custom.length > 100 || custom.some(s => s.length > 256))
            throw Error('Keep the narrative under 65,536 characters and replacements to 100 lines of at most 256 characters.');
        const source = { schema: 'proxmox-toolkit-support/1', collectedAt: report.collectedAt,
            scope: report.scope, selection: report.selection, symptoms, reproductionSteps: steps,
            bundle: report.bundle, issues: report.issues, notes: report.notes };
        const known = new Set();
        if (options.redact !== false) {
            for (const n of report.bundle?.nodes || []) if (typeof n === 'string') known.add(n);
            for (const g of report.bundle?.subjects || []) for (const k of ['node', 'name']) if (typeof g[k] === 'string' && g[k]) known.add(g[k]);
            for (const entry of report.bundle?.evidence?.configurations || []) for (const k of ['name', 'hostname'])
                if (typeof entry.data?.[k] === 'string' && entry.data[k]) known.add(entry.data[k]);
            for (const entry of report.bundle?.evidence?.storage || []) for (const s of entry.data || [])
                if (typeof s.server === 'string' && s.server) known.add(s.server);
        }
        const labels = new Map();
        const label = value => {
            if (!labels.has(value)) { if (labels.size >= 10000) return '[REDACTED]'; labels.set(value, `[REDACTED-${labels.size + 1}]`); }
            return labels.get(value);
        };
        // Secrets are replaced first with a private-use sentinel so that identifier
        // matching cannot consume a key prefix (for example host.password=...) and
        // generated placeholders are never reprocessed by later patterns.
        const SENTINEL = '\uE000';
        let secrets = 0;
        const secret = (prefix = '', quote = '') => { secrets++; return `${prefix}${quote}${SENTINEL}${quote}`; };
        // No leading word boundary for most keywords: PVE names embed them
        // (CSRFPreventionToken, PVEAuthCookie, PVEAPIToken, client_secret). Short
        // keywords need a non-letter before them so bypass= or OLDPWD= stay readable.
        const keywords = String.raw`(?:password|passwd|passphrase|credentials?|token|secret|cookie|ticket|authorization|api[_-]?key|private[_-]?key|(?<![a-z])(?:pass|pwd))`;
        // A comma or semicolon ends a value only before another key, whitespace or the end,
        // so password=abc,def;ghi is replaced whole while user=a,password=b,domain=c keeps domain.
        const bareValue = String.raw`(?:[^\s,;"'&]|[,;](?![\w.-]+[:=]|\s|$))+`;
        const secretPattern = options.redact === false ? null : new RegExp([
            // Private key blocks, including a truncated block without its END line.
            String.raw`(?<pem>-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----)[\s\S]*?(?:-----END (?:[A-Z0-9]+ )*PRIVATE KEY-----|$)`,
            // Whole header values, including multi-pair Cookie headers and Bearer/Basic schemes.
            String.raw`(?<header>(?:\b(?:proxy-)?authorization|\bset-cookie|\bcookie)[ \t]*:[ \t]*)[^\r\n]+`,
            // Command-line options with a separate value, such as pvesm --password VALUE.
            String.raw`(?<flag>(?<![\w-])--?[\w-]*?${keywords}[ \t]+)(?:"(?<fdq>[^"\r\n]*)"|'(?<fsq>[^'\r\n]*)'|[^\s"']+)`,
            // Keyed values, including Perl/Ruby => separators. Values never continue onto the next line.
            String.raw`(?<key>${keywords}["']?[ \t]*(?:=>|[:=])[ \t]*)(?:"(?<dq>[^"\r\n]*)"|'(?<sq>[^'\r\n]*)'|${bareValue})`,
            // Bare PVE API token secret after user@realm!tokenid=; the identity is labelled later.
            String.raw`(?<=@[\w.-]+![\w.-]+=)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b`,
            // Bare PVE, Proxmox Backup Server or Mail Gateway authentication or VNC ticket.
            String.raw`\b(?:PVE|PBS|PMG)(?:VNC)?:[^\s:]*:[0-9a-f]{8}::[a-z0-9+/=]+`,
        ].join('|'), 'gi');
        // Percent-encoded text (task UPIDs in request paths, copied URLs and cookies) is
        // decoded first so the patterns below see the same characters as plain text.
        const decode = value => value.replace(/(?:%[0-9a-f]{2})+/gi, run => { try { return decodeURIComponent(run); } catch { return run; } });
        // Match original text once: generated placeholders must never be reprocessed.
        // Email and host matches anchor on a lookbehind rather than a word boundary so a long
        // hyphen/dot run offers one start position instead of one per word.
        const alternatives = values => [...new Set(values)].filter(Boolean).sort((a, b) => b.length - a.length)
            .map(v => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
        // Known names also match before sentence punctuation. Distinctive names (four or more
        // characters) also match inside -, _ and . compounds such as pve-a-zfs or nas01_backup;
        // short and product names (pve, proxmox) would otherwise hide package and kernel names.
        const strict = value => value.length < 4 || /^proxmox$/i.test(value);
        const relaxed = alternatives([...known].filter(v => !strict(v))), tight = alternatives([...known].filter(strict));
        const literals = [relaxed && String.raw`(?<![a-z0-9])(?:${relaxed})(?![a-z0-9])`,
            tight && String.raw`(?<![\w.-])(?:${tight})(?![\w-]|\.[\w-])`].filter(Boolean).join('|');
        const manual = custom.length ? new RegExp(alternatives(custom), 'gi') : null;
        const patterns = options.redact === false ? [] : [
            String.raw`(?<email>(?<![A-Z0-9._%+-])[A-Z0-9._%+-]+@[A-Z0-9.-]+(?:\.[A-Z]{2,}|![A-Z0-9._-]+)?\b)`,
            // Colon or hyphen separated (Windows and some switch output), one separator throughout.
            String.raw`(?<mac>\b[0-9a-f]{2}(?<macsep>[:-])(?:[0-9a-f]{2}\k<macsep>){4}[0-9a-f]{2}\b)`,
            String.raw`(?<ipv4>\b(?:\d{1,3}\.){3}\d{1,3}\b)`,
            String.raw`(?<ipv6>(?<![\w])(?:[0-9a-f]{0,4}:){2,}[0-9a-f:.]*(?![\w]))`,
            String.raw`(?<host>(?<![a-z0-9-])(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*\b)`,
        ];
        if (literals.length) patterns.push(`(?<literal>${literals})`);
        const pattern = patterns.length ? new RegExp(patterns.join('|'), 'gi') : null;
        // Clock times such as 01:02:03 share IPv6 characters but are not addresses:
        // require a compressed form, eight groups, or six groups plus embedded IPv4.
        const ipv6 = value => {
            const colons = value.split(':').length - 1;
            return value.includes('::') || colons >= 7 || (colons >= 6 && /\d+\.\d+\.\d+\.\d+$/.test(value));
        };
        const scrub = value => {
            let text = options.redact === false ? value : decode(value);
            if (secretPattern) text = text.replace(secretPattern, (...args) => {
                const groups = args.at(-1);
                if (groups.pem !== undefined) return secret(groups.pem);
                if (groups.header !== undefined) return secret(groups.header);
                if (groups.flag !== undefined) return secret(groups.flag, groups.fdq !== undefined ? '"' : groups.fsq !== undefined ? "'" : '');
                if (groups.key !== undefined) return secret(groups.key, groups.dq !== undefined ? '"' : groups.sq !== undefined ? "'" : '');
                return secret();
            });
            if (!manual) {
                if (pattern) text = text.replace(pattern, (match, ...args) => args.at(-1).ipv6 !== undefined && !ipv6(match) ? match : label(match));
            } else if (!pattern) {
                text = text.replace(manual, match => label(match));
            } else {
                // Match both sets against the same original text. Merge overlaps so a
                // literal inside a hostname (or spanning one) cannot expose either value.
                const automatic = text.matchAll(pattern), explicit = text.matchAll(manual);
                let a = automatic.next().value, e = explicit.next().value;
                let begin = 0, end = 0, result = '';
                while (a || e) {
                    let match;
                    if (a && (!e || a.index <= e.index)) {
                        match = a; a = automatic.next().value;
                        if (match.groups.ipv6 !== undefined && !ipv6(match[0])) continue;
                    } else {
                        match = e; e = explicit.next().value;
                    }
                    if (match.index >= end) {
                        if (end > begin) result += label(text.slice(begin, end));
                        result += text.slice(end, match.index);
                        begin = match.index;
                    }
                    end = Math.max(end, match.index + match[0].length);
                }
                if (end > begin) result += label(text.slice(begin, end));
                text = result + text.slice(end);
            }
            return secretPattern ? text.replaceAll(SENTINEL, '[REDACTED-SECRET]') : text;
        };
        const visit = v => typeof v === 'string' ? scrub(v) : Array.isArray(v) ? v.map(visit) : v && typeof v === 'object' ?
            Object.fromEntries(Object.entries(v).map(([k, item]) => [k, visit(item)])) : v;
        const preview = visit(source);
        preview.schema = source.schema; preview.collectedAt = source.collectedAt;
        preview.redaction = { enabled: options.redact !== false, replacements: labels.size, secretValues: secrets,
            limitation: 'Assisted redaction; inspect and edit this preview. No guarantee that all sensitive data was detected.' };
        const json = JSON.stringify(preview, null, 2);
        let fenceLength = 3;
        for (const match of json.matchAll(/`+/g)) fenceLength = Math.max(fenceLength, match[0].length + 1);
        const fence = '`'.repeat(fenceLength);
        return { json, markdown: `# Proxmox troubleshooting bundle\n\nReview before sharing. Collected ${report.collectedAt}.\n\n${fence}json\n${json}\n${fence}\n`, replacements: labels.size + secrets };
    }
    return { collect, prepare, sections };
})();
if (typeof module !== 'undefined') module.exports = SupportBundle;
