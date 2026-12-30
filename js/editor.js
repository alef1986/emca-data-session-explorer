/**
 * Tiptap & ProseMirror editor configurations, marks, extensions, and factories
 * for EMCA Data Session Explorer.
 */

import { Editor, Mark, Extension, mergeAttributes } from 'https://esm.sh/@tiptap/core@2.2.4';
import StarterKit from 'https://esm.sh/@tiptap/starter-kit@2.2.4';
import Collaboration from 'https://esm.sh/@tiptap/extension-collaboration@2.2.4?deps=yjs@13.6.18';
import CollaborationCursor from 'https://esm.sh/@tiptap/extension-collaboration-cursor@2.2.4?deps=yjs@13.6.18';
import TextAlign from 'https://esm.sh/@tiptap/extension-text-align@2.2.4';
import Underline from 'https://esm.sh/@tiptap/extension-underline@2.2.4';
import { Plugin, PluginKey } from 'https://esm.sh/@tiptap/pm@2.2.4/state';
import { Decoration, DecorationSet } from 'https://esm.sh/@tiptap/pm@2.2.4/view';
import { resolveAuthorColor } from './utils.js';

export { Editor, StarterKit, Collaboration, CollaborationCursor, TextAlign, Underline, Plugin, PluginKey, Decoration, DecorationSet, Mark, Extension, mergeAttributes };

export const TimecodeMark = Mark.create({
    name: 'timecode',
    inclusive: true,
    addAttributes() {
        return {
            start: {
                default: null,
                parseHTML: element => element.getAttribute('data-start'),
                renderHTML: attributes => ({ 'data-start': attributes.start }),
            },
            end: {
                default: null,
                parseHTML: element => element.getAttribute('data-end'),
                renderHTML: attributes => ({ 'data-end': attributes.end }),
            }
        };
    },
    parseHTML() { return [{ tag: 'span[data-start]' }]; },
    renderHTML({ HTMLAttributes }) {
        return ['span', mergeAttributes(HTMLAttributes, { 
            class: 'timecode-segment hover:bg-gray-100 cursor-pointer transition-colors duration-150 rounded px-0.5' 
        }), 0];
    },
});

export const CommentMark = Mark.create({
    name: 'comment',
    inclusive: false,
    excludes: '',
    addAttributes() {
        return {
            commentId: {
                default: null,
                parseHTML: element => element.getAttribute('data-comment-id'),
                renderHTML: attributes => {
                    if (!attributes.commentId) return {};
                    return {
                        'data-comment-id': attributes.commentId,
                        class: 'emca-comment-mark'
                    };
                }
            }
        };
    },
    parseHTML() {
        return [{ tag: 'span[data-comment-id]' }];
    },
    renderHTML({ HTMLAttributes }) {
        return ['span', mergeAttributes(HTMLAttributes), 0];
    }
});

export const TextColorMark = Mark.create({
    name: 'textColor',
    inclusive: false,
    addAttributes() {
        return {
            color: {
                default: null,
                parseHTML: element => element.getAttribute('data-text-color') || element.style.color,
                renderHTML: attributes => {
                    if (!attributes.color) return {};
                    return {
                        'data-text-color': attributes.color,
                        style: `color: ${attributes.color}; font-weight: 500;`
                    };
                }
            }
        };
    },
    parseHTML() { return [{ tag: 'span[data-text-color]' }]; },
    renderHTML({ HTMLAttributes }) { return ['span', mergeAttributes(HTMLAttributes), 0]; }
});


export const createReadOnlyTextLock = (options = {}) => {
    const isEditing = typeof options.isEditingEnabled === 'function' 
        ? options.isEditingEnabled 
        : () => Boolean(options.isEditingEnabled?.value ?? options.isEditingEnabled);
    const isFormatting = typeof options.isInternalFormatting === 'function'
        ? options.isInternalFormatting
        : () => Boolean(options.isInternalFormatting?.value ?? options.isInternalFormatting);

    return Extension.create({
        name: 'readOnlyTextLock',
        addProseMirrorPlugins() {
            return [
                new Plugin({
                    filterTransaction(tr, state) {
                        if (isEditing()) return true;
                        if (!tr.docChanged) return true;
                        if (tr.getMeta('y-sync$') || tr.getMeta('allow-init') || isFormatting()) return true;

                        for (const step of tr.steps) {
                            const json = step.toJSON ? step.toJSON() : {};
                            const type = json.stepType || step.constructor?.name;
                            if (type === 'addMark' || type === 'removeMark' || type === 'AddMarkStep' || type === 'RemoveMarkStep') {
                                continue;
                            }
                            if (type === 'setNodeMarkup' || type === 'attr' || type === 'setDocAttribute') {
                                continue;
                            }
                            if (type === 'replaceAround' || type === 'ReplaceAroundStep') {
                                if (step.slice && step.slice.size === 0) continue;
                            }
                            return false;
                        }
                        return true;
                    },
                    props: {
                        handleKeyDown(view, event) {
                            if (!isEditing()) {
                                if (event.ctrlKey || event.metaKey || event.altKey) {
                                    return false;
                                }
                                if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown', 'Tab', 'Escape'].includes(event.key)) {
                                    return false;
                                }
                                event.preventDefault();
                                return true;
                            }
                            return false;
                        },
                        handlePaste(view, event) {
                            if (!isEditing()) {
                                event.preventDefault();
                                return true;
                            }
                            return false;
                        },
                        handleDrop(view, event) {
                            if (!isEditing()) {
                                event.preventDefault();
                                return true;
                            }
                            return false;
                        },
                        handleTextInput(view, from, to, text) {
                            if (!isEditing()) {
                                return true;
                            }
                            return false;
                        }
                    }
                })
            ];
        },
        addKeyboardShortcuts() {
            return {
                'Enter': () => this.editor.commands.splitBlock({ keepMarks: true })
            };
        }
    });
};


export const ACTIVE_SEGMENT_PLUGIN_KEY = new PluginKey('activeSegmentHighlight');

const buildActiveSegmentDecorations = (doc, time) => {
    if (!doc || time == null || isNaN(time)) {
        return { activeRange: null, decorations: DecorationSet.empty };
    }

    let targetStart = null;
    let targetEnd = null;

    doc.descendants((node) => {
        if (targetStart !== null) return false;
        if (!node.isText || !node.marks || node.marks.length === 0) return;
        const tc = node.marks.find(m => m.type.name === 'timecode');
        if (!tc || tc.attrs?.start == null) return;

        const s = parseFloat(tc.attrs.start);
        if (isNaN(s)) return;
        const rawEnd = tc.attrs?.end != null ? parseFloat(tc.attrs.end) : NaN;
        const safeEnd = (!isNaN(rawEnd) && rawEnd > s) ? rawEnd : s + 0.35;

        if (time >= s && time <= safeEnd) {
            targetStart = s;
            targetEnd = safeEnd;
            return false;
        }
    });

    if (targetStart === null) {
        return { activeRange: null, decorations: DecorationSet.empty };
    }

    const decos = [];
    doc.descendants((node, pos) => {
        if (!node.isText || !node.marks || node.marks.length === 0) return;
        const tc = node.marks.find(m => m.type.name === 'timecode');
        if (!tc || tc.attrs?.start == null) return;

        const s = parseFloat(tc.attrs.start);
        if (isNaN(s)) return;
        const rawEnd = tc.attrs?.end != null ? parseFloat(tc.attrs.end) : NaN;
        const safeEnd = (!isNaN(rawEnd) && rawEnd > s) ? rawEnd : s + 0.35;

        if (s === targetStart && safeEnd === targetEnd) {
            decos.push(
                Decoration.inline(pos, pos + node.nodeSize, {
                    class: 'active-segment-highlight'
                })
            );
        }
    });

    return {
        activeRange: { start: targetStart, end: targetEnd },
        decorations: decos.length > 0 ? DecorationSet.create(doc, decos) : DecorationSet.empty
    };
};

export const ActiveSegmentHighlight = Extension.create({
    name: 'activeSegmentHighlight',
    addProseMirrorPlugins() {
        return [
            new Plugin({
                key: ACTIVE_SEGMENT_PLUGIN_KEY,
                state: {
                    init() {
                        return {
                            enabled: false,
                            time: null,
                            activeRange: null,
                            decorations: DecorationSet.empty
                        };
                    },
                    apply(tr, prevState, _oldEditorState, newEditorState) {
                        const meta = tr.getMeta(ACTIVE_SEGMENT_PLUGIN_KEY);
                        const enabled = meta ? Boolean(meta.enabled) : prevState.enabled;
                        const time = meta ? meta.time : prevState.time;

                        if (!enabled || time == null || isNaN(time)) {
                            if (!prevState.enabled && prevState.activeRange === null) {
                                return prevState;
                            }
                            return {
                                enabled: false,
                                time: null,
                                activeRange: null,
                                decorations: DecorationSet.empty
                            };
                        }

                        if (
                            !tr.docChanged &&
                            prevState.enabled &&
                            prevState.activeRange &&
                            time >= prevState.activeRange.start &&
                            time <= prevState.activeRange.end
                        ) {
                            return {
                                ...prevState,
                                time
                            };
                        }

                        if (!meta && !tr.docChanged) {
                            return prevState;
                        }

                        const { activeRange, decorations } = buildActiveSegmentDecorations(newEditorState.doc, time);
                        return {
                            enabled,
                            time,
                            activeRange,
                            decorations
                        };
                    }
                },
                props: {
                    decorations(state) {
                        return ACTIVE_SEGMENT_PLUGIN_KEY.getState(state)?.decorations || DecorationSet.empty;
                    }
                }
            })
        ];
    }
});

export const setEditorActiveSegmentTime = (editor, time, enabled = true) => {
    if (!editor || !editor.view || editor.isDestroyed) return null;
    const tr = editor.state.tr.setMeta(ACTIVE_SEGMENT_PLUGIN_KEY, {
        enabled: Boolean(enabled),
        time: enabled ? time : null
    });
    editor.view.dispatch(tr);
    return ACTIVE_SEGMENT_PLUGIN_KEY.getState(editor.state)?.activeRange || null;
};


export const getCommentPositionsMap = (editorOrDoc) => {
    const positions = {};
    const doc = editorOrDoc?.state?.doc || editorOrDoc;
    if (!doc || typeof doc.descendants !== 'function') return positions;

    let paragraphCount = 0;
    let currentParagraphNum = null;
    let currentParagraphEnd = -1;

    doc.descendants((node, pos) => {
        if (node.type?.name === 'paragraph') {
            paragraphCount++;
            currentParagraphNum = paragraphCount;
            currentParagraphEnd = pos + node.nodeSize;
            return;
        }
        if (!node.isText || !node.marks || node.marks.length === 0) return;
        const endPos = pos + node.nodeSize;
        const lineNum = (pos < currentParagraphEnd) ? currentParagraphNum : null;

        for (const m of node.marks) {
            if (m.type.name === 'comment' && m.attrs?.commentId) {
                const cId = m.attrs.commentId;
                if (!positions[cId]) {
                    positions[cId] = {
                        from: pos,
                        to: endPos,
                        startLine: lineNum,
                        endLine: lineNum
                    };
                } else {
                    if (pos < positions[cId].from) positions[cId].from = pos;
                    if (endPos > positions[cId].to) positions[cId].to = endPos;
                    if (lineNum != null) {
                        if (positions[cId].startLine == null || lineNum < positions[cId].startLine) {
                            positions[cId].startLine = lineNum;
                        }
                        if (positions[cId].endLine == null || lineNum > positions[cId].endLine) {
                            positions[cId].endLine = lineNum;
                        }
                    }
                }
            }
        }
    });

    return positions;
};

export const COMMENT_DECORATION_PLUGIN_KEY = new PluginKey('commentHighlightDecorator');

const buildCommentDecorations = (doc, { activeCommentId = null, authorFilter = 'all', commentAuthors = {}, authorColorMap = null, discussionCommentIds = null } = {}) => {
    if (!doc) return DecorationSet.empty;

    const isDiscussionMode = authorFilter === '__discussions__';
    const hasDiscussion = (id) => discussionCommentIds instanceof Set ? discussionCommentIds.has(id) : false;

    const isMarkVisible = (cId, author) => {
        if (activeCommentId && cId === activeCommentId) return true;
        if (!authorFilter || authorFilter === 'all') return true;
        if (isDiscussionMode) return hasDiscussion(cId);
        return author === authorFilter;
    };

    const decos = [];
    doc.descendants((node, pos) => {
        if (!node.isText || !node.marks || node.marks.length === 0) return;
        const rawMarks = node.marks.filter(m => m.type.name === 'comment' && m.attrs?.commentId);
        if (rawMarks.length === 0) return;

        // Deduplicate by commentId
        const seenIds = new Set();
        const uniqueItems = [];
        for (const m of rawMarks) {
            const cId = m.attrs.commentId;
            if (seenIds.has(cId)) continue;
            seenIds.add(cId);
            const author = commentAuthors[cId] || 'Anonymous';
            uniqueItems.push({
                cId,
                author,
                palette: resolveAuthorColor(author, authorColorMap),
                visible: isMarkVisible(cId, author),
                isActive: Boolean(activeCommentId && cId === activeCommentId)
            });
        }

        const visibleItems = uniqueItems.filter(item => item.visible);

        // Case 1: All comments at this node are dimmed by filter
        if (visibleItems.length === 0) {
            const first = uniqueItems[0];
            decos.push(
                Decoration.inline(pos, pos + node.nodeSize, {
                    class: 'emca-comment-colored emca-comment-dimmed',
                    style: `--comment-bg: ${first.palette.bg}; --comment-active-bg: ${first.palette.activeBg}; --comment-border: ${first.palette.hex};`
                })
            );
            return;
        }

        // Case 2: Exactly 1 visible comment
        if (visibleItems.length === 1) {
            const item = visibleItems[0];
            const classes = ['emca-comment-colored'];
            if (item.isActive) classes.push('emca-comment-active');
            decos.push(
                Decoration.inline(pos, pos + node.nodeSize, {
                    class: classes.join(' '),
                    style: `--comment-bg: ${item.palette.bg}; --comment-active-bg: ${item.palette.activeBg}; --comment-border: ${item.palette.hex};`
                })
            );
            return;
        }

        // Case 3: 2+ overlapping visible comments — multi-layered underline + striped pastel background
        const ordered = [...visibleItems].sort((a, b) => {
            if (a.isActive && !b.isActive) return -1;
            if (!a.isActive && b.isActive) return 1;
            const authCmp = a.author.localeCompare(b.author);
            return authCmp !== 0 ? authCmp : a.cId.localeCompare(b.cId);
        });

        const primary = ordered[0];
        const hasActive = ordered.some(item => item.isActive);

        const underlineShadow = ordered
            .slice(0, 4)
            .map((item, idx) => `0 ${(idx + 1) * 2}px 0 0 ${item.palette.hex}`)
            .join(', ');

        const uniquePalettes = [];
        const seenHex = new Set();
        for (const item of ordered) {
            if (!seenHex.has(item.palette.hex)) {
                seenHex.add(item.palette.hex);
                uniquePalettes.push(item.palette);
            }
        }

        let overlapBg;
        if (uniquePalettes.length >= 2) {
            const bgPalettes = uniquePalettes.slice(0, 3);
            const stripeW = bgPalettes.length === 2 ? 7 : 5;
            const stops = bgPalettes.map((p, idx) => {
                const bg = (hasActive && idx === 0) ? p.activeBg : p.bg;
                return `${bg} ${idx * stripeW}px, ${bg} ${(idx + 1) * stripeW}px`;
            }).join(', ');
            overlapBg = `repeating-linear-gradient(135deg, ${stops})`;
        } else {
            overlapBg = hasActive ? primary.palette.activeBg : primary.palette.bg;
        }

        const classes = ['emca-comment-colored', 'emca-comment-overlap'];
        if (hasActive) classes.push('emca-comment-active');

        decos.push(
            Decoration.inline(pos, pos + node.nodeSize, {
                class: classes.join(' '),
                'data-overlap-count': String(ordered.length),
                style: `--comment-bg: ${primary.palette.bg}; --comment-active-bg: ${primary.palette.activeBg}; --comment-border: ${primary.palette.hex}; --comment-overlap-bg: ${overlapBg}; --comment-overlap-underline: ${underlineShadow};`
            })
        );
    });

    return decos.length > 0 ? DecorationSet.create(doc, decos) : DecorationSet.empty;
};

export const CommentHighlightDecorator = Extension.create({
    name: 'commentHighlightDecorator',
    addProseMirrorPlugins() {
        return [
            new Plugin({
                key: COMMENT_DECORATION_PLUGIN_KEY,
                state: {
                    init() {
                        return {
                            activeCommentId: null,
                            authorFilter: 'all',
                            commentAuthors: {},
                            authorColorMap: null,
                            discussionCommentIds: null,
                            decorations: DecorationSet.empty
                        };
                    },
                    apply(tr, prevState, _oldEditorState, newEditorState) {
                        const meta = tr.getMeta(COMMENT_DECORATION_PLUGIN_KEY);
                        if (!meta && !tr.docChanged) {
                            return prevState;
                        }
                        const activeCommentId = meta && meta.activeCommentId !== undefined ? meta.activeCommentId : prevState.activeCommentId;
                        const authorFilter = meta && meta.authorFilter !== undefined ? meta.authorFilter : prevState.authorFilter;
                        const commentAuthors = meta && meta.commentAuthors !== undefined ? meta.commentAuthors : prevState.commentAuthors;
                        const authorColorMap = meta && meta.authorColorMap !== undefined ? meta.authorColorMap : prevState.authorColorMap;
                        const discussionCommentIds = meta && meta.discussionCommentIds !== undefined ? meta.discussionCommentIds : prevState.discussionCommentIds;

                        const decorations = buildCommentDecorations(newEditorState.doc, {
                            activeCommentId,
                            authorFilter,
                            commentAuthors,
                            authorColorMap,
                            discussionCommentIds
                        });

                        return {
                            activeCommentId,
                            authorFilter,
                            commentAuthors,
                            authorColorMap,
                            discussionCommentIds,
                            decorations
                        };
                    }
                },
                props: {
                    decorations(state) {
                        return COMMENT_DECORATION_PLUGIN_KEY.getState(state)?.decorations || DecorationSet.empty;
                    }
                }
            })
        ];
    }
});

export const updateEditorCommentDecorations = (editor, { activeCommentId, authorFilter, commentAuthors, authorColorMap = null, discussionCommentIds = null }) => {
    if (!editor || !editor.view || editor.isDestroyed) return;
    const tr = editor.state.tr.setMeta(COMMENT_DECORATION_PLUGIN_KEY, {
        activeCommentId,
        authorFilter,
        commentAuthors,
        authorColorMap,
        discussionCommentIds
    });
    editor.view.dispatch(tr);
};


export const createEditor = ({
    element,
    ydoc,
    provider = null,
    sessionMode = 'local',
    userName = 'Anonymous',
    userColor = '#0ea5e9',
    isEditingEnabled = () => false,
    isInternalFormatting = () => false,
    onSelectionUpdate = null,
    onTransaction = null,
    onTimecodeClick = null,
    onCommentClick = null,
}) => {
    const extensions = [
        StarterKit.configure({ history: false }),
        Underline,
        TimecodeMark,
        CommentMark,
        TextColorMark,
        ActiveSegmentHighlight,
        CommentHighlightDecorator,
        createReadOnlyTextLock({ isEditingEnabled, isInternalFormatting }),
        TextAlign.configure({ types: ['heading', 'paragraph'] }),
        Collaboration.configure({ document: ydoc, field: 'emca-transcript' })
    ];

    if (sessionMode !== 'local' && provider) {
        const resolvedName = typeof userName === 'function' ? userName() : (userName?.value || userName || 'Anonymous');
        extensions.push(CollaborationCursor.configure({
            provider: provider,
            user: {
                name: resolvedName,
                color: userColor
            }
        }));
    }

    const editor = new Editor({
        element,
        extensions,
        editorProps: {
            attributes: {
                class: 'prose max-w-none focus:outline-none min-h-[500px] leading-relaxed p-4',
                spellcheck: 'false',
            },
        },
    });

    if (onSelectionUpdate) {
        editor.on('selectionUpdate', () => onSelectionUpdate(editor));
    }
    if (onTransaction) {
        editor.on('transaction', () => onTransaction(editor));
    }

    if (editor.view && editor.view.dom) {
        editor.view.dom.addEventListener('click', (e) => {
            const timecodeSpan = e.target.closest('[data-start]');
            if (timecodeSpan && onTimecodeClick) {
                const startTime = parseFloat(timecodeSpan.getAttribute('data-start'));
                if (!isNaN(startTime)) {
                    onTimecodeClick(startTime, editor);
                }
            }

            if (onCommentClick) {
                const commentIds = [];
                let cursorEl = e.target;
                while (cursorEl && cursorEl !== editor.view.dom) {
                    if (cursorEl.hasAttribute && cursorEl.hasAttribute('data-comment-id')) {
                        const cid = cursorEl.getAttribute('data-comment-id');
                        if (cid && !commentIds.includes(cid)) {
                            commentIds.push(cid);
                        }
                    }
                    cursorEl = cursorEl.parentElement;
                }
                if (commentIds.length > 0) {
                    onCommentClick(commentIds[0], editor, commentIds);
                }
            }
        });
    }

    return editor;
};
