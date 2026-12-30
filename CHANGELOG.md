# Changelog

All notable changes to **EMCA Data Session Explorer** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.9.0] - 2026-12-30
### Added
- **Paragraph numbers on comment cards & minimap tooltips:** each comment's quote bar now displays a live `¶ N` (or `¶ N–M` for multi-paragraph spans) badge synced dynamically with ProseMirror line numbering, and minimap hover tooltips include `[¶ N]`.
- **Unanchored comment badge:** comments that lack an active text mark in the current transcript display a subtle grey `unanchored` (`без привязки`) badge instead of a dead jump link.

## [1.8.1] - 2026-12-22
### Fixed
- **Large P2P proposal delivery (`>200 KB` JSON files):** compressed proposal payloads with native `gzip` (`CompressionStream` / `DecompressionStream`) and split transfer over `yProposals` into individual 20 KB chunks so WebRTC `RTCDataChannel` SCTP message limits never silently drop large session files.
- **Minimal CRDT delta on Host preview:** same-baseline P2P previews now apply `Y.diffUpdate` against the Host's state vector so only new edits are broadcast back to peers, and wrapped preview execution in `try/catch` with user-visible error reporting.
- **Guest proposal UX:** added pre-flight P2P peer check before sending, live chunk transfer progress indicators for both guest and host, a cancel (`✕`) button to withdraw pending outgoing proposals, and full chunk cleanup on accept/reject/cancel.

## [1.8.0] - 2026-12-22
### Added
- **Document-order comment sorting:** comments in the right panel are now sorted by their position in the transcript by default (with unanchored comments placed at the bottom), plus a header toggle (`↕ By text` / `⏱ By time`) persisted in `localStorage`.
- **Overlapping comment visualisation & click cycling:** when two or more comments overlap on the same text segment, the transcript now renders stacked multi-colour underlines and a subtle diagonal pastel stripe background (`CommentHighlightDecorator`). Repeated clicks on an overlapping span cycle smoothly through all overlapping comments at that spot.
- **Merge comments into a single discussion thread:** added a `↳` button on comment cards to attach one comment (and any of its replies) as replies inside another comment atomically via `ydoc.transact`. Overlapping/touching text spans are unified under the target comment mark, while distinct quotes are preserved as `mergedQuote` on the reply (and included in Word `.docx` exports).

## [1.7.1] - 2026-12-04
### Added
- **Live anchored comments counter in both Offline Merge Workspace and Online P2P Proposal Preview:** displays how many expected comments are currently anchored to text (`Anchored in text: X / Y`) and immediately highlights a warning (`⚠️ −N lost`) if accepting an edit drops any existing baseline comment anchors.

## [1.7.0] - 2026-12-04
### Added
- **Multi-column comments minimap:** each author now gets a dedicated vertical lane alongside the transcript scrollbar with a colour-coded header dot so dense annotations from one researcher never obscure another's.
- **Discussions filter (`💬 Discussions`):** filter the comments panel, minimap, and transcript highlights to show only comment threads that contain replies.
- **Click-to-scroll & live target highlight in Offline Merge Workspace:** clicking any change card (or accepting/rejecting it) scrolls the transcript preview straight to the affected paragraph or comment span and highlights it so you can immediately compare accepted vs. rejected states.
- **Additive formatting merge & approximate-match indicator:** pure formatting diffs (`bold`, `underline`, `textColor`) are now merged additively as mark transplants instead of overwriting entire paragraphs (preserving local marks/comments on the same paragraph), and fuzzy/timecode-anchored fallbacks display an `Approximate match` badge.

### Changed
- Updated `README.md` and `ARCHITECTURE.md` to reflect the modular ES architecture, Offline Multi-JSON Merger, cross-baseline transplant engine, multi-column minimap, playback speed control, and `/ice-config` TURN integration.

## [1.6.0] - 2026-12-04
### Added
- **Offline Merger filtering, sorting & scoped bulk actions:**
  - Added clickable progress counters (`⏳ pending`, `✓ accepted`, `✕ rejected`) to track review progress and quickly filter by status.
  - Added change sub-type filters (`All types`, `Text replacement`, `Formatting / marks`) so text edits and colleague formatting/marks can be reviewed independently.
  - Added author filter (with colour-coded author badges) and sorting (`Document order`, `Author`, `Pending first`).
  - Added scoped bulk action buttons (`Accept shown (N)` / `Reject shown (N)`) to accept or reject only the currently filtered slice of changes.

## [1.5.0] - 2026-12-04
### Added
- **Collision-free author colour allocator + manual colour picker:** authors in both local (solo) and live P2P sessions are now guaranteed distinct colours via deterministic sorted allocation (`buildAuthorColorMap`). Clicking the colour dot on any author filter pill opens a 10-colour palette to customise an author's colour (persisted in `yMeta` / JSON v2.0 and synced live across P2P peers).
- **Resilient multi-tier anchor matching in offline merger:** `findAnchorInDoc` now falls back from exact text to timecode-overlapping spans with word-level fuzzy matching (bigram Dice similarity), keeping comments and formatting anchored even when words or spelling were edited.
- **Same-baseline comment & formatting transplant:** when merging files with the same `transcriptId` and rejecting paragraph text replacements to preserve local text edits, accepted colleague comments and formatting (`bold`, `underline`, `textColor`) are now automatically transplanted onto the edited text.

## [1.4.0] - 2026-11-30
### Added
- **Media playback speed control (`0.5x` – `2x`):** added a compact `− / selector / +` speed control next to Play/Stop supporting slow-down (`0.5x`, `0.75x`) and speed-up (`1.25x`, `1.5x`, `1.75x`, `2x`) with pitch preservation (`preservesPitch: true`) for both audio and video playback.

## [1.3.0] - 2026-11-30
### Added
- **Deterministic per-author comment colours:** each participant automatically receives a consistent colour (derived from a hash of their name) across live P2P cursors, inline transcript comment highlights, comment cards, and offline merges.
- **Persistent active comment highlighting:** selecting a comment card, quote, or minimap marker highlights the corresponding text span persistently via a native ProseMirror `DecorationSet` plugin and scrolls the transcript into view.
- **Author filter in the comments panel:** filter comments by author (`All` + per-author colour-coded pills with counts); non-matching comments are softly dimmed in the transcript and filtered on the minimap.
- **Comments minimap:** narrow colour-coded navigation strip alongside the transcript scrollbar for instant visual orientation and click-to-jump navigation in long transcripts.
- **Application versioning:** added `APP_VERSION` (`js/utils.js`), a persistent footer displaying the current version linked to GitHub Releases, and this `CHANGELOG.md`.

## [1.2.1] - 2026-11-25
### Fixed
- Migrated active playback segment highlighting to a native ProseMirror `DecorationSet` plugin (`ActiveSegmentHighlight`), eliminating conflicts with `ReadOnlyTextLock` and improving point-timestamp accuracy.

## [1.2.0] - 2026-11-18
### Added
- **Cross-baseline annotation transplant:** Offline Multi-JSON Merger and live P2P guest proposals can now safely project comments and formatting (`textColor`, `bold`, `underline`) across files with mismatched `transcriptId` baselines using timecode and text-context anchors without duplicating transcript text.
- Automated `/ice-config` TURN credential fetching for custom signaling servers.

## [1.1.0] - 2026-11-16
### Changed
- Refactored monolithic `app.js` into native buildless ES modules under `js/` (`utils.js`, `parsers.js`, `editor.js`, `exporter.js`, `network.js`, `merger.js`, `player.js`).

### Fixed
- Persisted merged comments into the CRDT `emca-comments` map when exporting a consolidated baseline.

## [1.0.0] - 2026-11-10
### Added
- Initial stable release of EMCA Data Session Explorer: buildless Vue 3 + Tiptap + Yjs + WaveSurfer workbench with P2P WebRTC sync, IndexedDB autosave, `ReadOnlyTextLock`, Offline Multi-JSON Merger, speaker anonymisation, and JSON v2.0 / Word (`.docx`) export.
