/*
 * Keeps the accessibility attributes a merchant writes in the HTML source.
 *
 * The editor re-serializes a description on every save, and it only writes back the attributes
 * its extensions declare. Without this, a `lang` on a quotation, an `aria-label` on a link, a
 * `scope` on a table header or a `<caption>` disappears the next time the product is saved,
 * even when nobody touched the text.
 */

import { Extension } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import { Table } from '@tiptap/extension-table';
import { TextStyle } from '@tiptap/extension-text-style';

// The same list TheliaCMS keeps when it publishes a page, plus `id` (what `aria-labelledby`,
// `aria-describedby` and `headers` point at) and `title`.
const GLOBAL_ATTRIBUTES = [
    'id',
    'title',
    'lang',
    'dir',
    'role',
    'aria-label',
    'aria-labelledby',
    'aria-describedby',
    'aria-hidden',
    'aria-current',
    'aria-expanded',
    'aria-controls',
    'aria-live',
    'aria-roledescription',
];

const GLOBAL_TYPES = [
    'paragraph',
    'heading',
    'blockquote',
    'bulletList',
    'orderedList',
    'listItem',
    'image',
    'table',
    'tableRow',
    'tableHeader',
    'tableCell',
    'link',
    // The mark behind a bare `<span>`: an `aria-hidden` icon or a `lang` on a few words.
    'textStyle',
];

const keep = (name) => ({
    default: null,
    parseHTML: (element) => element.getAttribute(name),
    renderHTML: (attributes) => (attributes[name] === null ? {} : { [name]: attributes[name] }),
});

const keepAll = (names) => Object.fromEntries(names.map((name) => [name, keep(name)]));

export const AccessibilityAttributes = Extension.create({
    name: 'accessibilityAttributes',

    addGlobalAttributes() {
        return [
            { types: GLOBAL_TYPES, attributes: keepAll(GLOBAL_ATTRIBUTES) },
            // What ties a data cell to its header when `scope` cannot say it.
            { types: ['tableHeader', 'tableCell'], attributes: keepAll(['scope', 'headers']) },
        ];
    },

    // Enter in the middle of a block copies all its attributes to the second half, and a paste can
    // bring a block twice: an `id` met a second time would point `aria-labelledby` and `headers` at
    // two elements. The first block keeps it, the later ones lose it.
    addProseMirrorPlugins() {
        return [
            new Plugin({
                appendTransaction: (transactions, oldState, newState) => {
                    if (!transactions.some((transaction) => transaction.docChanged)) {
                        return null;
                    }
                    const seen = new Set();
                    let transaction = null;
                    newState.doc.descendants((node, position) => {
                        const id = node.attrs.id;
                        if (!id) {
                            return;
                        }
                        if (seen.has(id)) {
                            transaction = (transaction ?? newState.tr).setNodeAttribute(position, 'id', null);
                        } else {
                            seen.add(id);
                        }
                    });

                    return transaction;
                },
            }),
        ];
    },
});

/*
 * The table node only holds rows, so a `<caption>` cannot be one of its children: the editor
 * would otherwise turn it into a first row. It is kept as an attribute of the table and written
 * back as its first child. It is not editable in the visual mode; the HTML source shows it.
 */
export const TableWithCaption = Table.extend({
    addAttributes() {
        return {
            ...this.parent?.(),
            caption: {
                default: null,
                parseHTML: (element) => element.querySelector(':scope > caption')?.textContent.trim() || null,
                renderHTML: () => ({}),
            },
        };
    },

    parseHTML() {
        return [...(this.parent?.() ?? []), { tag: 'caption', ignore: true }];
    },

    renderHTML(props) {
        const spec = this.parent?.(props);
        const caption = props.node.attrs.caption;

        if (!caption) {
            return spec;
        }

        // ['table', attributes, colgroup, ['tbody', 0]], wrapped in a div when renderWrapper is on.
        const table = spec[0] === 'table' ? spec : spec[2];
        table.splice(2, 0, ['caption', caption]);

        return spec;
    },
});

/*
 * The text style mark only reads a `<span>` that carries a `style`, so a bare
 * `<span aria-hidden="true">` or `<span lang="de">` would lose its tag and its attributes.
 */
export const TextStyleWithAttributes = TextStyle.extend({
    parseHTML() {
        return [
            ...(this.parent?.() ?? []),
            {
                tag: 'span',
                consuming: false,
                getAttrs: (element) =>
                    !element.hasAttribute('style') && GLOBAL_ATTRIBUTES.some((name) => element.hasAttribute(name))
                        ? {}
                        : false,
            },
        ];
    },
});
