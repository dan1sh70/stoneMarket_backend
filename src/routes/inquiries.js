const express = require('express');
const router = express.Router();
const {
  submitInquiry,
  submitGalleryDirectInquiry,
  getSentInquiries,
  getReceivedInquiries,
  getInquiryById,
  updateInquiryStatus,
  respondToInquiry,
  getAllInquiriesAdmin
} = require('../controllers/inquiryController');
const { protect, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { inquirySchema } = require('../validations/inquiry.validation');

// Note: Order matters to avoid /:id matching /sent, /received, etc.

router.post('/', protect, validate(inquirySchema), submitInquiry);
router.post('/gallery-direct', protect, submitGalleryDirectInquiry);
router.get('/sent', protect, getSentInquiries);
router.get('/received', protect, authorize('manufacturer', 'mining', 'showroom', 'trader'), getReceivedInquiries);

// Admin
router.get('/admin/all', protect, authorize('admin'), getAllInquiriesAdmin);

// ID-based routes
router.get('/:id', protect, getInquiryById);
router.put('/:id/status', protect, authorize('manufacturer', 'mining', 'showroom', 'trader'), updateInquiryStatus);
router.post('/:id/respond', protect, authorize('manufacturer', 'mining', 'showroom', 'trader'), respondToInquiry);

module.exports = router;
