const { S3Client, PutObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');
const path = require('path');

// Determine if Cloudflare R2 is configured
const isR2Configured = () => {
  return !!(
    process.env.R2_ACCOUNT_ID &&
    process.env.R2_ACCESS_KEY_ID &&
    process.env.R2_SECRET_ACCESS_KEY &&
    process.env.R2_BUCKET_NAME
  );
};

// Initialize S3Client configured for Cloudflare R2 (or AWS S3 fallback)
let s3ClientInstance = null;

const getStorageClient = () => {
  if (s3ClientInstance) return s3ClientInstance;

  if (isR2Configured()) {
    s3ClientInstance = new S3Client({
      region: 'auto',
      endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY
      }
    });
  } else {
    // AWS S3 fallback
    s3ClientInstance = new S3Client({
      region: process.env.AWS_REGION || 'ap-south-1',
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID || 'mock_key',
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || 'mock_secret'
      }
    });
  }

  return s3ClientInstance;
};

/**
 * Upload a Buffer or file stream directly to Cloudflare R2 / S3
 * @param {Buffer} fileBuffer
 * @param {string} originalName
 * @param {string} mimeType
 * @param {string} folder
 * @returns {Promise<{ url: string, key: string, bucket: string }>}
 */
const uploadToR2 = async (fileBuffer, originalName, mimeType, folder = 'uploads') => {
  const client = getStorageClient();
  const bucket = isR2Configured() ? process.env.R2_BUCKET_NAME : process.env.AWS_S3_BUCKET || 'stone-market';
  const cleanExt = path.extname(originalName) || '.jpg';
  const uniqueKey = `${folder}/${Date.now()}-${Math.round(Math.random() * 1e9)}${cleanExt}`;

  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: uniqueKey,
    Body: fileBuffer,
    ContentType: mimeType
  });

  await client.send(command);

  let publicUrl = '';
  if (isR2Configured() && process.env.R2_PUBLIC_URL) {
    const base = process.env.R2_PUBLIC_URL.replace(/\/+$/, '');
    publicUrl = `${base}/${uniqueKey}`;
  } else if (isR2Configured()) {
    publicUrl = `https://${bucket}.${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${uniqueKey}`;
  } else {
    publicUrl = `https://${bucket}.s3.${process.env.AWS_REGION || 'ap-south-1'}.amazonaws.com/${uniqueKey}`;
  }

  return {
    url: publicUrl,
    key: uniqueKey,
    bucket
  };
};

/**
 * Delete an object from Cloudflare R2 / S3
 * @param {string} key
 */
const deleteFromR2 = async (key) => {
  const client = getStorageClient();
  const bucket = isR2Configured() ? process.env.R2_BUCKET_NAME : process.env.AWS_S3_BUCKET || 'stone-market';

  const command = new DeleteObjectCommand({
    Bucket: bucket,
    Key: key
  });

  return await client.send(command);
};

module.exports = {
  getStorageClient,
  uploadToR2,
  deleteFromR2,
  isR2Configured
};
