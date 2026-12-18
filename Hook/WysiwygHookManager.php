<?php

/*
 * This file is part of the Tiptap module for Thelia 3.
 *
 * (c) OpenStudio <info@thelia.net>
 *
 * For the full copyright and license information, please view the LICENSE.txt
 * file that was distributed with this source code.
 */

declare(strict_types=1);

namespace Tiptap\Hook;

use Psr\Container\ContainerInterface;
use Symfony\Component\DependencyInjection\Attribute\AutowireLocator;
use Symfony\Component\HttpFoundation\RequestStack;
use Symfony\Component\Routing\Generator\UrlGeneratorInterface;
use Thelia\Core\Event\Hook\HookRenderEvent;
use Thelia\Core\Hook\BaseHook;
use Thelia\Model\ConfigQuery;
use Tiptap\Controller\Admin\ImageUploadController;
use Tiptap\Tiptap;

class WysiwygHookManager extends BaseHook
{
    /**
     * Texts of the editor interface, keyed by their English text in the script.
     */
    public const EDITOR_TEXTS = [
        'Bold (Ctrl+B)',
        'Italic (Ctrl+I)',
        'Underline (Ctrl+U)',
        'Strike',
        'Heading',
        'Paragraph',
        'Heading %level%',
        'Align left',
        'Align center',
        'Align right',
        'Justify',
        'Bullet list',
        'Ordered list',
        'Indent',
        'Outdent',
        'Insert / edit link',
        'Remove link',
        'Insert image',
        'Text color',
        'Background color',
        'Horizontal rule',
        'Blockquote',
        'Table',
        'Inline code',
        'Source HTML',
        'Special character',
        'Fullscreen',
        'Print',
        'Preview',
        'Undo (Ctrl+Z)',
        'Redo (Ctrl+Y)',
        'URL',
        'Image URL',
        'Close',
        'Insert 3×3 table',
        'Add row before',
        'Add row after',
        'Add column before',
        'Add column after',
        'Delete row',
        'Delete column',
        'Toggle header row',
        'Merge cells',
        'Split cell',
        'Delete table',
    ];

    public const IMAGE_UPLOAD_TEXTS = [
        'Insert image',
        'Choose a file',
        'or image URL',
        'Alternative text',
        'Describes the image for people who cannot see it. Leave empty for a decorative image.',
        'Insert',
        'Choose a file or enter an image URL.',
        'Only JPEG, PNG, WebP and GIF images are accepted.',
        'The image is too large.',
        'The image could not be sent. Check the connection and try again.',
        'The image could not be uploaded (HTTP %status%).',
        'Your session has expired. Reload the page and try again.',
    ];

    public function __construct(
        private readonly RequestStack $requestStack,
        private readonly UrlGeneratorInterface $urlGenerator,
        #[AutowireLocator(['library' => '?'.ImageUploadController::LIBRARY_SERVICE])]
        private readonly ContainerInterface $services,
    ) {
        parent::__construct();
    }

    public static function getSubscribedHooks(): array
    {
        return [
            'wysiwyg.js' => [
                [
                    'type' => 'back',
                    'method' => 'onJsWysiwyg',
                ],
            ],
        ];
    }

    public function onJsWysiwyg(HookRenderEvent $event): void
    {
        $event->add($this->renderInit());
    }

    private function renderInit(): string
    {
        $config = [
            'targetSelectors' => Tiptap::buildTargetSelectors(),
            'editorHeight' => (int) ConfigQuery::read('tiptap.editor_height', Tiptap::DEFAULT_EDITOR_HEIGHT),
            'toolbarItems' => (string) ConfigQuery::read('tiptap.toolbar_items', Tiptap::DEFAULT_TOOLBAR),
            'showToolbar' => '1' === (string) ConfigQuery::read('tiptap.show_toolbar', '1'),
            'forcePastingAsText' => '1' === (string) ConfigQuery::read('tiptap.force_pasting_as_text', '0'),
            'locale' => $this->resolveLocale(),
            'assetBaseUrl' => '/tiptap',
            'labels' => $this->editorLabels(),
            'imageUpload' => $this->imageUploadConfig(),
        ];

        $configJson = json_encode($config, \JSON_THROW_ON_ERROR | \JSON_UNESCAPED_SLASHES | \JSON_HEX_TAG);
        $version = $this->assetVersion();

        return <<<HTML
<link rel="stylesheet" href="/tiptap/tiptap-editor.css?v={$version}">
<script id="tiptap-editor-config" type="application/json">{$configJson}</script>
<script src="/tiptap/tiptap-editor.js?v={$version}" defer></script>
HTML;
    }

    /**
     * Where the editor sends an image, or null when TheliaLibrary is not
     * active: the image button then keeps asking for an address only.
     *
     * @return array{url: string, maxBytes: int, accept: list<string>, labels: array<string, string>}|null
     */
    private function imageUploadConfig(): ?array
    {
        if (!$this->services->has('library')) {
            return null;
        }

        return [
            // Generated, not written: the admin path can differ from /admin.
            'url' => $this->urlGenerator->generate(ImageUploadController::ROUTE),
            'maxBytes' => ImageUploadController::MAX_BYTES,
            'accept' => ImageUploadController::ACCEPTED_MIME_TYPES,
            'labels' => $this->imageUploadLabels(),
        ];
    }

    /**
     * The texts of the toolbar, menus and dialogs in the interface language,
     * keyed by their English text.
     *
     * @return array<string, string>
     */
    private function editorLabels(): array
    {
        $labels = [];
        foreach (self::EDITOR_TEXTS as $text) {
            $labels[$text] = $this->trans($text, [], Tiptap::DOMAIN_NAME, $this->resolveLocale());
        }

        return $labels;
    }

    /**
     * The texts of the image dialog and of the checks the browser makes, in the
     * interface language, keyed by their English text.
     *
     * @return array<string, string>
     */
    private function imageUploadLabels(): array
    {
        $labels = [];
        foreach (self::IMAGE_UPLOAD_TEXTS as $text) {
            $labels[$text] = $this->trans($text, [], Tiptap::DOMAIN_NAME, $this->resolveLocale());
        }

        return $labels;
    }

    /**
     * Cache-busting token derived from the built bundle mtime, so a module
     * update is picked up without a manual browser hard-refresh.
     */
    private function assetVersion(): string
    {
        foreach ([
            THELIA_WEB_DIR.'tiptap'.\DIRECTORY_SEPARATOR.'tiptap-editor.js',
            \dirname(__DIR__).\DIRECTORY_SEPARATOR.'Resources'.\DIRECTORY_SEPARATOR.'dist'.\DIRECTORY_SEPARATOR.'tiptap-editor.js',
        ] as $bundle) {
            if (is_file($bundle) && false !== ($mtime = filemtime($bundle))) {
                return (string) $mtime;
            }
        }

        return '1';
    }

    private function resolveLocale(): string
    {
        return $this->requestStack->getCurrentRequest()?->getLocale() ?? 'en_US';
    }
}
