const { GoogleGenAI } = require('@google/genai');
const Product = require('../models/Product');
const GraniteColor = require('../models/GraniteColor');
const AppConfig = require('../models/AppConfig');
const { calculateSlabRowArea, calculateParticularTotals } = require('./estimationService');

async function getAIClient() {
  let apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_VISION_API_KEY;
  try {
    const config = await AppConfig.findOne({ key: 'global_config' }).lean();
    if (config?.api_keys?.gemini_api_key) {
      apiKey = config.api_keys.gemini_api_key;
    } else if (config?.api_keys?.google_vision_api_key) {
      apiKey = config.api_keys.google_vision_api_key;
    }
  } catch (err) {
    // fallback to process.env
  }

  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({ apiKey });
}

/**
 * Clean and parse JSON from Markdown codeblocks if returned by AI
 */
function parseJsonFromText(text) {
  if (!text) return null;
  let cleaned = text.trim();
  if (cleaned.startsWith('```json')) {
    cleaned = cleaned.replace(/^```json\s*/i, '').replace(/\s*```$/, '');
  } else if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```\s*/, '').replace(/\s*```$/, '');
  }
  try {
    return JSON.parse(cleaned);
  } catch (err) {
    // Attempt relaxed parsing or regex extract
    const jsonMatch = cleaned.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
    if (jsonMatch) {
      try {
        return JSON.parse(jsonMatch[0]);
      } catch (e) {
        return null;
      }
    }
    return null;
  }
}

/**
 * -------------------------------------------------------------
 * 1. VISION MODEL A: STONE IMAGE RECOGNITION & CATALOGUE MATCHER
 * -------------------------------------------------------------
 */
async function matchStoneByImage({ base64Image, mimeType = 'image/jpeg', maxResults = 8 }) {
  const ai = await getAIClient();
  let analysis = null;
  let aiError = null;

  if (ai) {
    try {
      // Clean base64 input
      const cleanData = base64Image.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: cleanData
                }
              },
              {
                text: `You are an expert gemologist and natural stone specialist for the Indian Stone & Granite industry.
Analyze this stone image in detail and return ONLY a valid JSON object matching this schema:
{
  "stone_type": "Granite" | "Marble" | "Sandstone" | "Quartzite" | "Limestone" | "Slate" | "Travertine",
  "primary_color": "Dominant color e.g. Black, White, Green, Brown, Red, Beige",
  "secondary_colors": ["accent color 1", "accent color 2"],
  "texture_pattern": "Veined / Speckled / Flaked / Solid / Cloudy / Crystal",
  "commercial_names": ["Common Indian commercial stone names e.g. Black Galaxy, Makrana White, Tan Brown, Chima Pink, Lakha Red"],
  "finish": "Polished / Flamed / Honed / Leather / Bush Hammered",
  "recommended_applications": ["Flooring", "Countertops", "Wall Cladding", "Monuments", "Steps"]
}`
              }
            ]
          }
        ]
      });

      const parsed = parseJsonFromText(response.text);
      if (parsed) {
        analysis = parsed;
      }
    } catch (err) {
      console.warn('Gemini Vision analysis error:', err.message);
      aiError = err.message || 'Vision API call failed';
    }
  } else {
    aiError = 'No valid Gemini API key configured in Platform Settings or environment.';
  }

  // If AI analysis could not run due to missing/invalid API key, do NOT fabricate fake results
  if (!analysis) {
    return {
      visual_analysis: null,
      matches: [],
      matched_granite_colors: [],
      total_found: 0,
      ai_status: 'failed',
      error: aiError || 'Could not analyze stone image. Please configure a valid Gemini API key.'
    };
  }

  // Find matches from Database Products and Granite Colors based on authentic AI analysis
  const searchKeywords = [
    ...(analysis.commercial_names || []),
    analysis.primary_color,
    analysis.stone_type
  ].filter(Boolean);

  const regexConditions = searchKeywords.map(k => ({
    $or: [
      { name: { $regex: k, $options: 'i' } },
      { category: { $regex: k, $options: 'i' } },
      { graniteColors: { $regex: k, $options: 'i' } },
      { description: { $regex: k, $options: 'i' } }
    ]
  }));

  let matchedProducts = [];
  if (regexConditions.length > 0) {
    try {
      matchedProducts = await Product.find({
        $and: [
          { status: 'active' },
          { $or: regexConditions }
        ]
      })
        .populate('businessProfileId', 'company_name address rating is_verified')
        .populate('vendorId', 'businessName company_name address phone')
        .limit(maxResults)
        .lean();
    } catch (err) {
      console.warn('Product search error:', err.message);
      matchedProducts = [];
    }
  }

  // Also query GraniteColor master table
  let matchedGraniteColors = [];
  if (analysis.commercial_names && analysis.commercial_names.length > 0) {
    try {
      matchedGraniteColors = await GraniteColor.find({
        name: { $in: analysis.commercial_names.map(n => new RegExp(n, 'i')) }
      }).lean();
    } catch (e) {
      matchedGraniteColors = [];
    }
  }

  // Compute similarity score based on real name/attribute overlap
  const scoredMatches = matchedProducts.map((p, idx) => {
    let score = 75;
    const pName = (p.name || '').toLowerCase();
    const isExactName = (analysis.commercial_names || []).some(n => pName.includes(n.toLowerCase()));
    if (isExactName) score = 95 - (idx * 2);
    else if (pName.includes((analysis.primary_color || '').toLowerCase())) score = 85 - (idx * 3);

    const vendor = p.businessProfileId || p.vendorId;

    return {
      _id: p._id,
      name: p.name,
      category: p.category,
      priceRange: p.priceRange,
      price: p.price || p.selling_price || 0,
      pricing_unit: p.pricing_unit || 'Sq.ft',
      cover_image: p.cover_image || (p.images && p.images[0]) || null,
      images: p.images || [],
      supplier: vendor?.company_name || vendor?.businessName || 'Verified Supplier',
      location: vendor?.address?.district || vendor?.address?.state || 'Rajasthan',
      is_verified: vendor?.is_verified || false,
      similarity_score: Math.min(Math.max(score, 60), 99),
      match_type: isExactName ? 'Exact Match' : 'Nearby Match'
    };
  });

  return {
    visual_analysis: analysis,
    matches: scoredMatches,
    matched_granite_colors: matchedGraniteColors,
    total_found: scoredMatches.length,
    ai_status: 'success'
  };
}

/**
 * ------------------------------------------------------------------------
 * 2. VISION MODEL B: ESTIMATION DOCUMENT / MEASUREMENT SLIP OCR PARSER
 * ------------------------------------------------------------------------
 */
async function parseEstimateFromImage({ base64Image, mimeType = 'image/jpeg', estimateType = 'auto' }) {
  const ai = await getAIClient();
  let parsedResult = null;

  if (ai) {
    try {
      const prompt = `You are an automated document parsing engine for the Indian Natural Stone and Marble trade.
Inspect this handwritten or printed stone challan, ledger slip, or invoice note.

Determine if this is:
1. "slab" estimation (measurements of individual marble/granite slabs with serial number, length, and width)
2. "particular" estimation (itemized billing list with particular name, quantity, unit, and unit price)

Return ONLY valid JSON matching this schema:
{
  "detected_type": "slab" | "particular",
  "measurement_unit": "inch" | "cm" | "feet",
  "area_unit": "sqft" | "sqm",
  "unit_price": number (if detected on the slip),
  "customer_name": "Customer Name or Party Name if visible",
  "customer_mobile": "Phone number if visible",
  "slab_rows": [
    {
      "serial_number": 1,
      "length": number,
      "width": number
    }
  ],
  "particular_items": [
    {
      "serial_number": 1,
      "particular_name": "Item description e.g. Black Galaxy 18mm Slab, Moulding, Transport",
      "quantity": number,
      "unit": "sqft" | "sqm" | "ton" | "piece" | "running_feet",
      "unit_price": number
    }
  ],
  "notes": "Any other terms, challan numbers, or dates detected"
}`;

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: base64Image.replace(/^data:image\/[a-zA-Z]+;base64,/, '')
                }
              },
              { text: prompt }
            ]
          }
        ]
      });

      parsedResult = parseJsonFromText(response.text);
    } catch (err) {
      console.warn('Gemini Estimate OCR parsing error:', err.message);
    }
  }

  // If no AI client or parsing failed, return error response instead of fake mock measurements
  if (!parsedResult) {
    throw new Error('Unable to parse document via Vision OCR. Please check that a valid Gemini API Key is configured with generative language API permissions enabled.');
  }

  // Run through exact platform mathematical calculation engines
  if (parsedResult.detected_type === 'slab' && Array.isArray(parsedResult.slab_rows)) {
    const mUnit = parsedResult.measurement_unit || 'inch';
    const aUnit = parsedResult.area_unit || 'sqft';
    const uPrice = Number(parsedResult.unit_price) || 0;

    let totalArea = 0;
    const computedRows = parsedResult.slab_rows.map((r, i) => {
      const l = Number(r.length) || 0;
      const w = Number(r.width) || 0;
      const rowArea = calculateSlabRowArea(l, w, mUnit, aUnit);
      totalArea += rowArea;
      return {
        serial_number: r.serial_number || (i + 1),
        length: l,
        width: w,
        calculated_area: rowArea
      };
    });

    const roundedArea = Math.round(totalArea * 100) / 100;
    const totalAmount = Math.round(roundedArea * uPrice);

    return {
      type: 'slab',
      measurement_unit: mUnit,
      area_unit: aUnit,
      unit_price: uPrice,
      customer_name: parsedResult.customer_name || '',
      customer_mobile: parsedResult.customer_mobile || '',
      rows: computedRows,
      total_rows: computedRows.length,
      total_area: roundedArea,
      total_amount: totalAmount,
      raw_notes: parsedResult.notes || ''
    };
  } else {
    // Particular items calculation
    const rawItems = parsedResult.particular_items || [];
    const formattedItems = rawItems.map((item, i) => {
      const qty = Number(item.quantity) || 1;
      const rate = Number(item.unit_price) || 0;
      return {
        serial_number: item.serial_number || (i + 1),
        particular_name: item.particular_name || `Item ${i + 1}`,
        quantity: qty,
        unit: item.unit || 'sqft',
        unit_price: rate,
        item_total: Math.round(qty * rate * 100) / 100
      };
    });

    const subtotal = formattedItems.reduce((acc, curr) => acc + curr.item_total, 0);

    return {
      type: 'particular',
      customer_name: parsedResult.customer_name || '',
      customer_mobile: parsedResult.customer_mobile || '',
      items: formattedItems,
      total_items: formattedItems.length,
      subtotal: Math.round(subtotal * 100) / 100,
      raw_notes: parsedResult.notes || ''
    };
  }
}

module.exports = {
  matchStoneByImage,
  parseEstimateFromImage
};

