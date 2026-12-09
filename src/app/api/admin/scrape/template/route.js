/**
 * Template Import API Route
 * 
 * POST /api/admin/scrape/template
 * 
 * Handles bulk product import from template data (spreadsheets, CSV, etc)
 * Supports 3 modes:
 * - Add/Refresh: Adds new products or updates existing
 * - Replace Pinned: Deletes pinned products first, then imports
 * - Replace All: Deletes all products first, then imports
 * 
 * NOTE: This file is for Next.js App Router
 * Place at: /src/app/api/admin/scrape/template/route.js
 */

import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { ProductDB, supabaseAdmin } from '@/lib/supabase';
import axios from 'axios';
import * as cheerio from 'cheerio';
import { detectCategory } from '@/utils/categoryHelper';

const AFFILIATE_CODE = process.env.KAKOBUY_AFFILIATE_CODE || 'xfrostyy';
const USER_AGENT = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1';

// Retry configuration
const MAX_RETRIES = 3;
const RETRY_DELAY = 2000; // 2 seconds between retries
const REQUEST_DELAY = 1000; // 1 second delay between requests to avoid rate limiting

/**
 * Sleep helper for delays
 */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Helper functions
 */
function getWeidianUrl(itemId) {
  return `https://weidian.com/item.html?itemID=${itemId}`;
}

function getAffiliateLink(weidianUrl) {
  return `https://item2.kakobuy.com/item/details?url=${encodeURIComponent(weidianUrl)}&affcode=${AFFILIATE_CODE}`;
}

function cleanName(name) {
  const fallback = 'Weidian Product';
  const normalized = String(name || fallback).replace(/\s+/g, ' ').trim() || fallback;
  
  if (normalized.length <= 60) return normalized;
  return `${normalized.slice(0, 57).trimEnd()}...`;
}

function formatImageUrl(imageUrl) {
  if (!imageUrl) return '';
  
  const absoluteUrl = imageUrl.startsWith('http') ? imageUrl : `https:${imageUrl}`;
  const separator = absoluteUrl.includes('?') ? '&' : '?';
  return `${absoluteUrl}${separator}w=400&h=400`;
}

/**
 * Scrapes product data from Weidian URL with retry logic
 * @param {string} weidianUrl - Weidian product URL
 * @param {number} retryCount - Current retry attempt
 * @param {boolean} allowFallback - Return fallback data instead of throwing error
 * @returns {Promise<{name: string, price: number, image: string, category: string, scraped: boolean}>}
 */
async function scrapeWeidianProduct(weidianUrl, retryCount = 0, allowFallback = true) {
  try {
    const response = await axios.get(weidianUrl, {
      headers: {
        'User-Agent': USER_AGENT,
        'Referer': 'https://weidian.com/',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'Cache-Control': 'no-cache'
      },
      timeout: 20000, // Increased to 20 seconds
      maxRedirects: 5
    });

    const $ = cheerio.load(response.data);
    const scriptTag = $('#__rocker-render-inject__');

    if (scriptTag.length === 0) {
      throw new Error('Could not find product data on page');
    }

    let data;
    try {
      data = JSON.parse(scriptTag.attr('data-obj'));
    } catch {
      throw new Error('Could not parse JSON data');
    }

    const itemInfo = data?.result?.default_model?.item_info;
    if (!itemInfo) {
      throw new Error('Missing item_info in response');
    }

    const baseName = cleanName(itemInfo.item_name || 'Weidian Product');
    const priceCny = Number.parseFloat(itemInfo.origin_price);
    const priceUsd = Number.isFinite(priceCny) ? Number((priceCny * 0.14).toFixed(2)) : 10.00; // Default $10

    // ALWAYS use main product image (item_head), not variant images
    const image = itemInfo.item_head;
    const formattedImage = formatImageUrl(image);
    const category = detectCategory(baseName);

    return {
      name: baseName,
      price: priceUsd,
      image: formattedImage || 'https://via.placeholder.com/400x400?text=No+Image',
      category,
      scraped: true
    };
  } catch (error) {
    // Retry logic
    if (retryCount < MAX_RETRIES) {
      console.log(`⚠️ Retry ${retryCount + 1}/${MAX_RETRIES} for ${weidianUrl}: ${error.message}`);
      await sleep(RETRY_DELAY);
      return scrapeWeidianProduct(weidianUrl, retryCount + 1, allowFallback);
    }
    
    // If all retries failed and fallback is allowed, return default values
    if (allowFallback) {
      console.log(`⚠️ Using fallback data for ${weidianUrl}`);
      return {
        name: 'Weidian Product',
        price: 10.00,
        image: 'https://via.placeholder.com/400x400?text=No+Image',
        category: 'accessories',
        scraped: false,
        error: error.message
      };
    }
    
    throw new Error(`Scraping failed: ${error.message}`);
  }
}

/**
 * Main POST handler for template import
 */
export async function POST(request) {
  console.log('Template import POST request received');
  
  // Check authentication - use same as bulk scraper
  const session = await auth();
  if (!session || session.user.email !== 'kakobuybs209@gmail.com') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  
  try {
    await ProductDB.countDocuments({});
    
    const body = await request.json();
    console.log('Request body parsed:', body);
    
    const { products, replaceMode, confirm, batch, category, pin, startOrder } = body;
    console.log('Extracted params:', { products: products?.length, replaceMode, batch, category, pin });

    if (!products || !Array.isArray(products) || products.length === 0) {
      console.log('No products provided error');
      return NextResponse.json({ error: 'No products provided' }, { status: 400 });
    }

    // Validate replace mode confirmation
    if (replaceMode !== 'none' && confirm !== 'REPLACE') {
      console.log('Replace confirmation required error');
      return NextResponse.json({ error: 'Replace confirmation required' }, { status: 400 });
    }

    console.log('Starting template import process...');
    
    const results = [];
    let created = 0;
    let updated = 0;
    let failures = 0;
    let deletedCount = 0;

    // Handle replacement modes
    if (replaceMode === 'all') {
      console.log('Deleting all products...');
      const { data, error } = await supabaseAdmin.from('products').delete().neq('id', '00000000-0000-0000-0000-000000000000').select('id');
      if (error) throw error;
      deletedCount = data?.length || 0;
      console.log('Deleted', deletedCount, 'products');
    } else if (replaceMode === 'pinned') {
      console.log('Deleting pinned products...');
      const { data, error } = await supabaseAdmin.from('products').delete().eq('is_pinned', true).select('id');
      if (error) throw error;
      deletedCount = data?.length || 0;
      console.log('Deleted', deletedCount, 'pinned products');
    }

    // Process each product
    console.log(`\n📦 STARTING TEMPLATE IMPORT: ${products.length} products\n`);
    
    // Process in batches of 20 to avoid timeouts
    const BATCH_SIZE = 20;
    
    for (let batchStart = 0; batchStart < products.length; batchStart += BATCH_SIZE) {
      const batchEnd = Math.min(batchStart + BATCH_SIZE, products.length);
      const batch = products.slice(batchStart, batchEnd);
      
      console.log(`\n🔄 Processing batch ${Math.floor(batchStart / BATCH_SIZE) + 1}/${Math.ceil(products.length / BATCH_SIZE)} (${batchStart + 1}-${batchEnd})`);
    
    for (let i = 0; i < batch.length; i++) {
      const product = batch[i];
      const globalIndex = batchStart + i;
      console.log(`[${globalIndex + 1}/${products.length}] Processing: ${product.name}`);
      
      try {
        // Add delay between requests to avoid rate limiting
        if (i > 0) {
          await sleep(REQUEST_DELAY);
        }
        
        // Extract itemID from Weidian URL
        const itemIdMatch = product.url.match(/itemID[=%](\d+)|\/item\/(\d+)/i);
        if (!itemIdMatch) {
          results.push({
            status: 'error',
            message: `Invalid Weidian URL: ${product.url}`,
            name: product.name
          });
          failures++;
          continue;
        }

        const itemId = itemIdMatch[1] || itemIdMatch[2];
        const weidianUrl = getWeidianUrl(itemId);
        
        // Scrape product data from Weidian (with retry logic and fallback)
        const scrapedData = await scrapeWeidianProduct(weidianUrl, 0, true); // allowFallback = true

        // Use name from spreadsheet (user's custom name)
        const finalName = product.name;
        
        // Determine category: use manual override if provided, otherwise use scraped/auto-detected
        const finalCategory = category || scrapedData.category;
        
        // Use scraped price and image, or fallback values
        const finalPrice = scrapedData.price;
        const finalImage = scrapedData.image;
        
        // Get affiliate link
        const affiliateLink = getAffiliateLink(weidianUrl);
        
        // Log warning if scraping failed
        if (!scrapedData.scraped) {
          console.log(`⚠️ [${globalIndex + 1}/${products.length}] Using fallback data (scraping failed): ${finalName}`);
        }
        
        // Check if product with this link already exists
        const { data: existingProducts, error: findError } = await supabaseAdmin
          .from('products')
          .select('*')
          .ilike('link', `%itemID%${itemId}%`)
          .limit(1);
        
        if (findError) throw findError;
        
        const existingProduct = existingProducts && existingProducts.length > 0 ? existingProducts[0] : null;

        if (existingProduct) {
          // Update existing product
          const updates = {
            name: finalName,
            price: finalPrice,
            image: finalImage,
            category: finalCategory,
            batch: batch || 'best',
            link: affiliateLink,
            updated_at: new Date().toISOString()
          };
          
          if (pin) {
            updates.is_pinned = true;
            if (startOrder !== undefined) {
              updates.pinned_order = startOrder + i;
            }
          }

          const { data: updated, error: updateError } = await supabaseAdmin
            .from('products')
            .update(updates)
            .eq('id', existingProduct.id)
            .select()
            .single();
          
          if (updateError) throw updateError;
          
          results.push({
            status: scrapedData.scraped ? 'success' : 'warning',
            action: 'updated',
            name: finalName,
            url: product.url,
            itemId: updated.id,
            message: scrapedData.scraped ? undefined : 'Used fallback data (scraping failed)'
          });
          updated++;
          console.log(`✅ [${globalIndex + 1}/${products.length}] Updated: ${finalName} (ID: ${updated.id})`);
        } else {
          // Create new product
          const productData = {
            name: finalName,
            price: finalPrice,
            image: finalImage,
            category: finalCategory,
            batch: batch || 'best',
            link: affiliateLink,
            clicks: 0,
            is_pinned: pin || false,
            pinned_order: (pin && startOrder !== undefined) ? (startOrder + i) : 999999
          };

          const { data: newProduct, error: insertError } = await supabaseAdmin
            .from('products')
            .insert([productData])
            .select()
            .single();
          
          if (insertError) throw insertError;
          
          results.push({
            status: scrapedData.scraped ? 'success' : 'warning',
            action: 'created',
            name: finalName,
            url: product.url,
            itemId: newProduct.id,
            message: scrapedData.scraped ? undefined : 'Used fallback data (scraping failed)'
          });
          created++;
          console.log(`✅ [${globalIndex + 1}/${products.length}] Created: ${finalName} (ID: ${newProduct.id})`);
        }

      } catch (error) {
        console.error(`❌ [${globalIndex + 1}/${products.length}] Error processing ${product.name}:`, error.message);
        results.push({
          status: 'error',
          message: error.message,
          name: product.name,
          url: product.url
        });
        failures++;
      }
    }
    
    // Add delay between batches
    if (batchEnd < products.length) {
      console.log(`⏸️  Waiting 3 seconds before next batch...`);
      await sleep(3000);
    }
    }

    console.log(`\n✨ TEMPLATE IMPORT COMPLETED: Created ${created} | Updated ${updated} | Failed ${failures}\n`);

    return NextResponse.json({
      success: true,
      total: products.length,
      created,
      updated,
      failures,
      deletedCount,
      successes: created + updated,
      results
    });

  } catch (error) {
    console.error('Template import error:', error);
    return NextResponse.json(
      { error: 'Internal server error: ' + error.message },
      { status: 500 }
    );
  }
}
