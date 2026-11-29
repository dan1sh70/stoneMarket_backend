const BusinessProfile = require('../models/BusinessProfile');
const Product = require('../models/Product');
const { successResponse, errorResponse } = require('../utils/apiResponse');

exports.getBusinessProfile = async (req, res, next) => {
  try {
    const profile = await BusinessProfile.findById(req.params.id)
      .populate('service_categories', 'name slug icon')
      .populate('granite_colors', 'name hex')
      .lean();

    if (!profile || profile.status !== 'active') {
      return errorResponse(res, 'Business not found or inactive', null, 404);
    }

    // Determine type to fetch related products or services if necessary
    // Here we fetch their products if they are product-based
    let products = [];
    if (['mining', 'manufacturer', 'showroom', 'trader'].includes(profile.business_type)) {
      const Vendor = require('../models/Vendor');
      const vendor = await Vendor.findOne({ userId: profile.userId });
      
      const productOrConditions = [
        { businessProfileId: profile._id },
        ...(vendor ? [{ vendorId: vendor._id }] : [])
      ];

      products = await Product.find({
        $or: productOrConditions,
        status: 'active'
      }).limit(10).lean();
    }

    const publicProfile = {
      id: profile._id,
      name: profile.company_name,
      type: profile.business_type,
      location: profile.address,
      about: profile.company_details,
      logo: profile.logo || profile.owners?.[0]?.photo || null,
      cover_image: profile.cover_image || null,
      cover_images: profile.cover_image ? [profile.cover_image] : (profile.cover_images || []),
      gallery_photos: profile.gallery_photos || [],
      gallery_videos: profile.gallery_videos || [],
      contact: {
        phone: profile.owners?.[0]?.phone,
        whatsapp: profile.owners?.[0]?.whatsapp,
      },
      services: profile.service_categories,
      products: products.map(p => ({
        id: p._id,
        name: p.name,
        price: p.priceRange?.min || p.price || p.selling_price,
        unit: p.priceRange?.unit || p.pricing_unit,
        image: p.cover_image || p.images?.[0]
      })),
      verified: true
    };

    return successResponse(res, 'Business profile retrieved', publicProfile);
  } catch (err) {
    next(err);
  }
};
