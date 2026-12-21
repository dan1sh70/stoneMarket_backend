# Backend Changes Documentation

This document explains the backend changes made to fix incorrect/changing state & city business counts and slow profile list loading.

---

## 1. Fix Random / Changing Business Counts on State & City Screens

### What Was Happening Before
Whenever you opened **Select State** or **Select City** in the main category flows (**Mining**, **Manufacturer**, **Showroom**, **Trader**), the business count shown under each state/city kept changing on every refresh and did not match the actual number of accounts.

- **Mining (`src/controllers/miningController.js` → `getMiningStates`):**  
  It was ignoring the database completely and generating a random number (`1–100`) on every request using `Math.random()`.
- **Manufacturer (`src/controllers/manufacturerController.js` → `getStates`, `getCities`):**  
  Whenever a state or city had `0` real manufacturers, it fell back to a random number (`Math.random()`) instead of returning `0`. City counts also did not filter by the selected state or ignore uppercase/lowercase differences.
- **Showroom (`src/controllers/showroomController.js` → `getStates`, `getCities`):**  
  Same issue — returned random numbers whenever the real count was `0`, and city counts were not scoped to the selected state.
- **Trader (`src/controllers/traderController.js` → `getStates`, `getCities`):**  
  Same issue — returned random numbers whenever the real count was `0`, and city counts were not scoped to the selected state.

### What Was Changed
- Removed all `Math.random()` count fallbacks in `miningController.js`, `manufacturerController.js`, `showroomController.js`, and `traderController.js`.
- Every state and city endpoint now queries `BusinessProfile.countDocuments(...)` for `status: 'active'` accounts in that category, using case-insensitive matching (`$regex`) and scoping city counts to the selected state (`address.state`).
- As a result, every state and city now shows the **exact, consistent real count** from MongoDB (including `0` when no active accounts exist there).

---

## 2. Speed Up Profile List Loading (Avoid Large Base64 Blobs in List Responses)

### What Was Happening Before
Some business profiles have raw `base64` image strings (`data:image/jpeg;base64,...`) saved in their `logo` or `cover_image` fields instead of a CDN/R2 URL.  
In list APIs (`GET /api/mining/businesses`, `GET /api/manufacturers`, `GET /api/showrooms`, `GET /api/traders`, `GET /api/buyers`), sending those huge raw image strings inside every list item caused responses to balloon to hundreds of kilobytes (e.g., ~393 KB for just 9 mining items), slowing down mobile downloads and JSON parsing.

### What Was Changed
- Added a small check on list endpoints (`miningController.js`, `manufacturerController.js`, `showroomController.js`, `traderController.js`, `buyerController.js`) so that oversized inline `data:image/...` strings (`> 10,000` characters) are omitted (`null`) in **list responses**, while normal HTTP/R2 URLs are returned as-is.
- Full profile detail endpoints (`GET /api/businesses/:id`, `GET /api/manufacturers/:id`, etc.) are untouched and still return the complete media.

---

## 3. Include Active Local Transport Profiles Without Registered Vehicles (`getLocalNearby`)

### What Was Happening Before
- `GET /api/v1/transports/national` only returns `transport_category: ['national', 'both']` accounts.
- `GET /api/v1/transports/local-nearby` (`src/controllers/transportController.js` → `getLocalNearby`) only queried `TransportVehicle` documents.
- Because of this, any active **Local Transport** account (`business_type: 'transport_local', status: 'active'`) that had not yet added a `TransportVehicle` in Vehicle Management was completely invisible in Local Transport discovery.

### What Was Changed
- Updated `getLocalNearby` in `backend code/src/controllers/transportController.js`:
  - After fetching matching `TransportVehicle` records, it also queries active `BusinessProfile` documents with `business_type: 'transport_local'` and `status: 'active'` (filtered by `city_id` district name when provided, or GPS radius when coordinates are present).
  - Any active `transport_local` profile not already represented by a `TransportVehicle` is mapped into the same response format (`provider_id`, `provider_name`, `driver_name`, `city`, `state`, `is_verified`, `contact_actions`, etc.) so all active Local Transport accounts appear in discovery.
  - Also applied `stripLargeBase64` on list `image` / `provider_logo` fields to keep responses fast.

---

## Files Modified
- `backend code/src/controllers/miningController.js`
- `backend code/src/controllers/manufacturerController.js`
- `backend code/src/controllers/showroomController.js`
- `backend code/src/controllers/traderController.js`
- `backend code/src/controllers/buyerController.js`
- `backend code/src/controllers/transportController.js`

---

## 4. Fix `transport_local` Signup Defaulting to `national` & Return Map Location in Public Profiles

### What was happening
1. **Local Transport saved as `national` on signup (`submitRegistration`):**
   - `BusinessProfile` schema defaults `transport_category: 'national'`, `has_all_india_permit: true`, and `has_national_coverage: true`.
   - When a user signed up as `transport_local`, `submitRegistration` created the `BusinessProfile` with `business_type: 'transport_local'` without setting `transport_category`, `has_all_india_permit`, or `has_national_coverage`. As a result, Local Transport accounts defaulted to `transport_category: 'national'` and appeared in National Transport listings and profiles.
2. **National Transport listing included `transport_local` profiles:**
   - `getNationalTransports` queried `business_type: { $in: ['transport_national', 'transport_local'] }`, allowing previously registered `transport_local` profiles (which defaulted to `transport_category: 'national'`) to appear under National Transport.
3. **Public Transport & Buyer profile endpoints omitted `google_map_location`:**
   - `getProviderProfile` (Transport) and `getBuyerProfile` (Buyer) did not return `address.google_map_location` in their public profile responses, so the mobile app could not render the pinned map when viewing those profiles.

### What was changed
- **`backend code/src/controllers/registrationController.js` (`submitRegistration`):** Explicitly set `transport_category: 'local'`, `has_all_india_permit: false`, and `has_national_coverage: false` when `draft.type === 'transport_local'` (and `'national'`, `true`, `true` when `draft.type === 'transport_national'`).
- **`backend code/src/controllers/transportController.js`:**
  - Updated `getNationalTransports` query to `business_type: 'transport_national'` so Local Transport accounts never appear in National Transport listings.
  - Added `google_map_location: provider.address?.google_map_location || null` to `business_details` in `getProviderProfile`.
- **`backend code/src/controllers/buyerController.js`:** Added `google_map_location: buyer.address?.google_map_location || null` to `location` in `getBuyerProfile`.

---

## 5. Return Vendor Typed `address` in Main Category Listing APIs

### What was happening
- List endpoints for Mining, Manufacturer, Showroom, Trader, Buyer, National Transport, and Area-Wise Transport only returned `state`/`district`/`city`/`area`, omitting the vendor's typed `address.full_address`.

### What was changed
- Added `address: item.address?.full_address || item.address?.area || ''` to the list item payloads in:
  - `backend code/src/controllers/miningController.js`
  - `backend code/src/controllers/manufacturerController.js`
  - `backend code/src/controllers/showroomController.js`
  - `backend code/src/controllers/traderController.js`
  - `backend code/src/controllers/buyerController.js`
  - `backend code/src/controllers/transportController.js` (`getNationalTransports` and `getAreaWiseTransports`)

---

## 6. Add `speciality` Field & Local Transport Active Availability Filtering

### What was changed
- **`backend code/src/models/BusinessProfile.js`:** Added `speciality: { type: String, trim: true, default: '' }`.
- **Profile Update & Fetch Controllers (`miningProfileController.js`, `traderProfileController.js`, `buyerProfileController.js`, `transportProfileController.js`):** Allowed saving `speciality` via `PUT /api/*/profile` and returning it in `getProfile`.
- **Listing Controllers (`miningController.js`, `manufacturerController.js`, `traderController.js`, `buyerController.js`, `transportController.js`):** Added `speciality: item.speciality || ''` to list payloads so profile cards can display vendor speciality.
- **`backend code/src/controllers/transportController.js` (`getLocalNearby`):**
  - Enforced `availability_status: 'available_now'` when `availability` is `'all'` or omitted so Local Transport vehicles toggled OFF are hidden from other users.
  - Excluded providers that have an active `TransportVehicle` record (even if toggled OFF) from the `profileFallbackItems` query so turning off availability hides the profile completely.

---

## 7. Filter Manufacturer Colour Counts by Selected State, City & Category

### What was happening
- `GET /api/manufacturers/colours` (`getColours` in `manufacturerController.js`) counted `BusinessProfile` documents globally across all of India, ignoring the selected `state`, `city`, and `category_id`.

### What was changed
- **`backend code/src/controllers/manufacturerController.js` (`getColours`):** Added optional `state`, `city`, and `category_id` query parameters to `BusinessProfile.countDocuments(...)` so colour counts match the selected state/city/category.
- **`backend code/src/controllers/manufacturerController.js` (`getManufacturers`):** Support `export_unit`, `is_export_unit`, and `unit_status=export` query parameters so Export Unit filtering matches both `is_export_unit: true` and `unit_status: 'export' | 'both'`.

---

## 8. Include Local Transport Accounts in Transport States & Cities Counts

### What was happening
- `GET /api/v1/locations/states?transport_type=national` and `cities` in `masterDataController.js` filtered `transport_category: { $in: ['national', 'both'] }`, which excluded `transport_local` accounts (causing states like Karnataka with only Local Transport accounts to show `0` and be hidden).

### What was changed
- **`backend code/src/controllers/masterDataController.js` (`getStates`, `getDistricts`):** Count all active `transport_national` and `transport_local` profiles for the state/district so states and cities with Local Transport accounts appear properly.

## 9. Nearby Businesses Filtering & Local Transport Distance Calculation
- **`backend code/src/controllers/homeController.js` (`getNearbyBusinesses`):** Added category/business-type/service-category filtering (`category` / `business_type` query params), Haversine distance calculation from user `latitude`/`longitude` to each business's `address.latitude`/`address.longitude`, radius filtering (`radius` query param), nearest-first sorting, and real `distance.value` + `image_url`.
- **`backend code/src/controllers/transportController.js` (`getLocalNearby`):** When `city_id` is passed alongside `latitude`/`longitude`, filter by the selected city instead of dropping vehicles outside `radius_km`, and compute `distance_km` from the user's coordinates using the vehicle's live coordinates (falling back to the provider's `address.latitude`/`longitude` if needed).

## 10. Mining Categories Multi-Select & Trader Cities/Profile Fixes
- **`backend code/src/models/BusinessProfile.js`:** Added `mining_categories` (`[ObjectId]` ref `'MiningCategory'`) alongside `mining_category`.
- **`backend code/src/validations/registrationValidation.js` (`miningStep1`) & `backend code/src/controllers/registrationController.js`:** Accepted and persisted `mining_categories` (multi-select) and `mining_category` during Mining signup.
- **`backend code/src/controllers/miningController.js` (`getMiningStates`, `getMiningColours`, `getMiningBusinesses`):** Filtered active mining accounts by `mining_category_id` (matching `mining_categories` or `mining_category`) when provided.
- **`backend code/src/controllers/traderController.js` (`getCities`, `getTraderProfile`):** Matched city/area/full_address in `getCities` and filtered out cities with `trader_count === 0`; populated `granite_colors` with `image` and queried products by `vendorId` or `businessProfileId` in `getTraderProfile`.

## 11. Signup Map Coordinates, EC/IEC, Capacity Unit, Premises, Manufacturer Categories & Working Time
- **`backend code/src/models/BusinessProfile.js`:** Added `manufacturer_categories` (`[ObjectId]` ref `'ManufacturerCategory'`).
- **`backend code/src/validations/registrationValidation.js`:** Allowed `latitude`, `longitude`, and `premises_status` on `commonStep3`; added `iec_number` & `capacity_unit` on `miningStep1`; added `manufacturer_categories`, `manufacturer_category`, & `capacity_unit` on `manufacturerStep1`.
- **`backend code/src/controllers/registrationController.js`:** Saved `manufacturer_categories`, `manufacturer_category`, `capacity_unit`, and extracted/persisted `address.latitude` and `address.longitude` from `step3` or `google_map_location`.
- **`backend code/src/controllers/manufacturerController.js` (`getManufacturerProfile`):** Returned `ec_number`, actual `capacity_unit`, actual `working_time` (instead of hardcoded `08:00`–`20:00`), and `latitude`/`longitude`.
- **`backend code/src/controllers/businessController.js` (`getBusinessProfile`):** Populated `granite_colors` with `image` and returned `capacity_unit`, `working_time`, and `working_times`.

## 12. Defer Account Completion Until Registration Form Submit & Allow Abort
- **`backend code/src/models/User.js`:** Added `registration_completed` (`Boolean`, default `true` for existing users).
- **`backend code/src/controllers/authController.js` & `backend code/src/routes/auth.js`:** Set `registration_completed: false` on initial `/register`; allow re-registering/resuming if `registration_completed === false`; block `/login` until `registration_completed` is `true`; added `DELETE / POST /api/v1/auth/abort-registration` to delete incomplete `User` + `RegistrationDraft`.
- **`backend code/src/controllers/registrationController.js` (`submitRegistration`):** Set `registration_completed: true` only when the registration form is finally submitted.
