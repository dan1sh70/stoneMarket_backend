const multer = require('multer');
const multerS3 = require('multer-s3');
const path = require('path');
const { getStorageClient, isR2Configured } = require('../services/r2StorageService');

const s3 = getStorageClient();

const upload = multer({
  storage: multerS3({
    s3: s3,
    bucket: isR2Configured() ? process.env.R2_BUCKET_NAME : process.env.AWS_S3_BUCKET || 'mock_bucket',
    metadata: function (req, file, cb) {
      cb(null, { fieldName: file.fieldname });
    },
    key: function (req, file, cb) {
      const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
      const ext = path.extname(file.originalname);
      cb(null, `uploads/${file.fieldname}-${uniqueSuffix}${ext}`);
    }
  }),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/') || file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only images and PDFs are allowed.'), false);
    }
  }
});

module.exports = upload;
