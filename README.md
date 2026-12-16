# Tiptap — WYSIWYG for Thelia 3

[TipTap 3](https://tiptap.dev/) WYSIWYG editor for the Thelia 3 back-office Twig template. Replaces the legacy [Tinymce](https://github.com/thelia-modules/Tinymce) module — MIT editor core, ~436 KB bundle, no iframe, toolbar matching the legacy feature set.

## Install

```bash
composer require thelia/tiptap-module
php Thelia module:refresh
php Thelia module:activate Tiptap
```

The compiled bundle ships in `Resources/dist/`. `postActivation` mirrors it into `public/tiptap/` (or a symlink, depending on `Document::CONFIG_DELIVERY_MODE`).

If both Tinymce and Tiptap are active, Tiptap detects `window.tinymce` and stays inactive. Deactivate the legacy module first.

## How it works

Listens to the `wysiwyg.js` back-office hook (already emitted by ~18 BO Twig templates: `hook/edit`, `category/edit`, `product/edit`, `folder/edit`, `content/edit`, `brand/edit`, `coupon/edit`, `sale/edit`, `attribute/update`, `feature/update`, `template/update`, `tax-rule/update`, `order-status/update`, …). The hook injects:

```html
<link rel="stylesheet" href="/tiptap/tiptap-editor.css">
<script id="tiptap-editor-config" type="application/json">{ ... }</script>
<script src="/tiptap/tiptap-editor.js" defer></script>
```

The bundle then scans the DOM for matching textareas and upgrades them progressively (one per `setTimeout(0)` slot) so the page stays fluid even with several rich-text fields. Focus / mousedown / touchstart fast-tracks the targeted textarea to the front of the queue.

## Default selectors

```
textarea.wysiwyg
textarea[data-controller~="tiptap-editor"]
textarea[name$="[description]"]
textarea[name$="[chapo]"]
textarea[name$="[postscriptum]"]
textarea[name$="[conclusion]"]
```

Excluded: SEO meta fields (`meta_description`, `meta_keywords`) and textareas inside `.theliablocks-editor`, `.ace_editor`, `.CodeMirror`, `.monaco-editor`, `.mce-tinymce`, `[data-no-tiptap]`, the Symfony web debug toolbar.

To opt **out** a specific textarea, add `data-no-tiptap`. To opt **in** outside the defaults, add `class="wysiwyg"`.

## Toolbar

Undo / Redo · Bold / Italic / Underline / Strike · Heading H1–H6 dropdown · Align (L/C/R/Justify) · Bullet & ordered lists · Indent / Outdent · Link / Unlink / Image · Text color / Highlight · Horizontal rule / Blockquote / Table (3×3 + row/column ops) · Inline code · Source HTML toggle · Special character grid · Fullscreen · Print · Preview.

Bootstrap 5 markup with Bootstrap Icons — same look as the rest of the BO Twig templates.

## Images

When the [TheliaLibrary](https://github.com/thelia-modules/TheliaLibrary) module is active, the image button opens a dialog to upload a file (or enter an image URL) with its alternative text, and an image pasted or dropped into the editor is uploaded too. Uploaded images are stored in the media library and inserted with their library URL (`/image-library/…`), so they can be found, reused and deleted from the library screen.

- Endpoint: `POST /admin/tiptap/upload-image` (route `tiptap.upload_image`), fields `image`, `alt` and `_token`; answers `{"id": …, "url": "…"}` or `{"error": "…"}`.
- Allowed to an administrator who may update at least one of products, contents, folders, brands or categories.
- JPEG, PNG, WebP and GIF only (read from the file content), up to 10 MB and 10,000 px per side (40 megapixels in all). The PHP `upload_max_filesize` and `post_max_size` settings must allow the size you need.
- A failed upload shows an error and inserts nothing.

Without TheliaLibrary, the image button asks for an image URL and pasted images are kept inline, as before. Images already stored inline (base64) in a text are left as they are.

## Configuration

A configuration page is available at **Modules → TipTap → Configure** (`/admin/module/Tiptap`). It exposes a per-field matrix that toggles the editor for the **Summary** (`chapo`) and **Conclusion** (`postscriptum`) fields of each catalogue entity (product, content, folder, brand, category), a free-text list of extra CSS selectors, the editor height, and a live sample editor. The detailed description field is always editable.

Settings live in the `config` table under the `tiptap.` prefix and are seeded on activation:

| Key | Default | Description |
|---|---|---|
| `tiptap.toolbar_items` | full toolbar | Comma-separated buttons. Use `|` to insert a separator. |
| `tiptap.<entity>_summary` / `tiptap.<entity>_conclusion` | `1` | Per-field matrix; one key per entity × field (e.g. `tiptap.product_summary`). |
| `tiptap.extra_selectors` | `.wysiwyg,textarea[data-controller~="tiptap-editor"]` | Additional CSS selectors of textareas to upgrade, on top of the matrix. |
| `tiptap.editor_height` | `320` | Minimum editor height (px). |
| `tiptap.show_toolbar` | `1` | Set to `0` to hide the toolbar. |
| `tiptap.force_pasting_as_text` | `0` | Strip formatting on paste (Phase 2). |

The effective mount selector list is composed at render time by `Tiptap::buildTargetSelectors()` from the matrix plus `extra_selectors`.

## Per-field toolbar and heading levels

Two optional attributes on a `textarea` override the global settings for that field only. Without them nothing changes.

| Attribute | Value | Effect |
|---|---|---|
| `data-tiptap-toolbar` | Comma-separated actions, `\|` for a separator | Replaces the toolbar of the global configuration for this field. Unknown actions are ignored; if no known action remains, the global toolbar is kept. |
| `data-tiptap-headings` | Comma-separated levels between `1` and `6` | Heading levels allowed in this field, in the heading dropdown, in the `h1`..`h6` buttons and in the editor schema. Invalid values are ignored; if none remains, all six levels stay available. |

```html
<textarea class="wysiwyg" name="description"
          data-tiptap-toolbar="undo,redo,|,bold,italic,|,heading,|,bulletlist,orderedlist,|,link,unlink"
          data-tiptap-headings="2,3,4"></textarea>
```

A level that is not allowed is removed from the schema: pasted or loaded `<h1>` markup is not kept as a heading but flattened into a paragraph (its text is preserved).

## Programmatic API

```js
window.TiptapEditor.mount(document.getElementById('my-textarea'));
// Optional second argument: same as the data attributes, and takes precedence over them.
window.TiptapEditor.mount(document.getElementById('my-textarea'), { toolbar: 'bold,italic,|,heading', headings: [2, 3] });
window.TiptapEditor.arm(document.getElementById('my-modal'));
```

## Compatibility

- Thelia ≥ 2.6, PHP 8.2+
- BO Twig (`thelia-templates/default-twig`). The Smarty BO is reachable through the same hook but not smoke-tested in 0.1.0.

## Development

```bash
cd Resources
npm install
npm run build    # production
npm run watch    # dev with sourcemaps
```

`dist/` is committed so that `composer require` ships a ready-to-use bundle. Bump `version` in `package.json` and `Config/module.xml` together.

## License

LGPL-3.0+ — see [LICENSE.txt](LICENSE.txt). TipTap and its extensions are MIT.
