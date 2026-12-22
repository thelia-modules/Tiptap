# Changelog

All notable changes to the Tiptap WYSIWYG module are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.2.2] — 2026-12-22

### Security
- Tiptap updated to 3.35 and build dependencies updated for security advisories; `dist/` rebuilt. Tables now carry the `table table-bordered` class set by the editor configuration, and cells no longer get `colspan="1" rowspan="1"`.

## [1.2.1] — 2026-12-18

### Fixed
- The editor interface follows the language of the back office: toolbar tooltips, heading and table menus, the special character and preview dialogs, and the link and image address prompts are no longer always in English. The texts are sent by the hook in the language of the back office (translation domain `tiptap`, `I18n/<locale>.php`) and a language without translation keeps the English text. French is translated.

## [1.2.0] — 2026-12-13

### Added
- Image upload, when the TheliaLibrary module is active: the image button opens a dialog to upload a file or enter an image URL, with its alternative text, and an image pasted or dropped into the editor is uploaded instead of being kept as base64 in the text. Images are stored in the media library and inserted with their library URL. Endpoint `POST /admin/tiptap/upload-image`, announced in 0.1.0.
- The endpoint accepts an administrator who may update products, contents, folders, brands or categories, checks the session token, and takes JPEG, PNG, WebP and GIF images up to 10 MB, 10,000 px per side and 40 megapixels. A failed upload shows an error and inserts nothing. A paste that carries text (from a word processor) is pasted as text, not uploaded as its preview image.
- `thelia/thelia-library-module` is suggested in `composer.json`. Without it, nothing changes: the image button asks for an URL and pasted images stay inline.

## [1.1.2] — 2026-12-11

### Fixed
- Links no longer receive `target="_blank"` and `rel="noopener noreferrer nofollow"` when the editor syncs or saves a text: a link keeps the `target` and `rel` it was saved with, and a link without them stays without them. Before, every link of a text was rewritten as soon as the text was edited, internal links included, which turned them into `nofollow` links.
- The link button no longer adds `target="_blank"` to a new link.

## [1.1.1] — 2026-12-11

### Fixed
- Saving a description no longer strips the accessibility attributes written in its HTML source. The editor keeps `id`, `title`, `lang`, `dir`, `role` and the `aria-*` attributes TheliaCMS also keeps (`aria-label`, `aria-labelledby`, `aria-describedby`, `aria-hidden`, `aria-current`, `aria-expanded`, `aria-controls`, `aria-live`, `aria-roledescription`) on paragraphs, headings, quotes, lists, images, tables, links and spans; `scope` and `headers` on table cells; and the `<caption>` of a table, which used to become its first row. The text of the caption is kept, without the markup inside it, and is edited in the HTML source.
- A `<span>` without a `style` but with one of these attributes (an icon hidden from screen readers, a few words in another language) keeps its tag.
- An `id` stays on one block: pressing Enter in a block, or pasting a block twice, no longer gives the same `id` to two blocks.

## [1.1.0] — 2026-11-04

### Added
- `data-tiptap-toolbar` attribute on a textarea: replaces the global toolbar for that field only (known actions only, invalid entries ignored).
- `data-tiptap-headings` attribute on a textarea: restricts the heading levels (1 to 6) of that field, in the heading dropdown, the `h1`..`h6` buttons and the editor schema.
- Optional second argument `window.TiptapEditor.mount(target, { toolbar, headings })`, applied over the data attributes.

## [0.2.1] — 2026-06-22

### Changed
- The single `tiptap.target_selectors` config key from 0.1.0 is replaced by the per-field matrix (`tiptap.<entity>_summary` / `tiptap.<entity>_conclusion`) plus `tiptap.extra_selectors`. The dead key is dropped on activation; an install that had customised `target_selectors` must re-enter its selectors through the configuration page.

### Security
- Harden the inline editor config block against HTML injection via the extra-selectors field (`JSON_HEX_TAG`).

### Fixed
- Clamp a negative editor height to zero on save.

[0.2.1]: https://github.com/thelia-modules/Tiptap/releases/tag/0.2.1

## [0.2.0] — 2026-06-22

### Added
- Admin configuration page at `/admin/module/Tiptap` (rendered through the `module.configuration` hook): a per-field matrix that toggles the editor for the Summary and Conclusion fields across Product, Content, Folder, Brand and Category, plus a free-text list of extra CSS selectors, the editor height, and a live sample editor.
- `Tiptap::buildTargetSelectors()` builds the mount selector list from the matrix; the detailed description field stays editable on every entity.
- Cache-busting version on the bundle URLs, so a module update is applied without a browser hard-refresh.

### Fixed
- The heading dropdown now reflects the block under the caret (paragraph or H1–H6) and marks the active menu entry, matching the status indicator of the legacy Tinymce editor.

[0.2.0]: https://github.com/thelia-modules/Tiptap/releases/tag/0.2.0

## [0.1.0] — 2026-05-26

Initial release.

### Added
- BaseHook listener `Tiptap\Hook\WysiwygHookManager` on the `wysiwyg.js` back-office hook (auto-discovered via `getSubscribedHooks()`).
- Webpack bundle `Resources/dist/tiptap-editor.js` (~436 KB minified) shipping TipTap 3 with StarterKit, Underline, Link, Image, TextAlign, TextStyle, Color, Highlight, Subscript, Superscript, Table (+ Row / Header / Cell).
- Bootstrap 5 styled toolbar mirroring the legacy Tinymce feature set: undo/redo, bold/italic/underline/strike, heading dropdown H1–H6, alignment, bullet/ordered lists, indent/outdent, link/image, text color, highlight, horizontal rule, blockquote, table operations, inline code, source HTML toggle, special characters grid, fullscreen, print, preview.
- Lazy mount on first user interaction (focus / mousedown / touchstart) — page render stays fast even on screens with several rich-text fields.
- Auto-detection of canonical Thelia rich-text fields: `[description]`, `[chapo]`, `[postscriptum]`, `[conclusion]`, plus the legacy `.wysiwyg` class.
- Exclusion of SEO meta fields and other editors (TheliaBlocks, Ace, CodeMirror, Monaco, Tinymce legacy) via `EXCLUDE_PARENT_SELECTOR`.
- Bail-out when `window.tinymce` is present so the legacy module wins side-by-side.
- Global JS API `window.TiptapEditor.mount(el)` / `window.TiptapEditor.arm(root)` to mount dynamically inserted textareas.
- `postActivation` mirrors the compiled bundle into `THELIA_WEB_DIR/tiptap/` (symlink or copy, depending on `Document::CONFIG_DELIVERY_MODE`).
- Seed of five configurable defaults under the `tiptap.` config prefix.
- I18n strings (`fr_FR`, `en_US`) for the future admin configuration page.

### Known limitations (deferred to 0.2.0)
- Image upload endpoint (`/admin/tiptap/upload-image`) — Phase 1 uses prompt-for-URL only.
- Admin configuration page at `/admin/module/Tiptap` (toolbar editor, height slider, paste-as-text toggle).
- Smarty fallback template (`backOffice/default/wysiwyg_init.tpl`).
- `force_pasting_as_text` config flag is stored but not yet honoured by the bundle.

[0.1.0]: https://github.com/thelia-modules/Tiptap/releases/tag/0.1.0
