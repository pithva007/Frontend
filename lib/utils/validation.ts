import type { RegistrationData } from '@/types';

export interface ValidationErrors {
    [key: string]: string;
}

const NAME_PATTERN = /^[\p{L}\p{M} .’'-]+$/u;
const GENERAL_TEXT_PATTERN = /^[\p{L}\p{M} .,’'&()/+-]+$/u;

const TEXT_FIELD_RULES: Record<
    'fullName' | 'college' | 'degree' | 'branch' | 'city' | 'state' | 'country',
    { label: string; min: number; max: number; pattern: RegExp; errorMessage: string }
> = {
    fullName: {
        label: 'Full name',
        min: 2,
        max: 100,
        pattern: NAME_PATTERN,
        errorMessage: 'Use letters, spaces, periods, apostrophes or hyphens for your name.',
    },
    college: {
        label: 'College',
        min: 2,
        max: 150,
        pattern: GENERAL_TEXT_PATTERN,
        errorMessage: 'College must contain letters. Use no numbers or unsupported symbols.',
    },
    degree: {
        label: 'Degree',
        min: 2,
        max: 80,
        pattern: GENERAL_TEXT_PATTERN,
        errorMessage: 'Degree must contain letters. Use no numbers or unsupported symbols.',
    },
    branch: {
        label: 'Branch',
        min: 2,
        max: 100,
        pattern: GENERAL_TEXT_PATTERN,
        errorMessage: 'Branch must contain letters. Use no numbers or unsupported symbols.',
    },
    city: {
        label: 'City',
        min: 2,
        max: 80,
        pattern: GENERAL_TEXT_PATTERN,
        errorMessage: 'City must contain letters. Use no numbers or unsupported symbols.',
    },
    state: {
        label: 'State',
        min: 2,
        max: 80,
        pattern: GENERAL_TEXT_PATTERN,
        errorMessage: 'State must contain letters. Use no numbers or unsupported symbols.',
    },
    country: {
        label: 'Country',
        min: 2,
        max: 80,
        pattern: GENERAL_TEXT_PATTERN,
        errorMessage: 'Country must contain letters. Use no numbers or unsupported symbols.',
    },
};

export const GRADUATION_YEAR_MIN = 2020;
export const GRADUATION_YEAR_MAX = 2032;

function validateTextField(
    field: keyof typeof TEXT_FIELD_RULES,
    raw: unknown
): string | undefined {
    const rule = TEXT_FIELD_RULES[field];
    if (raw == null) return `${rule.label} is required`;
    if (typeof raw !== 'string') return `${rule.label} must be text`;
    const value = raw.trim();
    if (!value) return `${rule.label} is required`;
    if (value.length < rule.min || value.length > rule.max) {
        return `${rule.label} must be between ${rule.min} and ${rule.max} characters`;
    }
    if (!/\p{L}/u.test(value) || !rule.pattern.test(value)) {
        return rule.errorMessage;
    }
    return undefined;
}

/**
 * Validate registration form data
 */
export const validateRegistrationData = (data: Partial<RegistrationData>): ValidationErrors => {
    const errors: ValidationErrors = {};

    (Object.keys(TEXT_FIELD_RULES) as (keyof typeof TEXT_FIELD_RULES)[]).forEach(field => {
        const message = validateTextField(field, data[field]);
        if (message) errors[field] = message;
    });

    if (data.phoneNumber == null || (typeof data.phoneNumber === 'string' && !data.phoneNumber.trim())) {
        errors.phoneNumber = 'Phone number is required';
    } else if (typeof data.phoneNumber !== 'string') {
        errors.phoneNumber = 'Phone number must be text';
    } else if (!isValidPhoneNumber(data.phoneNumber)) {
        errors.phoneNumber = 'Enter a valid 10-digit Indian phone number';
    }

    if (data.whatsappNumber == null || (typeof data.whatsappNumber === 'string' && !data.whatsappNumber.trim())) {
        errors.whatsappNumber = 'WhatsApp number is required';
    } else if (typeof data.whatsappNumber !== 'string') {
        errors.whatsappNumber = 'WhatsApp number must be text';
    } else if (!isValidPhoneNumber(data.whatsappNumber)) {
        errors.whatsappNumber = 'Enter a valid 10-digit Indian WhatsApp number';
    }

    const rawYear = data.graduationYear as unknown;
    const yearStr = typeof rawYear === 'number' && Number.isInteger(rawYear)
        ? String(rawYear)
        : typeof rawYear === 'string'
            ? rawYear.trim()
            : '';
    if (!yearStr) {
        errors.graduationYear = 'Graduation year is required';
    } else if (!/^\d{4}$/.test(yearStr)) {
        errors.graduationYear = `Graduation year must be a 4-digit year (${GRADUATION_YEAR_MIN}–${GRADUATION_YEAR_MAX})`;
    } else {
        const yearNum = Number(yearStr);
        if (yearNum < GRADUATION_YEAR_MIN || yearNum > GRADUATION_YEAR_MAX) {
            errors.graduationYear = `Graduation year must be between ${GRADUATION_YEAR_MIN} and ${GRADUATION_YEAR_MAX}`;
        }
    }

    // Optional URL validation (must be string when provided)
    if (data.githubUrl != null && data.githubUrl !== '') {
        if (typeof data.githubUrl !== 'string' || !isValidUrl(data.githubUrl, /^(www\.)?github\.com$/)) {
            errors.githubUrl = 'Enter a valid link on github.com';
        }
    }

    if (data.linkedinUrl != null && data.linkedinUrl !== '') {
        if (typeof data.linkedinUrl !== 'string' || !isValidUrl(data.linkedinUrl, /^(?:[a-z]{2}\.|www\.)?linkedin\.com$/)) {
            errors.linkedinUrl = 'Enter a valid link on linkedin.com';
        }
    }

    if (data.portfolioUrl != null && data.portfolioUrl !== '') {
        if (typeof data.portfolioUrl !== 'string' || !isValidUrl(data.portfolioUrl)) {
            errors.portfolioUrl = 'Invalid portfolio URL';
        }
    }

    return errors;
};

/**
 * Validate team name
 */
export const validateTeamName = (name: string): string | null => {
    if (!name.trim()) {
        return 'Team name is required';
    }
    if (name.trim().length < 3) {
        return 'Team name must be at least 3 characters';
    }
    return null;
};

/**
 * Validate email
 */
export const validateEmail = (email: string): string | null => {
    if (!email.trim()) {
        return 'Email is required';
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
        return 'Invalid email address';
    }
    return null;
};

/**
 * Validate ONLY specific fields
 */
export const validateFields = (data: Partial<RegistrationData>, fields: (keyof RegistrationData)[]): ValidationErrors => {
    const allErrors = validateRegistrationData(data);
    const filteredErrors: ValidationErrors = {};

    fields.forEach(field => {
        if (allErrors[field]) {
            filteredErrors[field] = allErrors[field];
        }
    });

    return filteredErrors;
};

/**
 * Validate phone number (Indian format)
 * Accepts: 10 digits starting with 6-9
 */
const isValidPhoneNumber = (phone: string): boolean => {
    const cleaned = phone.replace(/[\s\-()]/g, '');
    const phoneRegex = /^(\+91|0)?([6-9]\d{9})$/;
    return phoneRegex.test(cleaned);
};

/**
 * Check if string is valid URL
 */
const isValidUrl = (url: string, host?: RegExp): boolean => {
    try {
        const value = url.trim();
        if (!value) return true;
        if (value.length > 2048) return false;
        const parsed = new URL(value);
        return ['http:', 'https:'].includes(parsed.protocol) && !!parsed.hostname && !parsed.username && !parsed.password && (!host || (!parsed.port && host.test(parsed.hostname)));
    } catch {
        return false;
    }
};
