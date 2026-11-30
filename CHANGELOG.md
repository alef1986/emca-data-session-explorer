# Changelog

All notable changes to **EMCA Data Session Explorer** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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
