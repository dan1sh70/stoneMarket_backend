const mongoose = require('mongoose');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const MiningCategory = require('../src/models/MiningCategory');

const miningCategories = [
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

async function seed() {
  const uri = process.env.MONGO_URI;
  if (!uri) {
    console.error('MONGO_URI is missing from environment');
    process.exit(1);
  }

  await mongoose.connect(uri);
  console.log('Connected to MongoDB');

  for (const cat of miningCategories) {
    await MiningCategory.findOneAndUpdate(
      { slug: cat.slug },
      { $set: cat },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    console.log(`Upserted category: ${cat.name} (${cat.slug})`);
  }

  const count = await MiningCategory.countDocuments();
  console.log(`Total Mining Categories in DB: ${count}`);

  const active = await MiningCategory.find({ status: 'active' }).sort({ sort_order: 1 }).lean();
  console.log('Active categories:', active.map(c => ({ name: c.name, slug: c.slug, sort_order: c.sort_order })));

  await mongoose.disconnect();
  console.log('Done!');
}

seed().catch(err => {
  console.error('Seed error:', err);
  process.exit(1);
});
