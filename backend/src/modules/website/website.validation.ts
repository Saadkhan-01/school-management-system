import { z } from "zod";
import { CONTENT_AUDIENCES, CONTENT_ITEM_STATUSES, CONTENT_ITEM_TYPES } from "./contentItem.model";
import { ENQUIRY_STATUSES } from "./enquiry.model";

const emptyToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
/** Optional text: blank form fields arrive as "" and must mean "not provided",
 *  never a validation failure (e.g. saving only the school name). */
const optText = (min: number, max: number) => z.preprocess(emptyToUndefined, z.string().trim().min(min).max(max).optional());
const optUrl = z.preprocess(emptyToUndefined, z.string().trim().max(1000).url("Must be a valid URL").optional());
const link = z.object({ label: z.string().trim().min(1).max(120), url: z.string().trim().min(1).max(500) });

/** Full CMS content update. Every top-level field is optional: the service merges
 *  provided fields into the singleton document, so the admin form may save one
 *  section at a time. Arrays, when provided, replace the stored array wholesale. */
export const websiteContentSchema = z.object({
  schoolName: optText(2, 160),
  tagline: optText(0, 240),
  logoUrl: optUrl,
  hero: z.object({
    title: optText(2, 240),
    subtitle: optText(2, 1000),
    imageUrl: optUrl,
    primaryCtaLabel: optText(0, 80),
    primaryCtaLink: optText(0, 300),
    secondaryCtaLabel: optText(0, 80),
    secondaryCtaLink: optText(0, 300),
  }).optional(),
  aboutText: optText(2, 8000),
  aboutImageUrl: optUrl,
  principal: z.object({
    name: optText(2, 120),
    title: optText(2, 120),
    message: optText(2, 8000),
    photoUrl: optUrl,
  }).optional(),
  stats: z.array(z.object({ label: z.string().trim().min(1).max(80), value: z.string().trim().min(1).max(40) })).max(24).optional(),
  programs: z.array(z.object({ title: z.string().trim().min(1).max(160), description: z.string().trim().min(1).max(2000), imageUrl: optUrl })).max(60).optional(),
  facultyHighlights: z.array(z.object({ name: z.string().trim().min(1).max(120), role: z.string().trim().min(1).max(120), subject: z.string().trim().max(120).optional(), photoUrl: optUrl, bio: z.string().trim().max(1000).optional() })).max(100).optional(),
  facilities: z.array(z.object({ name: z.string().trim().min(1).max(160), description: z.string().trim().min(1).max(2000), icon: z.string().trim().max(60).optional(), imageUrl: optUrl })).max(60).optional(),
  testimonials: z.array(z.object({ name: z.string().trim().min(1).max(120), role: z.string().trim().min(1).max(120), quote: z.string().trim().min(1).max(2000) })).max(60).optional(),
  contact: z.object({
    email: z.preprocess(emptyToUndefined, z.string().trim().email().max(160).optional()),
    phone: optText(5, 40),
    alternatePhone: optText(0, 40),
    address: optText(5, 500),
    city: optText(0, 120),
    mapEmbedUrl: optText(0, 1500),
    mapLink: optText(0, 1000),
    officeHours: optText(0, 200),
  }).optional(),
  footer: z.object({
    aboutText: optText(0, 1000),
    quickLinks: z.array(link).max(30).optional(),
    socialLinks: z.array(link).max(20).optional(),
  }).optional(),
  admissionOpen: z.boolean().optional(),
  isPublished: z.boolean().optional(),
});

/** School settings subset (identity + contact + footer) — same underlying document. */
export const schoolSettingsSchema = websiteContentSchema.pick({
  schoolName: true, tagline: true, logoUrl: true, contact: true, footer: true, admissionOpen: true,
});

export const contentItemSchema = z.object({
  type: z.enum(CONTENT_ITEM_TYPES),
  title: z.string().trim().min(2).max(240),
  description: z.string().trim().max(2000).optional(),
  body: z.string().trim().max(12000).optional(),
  imageUrl: optUrl,
  category: z.string().trim().max(120).optional(),
  eventStart: z.coerce.date().optional(),
  eventEnd: z.coerce.date().optional(),
  location: z.string().trim().max(240).optional(),
  audience: z.enum(CONTENT_AUDIENCES).optional(),
  status: z.enum(CONTENT_ITEM_STATUSES).optional(),
  publishAt: z.coerce.date().optional(),
  isFeatured: z.boolean().optional(),
  attachments: z.array(z.object({ name: z.string().trim().min(1).max(200), url: z.string().trim().min(1).max(1000) })).max(10).optional(),
});

export const contentItemUpdateSchema = contentItemSchema.partial().refine((v) => Object.keys(v).length > 0, { message: "At least one field is required" });

export const enquirySchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().min(7).max(40).optional().or(z.literal("")),
  subject: z.string().trim().min(3).max(200),
  message: z.string().trim().min(10).max(5000),
});

export const enquiryStatusSchema = z.object({
  status: z.enum(ENQUIRY_STATUSES),
  internalNotes: z.string().trim().max(2000).optional(),
  note: z.string().trim().max(1000).optional(),
});
