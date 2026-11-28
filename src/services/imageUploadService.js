const { uploadToR2, isR2Configured } = require('./r2StorageService');
const path = require('path');

/**
 * Normalizes and uploads any image input (Buffer from multer, base64 data URL, or existing URL)
 * directly to Cloudflare R2 / S3, returning a clean, permanent public URL.
 *
 * @param {Object|string} fileOrString - Can be:
 *   - multer file object (has .buffer or .location or .path)
 *   - base64 data URI ("data:image/png;base64,...")
 *   - existing http/https URL string
 * @param {string} folder - subfolder in bucket, defaults to 'products'
 * @returns {Promise<string>} public CDN URL
 */
const resolveProductImage = async (fileOrString, folder = 'products') => {
  if (!fileOrString) return '';

  // 1. If it's a Multer file object
  if (typeof fileOrString === 'object') {
    // If multer-s3 already uploaded it
    if (fileOrString.location) {
      return fileOrString.location;
    }
    // If memoryStorage provided a Buffer
    if (fileOrString.buffer) {
      const originalName = fileOrString.originalname || `upload-${Date.now()}.jpg`;
      const mimeType = fileOrString.mimetype || 'image/jpeg';
      const result = await uploadToR2(fileOrString.buffer, originalName, mimeType, folder);
      return result.url;
    }
    // If diskStorage provided a path
    if (fileOrString.path) {
      return fileOrString.path;
    }
  }

  // 2. If it's a string
  if (typeof fileOrString === 'string') {
    const trimmed = fileOrString.trim();
    // Check if it's base64
    const matches = trimmed.match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
    if (matches) {
      const ext = matches[1] === 'jpeg' ? 'jpg' : matches[1];
      const mimeType = `image/${ext}`;
      const buffer = Buffer.from(matches[2], 'base64');
      const filename = `product-${Date.now()}-${Math.random().toString(36).substring(2, 8)}.${ext}`;
      const result = await uploadToR2(buffer, filename, mimeType, folder);
      return result.url;
    }
    // If it's already an HTTP / S3 / R2 URL
    return trimmed;
  }

  return '';
};

/**
 * Resolves a list of images (from req.files, req.body.images, req.body.image)
 * and returns an array of permanent CDN image URLs.
 *
 * @param {Array|Object} files - req.files or req.file
 * @param {Array|string} bodyImages - req.body.images or req.body.image
 * @param {string} folder - target storage folder
 * @returns {Promise<string[]>} array of public image URLs
 */
const resolveProductImages = async (files, bodyImages, folder = 'products') => {
  const candidates = [];

  // Add files from multipart upload
  if (Array.isArray(files) && files.length > 0) {
    candidates.push(...files);
  } else if (files && typeof files === 'object' && !Array.isArray(files)) {
    candidates.push(files);
  }

  // Add images from body (e.g. JSON array of base64 or URLs)
  if (Array.isArray(bodyImages)) {
    candidates.push(...bodyImages);
  } else if (typeof bodyImages === 'string' && bodyImages.trim()) {
    candidates.push(bodyImages.trim());
  }

  const resolvedUrls = [];
  for (const item of candidates) {
    if (!item) continue;
    try {
      const url = await resolveProductImage(item, folder);
      if (url && !resolvedUrls.includes(url)) {
        resolvedUrls.push(url);
      }
    } catch (err) {
      console.error('[resolveProductImages] Error uploading product image item:', err.message);
      // Fallback: if it was already a URL string, keep it
      if (typeof item === 'string' && item.startsWith('http')) {
        resolvedUrls.push(item);
      }
    }
  }

  return resolvedUrls;
};

module.exports = {
  resolveProductImage,
  resolveProductImages
};
