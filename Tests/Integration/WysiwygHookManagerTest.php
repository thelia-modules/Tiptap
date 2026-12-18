<?php

declare(strict_types=1);

/*
 * This file is part of the Tiptap module for Thelia 3.
 *
 * (c) OpenStudio <info@thelia.net>
 *
 * For the full copyright and license information, please view the LICENSE.txt
 * file that was distributed with this source code.
 */

namespace Tiptap\Tests\Integration;

use Symfony\Component\DependencyInjection\ServiceLocator;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\RequestStack;
use Symfony\Component\Routing\Generator\UrlGeneratorInterface;
use Symfony\Contracts\Translation\TranslatorInterface;
use Thelia\Core\Event\Hook\HookRenderEvent;
use Thelia\Test\IntegrationTestCase;
use Tiptap\Hook\WysiwygHookManager;
use Tiptap\Tiptap;

/**
 * The editor script has no text of its own to translate: the hook sends every
 * text of the toolbar, menus and dialogs in the back office language.
 */
final class WysiwygHookManagerTest extends IntegrationTestCase
{
    public function testTheConfigurationCarriesTheTextsInTheLocaleOfTheRequest(): void
    {
        $config = $this->editorConfig('fr_FR');

        self::assertSame('fr_FR', $config['locale']);
        foreach (WysiwygHookManager::EDITOR_TEXTS as $text) {
            self::assertSame('[fr_FR] '.$text, $config['labels'][$text], $text);
        }
        self::assertCount(\count(WysiwygHookManager::EDITOR_TEXTS), $config['labels']);
    }

    public function testEveryTextOfTheEditorHasAFrenchTranslation(): void
    {
        $french = require \dirname(__DIR__, 2).'/I18n/fr_FR.php';

        foreach (WysiwygHookManager::EDITOR_TEXTS as $text) {
            self::assertArrayHasKey($text, $french, $text);
        }
    }

    public function testEveryTextTheScriptTranslatesIsSentByTheHook(): void
    {
        $script = (string) file_get_contents(\dirname(__DIR__, 2).'/Resources/assets/tiptap-editor.js');

        preg_match_all("/this\\.t\\('((?:[^'\\\\]|\\\\.)*)'/", $script, $called);
        preg_match_all("/^    (?:'[a-z-]+'|[a-z]+): '((?:[^'\\\\]|\\\\.)*)',$/m", (string) substr($script, (int) strpos($script, 'const TITLES')), $titles);
        preg_match_all("/label: '((?:[^'\\\\]|\\\\.)*)', action: \\(\\) =>/", $script, $menu);

        $used = array_unique([...$called[1], ...$titles[1], ...$menu[1]]);
        self::assertGreaterThan(40, \count($used));
        foreach ($used as $text) {
            self::assertContains(stripcslashes($text), [...WysiwygHookManager::EDITOR_TEXTS, ...WysiwygHookManager::IMAGE_UPLOAD_TEXTS], $text);
        }
    }

    /**
     * @return array{locale: string, labels: array<string, string>}
     */
    private function editorConfig(string $locale): array
    {
        $request = new Request();
        $request->setLocale($locale);
        $requestStack = new RequestStack();
        $requestStack->push($request);

        $hook = new WysiwygHookManager(
            $requestStack,
            $this->createStub(UrlGeneratorInterface::class),
            new ServiceLocator([]),
        );

        $translator = $this->createStub(TranslatorInterface::class);
        $translator->method('trans')->willReturnCallback(
            static function (string $id, array $parameters = [], ?string $domain = null, ?string $locale = null): string {
                self::assertSame(Tiptap::DOMAIN_NAME, $domain);

                return '['.$locale.'] '.$id;
            }
        );
        $hook->translator = $translator;

        $event = new HookRenderEvent('wysiwyg.js');
        $hook->onJsWysiwyg($event);

        self::assertSame(1, preg_match('#<script id="tiptap-editor-config" type="application/json">(.*?)</script>#s', $event->dump(), $matches));

        return json_decode($matches[1], true, 512, \JSON_THROW_ON_ERROR);
    }
}
