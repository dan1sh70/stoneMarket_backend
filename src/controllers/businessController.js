const BusinessProfile = require('../models/BusinessProfile');
const Product = require('../models/Product');
const { successResponse, errorResponse } = require('../utils/apiResponse');

exports.getBusinessProfile = async (req, res, next) => {
  try {
    const profile = await BusinessProfile.findById(req.params.id)
      .populate('service_categories', 'name slug icon')
      .populate('granite_colors', 'name hex')
      .populate('userId', 'mobile phone email')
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

    const owners = (profile.owners || []).map(o => ({
      _id: o._id,
      name: o.name,
      designation: o.designation,
      phone: o.phone,
      whatsapp: o.whatsapp,
      photo: o.photo,
      is_primary: o.is_primary
    }));

    const fallbackPhone = profile.owners?.[0]?.phone || profile.phone || profile.userId?.mobile || profile.userId?.phone || null;
    const fallbackWhatsapp = profile.owners?.[0]?.whatsapp || profile.whatsapp || fallbackPhone;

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
      owners,
      contact: {
        phone: fallbackPhone,
        whatsapp: fallbackWhatsapp,
      },
      established_year: profile.established_year || null,
      gst_number: profile.gst_number || null,
      iec_number: profile.iec_number || null,
      ec_number: profile.ec_number || null,
      premises_status: profile.premises_status || null,
      factory_type: profile.factory_type || null,
      factory_timings: profile.factory_timings || null,
      working_hours: profile.working_hours || null,
      monthly_capacity: profile.monthly_capacity || null,
      machines: profile.machines || [],
      granite_colors: profile.granite_colors || [],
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
