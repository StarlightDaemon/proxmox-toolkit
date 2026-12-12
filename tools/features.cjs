// One catalog feeds build selection, runtime settings and documentation checks.
const consoleFeatures = [
    ['COPY', 'Copy', 'Console', true, 'Copy retained console output to the clipboard.'],
    ['PASTE_ONLY', 'Paste Only', 'Console', true, 'Paste clipboard text without appending Enter.'],
    ['PASTE', 'Paste & Execute', 'Console', true, 'Paste clipboard text, then send Enter.'],
    ['EXPORT', 'Console Export', 'Console', false, 'Download retained output as text or Markdown.'],
    ['DIAGNOSTICS', 'Toolkit Diagnostics', 'Troubleshooting', false, 'Inspect console integration from the Tools menu.'],
    ['RECIPES', 'Diagnostic Recipes', 'Troubleshooting', false, 'Copy explained diagnostic commands from Tools.'],
    ['SCOPED', 'Scoped Copy', 'Console', false, 'Copy the viewport or a chosen number of recent lines.'],
    ['FIND', 'Find in Scrollback', 'Console', false, 'Search a snapshot of retained console output.'],
    ['REVIEW', 'Review & Paste', 'Console', false, 'Review and edit clipboard text before pasting.'],
    ['SCREENSHOT', 'VM Console Screenshot', 'Console', false, 'Copy the noVNC display as an image or download a PNG.'],
    ['TYPE_CLIPBOARD', 'VM Console Type Clipboard', 'Console', false, 'Type one line of clipboard text into the noVNC display as US-keyboard key presses.'],
    ['SERIAL', 'VM serial consoles', 'Integration', false, 'Allow clipboard tools in configured VM serial consoles.'],
    ['CUSTOM_PORT', 'Custom HTTPS origin / proxy path', 'Integration'],
];
const reportFeatures = [
    ['INVENTORY', 'Inventory & Report Builder', 'Inventory'],
    ['COMPARE', 'Guest Configuration Compare', 'Inventory'],
    ['BACKUPS', 'Backup Coverage & Recovery Gaps', 'Recovery'],
    ['TASKS', 'Task Failure Investigator', 'Troubleshooting'],
    ['TASK_REPORT', 'Copy Task Report', 'Troubleshooting'],
    ['SNAPSHOTS', 'Snapshot Age & Review Ledger', 'Recovery'],
    ['STORAGE', 'Storage Reference & Unused-Disk Inspector', 'Inventory'],
    ['MAINTENANCE', 'Node Maintenance Preflight', 'Maintenance'],
    ['NETWORK', 'Network Path Explorer', 'Troubleshooting'],
    ['GUEST_HEALTH', 'Guest Integration Health Check', 'Maintenance'],
    ['RECOVERY', 'Recovery Manifest & Rebuild Checklist', 'Recovery'],
    ['CAPACITY', 'Capacity & Headroom', 'Inventory', false, 'Compare allocations, current usage and sampled historical demand.'],
    ['DRIFT', 'Cluster Configuration Changes', 'Inventory', false, 'Export a baseline and review changes across visible resources.'],
    ['SUPPORT', 'Troubleshooting Bundle Builder', 'Troubleshooting', false, 'Prepare and review a local support bundle with assisted redaction.'],
    ['FIREWALL', 'Firewall Visibility & Rule References', 'Troubleshooting', false, 'Inspect configured firewall settings and shared rule references.'],
    ['UPDATES', 'Update Readiness & Version Consistency', 'Maintenance', false, 'Compare package, kernel and repository evidence across nodes.'],
];
const features = [...consoleFeatures, ...reportFeatures]
    .map(([id, name, group, defaultOn = false, description = '']) => ({ id, name, group, defaultOn, description }));
const reports = reportFeatures.map(([id]) => id);
module.exports = { features, reports };
