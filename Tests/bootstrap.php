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

// The Thelia bootstrap of the shop the module sits in.
require_once \dirname(__DIR__, 4).'/tests/bootstrap.php';

// The back-office theme requires the published Tiptap, whose copy in vendor/ would be
// autoloaded in place of the one under test: look in this module first.
spl_autoload_register(
    static function (string $class): void {
        if (!str_starts_with($class, 'Tiptap\\')) {
            return;
        }

        $file = \dirname(__DIR__).'/'.str_replace('\\', '/', substr($class, \strlen('Tiptap\\'))).'.php';
        if (is_file($file)) {
            require_once $file;
        }
    },
    true,
    true,
);
