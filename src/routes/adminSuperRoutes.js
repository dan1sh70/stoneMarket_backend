const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');
const User = require('../models/User');
const BusinessProfile = require('../models/BusinessProfile');
const Vendor = require('../models/Vendor');
const Product = require('../models/Product');
const Inquiry = require('../models/Inquiry');
const Lead = require('../models/Lead');
const SupportTicket = require('../models/SupportTicket');
const AppConfig = require('../models/AppConfig');
const News = require('../models/News');
const AdminLog = require('../models/AdminLog');
const Advertisement = require('../models/Advertisement');
const Activity = require('../models/Activity');
const GraniteColor = require('../models/GraniteColor');
const HomeBanner = require('../models/HomeBanner');
const InquiryRoutingRule = require('../models/InquiryRoutingRule');
const { successResponse, errorResponse } = require('../utils/apiResponse');
const { uploadToR2, isR2Configured } = require('../services/r2StorageService');

/**
 * Helper to upload a base64 data URL to Cloudflare R2
 * If value is a base64 string, converts & uploads to R2, returning the CDN URL.
 * Otherwise returns the existing URL/string.
 */
const processBase64Image = async (dataString, prefix = 'img', folder = 'gallery') => {
  if (!dataString || typeof dataString !== 'string') return dataString;
  const matches = dataString.match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
  if (!matches) {
    return dataString;
  }
  const ext = matches[1] === 'jpeg' ? 'jpg' : matches[1];
  const mimeType = `image/${ext}`;
  const buffer = Buffer.from(matches[2], 'base64');
  const filename = `${prefix}-${Date.now()}-${Math.random().toString(36).substring(2, 8)}.${ext}`;
  const uploadResult = await uploadToR2(buffer, filename, mimeType, folder);
  return uploadResult.url;
};

// All routes require Super Admin authentication
router.use(protect);
router.use(authorize('admin'));

/**
 * 1. REAL-TIME PLATFORM KPI ANALYTICS
 * GET /api/admin/super/dashboard-stats
 */
router.get('/dashboard-stats', async (req, res) => {
  try {
    const [
      totalUsers,
      totalBusinesses,
      verifiedBusinesses,
      pendingBusinesses,
      activeListings,
      pendingListings,
      rejectedListings,
      totalInquiries,
      totalLeads,
      activeAds,
      totalTickets,
      newUsers30d
    ] = await Promise.all([
      User.countDocuments(),
      BusinessProfile.countDocuments(),
      BusinessProfile.countDocuments({ is_verified: true }),
      BusinessProfile.countDocuments({ is_verified: false }),
      Product.countDocuments({ status: 'active' }),
      Product.countDocuments({ status: { $in: ['draft', 'pending'] } }),
      Product.countDocuments({ status: 'rejected' }),
      Inquiry.countDocuments(),
      Lead.countDocuments(),
      Advertisement.countDocuments({ status: 'active' }),
      SupportTicket.countDocuments({ status: { $ne: 'closed' } }),
      User.countDocuments({
        createdAt: { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) }
      })
    ]);

    // Aggregate Business Type breakdown
    const typeDistribution = await BusinessProfile.aggregate([
      { $group: { _id: '$business_type', count: { $sum: 1 } } },
      { $sort: { count: -1 } }
    ]);

    // Aggregate State-wise breakdown
    const stateDistribution = await BusinessProfile.aggregate([
      { $group: { _id: '$address.state', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 8 }
    ]);

    // Recent 5 Registrations
    const recentRegistrations = await BusinessProfile.find()
      .populate('userId', 'name mobile email')
      .sort({ createdAt: -1 })
      .limit(5);

    // Real Monthly Registrations from DB
    const allUsers = await User.find({}, 'createdAt').sort({ createdAt: 1 });
    const monthMap = {};
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    allUsers.forEach((u) => {
      if (u.createdAt) {
        const d = new Date(u.createdAt);
        const label = `${monthNames[d.getMonth()]} ${d.getFullYear()}`;
        monthMap[label] = (monthMap[label] || 0) + 1;
      }
    });

    const realMonthlyTrend = Object.keys(monthMap).map((k) => ({
      month: k,
      count: monthMap[k]
    }));

    // Real Notification Feed for header bell
    const notifications = [
      { id: '1', title: 'Pending Enterprise Verification', desc: `${pendingBusinesses} businesses awaiting verification approval`, time: 'Live', type: 'verification' },
      { id: '2', title: 'Open Dispute Tickets', desc: `${totalTickets} unresolved customer support issues`, time: 'Live', type: 'report' },
      { id: '3', title: 'New Customer Signups', desc: `${newUsers30d} users registered in last 30 days`, time: '30 Days', type: 'user' },
      { id: '4', title: 'Active Lead Demands', desc: `${totalLeads} stone requirements awaiting seller quotation`, time: 'Live', type: 'lead' }
    ];

    return successResponse(res, 'Super Admin live stats fetched', {
      kpi: {
        totalUsers,
        totalBusinesses,
        verifiedBusinesses,
        pendingVerifications: pendingBusinesses,
        activeListings,
        pendingListings,
        rejectedListings,
        totalInquiries,
        totalLeads,
        activeAds,
        pendingSupport: totalTickets,
        newUsers30d
      },
      typeDistribution,
      stateDistribution,
      recentRegistrations,
      realMonthlyTrend,
      notifications
    });
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * 2. LEADS DIRECTORY & OVERSIGHT
 * GET /api/admin/super/leads
 */
router.get('/leads', async (req, res) => {
  try {
    const { status, priority, search, page = 1, limit = 50 } = req.query;
    const query = {};
    if (status) query.lead_status = status;
    if (priority) query.priority = priority;

    const leads = await Lead.find(query)
      .populate('buyer_id', 'name mobile email')
      .populate('manufacturer_id', 'company_name phone email address')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(Number(limit));

    const total = await Lead.countDocuments(query);

    return successResponse(res, 'Platform leads fetched', {
      leads,
      total,
      page: Number(page),
      limit: Number(limit)
    });
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * PATCH /api/admin/super/leads/:id/status
 */
router.patch('/leads/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    const lead = await Lead.findByIdAndUpdate(
      req.params.id,
      { lead_status: status },
      { new: true }
    );
    if (!lead) return errorResponse(res, 'Lead not found', null, 404);
    return successResponse(res, 'Lead status updated', lead);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * 3. REPORTS & COMPLAINTS / TICKETS
 * GET /api/admin/super/reports
 */
router.get('/reports', async (req, res) => {
  try {
    const { status, category } = req.query;
    const query = {};
    if (status) query.status = status;
    if (category) query.category = category;

    const tickets = await SupportTicket.find(query)
      .populate('userId', 'name mobile email role')
      .sort({ createdAt: -1 });

    return successResponse(res, 'Platform support reports and disputes fetched', tickets);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * PATCH /api/admin/super/reports/:id/status
 */
router.patch('/reports/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    const ticket = await SupportTicket.findByIdAndUpdate(
      req.params.id,
      { status },
      { new: true }
    );
    if (!ticket) return errorResponse(res, 'Ticket not found', null, 404);
    return successResponse(res, 'Report ticket status updated', ticket);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * 4. NOTIFICATIONS & BROADCAST ANNOUNCEMENTS
 * GET /api/admin/super/announcements
 */
router.get('/announcements', async (req, res) => {
  try {
    const list = await News.find().sort({ createdAt: -1 });
    return successResponse(res, 'Announcements fetched', list);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * POST /api/admin/super/announcements
 */
router.post('/announcements', async (req, res) => {
  try {
    const { title, content, type = 'industry_news', targetAudience = 'all', isBreakingNews = false } = req.body;
    const news = await News.create({
      title,
      content,
      type,
      targetAudience,
      isBreakingNews,
      createdBy: req.user._id,
      publishedAt: new Date()
    });
    return successResponse(res, 'Broadcast announcement published', news, 201);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * DELETE /api/admin/super/announcements/:id
 */
router.delete('/announcements/:id', async (req, res) => {
  try {
    await News.findByIdAndDelete(req.params.id);
    return successResponse(res, 'Announcement deleted');
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * 5. ADMIN & STAFF RBAC MANAGEMENT
 * GET /api/admin/super/staff
 */
router.get('/staff', async (req, res) => {
  try {
    const staff = await User.find({ role: 'admin' }).select('-password').sort({ createdAt: -1 });
    return successResponse(res, 'Admin staff accounts fetched', staff);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * POST /api/admin/super/staff
 */
router.post('/staff', async (req, res) => {
  try {
    const { name, mobile, email, password } = req.body;
    const bcrypt = require('bcrypt');
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password || 'StaffPass@2026', salt);

    const newStaff = await User.create({
      name,
      mobile,
      email,
      password: hashedPassword,
      role: 'admin',
      status: 'active'
    });

    return successResponse(res, 'Admin staff created successfully', {
      _id: newStaff._id,
      name: newStaff.name,
      email: newStaff.email,
      mobile: newStaff.mobile,
      role: newStaff.role
    }, 201);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * 6. PLATFORM SETTINGS MANAGEMENT
 * GET /api/admin/super/settings
 */
router.get('/settings', async (req, res) => {
  try {
    let config = await AppConfig.findOne({ key: 'global_config' });
    if (!config) {
      config = await AppConfig.create({ key: 'global_config' });
    }
    return successResponse(res, 'Platform global settings fetched', config);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * PUT /api/admin/super/settings
 */
router.put('/settings', async (req, res) => {
  try {
    const config = await AppConfig.findOneAndUpdate(
      { key: 'global_config' },
      { $set: req.body },
      { new: true, upsert: true }
    );
    return successResponse(res, 'Platform settings saved successfully', config);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * GET /api/admin/super/settings/keys
 * Full API keys details for Super Admin
 */
router.get('/settings/keys', async (req, res) => {
  try {
    let config = await AppConfig.findOne({ key: 'global_config' });
    if (!config) {
      config = await AppConfig.create({ key: 'global_config' });
    }
    const keys = config.api_keys || {};
    return successResponse(res, 'Super admin API keys retrieved', {
      gemini_api_key: keys.gemini_api_key || process.env.GEMINI_API_KEY || '',
      google_vision_api_key: keys.google_vision_api_key || process.env.GOOGLE_VISION_API_KEY || '',
      google_maps_api_key: keys.google_maps_api_key || process.env.GOOGLE_MAPS_API_KEY || '',
      aws_access_key: keys.aws_access_key || process.env.AWS_ACCESS_KEY_ID || '',
      aws_secret_key: keys.aws_secret_key || process.env.AWS_SECRET_ACCESS_KEY || '',
      aws_s3_bucket: keys.aws_s3_bucket || process.env.AWS_S3_BUCKET || '',
      aws_region: keys.aws_region || process.env.AWS_REGION || 'ap-south-1',
      twilio_account_sid: keys.twilio_account_sid || process.env.TWILIO_ACCOUNT_SID || '',
      twilio_auth_token: keys.twilio_auth_token || process.env.TWILIO_AUTH_TOKEN || '',
      twilio_phone_number: keys.twilio_phone_number || process.env.TWILIO_PHONE_NUMBER || ''
    });
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * PUT /api/admin/super/settings/keys
 * Update API keys in database
 */
router.put('/settings/keys', async (req, res) => {
  try {
    const newKeys = req.body || {};
    let config = await AppConfig.findOne({ key: 'global_config' });
    if (!config) {
      config = new AppConfig({ key: 'global_config' });
    }
    config.api_keys = {
      ...(config.api_keys || {}),
      ...newKeys
    };
    await config.save();
    return successResponse(res, 'API keys updated successfully', config.api_keys);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * 7. CATEGORIES CRUD MANAGEMENT
 * GET /api/admin/super/categories
 * Optional query: ?type=mining|manufacturer|showroom|trader|service|main
 */
const getCategoryModelByType = (type = 'service') => {
  switch (type.toLowerCase()) {
    case 'mining':
      return require('../models/MiningCategory');
    case 'manufacturer':
      return require('../models/ManufacturerCategory');
    case 'showroom':
      return require('../models/ShowroomProductType');
    case 'trader':
      return require('../models/TraderCategory');
    case 'main':
      return require('../models/MainCategory');
    case 'service':
    default:
      return require('../models/ServiceCategory');
  }
};

router.get('/categories', async (req, res) => {
  try {
    const ServiceCategory = require('../models/ServiceCategory');
    const MainCategory = require('../models/MainCategory');
    const MiningCategory = require('../models/MiningCategory');
    const ManufacturerCategory = require('../models/ManufacturerCategory');
    const ShowroomProductType = require('../models/ShowroomProductType');
    const TraderCategory = require('../models/TraderCategory');

    const { type } = req.query;

    if (type) {
      const Model = getCategoryModelByType(type);
      const items = await Model.find().sort({ sort_order: 1, createdAt: -1 });
      return successResponse(res, `${type} categories fetched`, {
        type,
        items
      });
    }

    const [serviceCats, mainCats, miningCats, mfgCats, showroomCats, traderCats] = await Promise.all([
      ServiceCategory.find().sort({ sort_order: 1, createdAt: -1 }),
      MainCategory.find().sort({ sort_order: 1, createdAt: -1 }),
      MiningCategory.find().sort({ sort_order: 1, createdAt: -1 }),
      ManufacturerCategory.find().sort({ sort_order: 1, createdAt: -1 }),
      ShowroomProductType.find().sort({ sort_order: 1, createdAt: -1 }),
      TraderCategory.find().sort({ sort_order: 1, createdAt: -1 })
    ]);

    return successResponse(res, 'Platform categories fetched', {
      serviceCategories: serviceCats,
      mainCategories: mainCats,
      miningCategories: miningCats,
      manufacturerCategories: mfgCats,
      showroomCategories: showroomCats,
      traderCategories: traderCats
    });
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * GET /api/admin/super/categories/:id
 */
router.get('/categories/:id', async (req, res) => {
  try {
    const { type = 'service' } = req.query;
    const Model = getCategoryModelByType(type);
    const cat = await Model.findById(req.params.id);
    if (!cat) return errorResponse(res, 'Category not found', null, 404);
    return successResponse(res, 'Category fetched successfully', cat);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * POST /api/admin/super/categories
 */
router.post('/categories', async (req, res) => {
  try {
    const { name, slug, description, type = 'service', image, sort_order = 0, status = 'active' } = req.body;
    if (!name) return errorResponse(res, 'Category name is required', null, 400);

    const generatedSlug = slug || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    let uploadedImage = image || '';
    if (image && image.startsWith('data:image')) {
      uploadedImage = await processBase64Image(image, `categories/${Date.now()}`);
    }

    const Model = getCategoryModelByType(type);
    const cat = await Model.create({
      name: name.trim(),
      slug: generatedSlug,
      description: description || '',
      image: uploadedImage,
      sort_order: Number(sort_order) || 0,
      status: status || 'active'
    });

    return successResponse(res, `${type} category created successfully`, cat, 201);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * PUT /api/admin/super/categories/:id
 */
router.put('/categories/:id', async (req, res) => {
  try {
    const { type = 'service', image, name, slug, description, sort_order, status } = req.body;
    const Model = getCategoryModelByType(type);

    const updateData = {};
    if (name !== undefined) updateData.name = name.trim();
    if (slug !== undefined) updateData.slug = slug.trim();
    if (description !== undefined) updateData.description = description;
    if (sort_order !== undefined) updateData.sort_order = Number(sort_order);
    if (status !== undefined) updateData.status = status;

    if (image !== undefined) {
      if (image && image.startsWith('data:image')) {
        updateData.image = await processBase64Image(image, `categories/${Date.now()}`);
      } else {
        updateData.image = image;
      }
    }

    const cat = await Model.findByIdAndUpdate(req.params.id, updateData, { new: true });
    if (!cat) return errorResponse(res, 'Category not found', null, 404);
    return successResponse(res, `${type} category updated successfully`, cat);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * DELETE /api/admin/super/categories/:id
 */
router.delete('/categories/:id', async (req, res) => {
  try {
    const { type = 'service' } = req.query;
    const Model = getCategoryModelByType(type);
    const cat = await Model.findByIdAndDelete(req.params.id);
    if (!cat) return errorResponse(res, 'Category not found', null, 404);
    return successResponse(res, `${type} category deleted successfully`);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * 8. LOCATIONS CRUD MANAGEMENT
 * GET /api/admin/super/locations
 */
router.get('/locations', async (req, res) => {
  try {
    const Location = require('../models/Location');
    let locations = await Location.find().sort({ name: 1 });

    // Seed if empty
    if (locations.length === 0) {
      const defaultLocations = [
        {
          name: 'Rajasthan',
          districts: [
            { name: 'Kishangarh', areas: [{ name: 'Madanganj', pincode: '305801' }, { name: 'Marble Mandi', pincode: '305801' }, { name: 'Silora Industrial Area', pincode: '305802' }] },
            { name: 'Jalore', areas: [{ name: 'Phase 1 Industrial Area', pincode: '343001' }, { name: 'Bagra Quarry Hub', pincode: '343025' }] },
            { name: 'Rajsamand', areas: [{ name: 'Nathdwara', pincode: '313301' }, { name: 'Kelwa Mining Belt', pincode: '313334' }] },
            { name: 'Udaipur', areas: [{ name: 'Sukher', pincode: '313001' }, { name: 'Amberi', pincode: '313002' }, { name: 'Bhuwana', pincode: '313004' }] },
            { name: 'Jaipur', areas: [{ name: 'Mansarovar Industrial Area', pincode: '302020' }, { name: 'Sitapura', pincode: '302022' }] },
            { name: 'Makrana', areas: [{ name: 'Gunawati Range', pincode: '341505' }, { name: 'Borawar', pincode: '341502' }] }
          ]
        },
        {
          name: 'Gujarat',
          districts: [
            { name: 'Morbi', areas: [{ name: 'Ceramic City', pincode: '363641' }] },
            { name: 'Ahmedabad', areas: [{ name: 'Odhav GIDC', pincode: '382415' }, { name: 'Changodar', pincode: '382213' }] },
            { name: 'Surat', areas: [{ name: 'Sachin GIDC', pincode: '394230' }] }
          ]
        },
        {
          name: 'Karnataka',
          districts: [
            { name: 'Bengaluru', areas: [{ name: 'Jigani Industrial Area', pincode: '560105' }] },
            { name: 'Ilkal', areas: [{ name: 'Ilkal Granite Market', pincode: '587125' }] }
          ]
        },
        {
          name: 'Andhra Pradesh',
          districts: [
            { name: 'Ongole', areas: [{ name: 'Chimakurthy Galaxy Belt', pincode: '523226' }] },
            { name: 'Chittoor', areas: [{ name: 'Kuppam Granite Cluster', pincode: '517425' }] }
          ]
        },
        {
          name: 'Telangana',
          districts: [
            { name: 'Karimnagar', areas: [{ name: 'Tan Brown Mining Zone', pincode: '505001' }] },
            { name: 'Hyderabad', areas: [{ name: 'Kukatpally', pincode: '500072' }] }
          ]
        }
      ];
      locations = await Location.insertMany(defaultLocations);
    }

    return successResponse(res, 'Locations loaded from DB', locations);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * POST /api/admin/super/locations (Add State)
 */
router.post('/locations', async (req, res) => {
  try {
    const Location = require('../models/Location');
    const { name, districts, image } = req.body;
    if (!name) return errorResponse(res, 'State name is required', null, 400);

    let uploadedImage = image || '';
    if (image && image.startsWith('data:image')) {
      uploadedImage = await processBase64Image(image, `locations/states/${Date.now()}`);
    }

    const location = await Location.create({
      name: name.trim(),
      image: uploadedImage,
      districts: districts || []
    });
    return successResponse(res, 'State created successfully', location, 201);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * PUT /api/admin/super/locations/:stateId (Update State)
 */
router.put('/locations/:stateId', async (req, res) => {
  try {
    const Location = require('../models/Location');
    const { name, image } = req.body;
    const update = {};
    if (name) update.name = name.trim();
    if (image !== undefined) {
      if (image && image.startsWith('data:image')) {
        update.image = await processBase64Image(image, `locations/states/${Date.now()}`);
      } else {
        update.image = image;
      }
    }

    const loc = await Location.findByIdAndUpdate(req.params.stateId, { $set: update }, { new: true });
    if (!loc) return errorResponse(res, 'State not found', null, 404);
    return successResponse(res, 'State updated successfully', loc);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * POST /api/admin/super/locations/:stateId/districts (Add District)
 */
router.post('/locations/:stateId/districts', async (req, res) => {
  try {
    const Location = require('../models/Location');
    const { districtName, areaName, pincode, image } = req.body;
    if (!districtName) return errorResponse(res, 'District name is required', null, 400);

    const loc = await Location.findById(req.params.stateId);
    if (!loc) return errorResponse(res, 'State not found', null, 404);

    let uploadedImage = image || '';
    if (image && image.startsWith('data:image')) {
      uploadedImage = await processBase64Image(image, `locations/districts/${Date.now()}`);
    }

    loc.districts.push({
      name: districtName.trim(),
      image: uploadedImage,
      areas: areaName ? [{ name: areaName.trim(), pincode: pincode || '' }] : []
    });
    await loc.save();

    return successResponse(res, 'District added successfully', loc);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * PUT /api/admin/super/locations/:stateId/districts/:districtId (Update District)
 */
router.put('/locations/:stateId/districts/:districtId', async (req, res) => {
  try {
    const Location = require('../models/Location');
    const { districtName, image } = req.body;
    const loc = await Location.findById(req.params.stateId);
    if (!loc) return errorResponse(res, 'State not found', null, 404);

    const dist = loc.districts.id(req.params.districtId);
    if (!dist) return errorResponse(res, 'District not found', null, 404);

    if (districtName) dist.name = districtName.trim();
    if (image !== undefined) {
      if (image && image.startsWith('data:image')) {
        dist.image = await processBase64Image(image, `locations/districts/${Date.now()}`);
      } else {
        dist.image = image;
      }
    }

    await loc.save();
    return successResponse(res, 'District updated successfully', loc);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * DELETE /api/admin/super/locations/:stateId/districts/:districtId (Delete District)
 */
router.delete('/locations/:stateId/districts/:districtId', async (req, res) => {
  try {
    const Location = require('../models/Location');
    const loc = await Location.findById(req.params.stateId);
    if (!loc) return errorResponse(res, 'State not found', null, 404);

    loc.districts.pull({ _id: req.params.districtId });
    await loc.save();
    return successResponse(res, 'District deleted successfully', loc);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * DELETE /api/admin/super/locations/:stateId
 */
router.delete('/locations/:stateId', async (req, res) => {
  try {
    const Location = require('../models/Location');
    await Location.findByIdAndDelete(req.params.stateId);
    return successResponse(res, 'State location deleted');
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * GET /api/admin/super/businesses
 * Direct MongoDB business directory for Super Admin
 */
router.get('/businesses', async (req, res) => {
  try {
    const { status, is_verified, business_type, search, page, limit } = req.query;
    const filter = {};
    if (status) filter.status = status;
    if (is_verified !== undefined && is_verified !== '') filter.is_verified = is_verified === 'true';
    if (business_type) filter.business_type = business_type;
    if (search) {
      filter.$or = [
        { company_name: { $regex: search, $options: 'i' } },
        { gst_number: { $regex: search, $options: 'i' } },
        { phone: { $regex: search, $options: 'i' } }
      ];
    }

    const baseQuery = BusinessProfile.find(filter)
      .select('company_name business_type status is_verified verification_status gst_number phone email address logo owners verification_steps documents createdAt userId')
      .populate('userId', 'name mobile email')
      .sort({ is_verified: 1, createdAt: -1 })
      .lean();

    if (page || limit) {
      const pageNum = Math.max(1, parseInt(page) || 1);
      const limitNum = Math.min(100, Math.max(1, parseInt(limit) || 12));
      const skip = (pageNum - 1) * limitNum;

      const [items, total] = await Promise.all([
        baseQuery.skip(skip).limit(limitNum),
        BusinessProfile.countDocuments(filter)
      ]);

      return successResponse(res, 'Paginated platform businesses retrieved', {
        items,
        total,
        page: pageNum,
        limit: limitNum,
        pages: Math.ceil(total / limitNum)
      });
    }

    const businesses = await baseQuery;
    return successResponse(res, 'All platform businesses retrieved', businesses);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * PUT /api/admin/super/businesses/:id/verify
 * Update business verification status directly
 */
router.put('/businesses/:id/verify', async (req, res) => {
  try {
    const { is_verified, verification_status } = req.body;
    const update = {};
    if (is_verified !== undefined) update.is_verified = Boolean(is_verified);
    if (verification_status) update.verification_status = verification_status;
    else if (is_verified === true) update.verification_status = 'approved';
    else if (is_verified === false) update.verification_status = 'rejected';

    if (update.is_verified === true || update.verification_status === 'approved') {
      update.verified_at = new Date();
      update.status = 'active';
    }

    const updated = await BusinessProfile.findByIdAndUpdate(
      req.params.id,
      { $set: update },
      { new: true }
    );

    if (updated && updated.userId) {
      await Vendor.findOneAndUpdate(
        { userId: updated.userId },
        { $set: { status: updated.status === 'active' ? 'active' : 'pending' } }
      ).catch(() => {});
    }

    return successResponse(res, 'Business verification updated successfully', updated);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * GET /api/admin/super/businesses/:id
 * Full business details + catalog products (supports BusinessProfile._id or User._id)
 */
router.get('/businesses/:id', async (req, res) => {
  try {
    let profile = await BusinessProfile.findById(req.params.id)
      .populate('userId', 'name email mobile role status')
      .populate('granite_colors', 'name image')
      .populate('service_categories', 'name slug')
      .lean();

    if (!profile) {
      profile = await BusinessProfile.findOne({ userId: req.params.id })
        .populate('userId', 'name email mobile role status')
        .populate('granite_colors', 'name image')
        .populate('service_categories', 'name slug')
        .lean();
    }

    if (!profile) {
      return errorResponse(res, 'Business profile not found', null, 404);
    }

    const vendor = await Vendor.findOne({ userId: profile.userId?._id || profile.userId }).lean();
    const productOr = [{ businessProfileId: profile._id }];
    if (vendor) productOr.push({ vendorId: vendor._id });

    const products = await Product.find({ $or: productOr }).sort({ createdAt: -1 }).lean();

    let serviceItems = [];
    try {
      const BrazingService = require('../models/BrazingService');
      serviceItems = await BrazingService.find({
        $or: [{ providerId: profile._id }, { userId: profile.userId?._id || profile.userId }]
      }).sort({ createdAt: -1 }).lean();
    } catch (e) {
      serviceItems = [];
    }

    return successResponse(res, 'Business full details retrieved', {
      business: profile,
      products,
      services: serviceItems
    });
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * PUT /api/admin/super/businesses/:id
 * Update full business information from Superadmin
 */
router.put('/businesses/:id', async (req, res) => {
  try {
    const allowed = [
      'company_name', 'business_type', 'status', 'is_verified', 'verification_status',
      'gst_number', 'iec_number', 'ec_number', 'phone', 'email', 'website',
      'company_details', 'about_business', 'established_year', 'monthly_capacity', 'capacity_unit',
      'working_times', 'factory_timings', 'machines', 'granite_colors', 'service_categories',
      'premises_status', 'is_export_unit', 'logo', 'cover_image', 'gallery_photos', 'gallery_videos',
      'address', 'owners'
    ];
    const update = {};
    allowed.forEach((key) => {
      if (req.body[key] !== undefined) update[key] = req.body[key];
    });
    if (update.is_verified === true || update.verification_status === 'approved') {
      update.verified_at = new Date();
    }

    // Upload base64 media to R2 if provided
    if (typeof update.logo === 'string' && update.logo.startsWith('data:image/')) {
      update.logo = await processBase64Image(update.logo, `businesses/${req.params.id}/logo`);
    }
    if (typeof update.cover_image === 'string' && update.cover_image.startsWith('data:image/')) {
      update.cover_image = await processBase64Image(update.cover_image, `businesses/${req.params.id}/cover`);
    }
    if (update.cover_image !== undefined) {
      update.cover_images = update.cover_image ? [update.cover_image] : [];
    }
    if (Array.isArray(update.gallery_photos)) {
      update.gallery_photos = await Promise.all(
        update.gallery_photos.map(async (item) => {
          const url = typeof item === 'string' ? item : item?.url;
          const uploadedUrl = typeof url === 'string' && url.startsWith('data:image/')
            ? await processBase64Image(url, `businesses/${req.params.id}/gallery`)
            : url;
          return typeof item === 'string' ? { url: uploadedUrl } : { ...item, url: uploadedUrl };
        })
      );
    }

    const updated = await BusinessProfile.findByIdAndUpdate(
      req.params.id,
      { $set: update },
      { new: true }
    )
      .populate('userId', 'name email mobile role status')
      .populate('granite_colors', 'name image')
      .populate('service_categories', 'name slug');

    if (!updated) {
      return errorResponse(res, 'Business profile not found', null, 404);
    }

    await Vendor.findOneAndUpdate(
      { userId: updated.userId?._id || updated.userId },
      {
        $set: {
          businessName: updated.company_name,
          logo: updated.logo || updated.owners?.[0]?.photo || null,
          coverImage: updated.cover_image || null,
          status: updated.status === 'active' ? 'active' : 'pending'
        }
      }
    ).catch(() => {});

    return successResponse(res, 'Business profile updated successfully', updated);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * DELETE /api/admin/super/businesses/:id
 * Delete business profile and its linked vendor & products
 */
router.delete('/businesses/:id', async (req, res) => {
  try {
    const profile = await BusinessProfile.findByIdAndDelete(req.params.id);
    if (!profile) {
      return errorResponse(res, 'Business profile not found', null, 404);
    }

    const vendor = await Vendor.findOneAndDelete({ userId: profile.userId });
    const productOr = [{ businessProfileId: profile._id }];
    if (vendor) productOr.push({ vendorId: vendor._id });
    await Product.deleteMany({ $or: productOr });

    return successResponse(res, 'Business and associated catalog deleted successfully', { id: req.params.id });
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * PUT /api/admin/super/products/:id
 * Update product details and images (supports base64 upload to R2 + deleting existing URLs)
 */
router.put('/products/:id', async (req, res) => {
  try {
    const {
      name, category, description, price, selling_price, pricing_unit,
      status, availability_status, finish, quality, material, images
    } = req.body;

    const update = {};
    if (name !== undefined) update.name = name;
    if (category !== undefined) update.category = category;
    if (description !== undefined) update.description = description;
    if (price !== undefined) update.price = Number(price);
    if (selling_price !== undefined) update.selling_price = Number(selling_price);
    if (pricing_unit !== undefined) update.pricing_unit = pricing_unit;
    if (status !== undefined) update.status = status;
    if (availability_status !== undefined) update.availability_status = availability_status;
    if (finish !== undefined) update.finish = finish;
    if (quality !== undefined) update.quality = quality;
    if (material !== undefined) update.material = material;

    if (Array.isArray(images)) {
      const processedImages = await Promise.all(
        images.map((img) =>
          typeof img === 'string' && img.startsWith('data:image/')
            ? processBase64Image(img, `products/${req.params.id}`)
            : img
        )
      );
      update.images = processedImages.filter(Boolean);
      update.cover_image = update.images[0] || '';
    }

    const updated = await Product.findByIdAndUpdate(
      req.params.id,
      { $set: update },
      { new: true }
    );

    if (!updated) {
      return errorResponse(res, 'Product not found', null, 404);
    }

    return successResponse(res, 'Product updated successfully', updated);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * ----------------------------------------------------
 * CUSTOM PAGES (CMS / POLICY / STATIC PAGES)
 * ----------------------------------------------------
 */
const CustomPage = require('../models/CustomPage');

// Helper to seed initial default policy pages if database is empty
async function seedDefaultCustomPages(adminUserId) {
  const count = await CustomPage.countDocuments();
  if (count === 0) {
    const defaults = [
      {
        title: 'Privacy Policy',
        slug: 'privacy-policy',
        category: 'policy',
        summary: 'How Stone Market India collects, handles, and protects user information and business trade data.',
        content: `<h2>1. Information We Collect</h2><p>Stone Market India collects registration details, business documents (GST certificates, trade licenses), catalogue specifications, communication records, and geolocation coordinates to facilitate industrial stone trade networking.</p><h2>2. Use of Business Data</h2><p>Verified business information and catalogue details are published on our digital marketplace to connect verified stone suppliers, mining operators, fabricators, and buyers.</p><h2>3. Data Protection & Security</h2><p>We deploy enterprise-grade encryption, secure credential hashing, and restricted API access to safeguard transaction ledgers and confidential quotation agreements.</p><h2>4. Contact Grievance Officer</h2><p>For privacy queries, contact privacy@stonemarketindia.com.</p>`,
        status: 'published',
        meta_title: 'Privacy Policy | Stone Market India',
        meta_description: 'Official Privacy Policy of Stone Market India - B2B Digital Stone & Mineral Marketplace.',
        is_system: true,
        created_by: adminUserId,
      },
      {
        title: 'Terms & Conditions',
        slug: 'terms-and-conditions',
        category: 'legal',
        summary: 'Platform usage agreement, trade obligations, verification policies, and seller guidelines.',
        content: `<h2>1. Platform Eligibility</h2><p>By registering on Stone Market India, you certify that you represent an authentic business, proprietorship, or enterprise engaged in natural stone, machinery, minerals, or logistics services.</p><h2>2. Product Listings & Authenticity</h2><p>Suppliers must submit accurate stone specifications, dimensional measurements, pricing units, and authentic quarry or manufacturing imagery.</p><h2>3. Inquiry & Direct Quotation</h2><p>Discussions, pricing negotiations, and quotations sent through the platform constitute direct trade negotiations between buyers and sellers.</p><h2>4. Termination & De-listing</h2><p>Stone Market India reserves the right to suspend accounts displaying fraudulent credentials or non-compliant trade practices.</p>`,
        status: 'published',
        meta_title: 'Terms and Conditions | Stone Market India',
        meta_description: 'Terms and conditions governing the use of Stone Market India digital marketplace.',
        is_system: true,
        created_by: adminUserId,
      },
      {
        title: 'Refund & Cancellation Policy',
        slug: 'refund-policy',
        category: 'policy',
        summary: 'Terms governing subscription plans, verified enterprise badges, and advertising promotion packages.',
        content: `<h2>1. Subscription & Promotion Packages</h2><p>Payments made for featured marketplace listings, targeted billboard advertisements, or verified enterprise onboarding packages are non-refundable once activated.</p><h2>2. Technical Service Disruptions</h2><p>In the event of verified platform downtime impacting scheduled promotional banners, proportional ad runtime credits will be provided.</p><h2>3. Billing Assistance</h2><p>For payment disputes or tax invoice corrections, reach out to billing@stonemarketindia.com within 7 business days.</p>`,
        status: 'published',
        meta_title: 'Refund & Cancellation Policy | Stone Market India',
        meta_description: 'Refund terms for marketplace promotions and vendor verification services on Stone Market India.',
        is_system: true,
        created_by: adminUserId,
      },
      {
        title: 'About Stone Market India',
        slug: 'about-us',
        category: 'company',
        summary: 'Overview of India’s premier digital stone, mineral, machinery, and logistics trade platform.',
        content: `<h2>Empowering India's Natural Stone Industry</h2><p>Stone Market India is a high-performance industrial networking ecosystem uniting quarry owners, granite & marble manufacturers, processing machinery fabricators, mineral powder micronizers, and heavy freight logistics providers.</p><h3>Pan-India Industrial Coverage</h3><p>Connecting regional stone hubs across Kishangarh, Makrana, Rajsamand, Jalore, Morbi, Ilkal, Ongole, and Karimnagar to nationwide buyers and architecture firms.</p>`,
        status: 'published',
        meta_title: 'About Us | Stone Market India',
        meta_description: 'Discover the mission, scale, and vision of Stone Market India.',
        is_system: true,
        created_by: adminUserId,
      }
    ];
    await CustomPage.insertMany(defaults);
  }

  // Added after the pages above, so databases that are already seeded need it too
  await CustomPage.updateOne(
    { slug: 'help-support' },
    {
      $setOnInsert: {
        title: 'Help & Support',
        category: 'support',
        summary: 'Contact details and frequently asked questions.',
        content: `<h2>Contact Us</h2><p><b>Phone:</b> <a href="tel:+9118001234567">+91 1800 123 4567</a><br><b>Email:</b> <a href="mailto:support@stonemarketindia.com">support@stonemarketindia.com</a><br><b>Hours:</b> Mon – Sat, 9:00 AM – 7:00 PM IST</p><h2>Frequently Asked Questions</h2><h3>How do I submit quotations to incoming buyer leads?</h3><p>Navigate to Received Inquiries, open any lead card, click "Send Quote", adjust your unit price, taxes and delivery timeline, and submit.</p><h3>Can I request quotations from multiple suppliers simultaneously?</h3><p>Yes! When submitting a quotation request, select multi-supplier dispatch to receive competitive quotes from eligible verified suppliers.</p><h3>What happens during Quiet Hours?</h3><p>Non-critical push notifications are paused during your quiet hours schedule, while your inquiries and transactions are safely stored.</p>`,
        status: 'published',
        meta_title: 'Help & Support | Stone Market India',
        meta_description: 'Contact Stone Market India support and read frequently asked questions.',
        is_system: true,
        created_by: adminUserId,
      }
    },
    { upsert: true }
  );
}

/**
 * GET /api/admin/super/pages
 * List all custom pages with optional search, category, and status filtering
 */
router.get('/pages', async (req, res) => {
  try {
    await seedDefaultCustomPages(req.user?._id);

    const { search, category, status } = req.query;
    const filter = {};

    if (status && status !== 'all') {
      filter.status = status;
    }
    if (category && category !== 'all') {
      filter.category = category;
    }
    if (search && search.trim()) {
      filter.$or = [
        { title: { $regex: search.trim(), $options: 'i' } },
        { slug: { $regex: search.trim(), $options: 'i' } },
        { summary: { $regex: search.trim(), $options: 'i' } },
      ];
    }

    const pages = await CustomPage.find(filter)
      .populate('updated_by', 'name email')
      .sort({ updatedAt: -1 });

    return successResponse(res, 'Custom pages retrieved successfully', pages);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * GET /api/admin/super/pages/:idOrSlug
 * Retrieve single page by ID or Slug
 */
router.get('/pages/:idOrSlug', async (req, res) => {
  try {
    const { idOrSlug } = req.params;
    const isObjectId = idOrSlug.match(/^[0-9a-fA-F]{24}$/);
    const query = isObjectId ? { _id: idOrSlug } : { slug: idOrSlug.toLowerCase() };

    const page = await CustomPage.findOne(query).populate('updated_by', 'name email');
    if (!page) {
      return errorResponse(res, 'Custom page not found', null, 404);
    }

    return successResponse(res, 'Custom page details retrieved', page);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * POST /api/admin/super/pages
 * Create a new custom page
 */
router.post('/pages', async (req, res) => {
  try {
    const {
      title,
      slug,
      category,
      content,
      summary,
      status,
      meta_title,
      meta_description
    } = req.body;

    if (!title || !content) {
      return errorResponse(res, 'Title and content are required', null, 400);
    }

    // Auto-generate or sanitize slug
    let finalSlug = slug ? slug.trim().toLowerCase() : title.trim().toLowerCase();
    finalSlug = finalSlug.replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');

    // Check duplicate slug
    const existing = await CustomPage.findOne({ slug: finalSlug });
    if (existing) {
      return errorResponse(res, `Page with slug '${finalSlug}' already exists. Please choose a different slug.`, null, 409);
    }

    const newPage = await CustomPage.create({
      title: title.trim(),
      slug: finalSlug,
      category: category || 'policy',
      content,
      summary: summary || '',
      status: status || 'published',
      meta_title: meta_title || title.trim(),
      meta_description: meta_description || summary || '',
      created_by: req.user?._id,
      updated_by: req.user?._id,
      published_at: status === 'published' ? new Date() : undefined,
    });

    return successResponse(res, 'Custom page created successfully', newPage, 201);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * PUT /api/admin/super/pages/:id
 * Update an existing custom page
 */
router.put('/pages/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const page = await CustomPage.findById(id);
    if (!page) {
      return errorResponse(res, 'Custom page not found', null, 404);
    }

    const {
      title,
      slug,
      category,
      content,
      summary,
      status,
      meta_title,
      meta_description
    } = req.body;

    if (title) page.title = title.trim();
    if (category) page.category = category;
    if (content !== undefined) page.content = content;
    if (summary !== undefined) page.summary = summary;
    if (status) {
      if (status === 'published' && page.status !== 'published') {
        page.published_at = new Date();
      }
      page.status = status;
    }
    if (meta_title !== undefined) page.meta_title = meta_title;
    if (meta_description !== undefined) page.meta_description = meta_description;

    if (slug && slug.trim().toLowerCase() !== page.slug) {
      let finalSlug = slug.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');
      const existing = await CustomPage.findOne({ slug: finalSlug, _id: { $ne: page._id } });
      if (existing) {
        return errorResponse(res, `Page with slug '${finalSlug}' already exists.`, null, 409);
      }
      page.slug = finalSlug;
    }

    page.updated_by = req.user?._id;
    await page.save();

    return successResponse(res, 'Custom page updated successfully', page);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * PATCH /api/admin/super/pages/:id/status
 * Toggle page status (published, draft, archived)
 */
router.patch('/pages/:id/status', async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    if (!['published', 'draft', 'archived'].includes(status)) {
      return errorResponse(res, 'Invalid status value', null, 400);
    }

    const page = await CustomPage.findById(id);
    if (!page) {
      return errorResponse(res, 'Custom page not found', null, 404);
    }

    page.status = status;
    if (status === 'published' && !page.published_at) {
      page.published_at = new Date();
    }
    page.updated_by = req.user?._id;
    await page.save();

    return successResponse(res, `Page status changed to ${status}`, page);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * DELETE /api/admin/super/pages/:id
 * Delete a custom page
 */
router.delete('/pages/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const page = await CustomPage.findById(id);
    if (!page) {
      return errorResponse(res, 'Custom page not found', null, 404);
    }

    if (page.is_system) {
      return errorResponse(res, 'System protected pages cannot be deleted. You can set them to draft instead.', null, 400);
    }

    await CustomPage.findByIdAndDelete(id);
    return successResponse(res, 'Custom page deleted successfully');
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * --------------------------------------------------------------------------
 * 12. STONE MARKET ACTIVITIES & BLOG CMS MANAGEMENT
 * --------------------------------------------------------------------------
 */

/**
 * GET /api/admin/super/activities
 * List all activities & blogs with search, type, and status filtering
 */
router.get('/activities', async (req, res) => {
  try {
    const { search, type, status, page = 1, limit = 20 } = req.query;
    const filter = {};

    if (search) {
      filter.$or = [
        { title: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
        { content: { $regex: search, $options: 'i' } },
        { tags: { $in: [new RegExp(search, 'i')] } }
      ];
    }

    if (type && type !== 'all') {
      filter.type = type;
    }

    if (status && status !== 'all') {
      filter.status = status;
    }

    const skip = (Number(page) - 1) * Number(limit);
    const [total, activities] = await Promise.all([
      Activity.countDocuments(filter),
      Activity.find(filter)
        .sort({ published_at: -1, createdAt: -1 })
        .skip(skip)
        .limit(Number(limit))
    ]);

    return successResponse(res, 'Activities and blogs retrieved successfully', {
      activities,
      pagination: {
        total,
        page: Number(page),
        limit: Number(limit),
        totalPages: Math.ceil(total / Number(limit))
      }
    });
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * GET /api/admin/super/activities/:idOrSlug
 * Get a single activity/blog by Mongo ID or Slug
 */
router.get('/activities/:idOrSlug', async (req, res) => {
  try {
    const { idOrSlug } = req.params;
    let query = {};
    if (idOrSlug.match(/^[0-9a-fA-F]{24}$/)) {
      query = { _id: idOrSlug };
    } else {
      query = { slug: idOrSlug.toLowerCase() };
    }

    const activity = await Activity.findOne(query);
    if (!activity) {
      return errorResponse(res, 'Activity / Blog post not found', null, 404);
    }

    return successResponse(res, 'Activity details retrieved', activity);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * POST /api/admin/super/activities
 * Create a new Activity / Blog article
 */
router.post('/activities', async (req, res) => {
  try {
    const {
      title,
      slug,
      description,
      content,
      image,
      gallery_images,
      type = 'blog',
      category = 'General',
      tags = [],
      url,
      author_name = 'Stone Market Editorial',
      status = 'published',
      is_featured = false,
      published_at
    } = req.body;

    if (!title) {
      return errorResponse(res, 'Title is required for an activity/blog post', null, 400);
    }

    let finalSlug = slug;
    if (!finalSlug) {
      finalSlug = title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') + '-' + Date.now().toString().slice(-4);
    } else {
      finalSlug = finalSlug.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    }

    // Check slug collision
    const existing = await Activity.findOne({ slug: finalSlug });
    if (existing) {
      finalSlug = `${finalSlug}-${Date.now().toString().slice(-4)}`;
    }

    let uploadedImage = image || '';
    if (image && image.startsWith('data:image')) {
      uploadedImage = await processBase64Image(image, `activities/${Date.now()}`);
    }

    let uploadedGallery = [];
    if (Array.isArray(gallery_images)) {
      uploadedGallery = await Promise.all(
        gallery_images.map(async (img, idx) => {
          if (img && img.startsWith('data:image')) {
            return await processBase64Image(img, `activities/gallery_${Date.now()}_${idx}`);
          }
          return img;
        })
      );
    }

    const newActivity = await Activity.create({
      title,
      slug: finalSlug,
      description,
      content,
      image: uploadedImage,
      gallery_images: uploadedGallery,
      type,
      category,
      tags: Array.isArray(tags) ? tags : (typeof tags === 'string' ? tags.split(',').map(t => t.trim()).filter(Boolean) : []),
      url,
      author_name,
      author_id: req.user._id,
      status,
      is_featured: !!is_featured,
      published_at: published_at ? new Date(published_at) : new Date()
    });

    return successResponse(res, 'Activity/Blog post published successfully', newActivity, 201);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * PUT /api/admin/super/activities/:id
 * Update an existing Activity / Blog article
 */
router.put('/activities/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const activity = await Activity.findById(id);
    if (!activity) {
      return errorResponse(res, 'Activity / Blog post not found', null, 404);
    }

    const {
      title,
      slug,
      description,
      content,
      image,
      gallery_images,
      type,
      category,
      tags,
      url,
      author_name,
      status,
      is_featured,
      published_at
    } = req.body;

    if (title) activity.title = title;
    if (description !== undefined) activity.description = description;
    if (content !== undefined) activity.content = content;

    if (image !== undefined) {
      if (image && image.startsWith('data:image')) {
        activity.image = await processBase64Image(image, `activities/${Date.now()}`);
      } else {
        activity.image = image;
      }
    }

    if (gallery_images !== undefined && Array.isArray(gallery_images)) {
      activity.gallery_images = await Promise.all(
        gallery_images.map(async (img, idx) => {
          if (img && img.startsWith('data:image')) {
            return await processBase64Image(img, `activities/gallery_${Date.now()}_${idx}`);
          }
          return img;
        })
      );
    }

    if (type) activity.type = type;
    if (category) activity.category = category;
    if (tags !== undefined) {
      activity.tags = Array.isArray(tags) ? tags : (typeof tags === 'string' ? tags.split(',').map(t => t.trim()).filter(Boolean) : []);
    }
    if (url !== undefined) activity.url = url;
    if (author_name) activity.author_name = author_name;
    if (status) activity.status = status;
    if (is_featured !== undefined) activity.is_featured = !!is_featured;
    if (published_at) activity.published_at = new Date(published_at);

    if (slug && slug !== activity.slug) {
      const cleanSlug = slug.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      const existing = await Activity.findOne({ slug: cleanSlug, _id: { $ne: id } });
      if (existing) {
        activity.slug = `${cleanSlug}-${Date.now().toString().slice(-4)}`;
      } else {
        activity.slug = cleanSlug;
      }
    }

    await activity.save();
    return successResponse(res, 'Activity / Blog post updated successfully', activity);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * PATCH /api/admin/super/activities/:id/status
 * Quickly toggle publication status (draft | published | archived)
 */
router.patch('/activities/:id/status', async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!['draft', 'published', 'archived'].includes(status)) {
      return errorResponse(res, 'Invalid status. Must be draft, published, or archived', null, 400);
    }

    const activity = await Activity.findByIdAndUpdate(
      id,
      { $set: { status, updatedAt: new Date() } },
      { new: true }
    );

    if (!activity) {
      return errorResponse(res, 'Activity / Blog post not found', null, 404);
    }

    return successResponse(res, `Activity status changed to ${status}`, activity);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * DELETE /api/admin/super/activities/:id
 * Delete an Activity / Blog post
 */
router.delete('/activities/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const activity = await Activity.findByIdAndDelete(id);
    if (!activity) {
      return errorResponse(res, 'Activity / Blog post not found', null, 404);
    }

    return successResponse(res, 'Activity / Blog post deleted successfully');
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * --------------------------------------------------------------------------
 * 13. STONE GALLERY COLORS MANAGEMENT (Granite Colors Gallery)
 * --------------------------------------------------------------------------
 */

// GET /api/admin/super/gallery-colors
router.get('/gallery-colors', async (req, res) => {
  try {
    const { search, status } = req.query;
    const filter = {};
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { color_group: { $regex: search, $options: 'i' } },
        { origin: { $regex: search, $options: 'i' } }
      ];
    }
    if (status && status !== 'all') {
      filter.status = status;
    }

    const colors = await GraniteColor.find(filter)
      .populate('assigned_vendors.vendor_id', 'business_name category address contact_phone')
      .sort({ sort_order: 1, createdAt: -1 });
    return successResponse(res, 'Gallery stone colors retrieved', colors);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

// GET /api/admin/super/gallery-colors/vendor-candidates
// Returns registered verified vendors (manufacturers, quarries, traders, showrooms) eligible to be assigned
router.get('/gallery-colors/vendor-candidates', async (req, res) => {
  try {
    const vendors = await BusinessProfile.find({ status: 'active' })
      .select('company_name business_name category address contact_phone email business_type is_verified')
      .sort({ company_name: 1 })
      .lean();
    return successResponse(res, 'Vendor candidates retrieved', vendors);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

// POST /api/admin/super/gallery-colors
router.post('/gallery-colors', async (req, res) => {
  try {
    const {
      name,
      image,
      color_group,
      origin,
      description,
      status = 'active',
      sort_order = 0,
      assigned_vendors = []
    } = req.body;
    if (!name || !name.trim()) {
      return errorResponse(res, 'Stone color name is required', null, 400);
    }
    if (!image || !image.trim()) {
      return errorResponse(res, 'Stone sample image is required', null, 400);
    }

    const cleanName = name.trim();
    const existing = await GraniteColor.findOne({ name: { $regex: new RegExp(`^${cleanName}$`, 'i') } });
    if (existing) {
      return errorResponse(res, `A stone color named "${cleanName}" already exists.`, null, 409);
    }

    // Process base64 image if uploaded directly as data URI
    const processedImageUrl = await processBase64Image(image, 'gallery-color', 'gallery-colors');

    const color = await GraniteColor.create({
      name: cleanName,
      image: processedImageUrl,
      color_group: color_group || 'General',
      origin: origin || 'India',
      description,
      status,
      sort_order: Number(sort_order) || 0,
      assigned_vendors: Array.isArray(assigned_vendors) ? assigned_vendors : []
    });

    const populatedColor = await GraniteColor.findById(color._id).populate('assigned_vendors.vendor_id', 'business_name category address');
    return successResponse(res, 'Stone color added to gallery successfully', populatedColor, 201);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

// PUT /api/admin/super/gallery-colors/:id
router.put('/gallery-colors/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const {
      name,
      image,
      color_group,
      origin,
      description,
      status,
      sort_order,
      assigned_vendors
    } = req.body;

    const color = await GraniteColor.findById(id);
    if (!color) {
      return errorResponse(res, 'Stone color not found', null, 404);
    }

    if (name) {
      const cleanName = name.trim();
      const existing = await GraniteColor.findOne({ 
        name: { $regex: new RegExp(`^${cleanName}$`, 'i') },
        _id: { $ne: id }
      });
      if (existing) {
        return errorResponse(res, `Another stone color named "${cleanName}" already exists.`, null, 409);
      }
      color.name = cleanName;
    }

    if (image) {
      color.image = await processBase64Image(image, 'gallery-color', 'gallery-colors');
    }
    if (color_group !== undefined) color.color_group = color_group;
    if (origin !== undefined) color.origin = origin;
    if (description !== undefined) color.description = description;
    if (status) color.status = status;
    if (sort_order !== undefined) color.sort_order = Number(sort_order);
    if (assigned_vendors !== undefined && Array.isArray(assigned_vendors)) {
      color.assigned_vendors = assigned_vendors;
    }

    await color.save();
    const updatedColor = await GraniteColor.findById(color._id).populate('assigned_vendors.vendor_id', 'business_name category address');
    return successResponse(res, 'Stone color updated successfully', updatedColor);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

// PATCH /api/admin/super/gallery-colors/:id/status
router.patch('/gallery-colors/:id/status', async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    if (!['active', 'inactive'].includes(status)) {
      return errorResponse(res, 'Status must be active or inactive', null, 400);
    }

    const color = await GraniteColor.findByIdAndUpdate(id, { $set: { status } }, { new: true });
    if (!color) {
      return errorResponse(res, 'Stone color not found', null, 404);
    }
    return successResponse(res, `Stone color status set to ${status}`, color);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

// DELETE /api/admin/super/gallery-colors/:id
router.delete('/gallery-colors/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const color = await GraniteColor.findByIdAndDelete(id);
    if (!color) {
      return errorResponse(res, 'Stone color not found', null, 404);
    }
    return successResponse(res, 'Stone color removed from gallery');
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * --------------------------------------------------------------------------
 * 14. HOME PAGE ADS & BANNER MANAGEMENT (With Duration, Priority & Status Toggle)
 * --------------------------------------------------------------------------
 */

// GET /api/admin/super/home-banners
router.get('/home-banners', async (req, res) => {
  try {
    const { status, search } = req.query;
    const filter = {};
    if (status && status !== 'all') {
      filter.status = status;
    }
    if (search) {
      filter.$or = [
        { title: { $regex: search, $options: 'i' } },
        { subtitle: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } }
      ];
    }

    const banners = await HomeBanner.find(filter).sort({ sort_order: 1, createdAt: -1 });
    return successResponse(res, 'Home banners retrieved successfully', banners);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

// POST /api/admin/super/home-banners
router.post('/home-banners', async (req, res) => {
  try {
    const {
      title,
      subtitle,
      description,
      image,
      mobile_image,
      button_text,
      button_url,
      target_type = 'none',
      target_id,
      sort_order = 0,
      status = 'active',
      start_date,
      end_date,
      priority = 0
    } = req.body;

    if (!title || !title.trim()) {
      return errorResponse(res, 'Banner title is required', null, 400);
    }
    if (!image || !image.trim()) {
      return errorResponse(res, 'Banner image URL or uploaded file is required', null, 400);
    }

    const processedImageUrl = await processBase64Image(image, 'banner-desktop', 'banners');
    const processedMobileImage = mobile_image ? await processBase64Image(mobile_image, 'banner-mobile', 'banners') : undefined;

    const banner = await HomeBanner.create({
      title: title.trim(),
      subtitle: subtitle?.trim(),
      description: description?.trim(),
      image: processedImageUrl,
      mobile_image: processedMobileImage,
      button_text: button_text?.trim(),
      button_url: button_url?.trim(),
      target_type,
      target_id: target_id || undefined,
      sort_order: Number(sort_order) || 0,
      status,
      start_date: start_date ? new Date(start_date) : undefined,
      end_date: end_date ? new Date(end_date) : undefined,
      priority: Number(priority) || 0
    });

    return successResponse(res, 'Home ad banner created successfully', banner, 201);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

// PUT /api/admin/super/home-banners/:id
router.put('/home-banners/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const banner = await HomeBanner.findById(id);
    if (!banner) {
      return errorResponse(res, 'Home banner not found', null, 404);
    }

    const {
      title,
      subtitle,
      description,
      image,
      mobile_image,
      button_text,
      button_url,
      target_type,
      target_id,
      sort_order,
      status,
      start_date,
      end_date,
      priority
    } = req.body;

    if (title) banner.title = title.trim();
    if (subtitle !== undefined) banner.subtitle = subtitle?.trim();
    if (description !== undefined) banner.description = description?.trim();
    if (image) {
      banner.image = await processBase64Image(image, 'banner-desktop', 'banners');
    }
    if (mobile_image !== undefined) {
      banner.mobile_image = mobile_image ? await processBase64Image(mobile_image, 'banner-mobile', 'banners') : undefined;
    }
    if (button_text !== undefined) banner.button_text = button_text?.trim();
    if (button_url !== undefined) banner.button_url = button_url?.trim();
    if (target_type) banner.target_type = target_type;
    if (target_id !== undefined) banner.target_id = target_id || undefined;
    if (sort_order !== undefined) banner.sort_order = Number(sort_order);
    if (status) banner.status = status;
    if (start_date !== undefined) banner.start_date = start_date ? new Date(start_date) : undefined;
    if (end_date !== undefined) banner.end_date = end_date ? new Date(end_date) : undefined;
    if (priority !== undefined) banner.priority = Number(priority);

    await banner.save();
    return successResponse(res, 'Home ad banner updated successfully', banner);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

// PATCH /api/admin/super/home-banners/:id/status (Fast On / Off switch)
router.patch('/home-banners/:id/status', async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!['active', 'inactive', 'scheduled'].includes(status)) {
      return errorResponse(res, 'Status must be active, inactive, or scheduled', null, 400);
    }

    const banner = await HomeBanner.findByIdAndUpdate(
      id,
      { $set: { status, updatedAt: new Date() } },
      { new: true }
    );

    if (!banner) {
      return errorResponse(res, 'Home banner not found', null, 404);
    }

    return successResponse(res, `Home ad banner turned ${status === 'active' ? 'ON' : 'OFF'}`, banner);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

// DELETE /api/admin/super/home-banners/:id
router.delete('/home-banners/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const banner = await HomeBanner.findByIdAndDelete(id);
    if (!banner) {
      return errorResponse(res, 'Home banner not found', null, 404);
    }
    return successResponse(res, 'Home ad banner deleted successfully');
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

/**
 * --------------------------------------------------------------------------
 * 15. DEDICATED INQUIRY ROUTING & VENDOR ALLOCATION HUB
 * --------------------------------------------------------------------------
 */

// GET /api/admin/super/inquiry-routing-rules
router.get('/inquiry-routing-rules', async (req, res) => {
  try {
    const { rule_type, status, search } = req.query;
    const filter = {};
    if (rule_type && rule_type !== 'all') filter.rule_type = rule_type;
    if (status && status !== 'all') filter.status = status;
    if (search) {
      filter.$or = [
        { title: { $regex: search, $options: 'i' } },
        { stone_color_name: { $regex: search, $options: 'i' } },
        { category_name: { $regex: search, $options: 'i' } },
        { service_name: { $regex: search, $options: 'i' } }
      ];
    }

    const rules = await InquiryRoutingRule.find(filter)
      .populate('assigned_vendors.vendor_id', 'business_name category address contact_phone business_type is_verified')
      .populate('stone_color_id', 'name image color_group origin')
      .sort({ createdAt: -1 });

    return successResponse(res, 'Inquiry routing rules retrieved', rules);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

// POST /api/admin/super/inquiry-routing-rules
router.post('/inquiry-routing-rules', async (req, res) => {
  try {
    const {
      title,
      rule_type,
      stone_color_id,
      stone_color_name,
      category_name,
      service_name,
      assigned_vendors,
      requirement_filters,
      status = 'active',
      notes
    } = req.body;

    if (!title || !title.trim()) {
      return errorResponse(res, 'Rule title is required', null, 400);
    }
    if (!rule_type) {
      return errorResponse(res, 'Rule type is required', null, 400);
    }

    const rule = await InquiryRoutingRule.create({
      title: title.trim(),
      rule_type,
      stone_color_id: stone_color_id || undefined,
      stone_color_name: stone_color_name?.trim() || undefined,
      category_name: category_name?.trim() || undefined,
      service_name: service_name?.trim() || undefined,
      assigned_vendors: Array.isArray(assigned_vendors) ? assigned_vendors : [],
      requirement_filters: requirement_filters || {},
      status,
      notes: notes?.trim()
    });

    const populated = await InquiryRoutingRule.findById(rule._id)
      .populate('assigned_vendors.vendor_id', 'business_name category address contact_phone business_type is_verified')
      .populate('stone_color_id', 'name image color_group origin');

    return successResponse(res, 'Inquiry routing rule created successfully', populated, 201);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

// PUT /api/admin/super/inquiry-routing-rules/:id
router.put('/inquiry-routing-rules/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const rule = await InquiryRoutingRule.findById(id);
    if (!rule) {
      return errorResponse(res, 'Inquiry routing rule not found', null, 404);
    }

    const {
      title,
      rule_type,
      stone_color_id,
      stone_color_name,
      category_name,
      service_name,
      assigned_vendors,
      requirement_filters,
      status,
      notes
    } = req.body;

    if (title) rule.title = title.trim();
    if (rule_type) rule.rule_type = rule_type;
    if (stone_color_id !== undefined) rule.stone_color_id = stone_color_id || undefined;
    if (stone_color_name !== undefined) rule.stone_color_name = stone_color_name?.trim() || undefined;
    if (category_name !== undefined) rule.category_name = category_name?.trim() || undefined;
    if (service_name !== undefined) rule.service_name = service_name?.trim() || undefined;
    if (assigned_vendors !== undefined && Array.isArray(assigned_vendors)) {
      rule.assigned_vendors = assigned_vendors;
    }
    if (requirement_filters !== undefined) rule.requirement_filters = requirement_filters;
    if (status) rule.status = status;
    if (notes !== undefined) rule.notes = notes?.trim();

    await rule.save();

    const populated = await InquiryRoutingRule.findById(rule._id)
      .populate('assigned_vendors.vendor_id', 'business_name category address contact_phone business_type is_verified')
      .populate('stone_color_id', 'name image color_group origin');

    return successResponse(res, 'Inquiry routing rule updated successfully', populated);
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

// DELETE /api/admin/super/inquiry-routing-rules/:id
router.delete('/inquiry-routing-rules/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const rule = await InquiryRoutingRule.findByIdAndDelete(id);
    if (!rule) {
      return errorResponse(res, 'Inquiry routing rule not found', null, 404);
    }
    return successResponse(res, 'Inquiry routing rule deleted successfully');
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

// GET /api/admin/super/inquiry-routing-rules/candidates
// Helper to fetch all options for building rules (Vendors, Stone varieties, Categories, Services)
router.get('/inquiry-routing-rules/candidates', async (req, res) => {
  try {
    const [vendors, stoneColors, serviceCategories] = await Promise.all([
      BusinessProfile.find({ status: 'active' })
        .select('company_name business_name category address contact_phone business_type is_verified email')
        .sort({ company_name: 1 })
        .lean(),
      GraniteColor.find({ status: 'active' })
        .select('name image color_group origin')
        .sort({ name: 1 })
        .lean(),
      require('../models/ServiceCategory').find({ status: 'active' })
        .select('name slug')
        .sort({ name: 1 })
        .lean()
        .catch(() => [])
    ]);

    return successResponse(res, 'Candidates retrieved successfully', {
      vendors,
      stoneColors,
      services: serviceCategories
    });
  } catch (err) {
    return errorResponse(res, err.message, err, 500);
  }
});

module.exports = router;

