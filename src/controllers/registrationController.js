const RegistrationDraft = require('../models/RegistrationDraft');
const BusinessProfile = require('../models/BusinessProfile');
const User = require('../models/User');
const { getSchema } = require('../validations/registrationValidation');
const { successResponse, errorResponse } = require('../utils/apiResponse');

// @desc    Process Registration Step
// @route   POST /api/registration/:type/step-:step
// @access  Private
exports.processStep = async (req, res, next) => {
  try {
    const { type, step } = req.params;
    const stepNumber = parseInt(step);
    
    if (stepNumber < 1 || stepNumber > 3) {
      return errorResponse(res, 'Invalid step number', null, 400);
    }

    const schema = getSchema(type, stepNumber);
    const { error, value } = schema.validate(req.body, { abortEarly: false });
    
    if (error) {
      const errors = {};
      error.details.forEach(err => { errors[err.context.key] = [err.message]; });
      return errorResponse(res, 'Validation failed', errors, 422);
    }

    // Additional database validation for service_provider
    if (type === 'service_provider' && stepNumber === 1) {
      const ServiceCategory = require('../models/ServiceCategory');
      const categoryExists = await ServiceCategory.exists({ _id: value.service_category_id, status: 'active' });
      if (!categoryExists) {
        return errorResponse(res, 'Validation failed', { service_category_id: ['The selected service category is invalid.'] }, 422);
      }
    }

    // Check for existing draft or create new
    let draft = await RegistrationDraft.findOne({ userId: req.user.id, type, status: { $ne: 'submitted' } });
    
    if (!draft) {
      draft = new RegistrationDraft({
        registration_id: `REG_${Date.now()}`,
        userId: req.user.id,
        type
      });
    }

    // Update draft data
    draft.data[`step${stepNumber}`] = value;
    if (!draft.completed_steps.includes(stepNumber)) {
      draft.completed_steps.push(stepNumber);
    }
    
    draft.current_step = stepNumber < 3 ? stepNumber + 1 : 3;
    draft.status = `step_${stepNumber}_completed`;
    
    await draft.save();

    return successResponse(res, `Step ${stepNumber} saved successfully`, {
      registration_id: draft.registration_id,
      type: draft.type,
      current_step: draft.current_step,
      status: draft.status
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Get Registration Draft
// @route   GET /api/registration/:registration_id
// @access  Private
exports.getRegistration = async (req, res, next) => {
  try {
    const draft = await RegistrationDraft.findOne({ registration_id: req.params.registration_id, userId: req.user.id });
    if (!draft) return errorResponse(res, 'Registration not found', null, 404);

    return successResponse(res, 'Registration retrieved successfully', {
      registration_id: draft.registration_id,
      type: draft.type,
      current_step: draft.current_step,
      status: draft.status,
      completed_steps: draft.completed_steps,
      data: draft.data
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Submit Final Registration
// @route   POST /api/registration/:registration_id/submit
// @access  Private
exports.submitRegistration = async (req, res, next) => {
  try {
    const draft = await RegistrationDraft.findOne({ registration_id: req.params.registration_id, userId: req.user.id });
    if (!draft) return errorResponse(res, 'Registration not found', null, 404);

    if (draft.status === 'submitted') {
      return errorResponse(res, 'Registration already submitted', null, 400);
    }

    // Basic check if required steps are completed
    if (!draft.completed_steps.includes(1) || !draft.completed_steps.includes(2) || !draft.completed_steps.includes(3)) {
       return errorResponse(res, 'Please complete all steps before submitting', null, 400);
    }

    const { step1, step2, step3 } = draft.data;

    const owners = [step2.owner_1];
    if (step2.owner_2) owners.push(step2.owner_2);

    // Create Final Profile
    const isTransportLocal = draft.type === 'transport_local';
    const isTransportNational = draft.type === 'transport_national';
    const profile = await BusinessProfile.create({
      userId: req.user.id,
      business_type: draft.type,
      ...(isTransportLocal || isTransportNational
        ? {
            transport_category: isTransportLocal ? 'local' : 'national',
            has_all_india_permit: isTransportNational,
            has_national_coverage: isTransportNational,
          }
        : {}),
      
      // Step 1 mapping
      company_name: step1.company_name || step1.showroom_name,
      gst_number: step1.gst_number,
      established_year: step1.established_year,
      company_details: step1.company_details,
      granite_colors: step1.granite_colors,
      mining_categories: Array.isArray(step1.mining_categories) && step1.mining_categories.length > 0
        ? step1.mining_categories
        : (step1.mining_category ? [step1.mining_category] : []),
      mining_category: step1.mining_category || (Array.isArray(step1.mining_categories) && step1.mining_categories[0]) || undefined,
      manufacturer_categories: Array.isArray(step1.manufacturer_categories) && step1.manufacturer_categories.length > 0
        ? step1.manufacturer_categories
        : (step1.manufacturer_category ? [step1.manufacturer_category] : []),
      manufacturer_category: step1.manufacturer_category || (Array.isArray(step1.manufacturer_categories) && step1.manufacturer_categories[0]) || undefined,
      ec_number: step1.ec_number,
      iec_number: step1.iec_number,
      is_export_unit: step1.is_export_unit,
      monthly_capacity: step1.monthly_capacity_ton || step1.monthly_capacity_sqf,
      capacity_unit: step1.capacity_unit || (draft.type === 'mining' ? 'Ton' : 'Sq.Ft'),
      machines: step1.machines,
      working_times: step1.working_times,
      service_categories: Array.isArray(step1.service_categories) && step1.service_categories.length > 0
        ? step1.service_categories
        : (step1.service_category_id ? [step1.service_category_id] : []),
      
      // Step 2 mapping
      owners,

      // Step 3 mapping
      address: (() => {
        let lat = step3.latitude != null ? Number(step3.latitude) : undefined;
        let lng = step3.longitude != null ? Number(step3.longitude) : undefined;
        if ((!Number.isFinite(lat) || !Number.isFinite(lng)) && step3.google_map_location) {
          const match = String(step3.google_map_location).match(/(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/);
          if (match) {
            lat = Number(match[1]);
            lng = Number(match[2]);
          }
        }
        return {
          state: step3.state,
          district: step3.district,
          area: step3.area,
          full_address: step3.address || step3.showroom_address,
          google_map_location: step3.google_map_location,
          ...(Number.isFinite(lat) && Number.isFinite(lng) ? { latitude: lat, longitude: lng } : {})
        };
      })(),
      premises_status: step3.premises_status,
      terms_accepted: step3.terms_accepted,
      terms_accepted_at: new Date(),
      privacy_policy_accepted: step3.privacy_policy_accepted,
      privacy_policy_accepted_at: new Date(),
      
      status: 'pending' // Wait for admin approval
    });

    // Update User Role & mark registration completed
    await User.findByIdAndUpdate(req.user.id, {
      role: draft.type,
      registration_completed: true
    });

    // Mark Draft as Submitted
    draft.status = 'submitted';
    await draft.save();

    return successResponse(res, 'Registration submitted successfully', {
      registration_id: draft.registration_id,
      business_id: profile._id,
      business_type: profile.business_type,
      status: 'submitted'
    });
  } catch (err) {
    next(err);
  }
};
