const mongoose = require('mongoose');

const uri = process.env.MONGODB_URI || 'mongodb://root:Xs7JNmryPfFeI9L9bMz3hzcGSmrf6UFU95j69CMfp1E5xPRcKgnXgNriZW1zFIwn@200.97.172.161:2481/?directConnection=true';

async function seedPromotions() {
  await mongoose.connect(uri);
  const db = mongoose.connection.db;

  const businesses = await db.collection('businessprofiles').find({}).limit(5).toArray();
  const products = await db.collection('products').find({}).limit(5).toArray();
  const admin = await db.collection('users').findOne({ role: 'admin' });

  if (!businesses.length || !products.length || !admin) {
    console.error('Prerequisites not found: businesses, products, or admin missing');
    process.exit(1);
  }

  // 1. Seed Packages
  const packagesData = [
    {
      package_name: 'Feed Ad Spotlight (7 Days)',
      promotion_type: 'feed',
      duration_days: 7,
      price: 1999,
      impressions_included: 25000,
      priority_weight: 15,
      features: ['Top of Explore Feed', 'Sponsored Label', 'Direct WhatsApp CTA', 'Real-time Impressions Tracking'],
      status: 'active',
      display_order: 1,
      createdAt: new Date(),
      updatedAt: new Date()
    },
    {
      package_name: 'Feed Ad Mega Blast (15 Days)',
      promotion_type: 'feed',
      duration_days: 15,
      price: 3999,
      impressions_included: 60000,
      priority_weight: 25,
      features: ['Guaranteed Feed High Slot', 'Geo-Targeted State/City', 'Detailed Click Analytics', 'Verified Seller Badge'],
      status: 'active',
      display_order: 2,
      createdAt: new Date(),
      updatedAt: new Date()
    },
    {
      package_name: 'Feed Ad Domination (30 Days)',
      promotion_type: 'feed',
      duration_days: 30,
      price: 6999,
      impressions_included: 150000,
      priority_weight: 40,
      features: ['Unrestricted Feed Display', 'Pan-India Reach', 'Dedicated Supplier Spotlight', 'Lead Conversion Dashboard'],
      status: 'active',
      display_order: 3,
      createdAt: new Date(),
      updatedAt: new Date()
    },
    {
      package_name: 'Verified Supplier Listing Boost (15 Days)',
      promotion_type: 'listing',
      duration_days: 15,
      price: 2499,
      impressions_included: 35000,
      priority_weight: 20,
      features: ['Top Rank in Directory', 'Gold Badge', 'Buyer Inquiries Priority'],
      status: 'active',
      display_order: 4,
      createdAt: new Date(),
      updatedAt: new Date()
    }
  ];

  await db.collection('promotionpackages').deleteMany({});
  const insertedPkgs = await db.collection('promotionpackages').insertMany(packagesData);
  console.log('Inserted packages:', insertedPkgs.insertedCount);

  const pkgList = await db.collection('promotionpackages').find({}).toArray();
  const feedPkg1 = pkgList[0];
  const feedPkg2 = pkgList[1];
  const feedPkg3 = pkgList[2];
  const listPkg = pkgList[3];

  // 2. Seed Campaigns
  const now = new Date();
  const campaignsData = [
    {
      campaign_id: 'CAMP-FEED-1001',
      manufacturer_id: businesses[0]._id,
      userId: admin._id,
      product_id: products[0]._id,
      package_id: feedPkg2._id,
      campaign_type: 'feed',
      campaign_name: 'Black Galaxy Gangsaw Slabs - Nationwide Feed Blast',
      campaign_status: 'active',
      start_date: new Date(now.getTime() - 4 * 24 * 60 * 60 * 1000),
      end_date: new Date(now.getTime() + 11 * 24 * 60 * 60 * 1000),
      duration_days: 15,
      target_type: 'all_india',
      targeting_configuration: { all_india: true, states: [], districts: [], cities: [] },
      subtotal: 3999,
      gst_rate: 18,
      gst_amount: 719.82,
      total_amount: 4718.82,
      daily_budget: 266.6,
      priority_score: 25,
      impressions_count: 28450,
      clicks_count: 1420,
      createdAt: new Date(now.getTime() - 4 * 24 * 60 * 60 * 1000),
      updatedAt: now
    },
    {
      campaign_id: 'CAMP-FEED-1002',
      manufacturer_id: businesses[1]._id,
      userId: admin._id,
      product_id: products[1]._id,
      package_id: feedPkg1._id,
      campaign_type: 'feed',
      campaign_name: 'Tan Brown Rough Quarry Blocks - Rajasthan & Gujarat Feed Ad',
      campaign_status: 'active',
      start_date: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000),
      end_date: new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000),
      duration_days: 7,
      target_type: 'states',
      targeting_configuration: { all_india: false, states: ['Rajasthan', 'Gujarat'], districts: [], cities: [] },
      subtotal: 1999,
      gst_rate: 18,
      gst_amount: 359.82,
      total_amount: 2358.82,
      daily_budget: 285.57,
      priority_score: 15,
      impressions_count: 11200,
      clicks_count: 680,
      createdAt: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000),
      updatedAt: now
    },
    {
      campaign_id: 'CAMP-FEED-1003',
      manufacturer_id: businesses[2]._id,
      userId: admin._id,
      product_id: products[2]._id,
      package_id: feedPkg3._id,
      campaign_type: 'feed',
      campaign_name: 'Kashmir White High-Polish - North India Builder Feed Spotlight',
      campaign_status: 'paused',
      start_date: new Date(now.getTime() - 8 * 24 * 60 * 60 * 1000),
      end_date: new Date(now.getTime() + 22 * 24 * 60 * 60 * 1000),
      duration_days: 30,
      target_type: 'states',
      targeting_configuration: { all_india: false, states: ['Delhi', 'Haryana', 'Uttar Pradesh'], districts: [], cities: [] },
      subtotal: 6999,
      gst_rate: 18,
      gst_amount: 1259.82,
      total_amount: 8258.82,
      daily_budget: 233.3,
      priority_score: 40,
      impressions_count: 46200,
      clicks_count: 2110,
      createdAt: new Date(now.getTime() - 8 * 24 * 60 * 60 * 1000),
      updatedAt: now
    },
    {
      campaign_id: 'CAMP-LIST-1004',
      manufacturer_id: businesses[3]._id,
      userId: admin._id,
      product_id: null,
      package_id: listPkg._id,
      campaign_type: 'listing',
      campaign_name: 'Jhalani Stone Trading - Featured Supplier Directory Boost',
      campaign_status: 'active',
      start_date: new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000),
      end_date: new Date(now.getTime() + 10 * 24 * 60 * 60 * 1000),
      duration_days: 15,
      target_type: 'all_india',
      targeting_configuration: { all_india: true, states: [], districts: [], cities: [] },
      subtotal: 2499,
      gst_rate: 18,
      gst_amount: 449.82,
      total_amount: 2948.82,
      daily_budget: 166.6,
      priority_score: 20,
      impressions_count: 19800,
      clicks_count: 940,
      createdAt: new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000),
      updatedAt: now
    }
  ];

  await db.collection('promotioncampaigns').deleteMany({});
  const insertedCamps = await db.collection('promotioncampaigns').insertMany(campaignsData);
  console.log('Inserted campaigns:', insertedCamps.insertedCount);

  // 3. Seed Orders
  const insertedCampList = await db.collection('promotioncampaigns').find({}).toArray();
  const ordersData = insertedCampList.map((c, i) => ({
    order_number: 'ORD-PROMO-' + (2026001 + i),
    userId: c.userId,
    manufacturer_id: c.manufacturer_id,
    campaign_id: c._id,
    package_id: c.package_id,
    subtotal: c.subtotal,
    gst_rate: c.gst_rate,
    gst_amount: c.gst_amount,
    total_amount: c.total_amount,
    payment_method: 'online',
    order_status: 'completed',
    payment_status: 'paid',
    paid_at: c.start_date,
    createdAt: c.createdAt,
    updatedAt: now
  }));

  await db.collection('promotionorders').deleteMany({});
  const insertedOrders = await db.collection('promotionorders').insertMany(ordersData);
  console.log('Inserted orders:', insertedOrders.insertedCount);

  // Mark products as promoted
  await db.collection('products').updateOne({ _id: products[0]._id }, { $set: { is_promoted: true, promotion_priority: 25 } });
  await db.collection('products').updateOne({ _id: products[1]._id }, { $set: { is_promoted: true, promotion_priority: 15 } });

  console.log('Promotion database seeded successfully!');
  process.exit(0);
}

seedPromotions().catch(err => {
  console.error(err);
  process.exit(1);
});

