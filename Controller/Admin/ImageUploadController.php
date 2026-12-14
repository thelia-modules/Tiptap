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

namespace Tiptap\Controller\Admin;

use Psr\Container\ContainerInterface;
use Symfony\Component\DependencyInjection\Attribute\AutowireLocator;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;
use Thelia\Controller\Admin\BaseAdminController;
use Thelia\Core\Security\AccessManager;
use Thelia\Core\Security\Exception\TokenAuthenticationException;
use Thelia\Core\Security\Resource\AdminResources;
use Thelia\Log\Tlog;
use Tiptap\Tiptap;

/**
 * Receives an image picked, pasted or dropped in the editor and stores it in
 * the TheliaLibrary media library, which serves it at a public URL.
 *
 * TheliaLibrary is optional: its service is reached through a locator, so this
 * module installs and runs without it, and the endpoint answers 404 then.
 */
class ImageUploadController extends BaseAdminController
{
    public const ROUTE = 'tiptap.upload_image';

    public const LIBRARY_SERVICE = 'TheliaLibrary\Service\LibraryImageService';

    public const MAX_BYTES = 10 * 1024 * 1024;

    /** Bound on width and height, and on their product: a small file can decode to a huge bitmap. */
    public const MAX_DIMENSION = 10000;

    public const MAX_PIXELS = 40000000;

    /** Raster formats only: no SVG (scripts), no BMP, no video. */
    public const ACCEPTED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

    /** Uploading is allowed to whoever may edit one of the texts the editor is mounted on. */
    public const EDITING_RESOURCES = [
        AdminResources::PRODUCT,
        AdminResources::CONTENT,
        AdminResources::FOLDER,
        AdminResources::BRAND,
        AdminResources::CATEGORY,
    ];

    private const UNSUPPORTED_IMAGE_EXCEPTION = 'TheliaLibrary\Exception\UnsupportedLibraryImageException';

    public function __construct(
        #[AutowireLocator(['library' => '?'.self::LIBRARY_SERVICE])]
        private readonly ContainerInterface $services,
    ) {
    }

    #[Route('/admin/tiptap/upload-image', name: self::ROUTE, methods: ['POST'])]
    public function upload(Request $request): JsonResponse
    {
        if (!$this->canEditText()) {
            return $this->error('You are not allowed to upload images.', 403);
        }

        try {
            $this->getTokenProvider()->checkRequestToken($request);
        } catch (TokenAuthenticationException) {
            return $this->error('Your session has expired. Reload the page and try again.', 403);
        }

        if (!$this->services->has('library')) {
            return $this->error('Image upload needs the TheliaLibrary module.', 404);
        }

        $file = $request->files->get('image');

        if (!$file instanceof UploadedFile) {
            return $this->error('No image was received.', 400);
        }

        if (!$file->isValid()) {
            if (\in_array($file->getError(), [\UPLOAD_ERR_INI_SIZE, \UPLOAD_ERR_FORM_SIZE], true)) {
                return $this->error('The image is too large.', 413);
            }

            return $this->error('The image could not be received.', 400);
        }

        if ($file->getSize() > self::MAX_BYTES) {
            return $this->error('The image is too large.', 413);
        }

        // Read from the content, not from the name or the type the browser announced.
        if (!\in_array($file->getMimeType(), self::ACCEPTED_MIME_TYPES, true)) {
            return $this->error('Only JPEG, PNG, WebP and GIF images are accepted.', 415);
        }

        $dimensions = @getimagesize($file->getPathname());

        if (false === $dimensions || $dimensions[0] < 1 || $dimensions[1] < 1) {
            return $this->error('The file is not a readable image.', 415);
        }

        if ($dimensions[0] > self::MAX_DIMENSION
            || $dimensions[1] > self::MAX_DIMENSION
            || $dimensions[0] * $dimensions[1] > self::MAX_PIXELS) {
            return $this->error('The image is too large.', 413);
        }

        $alt = trim((string) $request->request->get('alt', ''));
        $library = $this->services->get('library');

        try {
            $image = $library->createImage(
                $file,
                '' !== $alt ? $alt : null,
                $this->getCurrentEditionLocale(),
            );
        } catch (\Exception $exception) {
            if (is_a($exception, self::UNSUPPORTED_IMAGE_EXCEPTION)) {
                return $this->error('The file is not a readable image.', 415);
            }

            Tlog::getInstance()->error('Tiptap image upload failed: '.$exception->getMessage());

            return $this->error('The image could not be saved.', 500);
        }

        $this->adminLogAppend(
            AdminResources::MODULE,
            AccessManager::CREATE,
            \sprintf('Image %d uploaded from the editor', $image->getId()),
            (int) $image->getId(),
        );

        return new JsonResponse([
            'id' => (int) $image->getId(),
            'url' => $library->getImagePublicUrl($image),
        ]);
    }

    private function canEditText(): bool
    {
        $security = $this->getSecurityContext();

        // isGranted() requires every resource it is given: ask one at a time.
        foreach (self::EDITING_RESOURCES as $resource) {
            if ($security->isGranted(['ADMIN'], [$resource], [], [AccessManager::UPDATE])) {
                return true;
            }
        }

        return false;
    }

    private function error(string $message, int $status): JsonResponse
    {
        return new JsonResponse(
            ['error' => $this->getTranslator()->trans($message, [], Tiptap::DOMAIN_NAME)],
            $status,
        );
    }
}
