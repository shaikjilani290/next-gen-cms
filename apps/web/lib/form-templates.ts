import type { FormTemplate } from "./types";

/**
 * Starter form templates for the "New form" flow (P1-C1). Templates are
 * conveniences only — everything they create passes the same strict server-side
 * field/settings validation as hand-built forms.
 */
export const FORM_TEMPLATES: FormTemplate[] = [
  {
    id: "contact",
    name: "Contact form",
    description: "Name, email and message — the everyday contact form.",
    fields: [
      { key: "name", type: "text", label: "Name", required: true, width: "half" },
      { key: "email", type: "email", label: "Email", required: true, width: "half" },
      { key: "subject", type: "text", label: "Subject", placeholder: "What is this about?" },
      { key: "message", type: "textarea", label: "Message", required: true, minLength: 10, maxLength: 2000 },
    ],
    settings: { submitLabel: "Send message", successMessage: "Thanks for reaching out — we reply within one business day." },
  },
  {
    id: "business-inquiry",
    name: "Business inquiry",
    description: "Company context and inquiry type for B2B teams.",
    fields: [
      { key: "company", type: "text", label: "Company", required: true, width: "half" },
      { key: "name", type: "text", label: "Your name", required: true, width: "half" },
      { key: "email", type: "email", label: "Work email", required: true, width: "half" },
      { key: "phone", type: "phone", label: "Phone", width: "half" },
      {
        key: "inquiry_type",
        type: "select",
        label: "Inquiry type",
        required: true,
        options: [
          { label: "Sales", value: "sales" },
          { label: "Support", value: "support" },
          { label: "Partnership", value: "partnership" },
          { label: "Press", value: "press" },
        ],
      },
      { key: "message", type: "textarea", label: "How can we help?", required: true, minLength: 10, maxLength: 2000 },
    ],
    settings: { submitLabel: "Send inquiry", successMessage: "Thanks — the right team will follow up shortly." },
  },
  {
    id: "newsletter-signup",
    name: "Newsletter signup",
    description: "Minimal email capture with consent.",
    fields: [
      { key: "email", type: "email", label: "Email address", required: true, placeholder: "you@company.com" },
      { key: "name", type: "text", label: "First name (optional)", width: "half" },
      {
        key: "consent",
        type: "consent",
        label: "Consent",
        required: true,
        consentLabel: "I agree to receive the newsletter and understand I can unsubscribe anytime.",
      },
    ],
    settings: { submitLabel: "Subscribe", successMessage: "You're on the list — welcome aboard!" },
  },
  {
    id: "quote-request",
    name: "Quote request",
    description: "Project scope, budget and timeline for pricing.",
    fields: [
      { key: "name", type: "text", label: "Name", required: true, width: "half" },
      { key: "email", type: "email", label: "Email", required: true, width: "half" },
      { key: "company", type: "text", label: "Company" },
      {
        key: "project_type",
        type: "radio",
        label: "Project type",
        required: true,
        options: [
          { label: "Website", value: "website" },
          { label: "Web app", value: "webapp" },
          { label: "Design system", value: "design-system" },
          { label: "Other", value: "other" },
        ],
      },
      {
        key: "budget",
        type: "select",
        label: "Budget range",
        options: [
          { label: "Under $10k", value: "under-10k" },
          { label: "$10k–$50k", value: "10k-50k" },
          { label: "$50k–$150k", value: "50k-150k" },
          { label: "$150k+", value: "150k-plus" },
        ],
      },
      {
        key: "timeline",
        type: "select",
        label: "Timeline",
        options: [
          { label: "ASAP", value: "asap" },
          { label: "1–3 months", value: "1-3-months" },
          { label: "3–6 months", value: "3-6-months" },
          { label: "Flexible", value: "flexible" },
        ],
      },
      { key: "details", type: "textarea", label: "Project details", required: true, minLength: 20, maxLength: 3000 },
    ],
    settings: { submitLabel: "Request quote", successMessage: "Thanks — we'll send a tailored quote within two business days." },
  },
  {
    id: "appointment",
    name: "Appointment request",
    description: "Date and time picker style booking request.",
    fields: [
      { key: "name", type: "text", label: "Name", required: true, width: "half" },
      { key: "email", type: "email", label: "Email", required: true, width: "half" },
      { key: "phone", type: "phone", label: "Phone", required: true },
      { key: "preferred_date", type: "date", label: "Preferred date", required: true, width: "half" },
      { key: "preferred_time", type: "time", label: "Preferred time", width: "half" },
      { key: "notes", type: "textarea", label: "Anything we should know?", maxLength: 1000 },
    ],
    settings: { submitLabel: "Request appointment", successMessage: "Request received — we'll confirm your slot by email." },
  },
  {
    id: "admissions-inquiry",
    name: "Admissions inquiry",
    description: "Program and intake questions for schools and courses.",
    fields: [
      { key: "student_name", type: "text", label: "Student name", required: true },
      { key: "email", type: "email", label: "Email", required: true, width: "half" },
      { key: "phone", type: "phone", label: "Phone", width: "half" },
      {
        key: "program",
        type: "select",
        label: "Program of interest",
        required: true,
        options: [
          { label: "Undergraduate", value: "undergraduate" },
          { label: "Graduate", value: "graduate" },
          { label: "Certificate", value: "certificate" },
          { label: "Online", value: "online" },
        ],
      },
      {
        key: "entry_term",
        type: "radio",
        label: "Intended start",
        options: [
          { label: "Fall", value: "fall" },
          { label: "Spring", value: "spring" },
          { label: "Summer", value: "summer" },
        ],
      },
      { key: "questions", type: "textarea", label: "Your questions", maxLength: 2000 },
      {
        key: "consent",
        type: "consent",
        label: "Consent",
        required: true,
        consentLabel: "I agree to be contacted by the admissions team.",
      },
    ],
    settings: { submitLabel: "Send inquiry", successMessage: "Thank you — an admissions advisor will contact you." },
  },
  {
    id: "customer-feedback",
    name: "Customer feedback",
    description: "Rating plus free text with optional contact details.",
    fields: [
      {
        key: "rating",
        type: "radio",
        label: "How was your experience?",
        required: true,
        options: [
          { label: "Excellent", value: "5" },
          { label: "Good", value: "4" },
          { label: "Okay", value: "3" },
          { label: "Poor", value: "2" },
          { label: "Terrible", value: "1" },
        ],
      },
      { key: "feedback", type: "textarea", label: "Your feedback", required: true, minLength: 5, maxLength: 2000 },
      { key: "name", type: "text", label: "Name (optional)", width: "half" },
      { key: "email", type: "email", label: "Email (optional — if we should follow up)", width: "half" },
      { key: "follow_up", type: "checkbox", label: "You may contact me about this feedback" },
    ],
    settings: { submitLabel: "Submit feedback", successMessage: "Thanks for the feedback — we read every response." },
  },
  {
    id: "event-registration",
    name: "Event registration",
    description: "Ticket type, guest count and terms consent.",
    fields: [
      { key: "full_name", type: "text", label: "Full name", required: true },
      { key: "email", type: "email", label: "Email", required: true, width: "half" },
      { key: "phone", type: "phone", label: "Phone", width: "half" },
      {
        key: "ticket_type",
        type: "radio",
        label: "Ticket type",
        required: true,
        options: [
          { label: "Standard", value: "standard" },
          { label: "VIP", value: "vip" },
          { label: "Student", value: "student" },
        ],
      },
      { key: "guests", type: "number", label: "Additional guests", min: 0, max: 10, defaultValue: "0" },
      {
        key: "dietary",
        type: "select",
        label: "Dietary requirements",
        options: [
          { label: "None", value: "none" },
          { label: "Vegetarian", value: "vegetarian" },
          { label: "Vegan", value: "vegan" },
          { label: "Other (note below)", value: "other" },
        ],
      },
      { key: "notes", type: "textarea", label: "Notes", maxLength: 500 },
      {
        key: "terms",
        type: "consent",
        label: "Terms",
        required: true,
        consentLabel: "I accept the event terms and privacy policy.",
      },
    ],
    settings: { submitLabel: "Register", successMessage: "You're registered — confirmation email on its way." },
  },
];