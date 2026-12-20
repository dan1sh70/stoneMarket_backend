const MiningCategory = require('../models/MiningCategory');
const BusinessProfile = require('../models/BusinessProfile');
const Location = require('../models/Location');
const Product = require('../models/Product');
const { successResponse, errorResponse } = require('../utils/apiResponse');

const defaultMiningCategories = [
  {
    name: 'Granite Quarrying & Blocks',
    slug: 'granite-quarrying-blocks',
    description: 'Rough and gangsaw-size raw granite blocks extracted from major quarries across Rajasthan, Karnataka, Telangana, and Andhra Pradesh.',
    image: 'https://pub-8d7237dfc89b40bfb4e6ab2aeeeb1ab5.r2.dev/categories/granite-mining.jpg',
    sort_order: 1,
    status: 'active',
    is_mock: false
  },
  {
    name: 'Marble Mining & Dressing',
    slug: 'marble-mining-dressing',
    description: 'Premium white, green, and pink marble blocks quarried from Makrana, Rajsamand, Kishangarh, and Ambaji mining belts.',
    image: 'https://pub-8d7237dfc89b40bfb4e6ab2aeeeb1ab5.r2.dev/categories/marble-mining.jpg',
    sort_order: 2,
    status: 'active',
    is_mock: false
  },
  {
    name: 'Sandstone & Quartzite Quarries',
    slug: 'sandstone-quartzite-quarries',
    description: 'Sedimentary sandstone deposits including Dholpur, Kandla Grey, Mandana, and Teakwood sandstone quarry extractions.',
    image: 'https://pub-8d7237dfc89b40bfb4e6ab2aeeeb1ab5.r2.dev/categories/sandstone-mining.jpg',
    sort_order: 3,
    status: 'active',
    is_mock: false
  },
  {
    name: 'Kota Stone & Limestone Extraction',
    slug: 'kota-stone-limestone-extraction',
    description: 'Fine-grained, non-porous blue and brown Kota stone and Shahabad limestone layers mined for high-traffic paving and flooring.',
    image: 'https://pub-8d7237dfc89b40bfb4e6ab2aeeeb1ab5.r2.dev/categories/kotastone-mining.jpg',
    sort_order: 4,
    status: 'active',
    is_mock: false
  },
  {
    name: 'Slate & Schist Quarrying',
    slug: 'slate-schist-quarrying',
    description: 'Foliated metamorphic rock slabs, architectural slate, and mica schist extracted for natural cladding and roofing.',
    image: 'https://pub-8d7237dfc89b40bfb4e6ab2aeeeb1ab5.r2.dev/categories/slate-mining.jpg',
    sort_order: 5,
    status: 'active',
    is_mock: false
  },
  {
    name: 'Basalt, Trap & Cobblestone Mining',
    slug: 'basalt-cobblestone-mining',
    description: 'Volcanic black basalt and Deccan trap rock mined for durable heavy paving, landscaping cobblestones, and kerb units.',
    image: 'https://pub-8d7237dfc89b40bfb4e6ab2aeeeb1ab5.r2.dev/categories/basalt-mining.jpg',
    sort_order: 6,
    status: 'active',
    is_mock: false
  },
  {
    name: 'Mineral & Soapstone Extraction',
    slug: 'mineral-soapstone-mining',
    description: 'Soft talc, steatite, soapstone, and mineral rock extraction suited for sculpting, heat-resistant surfaces, and industrial uses.',
    image: 'https://pub-8d7237dfc89b40bfb4e6ab2aeeeb1ab5.r2.dev/categories/soapstone-mining.jpg',
    sort_order: 7,
    status: 'active',
    is_mock: false
  }
];

exports.getMiningCategories = async (req, res, next) => {
  try {
    let categories = await MiningCategory.find({ status: 'active' }).sort({ sort_order: 1 }).lean();
    if (!categories || categories.length === 0) {
      for (const cat of defaultMiningCategories) {
        await MiningCategory.findOneAndUpdate(
          { slug: cat.slug },
          { $set: cat },
          { upsert: true, new: true, setDefaultsOnInsert: true }
        );
      }
      categories = await MiningCategory.find({ status: 'active' }).sort({ sort_order: 1 }).lean();
    }
    return successResponse(res, 'Mining categories retrieved successfully', { items: categories });
  } catch (err) {
    next(err);
  }
};

const stripLargeBase64 = (val) =>
  typeof val === 'string' && val.startsWith('data:image/') && val.length > 10000
    ? null
    : val;

const buildMiningCategoryFilter = async (rawCategoryId) => {
  const catId = rawCategoryId ? String(rawCategoryId).trim() : '';
  if (!catId) return null;

  const catDoc = await MiningCategory.findById(catId).select('slug name').lean();
  const label = `${catDoc?.slug || ''} ${catDoc?.name || ''}`.toLowerCase();
  const isGranite = label.includes('granite');

  if (isGranite) {
    return {
      $or: [
        { mining_categories: catId },
        { mining_category: catId },
        {
          $and: [
            { $or: [{ mining_categories: { $exists: false } }, { mining_categories: { $size: 0 } }] },
            { $or: [{ mining_category: { $exists: false } }, { mining_category: null }] }
          ]
        }
      ]
    };
  }

  return {
    $or: [
      { mining_categories: catId },
      { mining_category: catId }
    ]
  };
};

exports.getMiningStates = async (req, res, next) => {
  try {
    const states = await Location.find().lean();
    const { mining_category_id } = req.query;
    const categorySlug = req.params.category;
    let resolvedCategoryId = mining_category_id ? String(mining_category_id).trim() : '';
    if (!resolvedCategoryId && categorySlug && categorySlug !== 'all') {
      const catDoc = await MiningCategory.findOne({ slug: categorySlug }).select('_id').lean();
      if (catDoc) resolvedCategoryId = catDoc._id.toString();
    }
    const categoryFilter = await buildMiningCategoryFilter(resolvedCategoryId);

    const items = await Promise.all(states.map(async (s) => {
      const countQuery = {
        business_type: 'mining',
        status: 'active',
        'address.state': { $regex: new RegExp(`^${s.name}$`, 'i') },
        ...(categoryFilter || {})
      };
      const count = await BusinessProfile.countDocuments(countQuery);
      return {
        state_id: s._id,
        name: s.name,
        slug: s.name.toLowerCase().replace(/\s+/g, '-'),
        image: s.image || `https://pub-8d7237dfc89b40bfb4e6ab2aeeeb1ab5.r2.dev/categories/granite-mining.jpg`,
        business_count: count,
        label: "View Mining Suppliers"
      };
    }));

    return successResponse(res, 'Mining regions retrieved successfully', { items });
  } catch (err) {
    next(err);
  }
};

exports.searchMiningLocations = async (req, res, next) => {
  try {
    const { state_id, search } = req.query;
    
    // In a real app we would use text indexes on Location or BusinessProfile address
    // Mock response for architecture completeness
    const items = [
      { id: '1', type: 'district', name: 'Jalore' },
      { id: '2', type: 'area', name: 'Makrana' }
    ];

    return successResponse(res, 'Locations retrieved successfully', { items });
  } catch (err) {
    next(err);
  }
};

exports.getMiningColours = async (req, res, next) => {
  try {
    const stateFilter = req.query.state || req.query.state_id;
    const { mining_category_id } = req.query;
    const query = { business_type: 'mining', status: 'active' };
    if (stateFilter) {
      query['address.state'] = { $regex: new RegExp(`^${stateFilter}$`, 'i') };
    }
    if (mining_category_id && String(mining_category_id).trim()) {
      const categoryFilter = await buildMiningCategoryFilter(mining_category_id);
      if (categoryFilter) {
        Object.assign(query, categoryFilter);
      }
    }

    const profiles = await BusinessProfile.find(query)
      .select('granite_colors')
      .populate('granite_colors', 'name image')
      .lean();

    const colourMap = new Map();
    for (const p of profiles) {
      for (const c of (p.granite_colors || [])) {
        if (!c || !c._id) continue;
        const key = c._id.toString();
        if (!colourMap.has(key)) {
          colourMap.set(key, {
            id: c._id,
            name: c.name,
            image: c.image || null,
            mining_count: 1
          });
        } else {
          colourMap.get(key).mining_count += 1;
        }
      }
    }

    const items = Array.from(colourMap.values()).sort((a, b) => b.mining_count - a.mining_count);
    return successResponse(res, 'Mining colours retrieved successfully', { items });
  } catch (err) {
    next(err);
  }
};

exports.getMiningBusinesses = async (req, res, next) => {
  try {
    const { mining_category_id, state_id, district_id, colour_id, search, page = 1, per_page = 20 } = req.query;
    
    const limit = parseInt(per_page);
    const skip = (parseInt(page) - 1) * limit;

    let query = { business_type: 'mining', status: 'active' };
    
    if (search) query.$text = { $search: search };
    if (state_id) query['address.state'] = { $regex: new RegExp(`^${state_id}$`, 'i') };
    if (colour_id) query.granite_colors = colour_id;
    if (mining_category_id && String(mining_category_id).trim()) {
      const categoryFilter = await buildMiningCategoryFilter(mining_category_id);
      if (categoryFilter) {
        Object.assign(query, categoryFilter);
      }
    }

    const businesses = await BusinessProfile.find(query)
      .populate('granite_colors', 'name image')
      .skip(skip)
      .limit(limit)
      .lean();

    const total = await BusinessProfile.countDocuments(query);

    const items = businesses.map(b => ({
      id: b._id,
      name: b.company_name,
      business_type: b.business_type,
      tagline: b.company_details?.substring(0, 50),
      speciality: b.speciality || '',
      logo: stripLargeBase64(b.logo || b.owners?.[0]?.photo || null),
      cover_image: stripLargeBase64(b.cover_image || null),
      granite_colors: (b.granite_colors || []).map(c => ({ id: c._id, name: c.name, image: c.image || null })),
      location: b.address,
      address: b.address?.full_address || b.address?.area || '',
      verified: true
    }));

    return res.status(200).json({
      success: true,
      message: 'Mining businesses retrieved successfully',
      data: { items },
      errors: null,
      meta: {
        total,
        current_page: parseInt(page),
        per_page: limit,
        last_page: Math.ceil(total / limit)
      }
    });

  } catch (err) {
    next(err);
  }
};

exports.getMiningGallery = async (req, res, next) => {
  try {
    const { search, state_id, page = 1, per_page = 20 } = req.query;
    const limit = parseInt(per_page);
    const skip = (parseInt(page) - 1) * limit;

    // Gallery focuses on products (blocks)
    const products = await Product.find({ status: 'active', category: 'Mining' })
      .populate('vendorId', 'address')
      .skip(skip)
      .limit(limit)
      .lean();

    const total = await Product.countDocuments({ status: 'active', category: 'Mining' });

    const items = products.map(p => ({
      id: p._id,
      name: p.name,
      image: p.images?.[0],
      location: p.vendorId?.address || { state: 'Unknown' },
      business_id: p.vendorId?._id,
      is_favorite: false
    }));

    return res.status(200).json({
      success: true,
      message: 'Mining gallery retrieved',
      data: { items },
      errors: null,
      meta: {
        total,
        current_page: parseInt(page),
        per_page: limit,
        last_page: Math.ceil(total / limit)
      }
    });
  } catch (err) {
    next(err);
  }
};
