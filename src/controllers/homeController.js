const HomeBanner = require('../models/HomeBanner');
const MainCategory = require('../models/MainCategory');
const Product = require('../models/Product');
const ServiceCategory = require('../models/ServiceCategory');
const BusinessProfile = require('../models/BusinessProfile');
const GraniteColor = require('../models/GraniteColor');
const { successResponse, errorResponse } = require('../utils/apiResponse');

exports.getBanners = async (req, res, next) => {
  try {
    const now = new Date();
    // Only return banners that are active AND within their scheduled runtime duration (if configured)
    const banners = await HomeBanner.find({
      status: 'active',
      $and: [
        { $or: [{ start_date: { $exists: false } }, { start_date: null }, { start_date: { $lte: now } }] },
        { $or: [{ end_date: { $exists: false } }, { end_date: null }, { end_date: { $gte: now } }] }
      ]
    }).sort({ sort_order: 1, priority: -1, createdAt: -1 });
    
    // Transform specifically to format the button and images
    const items = banners.map(b => ({
      id: b._id,
      title: b.title,
      subtitle: b.subtitle,
      description: b.description,
      image: b.image,
      mobile_image: b.mobile_image || b.image,
      start_date: b.start_date,
      end_date: b.end_date,
      button: (b.target_type !== 'none' || (b.button_url && b.button_url.trim() !== '')) ? {
        text: b.button_text,
        type: b.target_type !== 'none' ? b.target_type : 'external',
        id: b.target_id,
        url: b.button_url
      } : null
    }));

    return successResponse(res, 'Home banners retrieved successfully', { items });
  } catch (err) {
    next(err);
  }
};

exports.getCategories = async (req, res, next) => {
  try {
    const categories = await MainCategory.find({ status: 'active' }).sort({ sort_order: 1 });
    return successResponse(res, 'Main categories retrieved successfully', { items: categories });
  } catch (err) {
    next(err);
  }
};

exports.getStoneGallery = async (req, res, next) => {
  try {
    // 1. Fetch active Granite Colors configured from Super Admin Gallery
    const colors = await GraniteColor.find({ status: 'active' }).sort({ sort_order: 1, createdAt: -1 }).lean();

    // 2. Also fetch top featured stone products for detailed specifications
    const products = await Product.find({ status: 'active' })
      .populate('vendorId', 'businessName')
      .limit(10)
      .lean();

    const productItems = products.map(p => ({
      id: p._id,
      name: p.name,
      primary_image: p.images && p.images.length > 0 ? p.images[0] : null,
      gallery_images: p.images,
      material: p.specifications?.find(s => s.key === 'Material')?.value || 'Granite',
      finish: p.specifications?.find(s => s.key === 'Finish')?.value || 'Polished',
      sizes: p.specifications?.find(s => s.key === 'Size')?.value?.split(',') || [],
      thickness: p.specifications?.find(s => s.key === 'Thickness')?.value?.split(',') || [],
      quality: p.specifications?.find(s => s.key === 'Quality')?.value?.split(',') || [],
      price: p.priceRange?.min || 0,
      unit: p.priceRange?.unit || 'Sq.Ft'
    }));

    const colorItems = colors.map(c => ({
      id: c._id,
      name: c.name,
      color_group: c.color_group,
      origin: c.origin,
      description: c.description,
      primary_image: c.image,
      image: c.image
    }));

    return successResponse(res, 'Stone gallery retrieved successfully', { 
      items: productItems,
      colors: colorItems,
      stone_colors: colorItems
    });
  } catch (err) {
    next(err);
  }
};

exports.getSupportServices = async (req, res, next) => {
  try {
    const services = await ServiceCategory.find({ status: 'active' }).sort({ sort_order: 1 });
    
    // Count providers for each service
    const items = await Promise.all(services.map(async (s) => {
      const count = await BusinessProfile.countDocuments({ service_categories: s._id, status: 'active' });
      return {
        id: s._id,
        name: s.name,
        slug: s.slug,
        icon: s.icon,
        provider_count: count
      };
    }));

    return successResponse(res, 'Support services retrieved successfully', { items });
  } catch (err) {
    next(err);
  }
};

const calculateHaversineKm = (lat1, lon1, lat2, lon2) => {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
};

exports.getNearbyBusinesses = async (req, res, next) => {
  try {
    const { latitude, longitude, radius, limit = 25, category, business_type } = req.query;

    const query = { status: 'active' };
    if (req.query.state) query['address.state'] = req.query.state;
    if (req.query.district) query['address.district'] = req.query.district;

    const rawCategory = (category || business_type || '').toString().trim().toLowerCase();
    if (rawCategory && rawCategory !== 'all' && rawCategory !== 'businesses' && rawCategory !== 'nearby businesses') {
      const categoryMap = {
        mining: ['mining'],
        manufacturer: ['manufacturer'],
        manufacturers: ['manufacturer'],
        showroom: ['showroom'],
        showrooms: ['showroom'],
        trader: ['trader'],
        traders: ['trader'],
        buyer: ['buyer'],
        buyers: ['buyer'],
        transport: ['transport_national', 'transport_local'],
        'local transport': ['transport_local'],
        'national transport': ['transport_national'],
      };

      if (categoryMap[rawCategory]) {
        query.business_type = { $in: categoryMap[rawCategory] };
      } else {
        const normalizedSlug = rawCategory.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
        const hyphenSlug = rawCategory.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        const matchingServiceCats = await ServiceCategory.find({
          $or: [
            { name: { $regex: new RegExp(rawCategory.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') } },
            { slug: hyphenSlug },
            { slug: normalizedSlug },
          ],
        }).select('_id slug name').lean();

        const serviceCatIds = matchingServiceCats.map((s) => s._id);
        const typeCandidates = [normalizedSlug, hyphenSlug];
        if (rawCategory.includes('crane')) typeCandidates.push('hydro_crane', 'crane_service');
        if (rawCategory.includes('solar')) typeCandidates.push('solar_solutions', 'industrial_solar');
        if (rawCategory.includes('blade')) typeCandidates.push('diamond_blades', 'blades_segments');
        if (rawCategory.includes('abrasive') || rawCategory.includes('epoxy')) typeCandidates.push('abrasives_epoxy', 'abrasives');
        if (rawCategory.includes('machine') && rawCategory.includes('repair')) typeCandidates.push('machine_repairing');
        if (rawCategory.includes('machine') && rawCategory.includes('manufacturer')) typeCandidates.push('machine_manufacturer', 'stone_machinery');
        if (rawCategory.includes('machinery') && rawCategory.includes('part')) typeCandidates.push('machinery_parts', 'machinery');
        if (rawCategory.includes('electric')) typeCandidates.push('electrical_panel', 'electrical_repairing');
        if (rawCategory.includes('water')) typeCandidates.push('water_supplier');
        if (rawCategory.includes('brazing')) typeCandidates.push('brazing');
        if (rawCategory.includes('powder') || rawCategory.includes('mineral')) typeCandidates.push('powder_supplier', 'mineral_supplier');
        if (rawCategory.includes('hotel') || rawCategory.includes('restaurant')) typeCandidates.push('hotel_restaurant', 'hospitality');
        if (rawCategory.includes('ca') || rawCategory.includes('tax')) typeCandidates.push('ca_tax_advisor');
        if (rawCategory.includes('bank') || rawCategory.includes('loan')) typeCandidates.push('banking_loan', 'banking_services');

        const orConditions = [{ business_type: { $in: typeCandidates } }];
        if (serviceCatIds.length > 0) {
          orConditions.push({ service_categories: { $in: serviceCatIds } });
        }
        query.$or = orConditions;
      }
    }

    const parsedLat = parseFloat(latitude);
    const parsedLon = parseFloat(longitude);
    const hasUserCoords = !isNaN(parsedLat) && !isNaN(parsedLon);
    const radiusNum = parseFloat(radius);
    const hasRadius = !isNaN(radiusNum) && radiusNum > 0;
    const maxLimit = Math.min(Math.max(parseInt(limit) || 25, 1), 100);

    const businesses = await BusinessProfile.find(query).lean();

    let enriched = businesses.map((b) => {
      const bLat = Number(b.address?.latitude);
      const bLon = Number(b.address?.longitude);
      const hasBizCoords = Number.isFinite(bLat) && Number.isFinite(bLon) && (bLat !== 0 || bLon !== 0);
      const distKm = (hasUserCoords && hasBizCoords)
        ? calculateHaversineKm(parsedLat, parsedLon, bLat, bLon)
        : null;

      return {
        b,
        distKm,
      };
    });

    if (hasUserCoords && hasRadius) {
      enriched = enriched.filter((entry) => entry.distKm !== null && entry.distKm <= radiusNum);
    }

    if (hasUserCoords) {
      enriched.sort((a, b) => {
        if (a.distKm === null && b.distKm === null) return 0;
        if (a.distKm === null) return 1;
        if (b.distKm === null) return -1;
        return a.distKm - b.distKm;
      });
    }

    const items = enriched.slice(0, maxLimit).map(({ b, distKm }) => ({
      id: b._id,
      name: b.company_name,
      business_type: b.business_type,
      location: b.address,
      image_url: b.logo || (Array.isArray(b.cover_images) && b.cover_images[0]) || null,
      distance: { value: distKm ?? 0, unit: 'km' },
      verified: b.is_verified === true || b.verification_status === 'approved',
    }));

    return successResponse(res, 'Nearby businesses retrieved successfully', { items });
  } catch (err) {
    next(err);
  }
};

exports.getHome = async (req, res, next) => {
  try {
    // We fetch data directly to avoid double response headers
    const now = new Date();
    const hero_sliders = await HomeBanner.find({
      status: 'active',
      $and: [
        { $or: [{ start_date: { $exists: false } }, { start_date: null }, { start_date: { $lte: now } }] },
        { $or: [{ end_date: { $exists: false } }, { end_date: null }, { end_date: { $gte: now } }] }
      ]
    }).sort({ sort_order: 1, priority: -1, createdAt: -1 }).lean();
    
    const catData = await MainCategory.find({ status: 'active' }).sort({ sort_order: 1 }).lean();
    
    // Query colors gallery
    const galleryColors = await GraniteColor.find({ status: 'active' }).sort({ sort_order: 1, createdAt: -1 }).limit(12).lean();

    const stoneProducts = await Product.find({ status: 'active' }).limit(6).lean();
    const stone_gallery = stoneProducts.map(p => ({
      id: p._id,
      name: p.name,
      image: p.images?.[0] || null,
      price: p.priceRange?.min || 0,
      unit: p.priceRange?.unit || 'Sq.Ft'
    }));

    const srv = await ServiceCategory.find({ status: 'active' }).limit(8).lean();
    const support_services = srv.map(s => ({
      id: s._id,
      name: s.name,
      slug: s.slug,
      icon: s.icon
    }));

    const b = await BusinessProfile.find({ status: 'active' }).limit(5).lean();
    const nearby_businesses = b.map(bz => ({
      id: bz._id,
      name: bz.company_name,
      type: bz.business_type,
      distance: { value: 4.8, unit: 'km' } // Simulated
    }));

    const Activity = require('../models/Activity');
    const acts = await Activity.find({ status: 'published' }).sort({ published_at: -1 }).limit(5).lean();
    const activities = acts.map(a => ({
      id: a._id,
      title: a.title,
      description: a.description,
      image: a.image,
      type: a.type,
      url: a.url,
      published_at: a.published_at
    }));

    // For feed, we just return an empty array initially
    const feed = [];

    return res.status(200).json({
      success: true,
      message: 'Home data retrieved successfully',
      data: {
        hero_sliders,
        categories: catData,
        stone_gallery,
        gallery_colors: galleryColors.map(c => ({
          id: c._id,
          name: c.name,
          color_group: c.color_group,
          origin: c.origin,
          image: c.image
        })),
        support_services,
        nearby_businesses,
        activities,
        feed
      },
      errors: null,
      meta: {
        location_based: !!(req.query.latitude && req.query.longitude)
      }
    });

  } catch (err) {
    next(err);
  }
};
