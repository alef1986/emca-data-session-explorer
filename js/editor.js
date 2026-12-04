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


export const COMMENT_DECORATION_PLUGIN_KEY = new PluginKey('commentHighlightDecorator');

const buildCommentDecorations = (doc, { activeCommentId = null, authorFilter = 'all', commentAuthors = {}, authorColorMap = null, discussionCommentIds = null } = {}) => {
    if (!doc) return DecorationSet.empty;

    const isDiscussionMode = authorFilter === '__discussions__';
    const hasDiscussion = (id) => discussionCommentIds instanceof Set ? discussionCommentIds.has(id) : false;

    const decos = [];
    doc.descendants((node, pos) => {
        if (!node.isText || !node.marks || node.marks.length === 0) return;
        const commentMarks = node.marks.filter(m => m.type.name === 'comment' && m.attrs?.commentId);
        if (commentMarks.length === 0) return;

        let chosenMark = commentMarks[0];
        if (activeCommentId) {
            const activeMatch = commentMarks.find(m => m.attrs.commentId === activeCommentId);
            if (activeMatch) chosenMark = activeMatch;
        }
        if ((!activeCommentId || chosenMark.attrs.commentId !== activeCommentId) && authorFilter && authorFilter !== 'all') {
            if (isDiscussionMode) {
                const discMatch = commentMarks.find(m => hasDiscussion(m.attrs.commentId));
                if (discMatch) chosenMark = discMatch;
            } else {
                const filterMatch = commentMarks.find(m => (commentAuthors[m.attrs.commentId] || 'Anonymous') === authorFilter);
                if (filterMatch) chosenMark = filterMatch;
            }
        }

        const cId = chosenMark.attrs.commentId;
        const author = commentAuthors[cId] || 'Anonymous';
        const palette = resolveAuthorColor(author, authorColorMap);

        const classes = ['emca-comment-colored'];
        if (activeCommentId && cId === activeCommentId) {
            classes.push('emca-comment-active');
        } else if (isDiscussionMode) {
            if (!hasDiscussion(cId)) {
                classes.push('emca-comment-dimmed');
            }
        } else if (authorFilter && authorFilter !== 'all' && author !== authorFilter) {
            classes.push('emca-comment-dimmed');
        }

        decos.push(
            Decoration.inline(pos, pos + node.nodeSize, {
                class: classes.join(' '),
                style: `--comment-bg: ${palette.bg}; --comment-active-bg: ${palette.activeBg}; --comment-border: ${palette.hex};`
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

            const commentSpan = e.target.closest('[data-comment-id]');
            if (commentSpan && onCommentClick) {
                const cId = commentSpan.getAttribute('data-comment-id');
                if (cId) {
                    onCommentClick(cId, editor);
                }
            }
        });
    }

    return editor;
};
