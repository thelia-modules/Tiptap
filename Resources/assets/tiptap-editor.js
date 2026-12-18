/*
 * TipTap WYSIWYG bundle for Thelia 3 back-office Twig.
 *
 * Mirrors the legacy Tinymce feature set: undo/redo, bold/italic/underline/
 * strike, headings, alignment, lists, indent/outdent, link/image, text and
 * background colours, table, horizontal rule, blockquote, inline code,
 * source HTML, charmap, fullscreen, print, preview.
 *
 * The bundle is plain JS (no Stimulus) to avoid clashing with the BO Twig
 * `stimulus-bridge` app. We scan textareas matching the configured CSS
 * selector list and wrap each one with a TipTap editor on the spot. The
 * mount is idempotent: a textarea already carrying `data-tiptap-mounted`
 * is skipped. Bail-out triggers when `window.tinymce` is present so the
 * legacy Tinymce module wins if both modules are active simultaneously.
 */

import { Editor } from '@tiptap/core';
import { StarterKit } from '@tiptap/starter-kit';
import { Underline } from '@tiptap/extension-underline';
import { Link } from '@tiptap/extension-link';
import { Image } from '@tiptap/extension-image';
import { TextAlign } from '@tiptap/extension-text-align';
import { Color } from '@tiptap/extension-color';
import { Highlight } from '@tiptap/extension-highlight';
import { Subscript } from '@tiptap/extension-subscript';
import { Superscript } from '@tiptap/extension-superscript';
import { TableRow } from '@tiptap/extension-table-row';
import { TableHeader } from '@tiptap/extension-table-header';
import { TableCell } from '@tiptap/extension-table-cell';

import { AccessibilityAttributes, TableWithCaption, TextStyleWithAttributes } from './accessibility-attributes';

import './tiptap-editor.scss';

const TIPTAP_MOUNTED_ATTR = 'data-tiptap-mounted';

const SPECIAL_CHARS = [
    '€', '£', '¥', '¢', '©', '®', '™', '°', '±', '×', '÷', '≈', '≠', '≤', '≥',
    'µ', 'π', 'Σ', 'Ω', '√', '∞', 'α', 'β', 'γ', 'δ', 'ε',
    '←', '→', '↑', '↓', '↔', '⇐', '⇒',
    '•', '·', '‒', '–', '—', '«', '»', '‘', '’', '“', '”', '…',
    '✓', '✗', '★', '☆', '♥', '♦', '♣', '♠', '♪', '♫',
];

const ICONS = {
    bold: '<i class="bi bi-type-bold"></i>',
    italic: '<i class="bi bi-type-italic"></i>',
    underline: '<i class="bi bi-type-underline"></i>',
    strike: '<i class="bi bi-type-strikethrough"></i>',
    heading: '<i class="bi bi-type"></i>',
    paragraph: '<i class="bi bi-paragraph"></i>',
    'align-left': '<i class="bi bi-text-left"></i>',
    'align-center': '<i class="bi bi-text-center"></i>',
    'align-right': '<i class="bi bi-text-right"></i>',
    'align-justify': '<i class="bi bi-justify"></i>',
    bulletlist: '<i class="bi bi-list-ul"></i>',
    orderedlist: '<i class="bi bi-list-ol"></i>',
    indent: '<i class="bi bi-text-indent-left"></i>',
    outdent: '<i class="bi bi-text-indent-right"></i>',
    link: '<i class="bi bi-link-45deg"></i>',
    unlink: '<i class="bi bi-x-circle"></i>',
    image: '<i class="bi bi-image"></i>',
    forecolor: '<i class="bi bi-palette"></i>',
    backcolor: '<i class="bi bi-paint-bucket"></i>',
    hr: '<i class="bi bi-hr"></i>',
    blockquote: '<i class="bi bi-quote"></i>',
    table: '<i class="bi bi-table"></i>',
    code: '<i class="bi bi-code"></i>',
    source: '<i class="bi bi-code-slash"></i>',
    charmap: '<i class="bi bi-emoji-smile"></i>',
    fullscreen: '<i class="bi bi-arrows-fullscreen"></i>',
    print: '<i class="bi bi-printer"></i>',
    preview: '<i class="bi bi-eye"></i>',
    undo: '<i class="bi bi-arrow-counterclockwise"></i>',
    redo: '<i class="bi bi-arrow-clockwise"></i>',
};

const HEADING_LABELS = {
    paragraph: 'P',
    h1: 'H1',
    h2: 'H2',
    h3: 'H3',
    h4: 'H4',
    h5: 'H5',
    h6: 'H6',
};

const TITLES = {
    bold: 'Bold (Ctrl+B)',
    italic: 'Italic (Ctrl+I)',
    underline: 'Underline (Ctrl+U)',
    strike: 'Strike',
    heading: 'Heading',
    paragraph: 'Paragraph',
    'align-left': 'Align left',
    'align-center': 'Align center',
    'align-right': 'Align right',
    'align-justify': 'Justify',
    bulletlist: 'Bullet list',
    orderedlist: 'Ordered list',
    indent: 'Indent',
    outdent: 'Outdent',
    link: 'Insert / edit link',
    unlink: 'Remove link',
    image: 'Insert image',
    forecolor: 'Text color',
    backcolor: 'Background color',
    hr: 'Horizontal rule',
    blockquote: 'Blockquote',
    table: 'Table',
    code: 'Inline code',
    source: 'Source HTML',
    charmap: 'Special character',
    fullscreen: 'Fullscreen',
    print: 'Print',
    preview: 'Preview',
    undo: 'Undo (Ctrl+Z)',
    redo: 'Redo (Ctrl+Y)',
};

const EXCLUDE_PARENT_SELECTOR = '.tiptap-wrapper, .theliablocks-editor, .ace_editor, .CodeMirror, .monaco-editor, .mce-tinymce, [data-no-tiptap], #sfwdt-target, .sf-toolbar';

const ALL_HEADING_LEVELS = [1, 2, 3, 4, 5, 6];

// Toolbar entries a field may request: every titled button, the heading
// dropdown and the direct h1..h6 buttons handled by runAction().
const KNOWN_TOOLBAR_ACTIONS = new Set([
    ...Object.keys(TITLES),
    ...ALL_HEADING_LEVELS.map((level) => `h${level}`),
]);

const toList = (raw) => {
    if (Array.isArray(raw)) {
        return raw.map((entry) => String(entry).trim());
    }
    if (typeof raw === 'string') {
        return raw.split(',').map((entry) => entry.trim());
    }
    return [];
};

// Returns a comma-separated toolbar string made of known actions and
// separators only, or null when nothing usable remains (the caller then
// falls back to the global toolbar).
const sanitizeToolbar = (raw) => {
    const items = toList(raw).filter((entry) => entry === '|' || KNOWN_TOOLBAR_ACTIONS.has(entry));
    return items.some((entry) => entry !== '|') ? items.join(',') : null;
};

// Returns a sorted list of unique levels between 1 and 6, or null when
// nothing usable remains (the caller then allows every level).
const sanitizeHeadingLevels = (raw) => {
    const levels = toList(raw)
        .filter((entry) => /^[1-6]$/.test(entry))
        .map(Number);
    return levels.length ? [...new Set(levels)].sort((a, b) => a - b) : null;
};

// Precedence: global config < data-tiptap-* attributes < JS overrides.
// An invalid value is ignored and the previous layer applies.
const resolveFieldOptions = (textarea, baseOptions, overrides) => {
    const options = { ...baseOptions, headingLevels: ALL_HEADING_LEVELS };
    const layers = [
        { toolbar: textarea.getAttribute('data-tiptap-toolbar'), headings: textarea.getAttribute('data-tiptap-headings') },
        overrides && typeof overrides === 'object' ? overrides : {},
    ];
    layers.forEach((layer) => {
        const toolbar = layer.toolbar == null ? null : sanitizeToolbar(layer.toolbar);
        const headingLevels = layer.headings == null ? null : sanitizeHeadingLevels(layer.headings);
        if (toolbar) {
            options.toolbar = toolbar;
        }
        if (headingLevels) {
            options.headingLevels = headingLevels;
        }
    });
    return options;
};

const buildExtensions = (headingLevels = ALL_HEADING_LEVELS) => [
    StarterKit.configure({
        heading: { levels: headingLevels },
        codeBlock: { HTMLAttributes: { class: 'tiptap-code-block' } },
        link: false,
        underline: false,
    }),
    Underline,
    Link.configure({
        openOnClick: false,
        autolink: true,
        // No default target or rel: a link keeps the attributes it was saved with, and none are added to it.
        HTMLAttributes: { target: null, rel: null },
    }),
    Image.configure({ inline: false, allowBase64: true, HTMLAttributes: { class: 'img-fluid' } }),
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    TextStyleWithAttributes,
    Color,
    Highlight.configure({ multicolor: true }),
    Subscript,
    Superscript,
    TableWithCaption.configure({ resizable: true, HTMLAttributes: { class: 'table table-bordered' } }),
    TableRow,
    TableHeader,
    TableCell,
    AccessibilityAttributes,
];

class TiptapMount {
    constructor(textarea, options) {
        this.textarea = textarea;
        this.options = options;
        this.editor = null;
        this.wrapper = null;
        this.toolbarEl = null;
        this.editorEl = null;
        this.headingToggle = null;
        this.headingLabel = null;
        this.headingMenuItems = {};
        this._submitHandler = null;
    }

    mount() {
        try {
            this.textarea.setAttribute(TIPTAP_MOUNTED_ATTR, 'true');

            this.wrapper = document.createElement('div');
            this.wrapper.className = 'tiptap-wrapper';

            this.textarea.classList.add('tiptap-source-textarea');
            this.textarea.style.display = 'none';

            const parent = this.textarea.parentNode;
            parent.insertBefore(this.wrapper, this.textarea);
            this.wrapper.appendChild(this.textarea);

            if (this.options.showToolbar) {
                this.toolbarEl = document.createElement('div');
                this.toolbarEl.className = 'tiptap-toolbar btn-toolbar';
                this.toolbarEl.setAttribute('role', 'toolbar');
                this.wrapper.appendChild(this.toolbarEl);
            }

            this.editorEl = document.createElement('div');
            this.editorEl.className = 'tiptap-content';
            if (this.options.editorHeight > 0) {
                this.editorEl.style.minHeight = `${this.options.editorHeight}px`;
            }
            this.wrapper.appendChild(this.editorEl);

            this.editor = new Editor({
                element: this.editorEl,
                extensions: buildExtensions(this.options.headingLevels),
                content: this.textarea.value || '',
                editorProps: {
                    attributes: { class: 'tiptap-prose' },
                    // A pasted or dropped image file is uploaded instead of being
                    // kept as base64 in the text. Without an upload endpoint the
                    // default behaviour is left as it was.
                    handlePaste: (view, event) => !this.carriesText(event.clipboardData)
                        && this.handleImageTransfer(event.clipboardData, event, null),
                    handleDrop: (view, event) => {
                        const coords = view.posAtCoords({ left: event.clientX, top: event.clientY });
                        return this.handleImageTransfer(event.dataTransfer, event, coords ? coords.pos : null);
                    },
                },
                onUpdate: ({ editor }) => {
                    this.textarea.value = editor.getHTML();
                    this.textarea.dispatchEvent(new Event('input', { bubbles: true }));
                    this.textarea.dispatchEvent(new Event('change', { bubbles: true }));
                    if (this.toolbarEl) {
                        this.refreshToolbar();
                    }
                },
                onSelectionUpdate: () => this.toolbarEl && this.refreshToolbar(),
            });

            if (this.toolbarEl) {
                this.renderToolbar();
                this.refreshToolbar();
            }

            const form = this.textarea.form;
            if (form) {
                this._submitHandler = () => {
                    this.textarea.value = this.editor.getHTML();
                };
                form.addEventListener('submit', this._submitHandler);
            }
        } catch (err) {
            // If the editor fails to mount, restore the textarea so the
            // page stays usable. The error is logged for the developer.
            // eslint-disable-next-line no-console
            console.error('[tiptap] mount failed for textarea', this.textarea, err);
            this.textarea.removeAttribute(TIPTAP_MOUNTED_ATTR);
            this.textarea.classList.remove('tiptap-source-textarea');
            this.textarea.style.display = '';
            if (this.wrapper && this.wrapper.parentNode) {
                this.wrapper.parentNode.insertBefore(this.textarea, this.wrapper);
                this.wrapper.parentNode.removeChild(this.wrapper);
            }
        }
    }

    renderToolbar() {
        const items = (this.options.toolbar || '').split(',').map((s) => s.trim()).filter(Boolean);
        const groups = [];
        let current = [];
        items.forEach((it) => {
            if (it === '|') {
                if (current.length) {
                    groups.push(current);
                }
                current = [];
            } else {
                current.push(it);
            }
        });
        if (current.length) {
            groups.push(current);
        }

        this.toolbarEl.innerHTML = '';
        groups.forEach((group) => {
            const groupEl = document.createElement('div');
            groupEl.className = 'btn-group btn-group-sm me-1 mb-1';
            groupEl.setAttribute('role', 'group');
            group.forEach((item) => {
                const headingButton = /^h([1-6])$/.exec(item);
                if (headingButton && !this.options.headingLevels.includes(Number(headingButton[1]))) {
                    return;
                }
                const btn = this.buildButton(item);
                if (btn) {
                    groupEl.appendChild(btn);
                }
            });
            this.toolbarEl.appendChild(groupEl);
        });
    }

    buildButton(item) {
        if (item === 'heading') {
            return this.buildHeadingDropdown();
        }
        if (item === 'forecolor') {
            return this.buildColorPicker('forecolor');
        }
        if (item === 'backcolor') {
            return this.buildColorPicker('backcolor');
        }
        if (item === 'table') {
            return this.buildTableDropdown();
        }

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-outline-secondary';
        btn.dataset.tiptapAction = item;
        btn.innerHTML = ICONS[item] || `<span>${item}</span>`;
        const title = this.t(TITLES[item] || item);
        btn.setAttribute('title', title);
        btn.setAttribute('aria-label', title);
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            this.runAction(item);
        });
        return btn;
    }

    buildHeadingDropdown() {
        const wrapper = document.createElement('div');
        wrapper.className = 'btn-group btn-group-sm';

        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'btn btn-outline-secondary dropdown-toggle';
        toggle.setAttribute('data-bs-toggle', 'dropdown');
        toggle.setAttribute('aria-expanded', 'false');
        toggle.setAttribute('title', this.t(TITLES.heading));
        toggle.innerHTML = `${ICONS.heading}<span class="tiptap-heading-label">${HEADING_LABELS.paragraph}</span>`;
        wrapper.appendChild(toggle);
        this.headingToggle = toggle;
        this.headingLabel = toggle.querySelector('.tiptap-heading-label');
        this.headingMenuItems = {};

        const menu = document.createElement('ul');
        menu.className = 'dropdown-menu';
        const items = [
            { label: this.t('Paragraph'), action: 'paragraph' },
            ...this.options.headingLevels.map((level) => ({ label: this.t('Heading %level%', { level }), action: `h${level}` })),
        ];
        items.forEach((it) => {
            const li = document.createElement('li');
            const a = document.createElement('a');
            a.className = 'dropdown-item';
            a.href = '#';
            a.textContent = it.label;
            a.addEventListener('click', (e) => {
                e.preventDefault();
                this.runAction(it.action);
            });
            li.appendChild(a);
            menu.appendChild(li);
            this.headingMenuItems[it.action] = a;
        });
        wrapper.appendChild(menu);
        return wrapper;
    }

    refreshHeadingState() {
        if (!this.headingLabel) {
            return;
        }
        let active = 'paragraph';
        for (const level of this.options.headingLevels) {
            if (this.editor.isActive('heading', { level })) {
                active = `h${level}`;
                break;
            }
        }
        this.headingLabel.textContent = HEADING_LABELS[active];
        Object.entries(this.headingMenuItems).forEach(([action, el]) => {
            el.classList.toggle('active', action === active);
        });
    }

    buildColorPicker(kind) {
        const wrapper = document.createElement('div');
        wrapper.className = 'btn-group btn-group-sm position-relative';

        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'btn btn-outline-secondary';
        toggle.innerHTML = ICONS[kind];
        toggle.setAttribute('title', this.t(TITLES[kind]));
        wrapper.appendChild(toggle);

        const input = document.createElement('input');
        input.type = 'color';
        input.className = 'tiptap-color-input';
        input.value = kind === 'forecolor' ? '#000000' : '#ffff00';
        wrapper.appendChild(input);

        toggle.addEventListener('click', (e) => {
            e.preventDefault();
            input.click();
        });

        input.addEventListener('input', () => {
            if (kind === 'forecolor') {
                this.editor.chain().focus().setColor(input.value).run();
            } else {
                this.editor.chain().focus().toggleHighlight({ color: input.value }).run();
            }
        });

        return wrapper;
    }

    buildTableDropdown() {
        const wrapper = document.createElement('div');
        wrapper.className = 'btn-group btn-group-sm';

        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'btn btn-outline-secondary dropdown-toggle';
        toggle.setAttribute('data-bs-toggle', 'dropdown');
        toggle.setAttribute('title', this.t(TITLES.table));
        toggle.innerHTML = ICONS.table;
        wrapper.appendChild(toggle);

        const menu = document.createElement('ul');
        menu.className = 'dropdown-menu';
        const actions = [
            { label: 'Insert 3×3 table', action: () => this.editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
            { label: 'Add row before', action: () => this.editor.chain().focus().addRowBefore().run() },
            { label: 'Add row after', action: () => this.editor.chain().focus().addRowAfter().run() },
            { label: 'Add column before', action: () => this.editor.chain().focus().addColumnBefore().run() },
            { label: 'Add column after', action: () => this.editor.chain().focus().addColumnAfter().run() },
            { label: 'Delete row', action: () => this.editor.chain().focus().deleteRow().run() },
            { label: 'Delete column', action: () => this.editor.chain().focus().deleteColumn().run() },
            { label: 'Toggle header row', action: () => this.editor.chain().focus().toggleHeaderRow().run() },
            { label: 'Merge cells', action: () => this.editor.chain().focus().mergeCells().run() },
            { label: 'Split cell', action: () => this.editor.chain().focus().splitCell().run() },
            { label: 'Delete table', action: () => this.editor.chain().focus().deleteTable().run() },
        ];
        actions.forEach((it) => {
            const li = document.createElement('li');
            const a = document.createElement('a');
            a.className = 'dropdown-item';
            a.href = '#';
            a.textContent = this.t(it.label);
            a.addEventListener('click', (e) => {
                e.preventDefault();
                it.action();
            });
            li.appendChild(a);
            menu.appendChild(li);
        });
        wrapper.appendChild(menu);
        return wrapper;
    }

    runAction(name) {
        if (!this.editor && name !== 'source') {
            return;
        }
        const chain = this.editor ? this.editor.chain().focus() : null;
        switch (name) {
            case 'bold': chain.toggleBold().run(); break;
            case 'italic': chain.toggleItalic().run(); break;
            case 'underline': chain.toggleUnderline().run(); break;
            case 'strike': chain.toggleStrike().run(); break;
            case 'paragraph': chain.setParagraph().run(); break;
            case 'h1': chain.toggleHeading({ level: 1 }).run(); break;
            case 'h2': chain.toggleHeading({ level: 2 }).run(); break;
            case 'h3': chain.toggleHeading({ level: 3 }).run(); break;
            case 'h4': chain.toggleHeading({ level: 4 }).run(); break;
            case 'h5': chain.toggleHeading({ level: 5 }).run(); break;
            case 'h6': chain.toggleHeading({ level: 6 }).run(); break;
            case 'align-left': chain.setTextAlign('left').run(); break;
            case 'align-center': chain.setTextAlign('center').run(); break;
            case 'align-right': chain.setTextAlign('right').run(); break;
            case 'align-justify': chain.setTextAlign('justify').run(); break;
            case 'bulletlist': chain.toggleBulletList().run(); break;
            case 'orderedlist': chain.toggleOrderedList().run(); break;
            case 'indent': chain.sinkListItem('listItem').run(); break;
            case 'outdent': chain.liftListItem('listItem').run(); break;
            case 'link': this.openLinkPrompt(); break;
            case 'unlink': chain.unsetLink().run(); break;
            case 'image': this.openImagePrompt(); break;
            case 'hr': chain.setHorizontalRule().run(); break;
            case 'blockquote': chain.toggleBlockquote().run(); break;
            case 'code': chain.toggleCode().run(); break;
            case 'source': this.toggleSource(); break;
            case 'charmap': this.openCharmap(); break;
            case 'fullscreen': this.toggleFullscreen(); break;
            case 'print': this.printContent(); break;
            case 'preview': this.openPreview(); break;
            case 'undo': chain.undo().run(); break;
            case 'redo': chain.redo().run(); break;
            default: break;
        }
    }

    refreshToolbar() {
        if (!this.toolbarEl || !this.editor) {
            return;
        }
        const ed = this.editor;
        const checks = {
            bold: () => ed.isActive('bold'),
            italic: () => ed.isActive('italic'),
            underline: () => ed.isActive('underline'),
            strike: () => ed.isActive('strike'),
            bulletlist: () => ed.isActive('bulletList'),
            orderedlist: () => ed.isActive('orderedList'),
            blockquote: () => ed.isActive('blockquote'),
            code: () => ed.isActive('code'),
            link: () => ed.isActive('link'),
            'align-left': () => ed.isActive({ textAlign: 'left' }),
            'align-center': () => ed.isActive({ textAlign: 'center' }),
            'align-right': () => ed.isActive({ textAlign: 'right' }),
            'align-justify': () => ed.isActive({ textAlign: 'justify' }),
        };

        this.toolbarEl.querySelectorAll('[data-tiptap-action]').forEach((btn) => {
            const action = btn.dataset.tiptapAction;
            const fn = checks[action];
            if (fn && fn()) {
                btn.classList.add('active');
            } else {
                btn.classList.remove('active');
            }
        });

        this.refreshHeadingState();
    }

    openLinkPrompt() {
        const previous = this.editor.getAttributes('link').href || '';
        // eslint-disable-next-line no-alert
        const url = window.prompt(this.t('URL'), previous);
        if (url === null) {
            return;
        }
        if (url === '') {
            this.editor.chain().focus().extendMarkRange('link').unsetLink().run();
            return;
        }
        this.editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
    }

    openImagePrompt() {
        if (this.options.imageUpload) {
            this.openImageDialog();
            return;
        }
        // eslint-disable-next-line no-alert
        const url = window.prompt(this.t('Image URL'), '');
        if (!url) {
            return;
        }
        this.editor.chain().focus().setImage({ src: url, alt: '' }).run();
    }

    // Text of the interface in the back office language, sent by the server and keyed by its English text; English otherwise.
    t(text, params = {}) {
        const labels = this.options.labels || {};
        const uploadLabels = (this.options.imageUpload && this.options.imageUpload.labels) || {};
        let out = labels[text] || uploadLabels[text] || text;
        Object.keys(params).forEach((key) => {
            out = out.replace(`%${key}%`, params[key]);
        });
        return out;
    }

    // Image dialog: a file to upload, or an address, plus the alternative text.
    openImageDialog() {
        const modal = this.ensureModal('tiptap-image-modal', this.t('Insert image'));
        const body = modal.querySelector('.modal-body');
        const accept = (this.options.imageUpload.accept || []).join(',');
        body.innerHTML = `
            <form class="tiptap-image-form" novalidate>
                <div class="mb-3">
                    <label class="form-label" for="tiptap-image-file">${this.escape(this.t('Choose a file'))}</label>
                    <input class="form-control" type="file" id="tiptap-image-file" accept="${accept}">
                </div>
                <div class="mb-3">
                    <label class="form-label" for="tiptap-image-url">${this.escape(this.t('or image URL'))}</label>
                    <input class="form-control" type="url" id="tiptap-image-url">
                </div>
                <div class="mb-3">
                    <label class="form-label" for="tiptap-image-alt">${this.escape(this.t('Alternative text'))}</label>
                    <input class="form-control" type="text" id="tiptap-image-alt">
                    <div class="form-text">${this.escape(this.t('Describes the image for people who cannot see it. Leave empty for a decorative image.'))}</div>
                </div>
                <div class="alert alert-danger d-none" role="alert"></div>
                <button type="submit" class="btn btn-primary">${this.escape(this.t('Insert'))}</button>
            </form>`;
        const form = body.querySelector('form');
        const fileInput = form.querySelector('#tiptap-image-file');
        const urlInput = form.querySelector('#tiptap-image-url');
        const altInput = form.querySelector('#tiptap-image-alt');
        const errorEl = form.querySelector('.alert');
        const submit = form.querySelector('button[type="submit"]');

        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            errorEl.classList.add('d-none');
            const alt = altInput.value.trim();
            const file = fileInput.files && fileInput.files[0];
            const url = urlInput.value.trim();
            if (!file && !url) {
                errorEl.textContent = this.t('Choose a file or enter an image URL.');
                errorEl.classList.remove('d-none');
                return;
            }
            submit.disabled = true;
            try {
                const src = file ? await this.uploadImage(file, alt) : url;
                this.editor.chain().focus().setImage({ src, alt }).run();
                this.hideModal(modal);
            } catch (err) {
                errorEl.textContent = err.message;
                errorEl.classList.remove('d-none');
            } finally {
                submit.disabled = false;
            }
        });
        this.showModal(modal);
    }

    // Returns true when the transfer held image files and they are being
    // uploaded, so the editor does not also insert them as base64.
    handleImageTransfer(transfer, event, pos) {
        if (!this.options.imageUpload || !transfer || !transfer.files || transfer.files.length === 0) {
            return false;
        }
        const files = Array.from(transfer.files).filter((f) => f.type.startsWith('image/'));
        if (files.length === 0) {
            return false;
        }
        event.preventDefault();
        this.insertUploadedImages(files, pos);
        return true;
    }

    // A paste from a word processor carries the text as HTML plus a picture of
    // it as a file: that is text to paste, not an image to upload.
    carriesText(transfer) {
        const html = transfer ? transfer.getData('text/html') : '';
        if (!html) {
            return false;
        }
        const doc = new DOMParser().parseFromString(html, 'text/html');
        return doc.body.textContent.trim() !== '';
    }

    // Uploads every file first, then inserts the stored ones in one step and in
    // their order: inserting one by one would replace the image just inserted,
    // which stays selected.
    async insertUploadedImages(files, pos) {
        // The text may change while the files upload: the drop point follows those changes,
        // so the images land where they were dropped, or where that place went.
        const follow = ({ transaction }) => {
            if (pos !== null && transaction.docChanged) {
                pos = transaction.mapping.map(pos);
            }
        };
        this.editor.on('transaction', follow);
        const images = [];
        try {
            for (const file of files) {
                try {
                    const src = await this.uploadImage(file, '');
                    images.push({ type: 'image', attrs: { src, alt: '' } });
                } catch (err) {
                    // Nothing is inserted: an image that was not stored is not kept as base64 either.
                    this.showError(`${file.name}: ${err.message}`);
                }
            }
        } finally {
            this.editor.off('transaction', follow);
        }
        if (images.length === 0) {
            return;
        }
        if (pos === null) {
            this.editor.chain().focus().insertContent(images).run();
        } else {
            this.editor.chain().focus().insertContentAt(pos, images).run();
        }
    }

    async uploadImage(file, alt) {
        const { url, maxBytes, accept } = this.options.imageUpload;
        if (accept && accept.length && file.type && !accept.includes(file.type)) {
            throw new Error(this.t('Only JPEG, PNG, WebP and GIF images are accepted.'));
        }
        if (maxBytes && file.size > maxBytes) {
            throw new Error(this.t('The image is too large.'));
        }
        const data = new FormData();
        data.append('image', file);
        data.append('alt', alt);
        data.append('_token', document.querySelector('meta[name="bo-token"]')?.content || '');
        let response;
        try {
            response = await fetch(url, {
                method: 'POST',
                headers: { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' },
                body: data,
                credentials: 'same-origin',
            });
        } catch (e) {
            throw new Error(this.t('The image could not be sent. Check the connection and try again.'));
        }
        let payload = null;
        try {
            payload = await response.json();
        } catch (e) {
            payload = null;
        }
        // Without an administrator session the core answers with an HTML page, not JSON.
        if (!payload && (response.status === 403 || response.redirected)) {
            throw new Error(this.t('Your session has expired. Reload the page and try again.'));
        }
        if (!response.ok || !payload || !payload.url) {
            throw new Error((payload && payload.error) || this.t('The image could not be uploaded (HTTP %status%).', { status: response.status }));
        }
        return payload.url;
    }

    escape(text) {
        const span = document.createElement('span');
        span.textContent = text;
        return span.innerHTML.replace(/"/g, '&quot;');
    }

    showError(message) {
        const alert = document.createElement('div');
        alert.className = 'alert alert-danger alert-dismissible tiptap-alert';
        alert.setAttribute('role', 'alert');
        alert.textContent = message;
        const close = document.createElement('button');
        close.type = 'button';
        close.className = 'btn-close';
        close.setAttribute('aria-label', this.t('Close'));
        close.addEventListener('click', () => alert.remove());
        alert.appendChild(close);
        this.wrapper.insertBefore(alert, this.editorEl);
    }

    openCharmap() {
        const modal = this.ensureModal('tiptap-charmap-modal', this.t('Special character'));
        const body = modal.querySelector('.modal-body');
        body.innerHTML = '<div class="d-flex flex-wrap gap-1"></div>';
        const grid = body.firstElementChild;
        SPECIAL_CHARS.forEach((ch) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'btn btn-outline-secondary tiptap-char-btn';
            btn.textContent = ch;
            btn.addEventListener('click', () => {
                this.editor.chain().focus().insertContent(ch).run();
                this.hideModal(modal);
            });
            grid.appendChild(btn);
        });
        this.showModal(modal);
    }

    openPreview() {
        const modal = this.ensureModal('tiptap-preview-modal', this.t('Preview'), 'modal-lg');
        const body = modal.querySelector('.modal-body');
        body.innerHTML = `<div class="tiptap-preview-content">${this.editor.getHTML()}</div>`;
        this.showModal(modal);
    }

    printContent() {
        const win = window.open('', '_blank', 'width=900,height=700');
        if (!win) {
            return;
        }
        const html = this.editor.getHTML();
        win.document.write(`<!DOCTYPE html><html><head><title>${this.escape(this.t('Print'))}</title><style>body{font:14px/1.5 sans-serif;padding:24px;color:#111}img{max-width:100%}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:4px 8px}</style></head><body>${html}</body></html>`);
        win.document.close();
        win.focus();
        win.print();
    }

    toggleFullscreen() {
        this.wrapper.classList.toggle('is-fullscreen');
        document.body.classList.toggle('tiptap-fullscreen-active', this.wrapper.classList.contains('is-fullscreen'));
    }

    toggleSource() {
        if (this.wrapper.classList.contains('is-source-view')) {
            const html = this.textarea.value;
            this.editor.commands.setContent(html, false);
            this.editorEl.style.display = '';
            this.textarea.style.display = 'none';
            this.wrapper.classList.remove('is-source-view');
            return;
        }
        this.textarea.value = this.editor.getHTML();
        this.editorEl.style.display = 'none';
        this.textarea.style.display = '';
        this.wrapper.classList.add('is-source-view');
    }

    ensureModal(id, title, sizeClass = '') {
        const existing = document.getElementById(id);
        if (existing) {
            existing.querySelector('.modal-title').textContent = title;
            return existing;
        }
        const modal = document.createElement('div');
        modal.id = id;
        modal.className = 'modal fade';
        modal.tabIndex = -1;
        modal.innerHTML = `
            <div class="modal-dialog ${sizeClass}">
                <div class="modal-content">
                    <div class="modal-header">
                        <h5 class="modal-title">${this.escape(title)}</h5>
                        <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="${this.escape(this.t('Close'))}"></button>
                    </div>
                    <div class="modal-body"></div>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
        return modal;
    }

    showModal(modal) {
        if (window.bootstrap && window.bootstrap.Modal) {
            const inst = window.bootstrap.Modal.getOrCreateInstance(modal);
            inst.show();
            return;
        }
        modal.classList.add('show');
        modal.style.display = 'block';
    }

    hideModal(modal) {
        if (window.bootstrap && window.bootstrap.Modal) {
            const inst = window.bootstrap.Modal.getOrCreateInstance(modal);
            inst.hide();
            return;
        }
        modal.classList.remove('show');
        modal.style.display = 'none';
    }
}

function bootstrap() {
    if (window.__tiptapEditorLoaded) {
        return;
    }
    window.__tiptapEditorLoaded = true;

    if (typeof window.tinymce !== 'undefined') {
        return;
    }

    let config = {};
    const configEl = document.getElementById('tiptap-editor-config');
    if (configEl) {
        try {
            config = JSON.parse(configEl.textContent || '{}');
        } catch (e) {
            // eslint-disable-next-line no-console
            console.warn('[tiptap] invalid editor config JSON, falling back to defaults', e);
        }
    }

    const selectors = (config.targetSelectors || 'textarea.wysiwyg').split(',').map((s) => s.trim()).filter(Boolean);
    const options = {
        toolbar: config.toolbarItems || 'undo,redo,|,bold,italic,underline,|,heading,paragraph,|,bulletlist,orderedlist,|,link,unlink,|,source',
        editorHeight: config.editorHeight || 320,
        showToolbar: config.showToolbar !== false,
        forcePastingAsText: !!config.forcePastingAsText,
        labels: config.labels && typeof config.labels === 'object' ? config.labels : {},
        // Present only when the server can store images (TheliaLibrary active).
        imageUpload: config.imageUpload && config.imageUpload.url ? config.imageUpload : null,
    };

    const isEligible = (el) => {
        if (!el || el.tagName !== 'TEXTAREA') return false;
        if (el.getAttribute(TIPTAP_MOUNTED_ATTR) === 'true') return false;
        if (el.closest(EXCLUDE_PARENT_SELECTOR)) return false;
        if (el.hasAttribute('data-no-tiptap')) return false;
        const elName = el.getAttribute('name') || '';
        if (/\bmeta_/i.test(elName) || /seo\[/i.test(elName)) return false;
        return true;
    };

    const matchesSelectors = (el) => {
        for (const sel of selectors) {
            try {
                if (el.matches(sel)) return true;
            } catch (e) {
                // skip invalid selector
            }
        }
        return false;
    };

    // Progressive mount: every matching textarea is wrapped after the
    // page has painted, one per idle frame, so the user sees the
    // editors immediately without freezing the browser even when several
    // rich-text fields share the same page (category/edit, product/edit).
    // A focus listener fast-tracks the textarea the user is about to
    // interact with so the queue can never feel sluggish.
    const mountTarget = (target, overrides) => {
        if (!isEligible(target) || !matchesSelectors(target)) return;
        new TiptapMount(target, resolveFieldOptions(target, options, overrides)).mount();
    };

    const collectTargets = (root) => {
        if (!root || typeof root.querySelectorAll !== 'function') return [];
        const seen = new Set();
        const found = [];
        selectors.forEach((sel) => {
            let nodes;
            try {
                nodes = root.querySelectorAll(sel);
            } catch (e) {
                return;
            }
            nodes.forEach((el) => {
                if (!isEligible(el)) return;
                if (seen.has(el)) return;
                seen.add(el);
                found.push(el);
            });
        });
        return found;
    };

    const mountQueue = [];
    let queueRunning = false;
    // setTimeout(0) is more predictable than requestIdleCallback for
    // queue draining: requestIdleCallback can be deferred indefinitely
    // by headless browsers (Playwright never reports the page as idle)
    // and would leave the editors stuck in the pending state.
    const scheduleIdle = (fn) => setTimeout(fn, 0);

    const drainQueue = () => {
        if (mountQueue.length === 0) {
            queueRunning = false;
            return;
        }
        const target = mountQueue.shift();
        if (target && isEligible(target)) {
            target.classList.remove('tiptap-pending');
            mountTarget(target);
        }
        if (mountQueue.length > 0) {
            scheduleIdle(drainQueue);
        } else {
            queueRunning = false;
        }
    };

    const enqueue = (target) => {
        if (!target || target.getAttribute(TIPTAP_MOUNTED_ATTR) === 'true') return;
        if (mountQueue.includes(target)) return;
        mountQueue.push(target);
        if (!queueRunning) {
            queueRunning = true;
            scheduleIdle(drainQueue);
        }
    };

    const promoteToFront = (target) => {
        const idx = mountQueue.indexOf(target);
        if (idx > 0) {
            mountQueue.splice(idx, 1);
            mountQueue.unshift(target);
        }
    };

    const armProgressiveMount = (root) => {
        const targets = collectTargets(root);
        targets.forEach((el) => {
            el.classList.add('tiptap-pending');
            // Fast-track: if the user reaches this textarea before the
            // idle queue does, bump it to the front and mount on the
            // next animation frame so the focus is not lost.
            const onInteract = () => {
                el.removeEventListener('focus', onInteract);
                el.removeEventListener('mousedown', onInteract);
                el.removeEventListener('touchstart', onInteract);
                if (el.getAttribute(TIPTAP_MOUNTED_ATTR) === 'true') return;
                promoteToFront(el);
                requestAnimationFrame(() => {
                    if (el.getAttribute(TIPTAP_MOUNTED_ATTR) === 'true') return;
                    el.classList.remove('tiptap-pending');
                    mountTarget(el);
                });
            };
            el.addEventListener('focus', onInteract);
            el.addEventListener('mousedown', onInteract);
            el.addEventListener('touchstart', onInteract);
            enqueue(el);
        });
    };

    const arm = () => armProgressiveMount(document);

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', arm, { once: true });
    } else {
        // Defer to the next frame so the browser can paint the rest of
        // the page before we kick off the queue.
        requestAnimationFrame(arm);
    }

    // Expose a manual hook so other scripts (e.g. dynamically inserted
    // modals) can re-arm new textareas without waiting for the next page
    // load.
    window.TiptapEditor = {
        arm: armProgressiveMount,
        mount: mountTarget,
    };
}

bootstrap();
