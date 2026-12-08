const express = require('express');
const router = express.Router();
const {
  getMiningCategories,
  getMiningStates,
  searchMiningLocations,
  getMiningBusinesses,
  getMiningColours,
  getMiningGallery
} = require('../controllers/miningController');

router.get('/categories', getMiningCategories);
router.get('/colours', getMiningColours);
router.get('/gallery', getMiningGallery);
router.get('/businesses', getMiningBusinesses);
router.get('/:category/states', getMiningStates);
router.get('/:category/locations/search', searchMiningLocations);

module.exports = router;
