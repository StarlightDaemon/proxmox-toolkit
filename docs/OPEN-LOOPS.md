# Open loops

**0.8.0-dev.2**, published as a prerelease on 2026-11-30, adds the VM console
screenshot action and leaves the reports unchanged. Its base,
**0.8.0-dev.1**, implements the operator-authorized five-report expansion;
see [scope and acceptance](EXPANSION-0.8.md). All new reports default off. Local
verification is recorded separately from live qualification and publication.
The dev.1 candidate was merged into `main` from
[pull request #1](https://github.com/StarlightDaemon/proxmox-toolkit/pull/1) on
2026-11-24 with operator approval; tags, releases and publication still need
operator approval. Stable 0.7.0 remains published.

Stable **Proxmox Toolkit 0.7.0** promotes the maintainer-tested 0.7.0-dev.8
runtime after explicit stable promotion approval on 2026-11-02. Both Toolkit
and Copy & Paste share the release version. Detailed qualification remains
separate from practical workflow acceptance. Historical 0.5.0 is preserved.
The reported Toolkit environment is Firefox 159.0 (64-bit), Violentmonkey
2.50.0, and Windows 11. Earlier 0.4.1 copy-only reports cover four primary
browser/manager combinations; they do not qualify Toolkit input elsewhere.
[Testing](TESTING.md) separates historical, automated, and live evidence.
[Decisions](../DECISIONS.md#product-scope-and-simplicity) governs additions.

The unreleased 0.8.0-dev.3 build, now including VM Console Type Clipboard (OL-18),
passed 497 local Node tests and the synthetic Chrome fixture. OL-16 live observations
remain scoped to the tested artifact.

## Remaining and conditional work

IDs are retained for continuity. These are evidence gaps or conditional ideas, not a requirement to complete everything before using the script.

| ID | State | Follow-up and completion criterion |
| --- | --- | --- |
| OL-16 | Local checks pass (441 Node tests at dev.1, 461 at dev.2; synthetic browser fixture); merged to `main` via [PR #1](https://github.com/StarlightDaemon/proxmox-toolkit/pull/1) on 2026-11-24; live evidence pending | Collect operator live observations for the installed PVE APIs, report contents, baselines and exports using the [0.8 live checklist](CATALOG-ACCEPTANCE.md#08-report-live-checklist--pending) and [acceptance criteria](EXPANSION-0.8.md#acceptance-criteria). Do not treat stable 0.7.0 acceptance as a pass for the new reports. Tags, release and publication require operator approval. |
| OL-12 | Stable 0.7.0 approved; detailed live qualification open | Record remaining Toolkit and Copy & Paste observations using the [catalog campaign](CATALOG-ACCEPTANCE.md), especially report permissions/results, actual clipboard/file contents, serial/proxy, migration and lifecycle cases. Maintainer practical acceptance authorizes release; it does not mark the full checklist passed. |
| OL-02 / OL-03 | Practical passes complete; detailed evidence optional | At the next relevant Firefox/Chrome test, record exact versions and per-scenario clipboard comparisons. Close full qualification only with the detailed observations in Testing; do not repeat the accepted campaign just to fill a table. |
| OL-04 | Compatibility fix released; extended testing deferred | FireMonkey callback fix is in 0.4.1; reported FireMonkey/Greasemonkey results are preserved. Reopen extended-manager testing only for a requested target or a concrete copying defect. No manager-specific fork is currently needed. |
| OL-05 | Package evidence pending | Record installed console package versions and compare with the pinned xterm fixture. Add or refresh a fixture only when an observed package/API difference warrants it; close with comparison and relevant regression evidence. |
| OL-06 | Duplicate idle/pending polling work removed; browser profiling conditional | October 16 mock instrumentation confirms one component query per scan and one frame search per visible console, both idle and pending a clipboard read; hidden-page ticks do no discovery. Timer/listener counts stay bounded; see [Testing](TESTING.md). These counts do not establish browser CPU/latency gains. Keep the 500 ms interval; profile browser cost only after a reported issue or before making timing claims. |
| OL-07 | Settings and explicit custom origins implemented; live migration pending | Verify manager host rules, custom port/path setup and persistence using the catalog campaign. No default permission broadening. |
| OL-08 | Scoped Copy implemented; live acceptance pending | Viewport clips wrapped edges; last-N uses logical retained lines. Validate actual clipboard contents and native panel behavior. |
| OL-10 | Deferred: environmental UI errors | If the earlier Firefox exceptions recur, reproduce identical navigation in a clean profile, then isolate extensions/preferences. Close with a demonstrated cause or inability to reproduce; keep unrelated Proxmox fixes outside this script. |
| OL-13 | Implemented on `claude/expansion-0.8` (from the 2026-11-23 pilot, starting commit `d4b6f25`), merged into `main` with PR #1 on 2026-11-24, and therefore included in the published 0.8.0-dev.2 prerelease; operator live check reported good on 2026-11-24; inclusion in a stable release undecided. Heath first authorized the implementation only; the PR #1 merge and the dev.2 prerelease publication that now contain it were approved separately. DECISIONS.md still records the proposal as unapproved for release | Toolkit's Console tab adds one **Utility layout** preference (`toolsLayout`: `grouped` default, or `inline`) inside the unchanged settings key/schema; clipboard actions always stay inline. Local evidence: build/static/fixture checks and 453 Node tests (12 new in `tests/tools-layout.test.cjs`); Copy & Paste is byte-identical to `d4b6f25`. Not run: synthetic browser fixture. On 2026-11-24 Heath reported the live browser check as good and working as expected; the per-scenario detail (both layouts, persistence across reload, rollback to 0.7.0 where the unknown field is ignored) was not itemized, so record exact browser/manager versions at the next relevant test. To close: operator decision on whether OL-13 joins a stable release. See the [development record](TOOLKIT-DEVELOPMENT.md). |
| OL-18 | Merged to `main` 2026-12-12 at the operator's request, default off. The operator tested it on a Proxmox VE 9.3.1 host the same day and reported that it works; browser, manager and itemised results were not recorded | **VM Console Type Clipboard** types one line of clipboard text into an embedded noVNC VM console as US-keyboard key presses. To close: the operator records the itemised [live check](TESTING.md#type-clipboard-live-check) (browser, manager, guest layout, lock keys) if further testing is wanted, then decides whether it joins a release. Open design choices for that decision: single line only, no Enter, the 1,024-character limit, the 50 ms pace, showing the character count in the tooltip, and whether to track the real Num Lock state. See the [development record](TOOLKIT-DEVELOPMENT.md). |
| OL-14 | Proposal only: versioned handoff copies | Decide whether versioned handoff files would help review. No change to Codex review controls is established or authorized by this proposal. |
| OL-15 | Closed: old checkout verified and moved to the Recycle Bin | Use the [current local checkout](TOOLKIT-DEVELOPMENT.md#current-local-checkout) for ongoing work. This checkout moved from `E:\Citadel\proxmox-toolkit` to `E:\Proxmox Toolkit` by 2026-11-08. Read-only comparison on 2026-11-08: the old `E:\Citadel\proxmox-copy-console` checkout is on `codex/standalone-editions` at `5a245c9` with no stash or unpushed commits. Its 41 modified/untracked files are byte-identical to blobs committed in this repository, and its two deletions match `main`. Its 30 top-level `.cache` files match this checkout's `.cache`; its `codex/ol-01-review` worktree is clean at `c921989`. It has no other ignored files. Only regenerable browser-fixture output differs: 5 earlier screenshots and 31 temporary Chrome profiles (about 455 MB in total). With operator approval on 2026-11-08, after confirming no reference from this repository and Recycle Bin capacity (7215 MB limit, recycling enabled), the folder was moved to the E: Recycle Bin (restorable to `E:\Citadel`), not permanently deleted. The linked review worktree at `.cache/ol-01-review` in this checkout was repaired for the new root on 2026-11-08; do not prune it. |

## Routine maintenance

- Generate both editions from shared source and one manifest version. Run build,
  static/link, pinned-fixture and Node checks for changes; use the synthetic
  ExtJS browser fixture for affected UI behavior and collect live evidence where
  browser/manager or Proxmox behavior matters.
- Keep install/release links, migration and rollback instructions, asset hashes,
  and the evidence register aligned with each release. Never reuse the old
  GitHub repository name while its redirect is needed.
- Revisit pinned Proxmox/xterm/ExtJS fixtures when installed package differences
  or defects justify it. Preserve clipboard safeguards and review idle work,
  timer/listener lifetimes and cancellation when changing runtime behavior.

## Catalog implementation

The maintainer authorized the remaining six ideas and ten management tools on
2026-11-02, then consolidated packaging to Toolkit plus Copy & Paste.
Scoped Copy, Find in Scrollback, Review & Paste, VM serial support, Copy Task
Report, and custom HTTPS/proxy support are implemented as opt-in Toolkit features.
The ten management tools and all existing actions have individual toggles. See
[catalog](CATALOG.md) and [development](CATALOG-DEVELOPMENT.md).

The evidence-only and conditional entries above remain open: local implementation
cannot supply installed package versions, live clipboard/browser acceptance,
production profiling or reproduction of an absent environmental error.

## Completed

- **OL-17:** The maintainer accepted the VM console screenshot feature after
  testing published [v0.8.0-dev.2](https://github.com/StarlightDaemon/proxmox-toolkit/releases/tag/v0.8.0-dev.2)
  on 2026-11-30. Screenshot behavior, toolbar spacing and layout passed.
  See [Testing](TESTING.md#current-local-candidate--080-dev2).

- **OL-11:** Paste & Execute implementation, local review, maintainer practical
  acceptance, main promotion, and stable 0.5.0 publication authorized. The
  maintainer explicitly accepts the feature within its scope. Runtime is
  unchanged from the tested development candidate; only release metadata
  changes. Detailed platform/scenario and other-manager qualification remain
  evidence gaps in Testing, not a requirement to repeat the accepted campaign.
- **OL-01:** Bounded callback/clipboard/lifecycle review completed with no runtime change; independent review and 82 tests passed at that historical checkpoint.
- **OL-09:** 0.4.0 promotion completed. Stable tags, release notes, and userscript assets for both [0.4.0](https://github.com/StarlightDaemon/proxmox-copy-console/releases/tag/v0.4.0) and [0.4.1](https://github.com/StarlightDaemon/proxmox-copy-console/releases/tag/v0.4.1) are preserved; stable 0.5.0 supersedes them as Latest.
- README simplified; copy/paste installation and port guidance published.

The [archived register](historicals/OPEN-LOOPS.md) preserves the original ownership notes, completed OL-01 handoff, review evidence, and earlier release blockers. Those blockers and assignments are historical.

## Taking an item

Claim one ID with a task/agent reference and starting commit. Read AGENTS.md and the relevant current docs, define a bounded outcome, and preserve unrelated files. An entry does not authorize implementation, live-system access, or publication.

Return the finding or patch, checks actually run, limitations, and a proposed status. A reviewer verifies the evidence before closing the item. Keep source inspection, mocked execution, parser tests, CI, and live clipboard acceptance distinct. Do not invent missing versions, expand scope to every item, or treat an old review proposal as an unimplemented feature.
