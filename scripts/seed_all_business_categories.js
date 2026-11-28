const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const MiningCategory = require('../src/models/MiningCategory');
const ManufacturerCategory = require('../src/models/ManufacturerCategory');
const ShowroomProductType = require('../src/models/ShowroomProductType');
const TraderCategory = require('../src/models/TraderCategory');

const manufacturerCategories = [
  {
    name: 'Granite Slabs & Tiles Processing',
    slug: 'granite-slabs-tiles',
    description: 'Precision cut and polished multi-blade and gangsaw granite slabs, calibrated floor tiles, and cut-to-size steps.',
    image: 'https://pub-8d7237dfc89b40bfb4e6ab2aeeeb1ab5.r2.dev/categories/granite-mfg.jpg',
    sort_order: 1,
    status: 'active'
  },
  {
    name: 'Marble Gangsaw & Polishing Units',
    slug: 'marble-gangsaw-polishing',
    description: 'Bookmatched imported and Indian marble slabs, resin-line epoxy reinforcement, and CNC waterjet border inlays.',
    image: 'https://pub-8d7237dfc89b40bfb4e6ab2aeeeb1ab5.r2.dev/categories/marble-mfg.jpg',
    sort_order: 2,
    status: 'active'
  },
  {
    name: 'Sandstone Paving & Architectural Elements',
    slug: 'sandstone-paving-elements',
    description: 'Calibrated exterior paving, tumbled flagstones, hand-chiseled wall copings, palisades, and custom CNC stone jalis.',
    image: 'https://pub-8d7237dfc89b40bfb4e6ab2aeeeb1ab5.r2.dev/categories/sandstone-mfg.jpg',
    sort_order: 3,
    status: 'active'
  },
  {
    name: 'Kota Stone & Limestone Processing',
    slug: 'kota-stone-processing',
    description: 'Mirror polished, honed, water-repellent, and rough surface Kota stone tiles with machine-cut calibrated edges.',
    image: 'https://pub-8d7237dfc89b40bfb4e6ab2aeeeb1ab5.r2.dev/categories/kotastone-mfg.jpg',
    sort_order: 4,
    status: 'active'
  },
  {
    name: 'Quartz, Engineered & Nano Glass',
    slug: 'quartz-engineered-stone',
    description: 'High-density composite quartz slabs, scratch-resistant kitchen countertops, and stain-proof sintered porcelain surfaces.',
    image: 'https://pub-8d7237dfc89b40bfb4e6ab2aeeeb1ab5.r2.dev/categories/quartz-mfg.jpg',
    sort_order: 5,
    status: 'active'
  },
  {
    name: 'Slate & Natural Wall Cladding',
    slug: 'slate-cladding-ledgestone',
    description: 'Split-face wall ledgestones, 3D stacked stone veneer strips, rustic slate wall panels, and flexible stone sheets.',
    image: 'https://pub-8d7237dfc89b40bfb4e6ab2aeeeb1ab5.r2.dev/categories/slate-mfg.jpg',
    sort_order: 6,
    status: 'active'
  }
];

const showroomCategories = [
  {
    name: 'Luxury Marble Gallery',
    slug: 'luxury-marble-gallery',
    description: 'Italian Statuario, Botticino, Onyx, Makrana White, and exotic translucent stone slabs displayed in lighting galleries.',
    image: 'https://pub-8d7237dfc89b40bfb4e6ab2aeeeb1ab5.r2.dev/categories/marble-showroom.jpg',
    sort_order: 1,
    status: 'active'
  },
  {
    name: 'Premium Granite Display Center',
    slug: 'premium-granite-display',
    description: 'Black Galaxy, Tan Brown, Colonial White, and leather-finish South Indian & North Indian granite displays.',
    image: 'https://pub-8d7237dfc89b40bfb4e6ab2aeeeb1ab5.r2.dev/categories/granite-showroom.jpg',
    sort_order: 2,
    status: 'active'
  },
  {
    name: 'Kitchen Countertops & Vanity Studios',
    slug: 'kitchen-countertops-vanities',
    description: 'Pre-moulded quartz, quartzite, granite, and porcelain kitchen counter slabs with laser sink cutouts and bevelled edges.',
    image: 'https://pub-8d7237dfc89b40bfb4e6ab2aeeeb1ab5.r2.dev/categories/countertop-showroom.jpg',
    sort_order: 3,
    status: 'active'
  },
  {
    name: 'Exterior Pavers & Garden Stones',
    slug: 'exterior-pavers-garden',
    description: 'Non-slip sandstone pavers, basalt cobblestones, step treads, swimming pool copings, and stone garden furniture.',
    image: 'https://pub-8d7237dfc89b40bfb4e6ab2aeeeb1ab5.r2.dev/categories/paver-showroom.jpg',
    sort_order: 4,
    status: 'active'
  },
  {
    name: 'Architectural Stone & Wall Cladding',
    slug: 'architectural-stone-cladding',
    description: 'Feature wall stone murals, 3D stone mosaic panels, travertine elevation tiles, and carved fireplace mantels.',
    image: 'https://pub-8d7237dfc89b40bfb4e6ab2aeeeb1ab5.r2.dev/categories/cladding-showroom.jpg',
    sort_order: 5,
    status: 'active'
  }
];

const traderCategories = [
  {
    name: 'Bulk Granite & Rough Slabs Trading',
    slug: 'bulk-granite-rough-slabs',
    description: 'Wholesale sourcing, full-truckload (FTL) supply, and regional distribution of unprocessed and commercial granite lots.',
    image: 'https://pub-8d7237dfc89b40bfb4e6ab2aeeeb1ab5.r2.dev/categories/granite-trading.jpg',
    sort_order: 1,
    status: 'active'
  },
  {
    name: 'Marble & Composite Slabs Distribution',
    slug: 'marble-composite-distribution',
    description: 'Stockists, dealer distribution, and consignments for Indian marble, imported composite marble, and artificial stone.',
    image: 'https://pub-8d7237dfc89b40bfb4e6ab2aeeeb1ab5.r2.dev/categories/marble-trading.jpg',
    sort_order: 2,
    status: 'active'
  },
  {
    name: 'Sandstone & Kota Stone Wholesale',
    slug: 'sandstone-kota-wholesale',
    description: 'Direct quarry-rate bulk consignments of blue Kota stone flooring, Mandana red stone, and Raj Green sandstone pavers.',
    image: 'https://pub-8d7237dfc89b40bfb4e6ab2aeeeb1ab5.r2.dev/categories/kotastone-trading.jpg',
    sort_order: 3,
    status: 'active'
  },
  {
    name: 'Export Stone Trading & Global Logistics',
    slug: 'export-stone-trading',
    description: 'Port-ready container stuffing, sea-worthy wooden crate packing, FOB/CIF international trading, and documentation.',
    image: 'https://pub-8d7237dfc89b40bfb4e6ab2aeeeb1ab5.r2.dev/categories/export-trading.jpg',
    sort_order: 4,
    status: 'active'
  },
  {
    name: 'Commercial Cut-to-Size Project Supply',
    slug: 'commercial-project-supply',
    description: 'Large-scale EPC project fulfillment, infrastructure flooring, metro station cladding, and government tender stone supply.',
    image: 'https://pub-8d7237dfc89b40bfb4e6ab2aeeeb1ab5.r2.dev/categories/project-trading.jpg',
    sort_order: 5,
    status: 'active'
  }
];

async function seedAll() {
  const uri = process.env.MONGO_URI;
  if (!uri) {
    console.error('MONGO_URI is missing');
    process.exit(1);
  }
  await mongoose.connect(uri);
  console.log('Connected to MongoDB');

  for (const cat of manufacturerCategories) {
    await ManufacturerCategory.findOneAndUpdate(
      { slug: cat.slug },
      { $set: cat },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  }
  console.log('Seeded Manufacturer Categories:', await ManufacturerCategory.countDocuments());

  for (const cat of showroomCategories) {
    await ShowroomProductType.findOneAndUpdate(
      { slug: cat.slug },
      { $set: cat },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  }
  console.log('Seeded Showroom Categories/Product Types:', await ShowroomProductType.countDocuments());

  for (const cat of traderCategories) {
    await TraderCategory.findOneAndUpdate(
      { slug: cat.slug },
      { $set: cat },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  }
  console.log('Seeded Trader Categories:', await TraderCategory.countDocuments());

  await mongoose.disconnect();
  console.log('All 4 categories seeded successfully!');
}

seedAll().catch(err => {
  console.error('Seed error:', err);
  process.exit(1);
});
