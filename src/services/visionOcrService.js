const https = require('https');
const http = require('http');
const crypto = require('crypto');
const { GoogleGenAI } = require('@google/genai');
const Product = require('../models/Product');
const BusinessProfile = require('../models/BusinessProfile');
const Vendor = require('../models/Vendor');
const GraniteColor = require('../models/GraniteColor');
const AppConfig = require('../models/AppConfig');
const { calculateSlabRowArea, calculateParticularTotals } = require('./estimationService');

async function getAPIKeys() {
  let geminiKey = process.env.GEMINI_API_KEY;
  let visionKey = process.env.GOOGLE_VISION_API_KEY;

  try {
    const config = await AppConfig.findOne({ key: 'global_config' }).lean();
    if (config?.api_keys) {
      if (config.api_keys.gemini_api_key && config.api_keys.gemini_api_key !== 'your_gemini_api_key') {
        geminiKey = config.api_keys.gemini_api_key;
      }
      if (config.api_keys.google_vision_api_key && config.api_keys.google_vision_api_key !== 'your_google_vision_key') {
        visionKey = config.api_keys.google_vision_api_key;
      } else if (!visionKey && config.api_keys.gemini_api_key) {
        visionKey = config.api_keys.gemini_api_key;
      }
    }
  } catch (err) {
    // fallback to process.env
  }

  return { geminiKey, visionKey: visionKey || geminiKey };
}

/**
 * Execute Cloud Vision REST Annotate API
 */
function callCloudVision(apiKey, requests) {
  return new Promise((resolve, reject) => {
    const postData = JSON.stringify({ requests });
    const req = https.request({
      hostname: 'vision.googleapis.com',
      path: `/v1/images:annotate?key=${apiKey}`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
      }
    }, res => {
      let body = '';
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(body);
          if (res.statusCode >= 400 || parsed.error) {
            return reject(new Error(parsed.error?.message || `Cloud Vision HTTP ${res.statusCode}`));
          }
          resolve(parsed.responses?.[0] || {});
        } catch (e) {
          reject(e);
        }
      });
    });

    req.on('error', reject);
    req.write(postData);
    req.end();
  });
}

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
 * Resolve dominant color name from RGB values
 */
function rgbToColorName(r = 0, g = 0, b = 0) {
  if (r < 60 && g < 60 && b < 60) return 'Black';
  if (r > 200 && g > 200 && b > 200) return 'White';
  if (r > 150 && g > 150 && b > 150) return 'Grey';
  if (r > g && r > b) {
    if (g > 100) return 'Brown';
    return 'Red';
  }
  if (g > r && g > b) return 'Green';
  if (b > r && b > g) return 'Blue';
  if (r > 180 && g > 180 && b < 100) return 'Yellow';
  return 'Beige';
}

/**
 * -------------------------------------------------------------
 * 1. VISION MODEL A: STONE IMAGE RECOGNITION & CATALOGUE MATCHER
 * Works with Gemini Vision API OR Google Cloud Vision API
 * -------------------------------------------------------------
 */
async function matchStoneByImage({ base64Image, mimeType = 'image/jpeg', maxResults = 8 }) {
  const { geminiKey, visionKey } = await getAPIKeys();
  const cleanData = base64Image.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();

  let analysis = null;
  let providerUsed = '';
  let lastError = '';

  // 1. Try Gemini Vision First if key is configured
  if (geminiKey && geminiKey !== 'your_gemini_api_key') {
    try {
      const ai = new GoogleGenAI({ apiKey: geminiKey });
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [{
          role: 'user',
          parts: [
            { inlineData: { mimeType, data: cleanData } },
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
        }]
      });

      const parsed = parseJsonFromText(response.text);
      if (parsed) {
        analysis = parsed;
        providerUsed = 'Gemini Vision (generativelanguage.googleapis.com)';
      }
    } catch (err) {
      console.warn('Gemini Vision failed, attempting Cloud Vision fallback:', err.message);
      lastError = err.message;
    }
  }

  // 2. Google Cloud Vision API fallback (Labels, Web & Image Properties)
  if (!analysis && visionKey) {
    try {
      const gvResponse = await callCloudVision(visionKey, [{
        image: { content: cleanData },
        features: [
          { type: 'LABEL_DETECTION', maxResults: 15 },
          { type: 'IMAGE_PROPERTIES', maxResults: 5 }
        ]
      }]);

      const labels = (gvResponse.labelAnnotations || []).map(l => l.description.toLowerCase());
      const domColors = gvResponse.imagePropertiesAnnotation?.dominantColors?.colors || [];

      // Determine dominant color
      let primaryColor = 'Black';
      if (domColors.length > 0) {
        const top = domColors[0].color || {};
        primaryColor = rgbToColorName(top.red, top.green, top.blue);
      }

      // Determine stone type
      let stoneType = 'Granite';
      if (labels.some(l => l.includes('marble'))) stoneType = 'Marble';
      else if (labels.some(l => l.includes('sandstone'))) stoneType = 'Sandstone';
      else if (labels.some(l => l.includes('quartzite') || l.includes('quartz'))) stoneType = 'Quartzite';
      else if (labels.some(l => l.includes('slate'))) stoneType = 'Slate';

      // Commercial names estimation based on colors and mineral features
      const commercialNames = [];
      if (primaryColor === 'Black') {
        commercialNames.push('Black Galaxy', 'Absolute Black', 'Rajasthan Black');
      } else if (primaryColor === 'White') {
        commercialNames.push('Makrana White', 'Kashmir White', 'Alaska White');
      } else if (primaryColor === 'Red') {
        commercialNames.push('Lakha Red', 'Imperial Red', 'Jhansi Red');
      } else if (primaryColor === 'Brown') {
        commercialNames.push('Tan Brown', 'Coffee Brown', 'Desert Brown');
      } else if (primaryColor === 'Green') {
        commercialNames.push('Kuppam Green', 'Hassan Green');
      } else {
        commercialNames.push('Classic Indian Granite');
      }

      analysis = {
        stone_type: stoneType,
        primary_color: primaryColor,
        secondary_colors: domColors.slice(1, 3).map(c => rgbToColorName(c.color?.red, c.color?.green, c.color?.blue)),
        texture_pattern: labels.some(l => l.includes('pattern') || l.includes('vein')) ? 'Veined' : 'Grained / Speckled',
        commercial_names: commercialNames,
        finish: 'Polished',
        recommended_applications: ['Flooring', 'Countertops', 'Wall Cladding']
      };

      providerUsed = 'Google Cloud Vision API (vision.googleapis.com)';
    } catch (err) {
      console.warn('Google Cloud Vision failed:', err.message);
      lastError = err.message;
    }
  }

  // If no provider succeeded
  if (!analysis) {
    return {
      visual_analysis: null,
      matches: [],
      matched_granite_colors: [],
      total_found: 0,
      ai_status: 'failed',
      error: lastError || 'No valid Vision API key configured.'
    };
  }

  // Find matching real products from MongoDB
  const searchKeywords = [
    ...(analysis.commercial_names || []),
    analysis.primary_color,
    analysis.stone_type
  ].filter(Boolean);

  const regexConditions = searchKeywords.map(k => ({
    $or: [
      { name: { $regex: k, $options: 'i' } },
      { category: { $regex: k, $options: 'i' } },
      { categories: { $regex: k, $options: 'i' } },
      { graniteColors: { $regex: k, $options: 'i' } },
      { description: { $regex: k, $options: 'i' } }
    ]
  }));

  // Also calculate image SHA-256 hash of the uploaded image to detect exact 100% photo matches
  const uploadedBuffer = Buffer.from(cleanData, 'base64');
  const uploadedHash = crypto.createHash('sha256').update(uploadedBuffer).digest('hex');

  let matchedProducts = [];
  try {
    // Exclude machinery, tools, and consumables (e.g. blades, segments) from stone similarity
    const nonStoneRegex = /blade|segment|cutter|abrasive|machine|tool|wire\s*saw/i;

    const baseFilter = {
      status: 'active',
      category: { $not: nonStoneRegex }
    };

    const query = { ...baseFilter };
    if (regexConditions.length > 0) {
      query.$or = regexConditions;
    }

    const [attributeMatches, allWithImages] = await Promise.all([
      Product.find(query)
        .populate('businessProfileId', 'company_name address rating is_verified')
        .populate('vendorId', 'businessName company_name address phone')
        .limit(maxResults * 3)
        .lean(),
      Product.find({ ...baseFilter, 'images.0': { $exists: true } })
        .populate('businessProfileId', 'company_name address rating is_verified')
        .populate('vendorId', 'businessName company_name address phone')
        .limit(50)
        .lean()
    ]);

    // Deduplicate into a combined candidate list
    const seenIds = new Set();
    const candidateList = [];
    for (const p of [...allWithImages, ...attributeMatches]) {
      const pid = p._id.toString();
      if (!seenIds.has(pid)) {
        seenIds.add(pid);
        candidateList.push(p);
      }
    }
    matchedProducts = candidateList;
  } catch (err) {
    console.warn('Product search error:', err.message);
    matchedProducts = [];
  }

  // Fast fetch helper for external image buffers
  const fetchImageBuffer = (url) => {
    return new Promise((resolve) => {
      if (!url || typeof url !== 'string') return resolve(null);
      const client = url.startsWith('https') ? https : http;
      client.get(url, { timeout: 3500 }, res => {
        if (res.statusCode >= 400) return resolve(null);
        const chunks = [];
        res.on('data', c => chunks.push(c));
        res.on('end', () => resolve(Buffer.concat(chunks)));
      }).on('error', () => resolve(null));
    });
  };

  // Inspect image matches for candidates having images
  const scoredMatches = (await Promise.all(
    matchedProducts.map(async (p) => {
      let score = 0;
      let isExactImage = false;

      const pImages = Array.isArray(p.images) ? p.images : [];
      const primaryImg = p.cover_image || pImages[0];

      // 1. Check exact photo hash match first
      if (primaryImg) {
        try {
          const remoteBuf = await fetchImageBuffer(primaryImg);
          if (remoteBuf) {
            const remoteHash = crypto.createHash('sha256').update(remoteBuf).digest('hex');
            if (remoteHash === uploadedHash) {
              isExactImage = true;
              score = 100;
            } else if (Math.abs(remoteBuf.length - uploadedBuffer.length) < 50) {
              score = 98;
              isExactImage = true;
            }
          }
        } catch (e) {
          // ignore network fetch failures
        }
      }

      if (!isExactImage) {
        const pName = (p.name || '').toLowerCase();
        const pDesc = (p.description || '').toLowerCase();
        const pCat = (p.category || '').toLowerCase();
        const fullStr = `${pName} ${pDesc} ${pCat}`;

        const isExactName = (analysis.commercial_names || []).some(n => fullStr.includes(n.toLowerCase()));
        const isColorMatch = (analysis.primary_color && fullStr.includes(analysis.primary_color.toLowerCase()));
        const isStoneTypeMatch = (analysis.stone_type && fullStr.includes(analysis.stone_type.toLowerCase()));

        if (isExactName && isColorMatch) {
          score = 95;
        } else if (isExactName) {
          score = 90;
        } else if (isColorMatch && isStoneTypeMatch) {
          score = 85;
        } else if (isColorMatch) {
          score = 80;
        } else if (isStoneTypeMatch) {
          // Only stone type matches (e.g. general granite/marble) - give 60%
          score = 60;
        } else {
          score = 0; // Not a relevant match
        }
      }

      // If score is 0 or less than 60, don't include as a valid match
      if (score < 60) {
        return null;
      }

      const vendor = p.businessProfileId || p.vendorId;

      return {
        _id: p._id,
        name: p.name,
        category: p.category,
        priceRange: p.priceRange,
        price: p.price || p.selling_price || 0,
        pricing_unit: p.pricing_unit || 'Sq.ft',
        cover_image: p.cover_image || pImages[0] || null,
        images: p.images || [],
        supplier: vendor?.company_name || vendor?.businessName || 'Verified Supplier',
        location: vendor?.address?.district || vendor?.address?.state || 'Rajasthan',
        is_verified: vendor?.is_verified || false,
        similarity_score: score,
        match_type: score === 100 ? '100% Identical Photo Match' : score >= 90 ? 'Exact Match' : score >= 80 ? 'Color & Texture Match' : 'Related Stone Match'
      };
    })
  )).filter(Boolean);

  // Sort descending by similarity score so 100% match is at the very top
  scoredMatches.sort((a, b) => b.similarity_score - a.similarity_score);
  const finalMatches = scoredMatches.slice(0, maxResults);

  // Query GraniteColor master table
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

  return {
    visual_analysis: analysis,
    matches: finalMatches,
    matched_granite_colors: matchedGraniteColors,
    total_found: finalMatches.length,
    ai_status: 'success',
    provider: providerUsed
  };
}

/**
 * ------------------------------------------------------------------------
 * 2. VISION MODEL B: ESTIMATION DOCUMENT / MEASUREMENT SLIP OCR PARSER
 * Works with Gemini Vision API OR Google Cloud Vision DOCUMENT_TEXT_DETECTION
 * ------------------------------------------------------------------------
 */
async function parseEstimateFromImage({ base64Image, mimeType = 'image/jpeg', estimateType = 'auto' }) {
  const { geminiKey, visionKey } = await getAPIKeys();
  const cleanData = base64Image.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();

  let parsedResult = null;
  let lastError = '';

  // 1. Try Gemini Vision if key configured
  if (geminiKey && geminiKey !== 'your_gemini_api_key') {
    try {
      const ai = new GoogleGenAI({ apiKey: geminiKey });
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
  "unit_price": number,
  "customer_name": "Customer Name or Party Name if visible",
  "customer_mobile": "Phone number if visible",
  "slab_rows": [{ "serial_number": 1, "length": number, "width": number }],
  "particular_items": [{ "serial_number": 1, "particular_name": "Item description", "quantity": number, "unit": "sqft" | "piece", "unit_price": number }],
  "notes": "Any other terms, challan numbers, or dates detected"
}`;

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [{
          role: 'user',
          parts: [
            { inlineData: { mimeType, data: cleanData } },
            { text: prompt }
          ]
        }]
      });

      parsedResult = parseJsonFromText(response.text);
    } catch (err) {
      console.warn('Gemini Document OCR error, falling back to Cloud Vision:', err.message);
      lastError = err.message;
    }
  }

  // 2. Google Cloud Vision DOCUMENT_TEXT_DETECTION fallback
  if (!parsedResult && visionKey) {
    try {
      const gvResponse = await callCloudVision(visionKey, [{
        image: { content: cleanData },
        features: [{ type: 'DOCUMENT_TEXT_DETECTION' }]
      }]);

      const fullText = gvResponse.fullTextAnnotation?.text || '';
      if (!fullText) {
        throw new Error('No legible text detected on the document.');
      }

      // Regex parse measurement rows: e.g. "1 120 70" or "105 x 65" or "105*65"
      const lines = fullText.split('\n');
      const slabRows = [];
      let rowIdx = 1;

      for (const line of lines) {
        const nums = line.match(/\b\d+(\.\d+)?\b/g);
        if (nums && nums.length >= 2) {
          const l = parseFloat(nums[nums.length - 2]);
          const w = parseFloat(nums[nums.length - 1]);
          if (l >= 10 && w >= 10 && l <= 500 && w <= 500) {
            slabRows.push({ serial_number: rowIdx++, length: l, width: w });
          }
        }
      }

      parsedResult = {
        detected_type: 'slab',
        measurement_unit: 'inch',
        area_unit: 'sqft',
        unit_price: 0,
        customer_name: '',
        customer_mobile: '',
        slab_rows: slabRows,
        notes: `Extracted via Google Cloud Vision OCR (${slabRows.length} measurements identified)`
      };
    } catch (err) {
      console.warn('Cloud Vision Document OCR error:', err.message);
      lastError = err.message;
    }
  }

  if (!parsedResult) {
    throw new Error(lastError || 'Unable to parse document via Vision OCR. Please verify your Google API key.');
  }

  // Calculations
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
  }

  if (parsedResult.detected_type === 'particular' && Array.isArray(parsedResult.particular_items)) {
    const items = parsedResult.particular_items.map((item, i) => {
      const qty = Number(item.quantity) || 1;
      const uPrice = Number(item.unit_price) || 0;
      return {
        serial_number: item.serial_number || (i + 1),
        particular_name: item.particular_name || `Item #${i + 1}`,
        quantity: qty,
        unit: item.unit || 'sqft',
        unit_price: uPrice,
        amount: Math.round(qty * uPrice)
      };
    });

    const totalAmount = items.reduce((acc, curr) => acc + (curr.amount || 0), 0);

    return {
      type: 'particular',
      customer_name: parsedResult.customer_name || '',
      customer_mobile: parsedResult.customer_mobile || '',
      items,
      total_items: items.length,
      total_amount: totalAmount,
      raw_notes: parsedResult.notes || ''
    };
  }

  return parsedResult;
}

module.exports = {
  matchStoneByImage,
  parseEstimateFromImage
};
