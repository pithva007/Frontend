import type { RegistrationData } from '@/types';

export interface ValidationErrors {
    [key: string]: string;
}

/**
 * Validate registration form data
 */
export const validateRegistrationData = (data: Partial<RegistrationData>): ValidationErrors => {
    const errors: ValidationErrors = {};

    // Required fields
    if (!data.fullName?.trim()) {
        errors.fullName = 'Full name is required';
    } else if (!/^[\p{L}\p{M} .’'-]+$/u.test(data.fullName.trim()) || !/\p{L}/u.test(data.fullName)) {
        errors.fullName = 'Use letters, spaces, periods, apostrophes or hyphens for your name.';
    }

    if (!data.phoneNumber?.trim()) {
        errors.phoneNumber = 'Phone number is required';
    } else if (!isValidPhoneNumber(data.phoneNumber)) {
        errors.phoneNumber = 'Invalid phone number (10 digits required)';
    }

    if (!data.whatsappNumber?.trim()) {
        errors.whatsappNumber = 'WhatsApp number is required';
    } else if (!isValidPhoneNumber(data.whatsappNumber)) {
        errors.whatsappNumber = 'Invalid WhatsApp number (10 digits required)';
    }

    if (!data.graduationYear) {
        errors.graduationYear = 'Graduation year is required';
    } else if (data.graduationYear < 2020 || data.graduationYear > 2030) {
        errors.graduationYear = 'Graduation year must be between 2020 and 2030';
    }

    for (const field of ['college', 'degree', 'branch', 'city', 'state', 'country'] as const) {
        const value = data[field]?.trim();
        const label = field[0].toUpperCase() + field.slice(1);
        if (!value) {
            errors[field] = `${label} is required`;
        } else if (!/\p{L}/u.test(value) || !/^[\p{L}\p{M} .,’'&()/+-]+$/u.test(value)) {
            errors[field] = `${label} must contain letters. Use no numbers or unsupported symbols.`;
        }
    }

    // Optional URL validation
    if (data.githubUrl && !isValidUrl(data.githubUrl, /^(www\.)?github\.com$/)) {
        errors.githubUrl = 'Enter a link on github.com';
    }

    if (data.linkedinUrl && !isValidUrl(data.linkedinUrl, /^(?:[a-z]{2}\.|www\.)?linkedin\.com$/)) {
        errors.linkedinUrl = 'Enter a link on linkedin.com';
    }

    if (data.portfolioUrl && !isValidUrl(data.portfolioUrl)) {
        errors.portfolioUrl = 'Invalid portfolio URL';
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
    // Remove spaces, hyphens, and parentheses
    const cleaned = phone.replace(/[\s\-()]/g, '');

    // Check for valid Indian phone number patterns (after stripping +91 or 0)
    // Must be 10 digits starting with [6-9]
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
