const fs = require('fs');
const path = require('path');

const collectionPath = path.resolve(__dirname, '../Auth_Registration_Postman_Collection.json');
const coll = JSON.parse(fs.readFileSync(collectionPath, 'utf8'));

// 1. Prepare the Super Admin Categories CRUD folder
const superAdminCategoriesFolder = {
  name: "Super Admin - Product Categories Management (Mining, Manufacturer, Showroom, Trader)",
  description: "Comprehensive CRUD endpoints for pre-defining and managing product categories across Mining, Manufacturer, Showroom, and Trader business segments.",
  item: [
    {
      name: "List All Categories (Grouped by Segment)",
      request: {
        method: "GET",
        header: [
          { key: "Authorization", value: "Bearer {{token}}", type: "text" }
        ],
        url: {
          raw: "{{baseUrl}}/api/admin/super/categories",
          host: ["{{baseUrl}}"],
          path: ["api", "admin", "super", "categories"]
        },
        description: "Returns grouped categories across all segments: miningCategories, manufacturerCategories, showroomCategories, traderCategories, serviceCategories, mainCategories."
      }
    },
    {
      name: "List Mining Categories (Filtered by Type)",
      request: {
        method: "GET",
        header: [
          { key: "Authorization", value: "Bearer {{token}}", type: "text" }
        ],
        url: {
          raw: "{{baseUrl}}/api/admin/super/categories?type=mining",
          host: ["{{baseUrl}}"],
          path: ["api", "admin", "super", "categories"],
          query: [{ key: "type", value: "mining" }]
        },
        description: "Fetches active and inactive Mining categories (quarries, raw blocks)."
      }
    },
    {
      name: "List Manufacturer Categories (Filtered by Type)",
      request: {
        method: "GET",
        header: [
          { key: "Authorization", value: "Bearer {{token}}", type: "text" }
        ],
        url: {
          raw: "{{baseUrl}}/api/admin/super/categories?type=manufacturer",
          host: ["{{baseUrl}}"],
          path: ["api", "admin", "super", "categories"],
          query: [{ key: "type", value: "manufacturer" }]
        },
        description: "Fetches active and inactive Manufacturer categories (processing units, gangsaw slabs, tiles)."
      }
    },
    {
      name: "List Showroom Product Types (Filtered by Type)",
      request: {
        method: "GET",
        header: [
          { key: "Authorization", value: "Bearer {{token}}", type: "text" }
        ],
        url: {
          raw: "{{baseUrl}}/api/admin/super/categories?type=showroom",
          host: ["{{baseUrl}}"],
          path: ["api", "admin", "super", "categories"],
          query: [{ key: "type", value: "showroom" }]
        },
        description: "Fetches active and inactive Showroom product types / categories (galleries, counters, displays)."
      }
    },
    {
      name: "List Trader Categories (Filtered by Type)",
      request: {
        method: "GET",
        header: [
          { key: "Authorization", value: "Bearer {{token}}", type: "text" }
        ],
        url: {
          raw: "{{baseUrl}}/api/admin/super/categories?type=trader",
          host: ["{{baseUrl}}"],
          path: ["api", "admin", "super", "categories"],
          query: [{ key: "type", value: "trader" }]
        },
        description: "Fetches active and inactive Trader categories (bulk trading, merchant supply, export)."
      }
    },
    {
      name: "Create Category (Mining)",
      request: {
        method: "POST",
        header: [
          { key: "Authorization", value: "Bearer {{token}}", type: "text" },
          { key: "Content-Type", value: "application/json", type: "text" }
        ],
        body: {
          mode: "raw",
          raw: JSON.stringify({
            name: "Onyx & Exotic Quartzite Mining",
            slug: "onyx-exotic-quartzite-mining",
            description: "Translucent onyx and crystal quartzite rough blocks quarried from specialized deposits.",
            type: "mining",
            sort_order: 8,
            status: "active"
          }, null, 2),
          options: { raw: { language: "json" } }
        },
        url: {
          raw: "{{baseUrl}}/api/admin/super/categories",
          host: ["{{baseUrl}}"],
          path: ["api", "admin", "super", "categories"]
        }
      }
    },
    {
      name: "Create Category (Manufacturer)",
      request: {
        method: "POST",
        header: [
          { key: "Authorization", value: "Bearer {{token}}", type: "text" },
          { key: "Content-Type", value: "application/json", type: "text" }
        ],
        body: {
          mode: "raw",
          raw: JSON.stringify({
            name: "CNC 3D Wall Cladding & Jali Carving",
            slug: "cnc-3d-wall-cladding-jali",
            description: "Architectural 3D stone murals, CNC waterjet inlays, and customized marble screens.",
            type: "manufacturer",
            sort_order: 7,
            status: "active"
          }, null, 2),
          options: { raw: { language: "json" } }
        },
        url: {
          raw: "{{baseUrl}}/api/admin/super/categories",
          host: ["{{baseUrl}}"],
          path: ["api", "admin", "super", "categories"]
        }
      }
    },
    {
      name: "Create Category (Showroom)",
      request: {
        method: "POST",
        header: [
          { key: "Authorization", value: "Bearer {{token}}", type: "text" },
          { key: "Content-Type", value: "application/json", type: "text" }
        ],
        body: {
          mode: "raw",
          raw: JSON.stringify({
            name: "Porcelain & Sintered Stone Gallery",
            slug: "porcelain-sintered-stone-gallery",
            description: "Large format sintered stone and porcelain slab studio with bookmatched patterns.",
            type: "showroom",
            sort_order: 6,
            status: "active"
          }, null, 2),
          options: { raw: { language: "json" } }
        },
        url: {
          raw: "{{baseUrl}}/api/admin/super/categories",
          host: ["{{baseUrl}}"],
          path: ["api", "admin", "super", "categories"]
        }
      }
    },
    {
      name: "Create Category (Trader)",
      request: {
        method: "POST",
        header: [
          { key: "Authorization", value: "Bearer {{token}}", type: "text" },
          { key: "Content-Type", value: "application/json", type: "text" }
        ],
        body: {
          mode: "raw",
          raw: JSON.stringify({
            name: "Infrastructure & Paving Project Sourcing",
            slug: "infrastructure-paving-project-sourcing",
            description: "Bulk supply partner for highways, airports, smart city paving, and government contracts.",
            type: "trader",
            sort_order: 6,
            status: "active"
          }, null, 2),
          options: { raw: { language: "json" } }
        },
        url: {
          raw: "{{baseUrl}}/api/admin/super/categories",
          host: ["{{baseUrl}}"],
          path: ["api", "admin", "super", "categories"]
        }
      }
    },
    {
      name: "Update Category by ID",
      request: {
        method: "PUT",
        header: [
          { key: "Authorization", value: "Bearer {{token}}", type: "text" },
          { key: "Content-Type", value: "application/json", type: "text" }
        ],
        body: {
          mode: "raw",
          raw: JSON.stringify({
            name: "Granite Quarrying & Rough Blocks (Updated)",
            slug: "granite-quarrying-blocks",
            description: "Updated description for premier rough and gangsaw granite blocks.",
            type: "mining",
            sort_order: 1,
            status: "active"
          }, null, 2),
          options: { raw: { language: "json" } }
        },
        url: {
          raw: "{{baseUrl}}/api/admin/super/categories/{{category_id}}",
          host: ["{{baseUrl}}"],
          path: ["api", "admin", "super", "categories", "{{category_id}}"]
        }
      }
    },
    {
      name: "Delete Category by ID",
      request: {
        method: "DELETE",
        header: [
          { key: "Authorization", value: "Bearer {{token}}", type: "text" }
        ],
        url: {
          raw: "{{baseUrl}}/api/admin/super/categories/{{category_id}}?type=mining",
          host: ["{{baseUrl}}"],
          path: ["api", "admin", "super", "categories", "{{category_id}}"],
          query: [{ key: "type", value: "mining" }]
        }
      }
    }
  ]
};

// 2. Prepare Public Discovery Categories requests
const publicDiscoveryCategoryRequests = [
  {
    name: "Get Public Mining Categories",
    request: {
      method: "GET",
      url: {
        raw: "{{baseUrl}}/api/mining/categories",
        host: ["{{baseUrl}}"],
        path: ["api", "mining", "categories"]
      },
      description: "Returns all active mining categories available for vendor selection during product upload."
    }
  },
  {
    name: "Get Public Manufacturer Categories",
    request: {
      method: "GET",
      url: {
        raw: "{{baseUrl}}/api/manufacturers/categories",
        host: ["{{baseUrl}}"],
        path: ["api", "manufacturers", "categories"]
      },
      description: "Returns all active manufacturer categories available for vendor selection during product upload."
    }
  },
  {
    name: "Get Public Showroom Categories / Product Types",
    request: {
      method: "GET",
      url: {
        raw: "{{baseUrl}}/api/showrooms/categories",
        host: ["{{baseUrl}}"],
        path: ["api", "showrooms", "categories"]
      },
      description: "Returns all active showroom categories available for vendor selection during product upload."
    }
  },
  {
    name: "Get Public Trader Categories",
    request: {
      method: "GET",
      url: {
        raw: "{{baseUrl}}/api/traders/categories",
        host: ["{{baseUrl}}"],
        path: ["api", "traders", "categories"]
      },
      description: "Returns all active trader categories available for vendor selection during product upload."
    }
  }
];

// Helper to update body of requests in collection
function updateProductUploadBodies(items) {
  for (const item of items) {
    // 1. Manufacturer Create Product
    if (item.name === "Create Product (Step 1-4 Wizard)") {
      try {
        const rawBody = JSON.parse(item.request.body.raw);
        rawBody.category = "Granite Slabs & Tiles Processing";
        rawBody.category_slug = "granite-slabs-tiles";
        rawBody.categories = ["Granite Slabs & Tiles Processing", "Processing Factories"];
        item.request.body.raw = JSON.stringify(rawBody, null, 2);
      } catch (e) {}
    }

    // 2. Mining Create Product
    if (item.name === "Create Mining Block (4-Step Wizard)") {
      try {
        const rawBody = JSON.parse(item.request.body.raw);
        rawBody.category = "Granite Quarrying & Blocks";
        rawBody.category_slug = "granite-quarrying-blocks";
        rawBody.categories = ["Granite Quarrying & Blocks", "Rough Blocks", "Mining"];
        item.request.body.raw = JSON.stringify(rawBody, null, 2);
      } catch (e) {}
    }

    // 3. Showroom Create Product
    if (item.name === "Create Product (4-Step Wizard)" && item.request?.url?.path?.includes("showroom")) {
      try {
        const rawBody = JSON.parse(item.request.body.raw);
        rawBody.category = "Premium Granite Display Center";
        rawBody.category_slug = "premium-granite-display";
        rawBody.categories = ["Premium Granite Display Center", "Godown & Showrooms"];
        item.request.body.raw = JSON.stringify(rawBody, null, 2);
      } catch (e) {}
    }

    if (item.item) {
      updateProductUploadBodies(item.item);
    }
  }
}

// 4. Create Universal Products Upload with Categories Attached (under Universal Catalogue or root)
const productsWithCategoryFolder = {
  name: "Product Upload with Categories Attached (Mining, Manufacturer, Showroom, Trader)",
  description: "End-to-end endpoints demonstrating product upload with pre-defined admin categories (category name, slug, and categories array) attached.",
  item: [
    {
      name: "1. Upload Product - Mining (Category Attached)",
      request: {
        method: "POST",
        header: [
          { key: "Authorization", value: "Bearer {{token}}", type: "text" },
          { key: "Content-Type", value: "application/json", type: "text" }
        ],
        body: {
          mode: "raw",
          raw: JSON.stringify({
            name: "Black Galaxy Quarry Rough Block #01",
            color_name: "Black Galaxy",
            material: "Granite",
            category: "Granite Quarrying & Blocks",
            category_slug: "granite-quarrying-blocks",
            categories: ["Granite Quarrying & Blocks", "Rough Stone Blocks"],
            description: "Direct quarry extraction rough gangsaw-size block with golden flecks.",
            selling_price: 35000,
            pricing_unit: "CU.MTR",
            block_dimensions: {
              length: 10,
              width: 5,
              height: 5,
              dimension_unit: "FEET"
            },
            finish: "Natural Block",
            quality: "Export Grade",
            pattern: "Galaxy",
            available_stock: 25,
            stock_unit: "BLOCK",
            weight: 24,
            weight_unit: "TON",
            country_of_origin: "India",
            miningLocation: "Chimakurthy, Andhra Pradesh",
            min_order_quantity: 1,
            publishing_status: "published",
            status: "active"
          }, null, 2),
          options: { raw: { language: "json" } }
        },
        url: {
          raw: "{{baseUrl}}/api/mining/products",
          host: ["{{baseUrl}}"],
          path: ["api", "mining", "products"]
        }
      }
    },
    {
      name: "2. Upload Product - Manufacturer (Category Attached)",
      request: {
        method: "POST",
        header: [
          { key: "Authorization", value: "Bearer {{token}}", type: "text" },
          { key: "Content-Type", value: "application/json", type: "text" }
        ],
        body: {
          mode: "raw",
          raw: JSON.stringify({
            name: "Black Galaxy Mirror Polished Slabs",
            material: "Granite",
            category: "Granite Slabs & Tiles Processing",
            category_slug: "granite-slabs-tiles",
            categories: ["Granite Slabs & Tiles Processing", "Processing Factories"],
            description: "High-gloss mirror polished 18mm & 20mm gangsaw slabs processed at multi-blade factory.",
            images: [
              "https://pub-8d7237dfc89b40bfb4e6ab2aeeeb1ab5.r2.dev/categories/granite-mfg.jpg"
            ],
            cover_image: "https://pub-8d7237dfc89b40bfb4e6ab2aeeeb1ab5.r2.dev/categories/granite-mfg.jpg",
            pattern: "Galaxy",
            finish: "Polished",
            size: "10 × 6 FEET",
            thickness: "18 mm",
            quality: "Export Grade",
            country_of_origin: "India",
            selling_price: 185,
            pricing_unit: "Sq.ft",
            quantity: 4500,
            quantity_unit: "Sq.ft",
            available_stock: 4500,
            stock_unit: "Sq.ft",
            availability_status: "in_stock",
            publishing_status: "published",
            status: "active"
          }, null, 2),
          options: { raw: { language: "json" } }
        },
        url: {
          raw: "{{baseUrl}}/api/manufacturer/products",
          host: ["{{baseUrl}}"],
          path: ["api", "manufacturer", "products"]
        }
      }
    },
    {
      name: "3. Upload Product - Showroom (Category Attached)",
      request: {
        method: "POST",
        header: [
          { key: "Authorization", value: "Bearer {{token}}", type: "text" },
          { key: "Content-Type", value: "application/json", type: "text" }
        ],
        body: {
          mode: "raw",
          raw: JSON.stringify({
            name: "Italian Statuario White Marble Display Slab",
            material: "Marble",
            category: "Luxury Marble Gallery",
            category_slug: "luxury-marble-gallery",
            categories: ["Luxury Marble Gallery", "Godown & Showrooms"],
            short_description: "Exotic imported Statuario white bookmatched marble slab with dramatic grey veins.",
            description: "Premier Italian Statuario marble slab showcased in gallery lighting for luxury villas and penthouse flooring.",
            product_origin: "Carrara, Italy",
            images: [
              "https://pub-8d7237dfc89b40bfb4e6ab2aeeeb1ab5.r2.dev/categories/marble-showroom.jpg"
            ],
            cover_image: "https://pub-8d7237dfc89b40bfb4e6ab2aeeeb1ab5.r2.dev/categories/marble-showroom.jpg",
            pattern: "Bookmatch",
            finish: "High Gloss Polished",
            size: "9 × 5 FEET",
            thickness: "18 mm",
            quality: "Super Premium",
            selling_price: 650,
            pricing_unit: "Per Sq.ft",
            quantity: 1200,
            quantity_unit: "Sq.ft",
            available_stock: 1200,
            stock_unit: "Sq.ft",
            availability_status: "In Stock",
            publishing_status: "published",
            status: "active"
          }, null, 2),
          options: { raw: { language: "json" } }
        },
        url: {
          raw: "{{baseUrl}}/api/showroom/products",
          host: ["{{baseUrl}}"],
          path: ["api", "showroom", "products"]
        }
      }
    },
    {
      name: "4. Upload Product - Trader / Universal Products (Category Attached)",
      request: {
        method: "POST",
        header: [
          { key: "Authorization", value: "Bearer {{token}}", type: "text" },
          { key: "Content-Type", value: "application/json", type: "text" }
        ],
        body: {
          mode: "raw",
          raw: JSON.stringify({
            name: "Raj Green Natural Sandstone Paving Lots (Wholesale)",
            category: "Sandstone & Kota Stone Wholesale",
            category_slug: "sandstone-kota-wholesale",
            categories: ["Sandstone & Kota Stone Wholesale", "Stone Trader"],
            business_type: "trader",
            description: "Full truckload (FTL) commercial supply of calibrated Raj Green natural sandstone pavers for commercial landscaping.",
            priceRange: {
              min: 45,
              max: 65,
              unit: "Sq.ft",
              visible: true
            },
            specifications: [
              { key: "Material", value: "Sandstone" },
              { key: "Color", value: "Raj Green / Autumn Brown" },
              { key: "Surface", value: "Natural Riven / Calibrated Edge" }
            ],
            images: [
              "https://pub-8d7237dfc89b40bfb4e6ab2aeeeb1ab5.r2.dev/categories/kotastone-trading.jpg"
            ]
          }, null, 2),
          options: { raw: { language: "json" } }
        },
        url: {
          raw: "{{baseUrl}}/api/v1/products",
          host: ["{{baseUrl}}"],
          path: ["api", "v1", "products"]
        }
      }
    }
  ]
};

// Insert variables if not present
const requiredVars = [
  { key: "category_id", value: "6b0aecfcbad34790154a8f4d", type: "string" }
];
for (const v of requiredVars) {
  if (!coll.variable.some(existing => existing.key === v.key)) {
    coll.variable.push(v);
  }
}

// Update existing product wizard bodies
updateProductUploadBodies(coll.item);

// Add Super Admin Categories CRUD folder as top-level folder
// Remove existing if already present
coll.item = coll.item.filter(f => !f.name.includes("Product Categories Management") && !f.name.includes("Product Upload with Categories Attached"));

coll.item.unshift(superAdminCategoriesFolder);
coll.item.push(productsWithCategoryFolder);

// Also add public category discovery requests to Master Data or Home Aggregation
const masterDataFolder = coll.item.find(f => f.name === "Master Data");
if (masterDataFolder && masterDataFolder.item) {
  for (const req of publicDiscoveryCategoryRequests) {
    if (!masterDataFolder.item.some(it => it.name === req.name)) {
      masterDataFolder.item.push(req);
    }
  }
}

fs.writeFileSync(collectionPath, JSON.stringify(coll, null, 2), 'utf8');
console.log('Postman Collection updated successfully!');
console.log('Total items in collection now:', coll.item.length);
