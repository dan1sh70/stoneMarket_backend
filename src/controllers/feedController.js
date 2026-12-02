const Product = require('../models/Product');
const BusinessProfile = require('../models/BusinessProfile');
const { successResponse, errorResponse } = require('../utils/apiResponse');

exports.getFeed = async (req, res, next) => {
  try {
    const { 
      category_id, service_category_id, type,
      state, district, area, search, sort = 'latest', 
      page = 1, per_page = 20 
    } = req.query;

    const limit = parseInt(per_page);
    const skip = (parseInt(page) - 1) * limit;

    // We'll aggregate Products and BusinessProfiles (as services/businesses)
    // For simplicity, if service_category_id is passed, we fetch from BusinessProfile.
    // If it's a general feed, we fetch Products.
    // A true unified feed might union queries or we can just interleave them.
    // Here we focus on Products as primary feed items.

    let productQuery = { status: 'active' };
    
    if (search) {
      productQuery.$text = { $search: search };
    }

    // Sort mapping: Sponsored items prioritized first, then specified sort criteria
    let sortQuery = { is_promoted: -1, promotion_priority: -1, createdAt: -1 };
    if (sort === 'popular') sortQuery = { is_promoted: -1, promotion_priority: -1, views: -1 };
    if (sort === 'most_interested') sortQuery = { is_promoted: -1, promotion_priority: -1, views: -1 };

    const products = await Product.find(productQuery)
      .populate('vendorId', 'userId businessName logo coverImage category businessType address phone')
      .populate('businessProfileId', 'company_name business_type logo cover_image address is_verified owners phone')
      .sort(sortQuery)
      .skip(skip)
      .limit(limit)
      .lean();

    const total = await Product.countDocuments(productQuery);

    // Resolve missing businessProfileId via Vendor.userId so View Profile never gets a Vendor._id 404
    const missingBpUserIds = products
      .filter(p => !p.businessProfileId && p.vendorId?.userId)
      .map(p => p.vendorId.userId);

    const bpByUserId = {};
    if (missingBpUserIds.length > 0) {
      const BusinessProfile = require('../models/BusinessProfile');
      const resolvedBps = await BusinessProfile.find({ userId: { $in: missingBpUserIds } })
        .select('userId company_name business_type logo cover_image address is_verified owners phone')
        .lean();
      resolvedBps.forEach(bp => {
        bpByUserId[bp.userId.toString()] = bp;
      });
    }

    const items = products.map(p => {
      const v = p.vendorId || {};
      const bp = p.businessProfileId || (v.userId ? bpByUserId[v.userId.toString()] : null) || {};

      const businessId = bp._id || v._id;
      const companyName = bp.company_name || v.businessName || 'Natural Stone Supplier';
      const businessType = bp.business_type || v.businessType || v.category || p.business_type || 'manufacturer';
      const logo = bp.logo || bp.owners?.[0]?.photo || v.logo || null;
      const coverImage = bp.cover_image || v.coverImage || null;
      const isVerified = bp.is_verified !== undefined ? bp.is_verified : (v.is_verified || true);
      const addr = bp.address || v.address || {};
      const owners = bp.owners || [];
      const contact = {
        phone: owners[0]?.phone || bp.phone || v.phone || null,
        whatsapp: owners[0]?.whatsapp || owners[0]?.phone || bp.phone || v.phone || null
      };

      return {
        type: 'product',
        id: p._id,
        name: p.name,
        business_profile_id: bp._id || null,
        is_sponsored: p.is_promoted || false,
        sponsored_badge: p.is_promoted ? 'Sponsored' : null,
        promotion_campaign_id: p.active_promotion_id || null,
        priority_score: p.promotion_priority || 0,
        category: {
          id: p.category, // Assuming it's a string/ID
          name: p.category
        },
        business: {
          id: businessId,
          business_id: businessId,
          business_profile_id: bp._id || null,
          name: companyName,
          type: businessType,
          vendor_type: businessType,
          verified: isVerified,
          logo: logo,
          cover_image: coverImage,
          owners,
          contact
        },
        location: {
          state: addr?.state || 'Rajasthan',
          district: addr?.district || addr?.city || 'Jaipur',
          area: addr?.area || addr?.line1 || 'Industrial Area'
        },
        main_image: p.cover_image || p.images?.[0],
        images: p.images,
        post: {
          title: p.name,
          description: p.description
        },
        commercial: {
          price: p.priceRange?.min || 0,
          currency: 'INR',
          unit: p.priceRange?.unit || 'Sq.Ft'
        },
        specifications: {
          material: p.specifications?.find(s => s.key === 'Material')?.value || 'Granite',
          finish: p.specifications?.find(s => s.key === 'Finish')?.value || 'Polished',
          size: p.specifications?.find(s => s.key === 'Size')?.value?.split(',') || [],
          thickness: p.specifications?.find(s => s.key === 'Thickness')?.value?.split(',') || [],
          quality: p.specifications?.find(s => s.key === 'Quality')?.value?.split(',') || [],
          quantity: 5000,
          quantity_unit: 'Sq.Ft'
        },
        engagement: {
          interested_count: p.views || 0,
          is_interested: false
        },
        actions: {
          view_profile: true,
          call: true,
          whatsapp: true,
          inquiry: true
        }
      };
    });

    // Also query active service items (e.g. BrazingService) when not filtering strictly by non-service types
    let brazingServices = [];
    if (!type || type === 'all' || type === 'service_provider' || type === 'brazing_service') {
      try {
        const BrazingService = require('../models/BrazingService');
        const serviceQuery = { status: 'active' };
        if (search) {
          serviceQuery.service_name = { $regex: search, $options: 'i' };
        }
        brazingServices = await BrazingService.find(serviceQuery)
          .populate('providerId', 'company_name business_type logo cover_image address is_verified owners phone')
          .sort({ createdAt: -1 })
          .limit(limit)
          .lean();
      } catch (e) {
        brazingServices = [];
      }
    }

    const serviceFeedItems = brazingServices.map(s => {
      const bp = s.providerId || {};
      const owners = bp.owners || [];
      const addr = bp.address || {};
      return {
        type: 'service',
        id: s._id,
        name: s.service_name,
        business_profile_id: bp._id || null,
        is_sponsored: false,
        sponsored_badge: null,
        promotion_campaign_id: null,
        priority_score: 0,
        category: {
          id: 'brazing',
          name: s.brazing_service_type || 'Brazing Service'
        },
        business: {
          id: bp._id || s.providerId,
          business_id: bp._id || s.providerId,
          business_profile_id: bp._id || null,
          name: bp.company_name || 'Service Provider',
          type: bp.business_type || 'brazing_service',
          vendor_type: bp.business_type || 'brazing_service',
          verified: bp.is_verified || false,
          logo: bp.logo || owners[0]?.photo || null,
          cover_image: bp.cover_image || null,
          owners,
          contact: {
            phone: owners[0]?.phone || bp.phone || null,
            whatsapp: owners[0]?.whatsapp || owners[0]?.phone || bp.phone || null
          }
        },
        location: {
          state: addr?.state || 'Rajasthan',
          district: addr?.district || addr?.city || 'Jaipur',
          area: addr?.area || 'Industrial Area'
        },
        main_image: s.cover_image || s.images?.[0] || null,
        images: s.images || [],
        post: {
          title: s.service_name,
          description: s.description || ''
        },
        commercial: {
          price: s.service_price || s.price || s.rate || 0,
          currency: 'INR',
          unit: s.pricing_unit || 'Per Blade'
        }
      };
    });

    const combinedItems = [...items, ...serviceFeedItems];

    return res.status(200).json({
      success: true,
      message: 'Feed retrieved successfully',
      data: {
        items: combinedItems
      },
      errors: null,
      meta: {
        pagination: {
          current_page: parseInt(page),
          per_page: limit,
          total: total + serviceFeedItems.length,
          last_page: Math.ceil((total + serviceFeedItems.length) / limit)
        }
      }
    });

  } catch (err) {
    next(err);
  }
};
