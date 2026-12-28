"use client";

import { useEffect, useRef, useState, FormEvent } from "react";
import styles from "./RegistrationForm.module.scss";
import { RegistrationData } from "@/types";
import { GRADUATION_YEAR_MAX, GRADUATION_YEAR_MIN, validateRegistrationData, validateFields, ValidationErrors } from "@/lib/utils/validation";

type Step = 1 | 2 | 3 | 4;

const stepFields: (keyof RegistrationData)[][] = [
    ["fullName", "phoneNumber", "whatsappNumber"],
    ["college", "degree", "branch", "graduationYear"],
    ["city", "state", "country"],
    ["githubUrl", "linkedinUrl", "portfolioUrl"],
];

function registrationDraftKey(userId: string) {
    return `participant-registration:${userId}`;
}

export function clearRegistrationDraft(userId: string) {
    try { sessionStorage.removeItem(registrationDraftKey(userId)); } catch { /* Storage may be unavailable. */ }
}

function readRegistrationDraft(userId: string) {
    const defaults = { step: 1 as Step, data: { country: "India" } as Partial<RegistrationData>, whatsappSame: false };
    try {
        const stored = JSON.parse(sessionStorage.getItem(registrationDraftKey(userId)) ?? 'null');
        if (!stored || ![1, 2, 3, 4].includes(stored.step) || !stored.data || typeof stored.data !== "object") return defaults;
        const data = Object.fromEntries(stepFields.flat().flatMap(field => {
            const value = stored.data[field];
            return typeof value === "string" || (field === "graduationYear" && typeof value === "number")
                ? [[field, value]] : [];
        })) as Partial<RegistrationData>;
        const firstIncomplete = stepFields.findIndex((fields, index) => index < stored.step - 1 &&
            Object.keys(validateFields(data, fields)).length > 0);
        return { step: firstIncomplete < 0 ? stored.step as Step : (firstIncomplete + 1) as Step,
            data, whatsappSame: stored.whatsappSame === true };
    } catch {
        return defaults;
    }
}

interface Props {
    userId: string;
    onSubmit: (data: RegistrationData) => Promise<void>;
    loading: boolean;
    error: string | null;
}

export default function RegistrationForm({ userId, onSubmit, loading, error }: Props) {
    const [draft] = useState(() => readRegistrationDraft(userId));
    const [currentStep, setCurrentStep] = useState<Step>(draft.step);
    const [formData, setFormData] = useState(draft.data);
    const [validationErrors, setValidationErrors] = useState<ValidationErrors>({});
    const [whatsappSame, setWhatsappSame] = useState(draft.whatsappSame);
    const formRef = useRef<HTMLFormElement>(null);
    const focusInvalidField = useRef(false);

    useEffect(() => {
        try {
            sessionStorage.setItem(registrationDraftKey(userId), JSON.stringify({
                step: currentStep, data: formData, whatsappSame,
            }));
        } catch { /* Keep working with the current in-memory form. */ }
    }, [userId, currentStep, formData, whatsappSame]);

    useEffect(() => {
        if (!focusInvalidField.current) return;
        focusInvalidField.current = false;
        formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    }, [validationErrors, currentStep]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const { name, value } = e.target;

        setFormData(prev => ({
            ...prev,
            [name]: value,
            ...(name === "phoneNumber" && whatsappSame
                ? { whatsappNumber: value }
                : {}),
        }));

        if (validationErrors[name]) {
            const clone = { ...validationErrors };
            delete clone[name];

            // Also clear whatsappNumber error if phone number is updated and whatsappSame is true
            if (name === "phoneNumber" && whatsappSame && clone.whatsappNumber) {
                delete clone.whatsappNumber;
            }

            setValidationErrors(clone);
        }
    };

    const validateStep = (): boolean => {
        const errors = validateFields(formData, stepFields[currentStep - 1]);

        focusInvalidField.current = Object.keys(errors).length > 0;
        setValidationErrors(errors);
        return Object.keys(errors).length === 0;
    };

    const next = () => validateStep() && setCurrentStep(s => (s + 1) as Step);
    const prev = () => setCurrentStep(s => (s - 1) as Step);

    const submit = async (e?: FormEvent) => {
        e?.preventDefault();
        if (loading) return;
        if (currentStep < 4) {
            next();
            return;
        }
        const errors = validateRegistrationData(formData);
        if (Object.keys(errors).length) {
            const firstInvalidStep = stepFields.findIndex(fields => fields.some(field => errors[field]));
            focusInvalidField.current = true;
            setCurrentStep((firstInvalidStep + 1) as Step);
            setValidationErrors(errors);
            return;
        }
        await onSubmit(formData as RegistrationData);
    };

    const deviceInput = (
        name: keyof RegistrationData,
        label: string,
        type = "text",
        required = true,
        inputProps: React.InputHTMLAttributes<HTMLInputElement> = {}
    ) => (
        <div
            className={`${styles.inputGroup} ${validationErrors[name] ? styles.errorLine : ""
                }`}
        >
            <label htmlFor={name} className={styles.deviceLabel}>
                {label} {required && <span className={styles.required}>*</span>}
            </label>

            <div className={styles.valueWrapper}>
                <input
                    id={name}
                    name={name}
                    aria-required={required}
                    aria-invalid={!!validationErrors[name]}
                    aria-describedby={validationErrors[name] ? name + '-error' : undefined}
                    type={type}
                    value={formData[name] ?? ""}
                    onChange={handleChange}
                    onBlur={() => {
                        const fieldErrors = validateFields(formData, [name]);
                        setValidationErrors(prev => {
                            const next = { ...prev };
                            if (fieldErrors[name]) next[name] = fieldErrors[name];
                            else delete next[name];
                            return next;
                        });
                    }}
                    className={styles.deviceInput}
                    {...inputProps}
                />
                {validationErrors[name] && (
                    <p id={name + '-error'} role="alert" className={styles.fieldError}>{validationErrors[name]}</p>
                )}
            </div>


        </div>
    );

    return (
        <div className={styles.formContainer}>
            <div className={styles.headerZone}>
                <h2 className={styles.title}>
                    {["Personal Information", "Education", "Location", "Social Profiles"][currentStep - 1]}
                </h2>
                <p className={styles.subtitle}>Step {currentStep} of 4</p>
            </div>

            {error && (
                <div role="alert" className={styles.errorMessage}>
                    <strong>Registration couldn’t be completed</strong>
                    <p>{error}</p>
                </div>
            )}

            <form id="participant-registration" ref={formRef} className={styles.formBody} onSubmit={submit} noValidate>
                {currentStep === 1 && (
                    <>
                        {deviceInput("fullName", "Full Name", "text", true, { minLength: 2, maxLength: 100, autoComplete: "name", placeholder: "e.g. Aarav Patel" })}
                        {deviceInput("phoneNumber", "Phone Number", "tel", true, { maxLength: 15, inputMode: "tel", autoComplete: "tel", placeholder: "e.g. 9876543210" })}

                        <div className={styles.choiceLine}>
                            <span className={styles.deviceLabel}>WhatsApp number same as phone number</span>
                            <div className={styles.choiceGroup}>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setWhatsappSame(true);
                                        // Copy phone number to whatsapp if phone exists
                                        if (formData.phoneNumber) {
                                            setFormData(prev => ({ ...prev, whatsappNumber: formData.phoneNumber }));
                                            // Clear whatsapp validation error
                                            if (validationErrors.whatsappNumber) {
                                                const clone = { ...validationErrors };
                                                delete clone.whatsappNumber;
                                                setValidationErrors(clone);
                                            }
                                        }
                                    }}
                                    aria-pressed={whatsappSame}
                                    className={`${styles.choice} ${whatsappSame ? styles.active : ""}`}
                                >
                                    YES
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setWhatsappSame(false)}
                                    aria-pressed={!whatsappSame}
                                    className={`${styles.choice} ${!whatsappSame ? styles.active : ""}`}
                                >
                                    NO
                                </button>
                            </div>
                        </div>

                        {!whatsappSame &&
                            deviceInput("whatsappNumber", "WhatsApp Number", "tel", true, { maxLength: 15, inputMode: "tel", autoComplete: "tel", placeholder: "e.g. 9876543210" })}
                    </>
                )}

                {currentStep === 2 && (
                    <>
                        {deviceInput("college", "College", "text", true, { minLength: 2, maxLength: 150, autoComplete: "organization", placeholder: "e.g. Nirma University" })}
                        {deviceInput("degree", "Degree", "text", true, { minLength: 2, maxLength: 80, placeholder: "e.g. B.Tech" })}
                        {deviceInput("branch", "Branch", "text", true, { minLength: 2, maxLength: 100, placeholder: "e.g. Computer Science" })}
                        {deviceInput("graduationYear", "Graduation Year", "number", true, { min: GRADUATION_YEAR_MIN, max: GRADUATION_YEAR_MAX, step: 1, inputMode: "numeric", placeholder: "e.g. 2027" })}
                    </>
                )}

                {currentStep === 3 && (
                    <>
                        {deviceInput("city", "City", "text", true, { minLength: 2, maxLength: 80, autoComplete: "address-level2", placeholder: "e.g. Ahmedabad" })}
                        {deviceInput("state", "State", "text", true, { minLength: 2, maxLength: 80, autoComplete: "address-level1", placeholder: "e.g. Gujarat" })}
                        {deviceInput("country", "Country", "text", true, { minLength: 2, maxLength: 80, autoComplete: "country-name", placeholder: "e.g. India" })}
                    </>
                )}

                {currentStep === 4 && (
                    <>
                        {deviceInput("githubUrl", "GitHub", "url", false, { maxLength: 2048, inputMode: "url", placeholder: "https://github.com/username" })}
                        {deviceInput("linkedinUrl", "LinkedIn", "url", false, { maxLength: 2048, inputMode: "url", placeholder: "https://www.linkedin.com/in/username" })}
                        {deviceInput("portfolioUrl", "Portfolio", "url", false, { maxLength: 2048, inputMode: "url", placeholder: "https://your-portfolio.com" })}
                    </>
                )}
            </form>

            <div className={styles.footerZone}>
                {currentStep > 1 ? (
                    <button className={styles.navButton} disabled={loading} onClick={prev}>
                        ← Previous
                    </button>
                ) : (
                    <span />
                )}

                {currentStep < 4 ? (
                    <button className={styles.navButton} type="submit" form="participant-registration">
                        Next →
                    </button>
                ) : (
                    <button
                        className={styles.submitButton}
                        disabled={loading}
                        type="submit"
                        form="participant-registration"
                    >
                        {loading ? "Submitting..." : "Complete Registration"}
                    </button>
                )}
            </div>

            <div className={styles.progressIndicator}>
                {[1, 2, 3, 4].map(step => (
                    <div
                        key={step}
                        className={`${styles.progressDot} ${step <= currentStep ? styles.active : ""
                            }`}
                    />
                ))}
            </div>
        </div>
    );
}
