/** Types mirroring the API's public shapes (apps/api serializers + DTOs). */

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  avatarUrl?: string | null;
  status?: string;
}

export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
  role: string;
  status: string;
  isActive: boolean;
}

export interface MeResponse extends PublicUser {
  organizations: OrganizationSummary[];
  activeOrganizationId?: string | null;
  permissions?: string[];
}

export interface AuthResult {
  user: PublicUser;
  accessToken: string;
  refreshToken?: string;
  organizationId?: string | null;
  role?: string;
}

export interface Site {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  category?: string | null;
  description?: string | null;
  status: "draft" | "live" | "suspended" | "archived";
  published: boolean;
  visibility?: string;
  theme?: string | null;
  favicon?: string | null;
  branding?: Record<string, unknown> | null;
  firstPublishedAt?: string | null;
  lastPublishedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SiteDomain {
  id: string;
  hostname: string;
  status: "pending" | "verified" | "failed";
  isPrimary: boolean;
  sslConfigured?: boolean;
}

export interface PageSummary {
  id: string;
  siteId: string;
  slug: string;
  title: string;
  status: "draft" | "in_review" | "published" | "archived";
  isHomepage: boolean;
  isDynamic: boolean;
  collectionId?: string | null;
  layoutId?: string | null;
  sortOrder: number;
  publishedAt?: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface PageDetail extends PageSummary {
  content: {
    schemaVersion?: number;
    pageId?: string;
    settings?: Record<string, unknown>;
    blocks: any[];
  };
}

export interface PageRevision {
  id: string;
  revisionNumber: number;
  kind: string;
  label?: string | null;
  createdAt: string;
  createdByUserId?: string | null;
}

export interface ThemeSummary {
  slug: string;
  name: string;
  description?: string;
  category?: string;
  tags?: string[];
  version?: string;
  author?: string;
  previewImage?: string | null;
  supportsDarkMode?: boolean;
  minimumPlanSlug?: string | null;
  pageCount?: number;
  layoutCount?: number;
  capabilities?: Record<string, boolean>;
  premium?: boolean;
}

export interface ThemeDetail extends ThemeSummary {
  pages?: { slug: string; title: string; description?: string }[];
  requiredBlocks?: string[];
  capabilities?: Record<string, boolean>;
  preview?: {
    pages: { slug: string; title: string; exists?: boolean }[];
    layouts?: string[];
  };
}

export interface InstalledTheme {
  binding?: {
    themeId?: string;
    themeSlug?: string;
    themeVersion?: number | string;
    activatedAt?: string;
    layoutId?: string | null;
    headerOverride?: { blocks?: any[] } | null;
    footerOverride?: { blocks?: any[] } | null;
    headerPublished?: { blocks?: any[] } | null;
    footerPublished?: { blocks?: any[] } | null;
    headerDraftVersion?: number;
    footerDraftVersion?: number;
    hasUnpublishedChanges?: { header?: boolean; footer?: boolean };
  } | null;
  theme: { id: string; slug: string; name: string; version: string } | null;
  styles?: {
    tokens?: Record<string, unknown>;
    globalCss?: string | null;
    typography?: Record<string, unknown> | null;
  } | null;
}

/** Versioned shared document (header / footer / styles) — ADR-018. */
export type DocumentKind = "header" | "footer" | "styles";

export interface DocumentSummary {
  kind: DocumentKind;
  draft: { blocks?: any[] } & Record<string, unknown> | null;
  published: { blocks?: any[] } & Record<string, unknown> | null;
  draftVersion: number;
  publishedVersion: number;
  hasUnpublishedChanges: boolean;
  publishedAt: string | null;
  updatedAt: string;
}

export interface DocumentRevision {
  id: string;
  revisionNumber: number;
  /** change type for document revisions (pages use `kind`). */
  changeKind?: string;
  kind?: string;
  label?: string | null;
  createdAt: string;
  createdByUserId?: string | null;
  content?: { blocks?: any[] } & Record<string, unknown> | null;
}

/** What the visual builder is editing: a page document or a shared site document. */
export type BuilderScope =
  | { kind: "page"; pageId: string }
  | { kind: "document"; documentKind: "header" | "footer" }
  | { kind: "component"; componentId: string };

/* ------------------------------------------------- reusable components (ADR-020) */

export interface ComponentSummary {
  id: string;
  name: string;
  description: string | null;
  category: string;
  tags: string[];
  status: "draft" | "published" | "archived";
  draftVersion: number;
  publishedVersion: number;
  blockCount: number;
  usageCount: number;
  hasUnpublishedChanges: boolean;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ComponentUsageEntry {
  type: "page" | "document" | "component";
  id: string;
  name: string;
  scope: "draft" | "published";
  detail?: string;
}

export interface ComponentDetail extends ComponentSummary {
  blocks: any[];
  publishedBlocks: any[] | null;
  usage: ComponentUsageEntry[];
}

export interface ComponentRevision {
  id: string;
  componentId: string;
  revisionNumber: number;
  label: string | null;
  changeKind: string;
  createdByUserId: string | null;
  createdAt: string;
  content?: { blocks?: any[] } | null;
}

/** Published-content map entry used for builder-canvas hydration. */
export interface PublishedComponentEntry {
  name: string;
  category: string;
  blocks: any[];
  publishedVersion: number;
}

/* ------------------------------------------------------ section library */

export interface SectionSummary {
  id: string;
  name: string;
  category: string;
  description: string;
  tags: string[];
  blockCount: number;
}

export interface SectionDetail extends SectionSummary {
  blocks: any[];
}

/* --------------------------------------------------------- form builder */

export type FormFieldType =
  | "text"
  | "email"
  | "phone"
  | "number"
  | "textarea"
  | "select"
  | "radio"
  | "checkbox"
  | "consent"
  | "date"
  | "time"
  | "url"
  | "hidden";

export interface FormFieldDef {
  key: string;
  type: FormFieldType;
  label: string;
  required?: boolean;
  placeholder?: string;
  defaultValue?: string;
  helpText?: string;
  minLength?: number;
  maxLength?: number;
  min?: number;
  max?: number;
  options?: { label: string; value: string }[];
  pattern?: string;
  errorMessage?: string;
  width?: "full" | "half";
  consentLabel?: string;
  hiddenValue?: string;
}

export interface FormSettings {
  successMessage?: string;
  submitLabel?: string;
  redirectUrl?: string;
  notifications?: { enabled?: boolean; email?: string };
  retentionDays?: number;
  honeypotField?: string;
}

export interface FormSummary {
  id: string;
  name: string;
  status: "draft" | "published" | "archived";
  draftVersion: number;
  publishedVersion: number;
  fieldCount: number;
  submissionCount: number;
  retentionDays: number;
  hasUnpublishedChanges: boolean;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FormDetail extends FormSummary {
  publicKey: string | null;
  fields: FormFieldDef[];
  publishedFields: FormFieldDef[] | null;
  settings: FormSettings;
}

export interface FormSubmissionRow {
  id: string;
  status: "new" | "read" | "replied" | "spam" | "archived";
  spamScore: string;
  data: Record<string, unknown>;
  referrer: string | null;
  createdAt: string;
  readAt: string | null;
}

export interface FormSubmissionDetail extends FormSubmissionRow {
  userAgent: string | null;
  ipHashPrefix: string | null;
}

/** Render-map entry served by GET /sites/:id/forms/published-map. */
export interface PublishedFormEntry {
  id: string;
  name: string;
  publicKey: string | null;
  fields: FormFieldDef[];
  settings: FormSettings;
  publishedVersion: number;
  disabled: boolean;
}

export interface FormTemplate {
  id: string;
  name: string;
  description: string;
  fields: FormFieldDef[];
  settings?: Partial<FormSettings>;
}

export interface MediaFileItem {
  id: string;
  folderId?: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  width?: number | null;
  height?: number | null;
  altText?: string | null;
  title?: string | null;
  url: string;
  createdAt: string;
}

export interface MediaFolder {
  id: string;
  siteId: string;
  name: string;
  parentId?: string | null;
  createdAt: string;
}

export interface MediaUsage {
  usedBytes: number;
  quotaBytes: number;
  remainingBytes: number;
}

export interface BlockPropField {
  key: string;
  label: string;
  type:
    | "text"
    | "textarea"
    | "richtext"
    | "number"
    | "boolean"
    | "select"
    | "color"
    | "url"
    | "media"
    | "icon"
    | "collection"
    | "repeater"
    | "date"
    | "form";
  group: "content" | "data" | "behavior" | "style";
  default?: unknown;
  options?: { label: string; value: string }[];
  min?: number;
  max?: number;
  step?: number;
  description?: string;
  placeholder?: string;
  itemFields?: BlockPropField[];
  maxItems?: number;
  responsive?: boolean;
}

export interface PaletteBlock {
  type: string;
  version: number;
  label: string;
  description: string;
  category: string;
  icon: string;
  tags: string[];
  container: boolean;
  allowedChildren?: string[] | null;
  props: BlockPropField[];
  defaults: Record<string, unknown>;
  requiresPlugins: string[];
  singleton: boolean;
  source: string;
}

export interface Plan {
  slug: string;
  name: string;
}

export interface Subscription {
  plan?: Plan;
  status?: string;
  currentPeriodEnd?: string | null;
}
/* ------------------------------------------------------ collections (ADR-022) */

export type CollectionFieldType =
  | "text"
  | "textarea"
  | "number"
  | "boolean"
  | "date"
  | "select"
  | "image"
  | "url"
  | "reference";

export interface CollectionFieldDef {
  fieldKey: string;
  type: CollectionFieldType;
  label: string;
  required?: boolean;
  options?: { label: string; value: string }[];
  referenceCollectionId?: string | null;
  sortOrder?: number;
}

export interface CollectionSettings {
  titleField?: string;
  slugField?: string;
  excerptField?: string;
  imageField?: string;
  bodyField?: string;
  listLayout?: "cards" | "list" | "masonry" | "rows";
  listPageSize?: number;
  listColumns?: number;
  listOrderBy?: "published-desc" | "published-asc" | "title-asc" | "manual";
}

export interface CollectionSummary {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  hasRoutes: boolean;
  routeBase: string;
  schemaVersion: number;
  entryCount: number;
  publishedCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CollectionDetail {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  settings: CollectionSettings;
  hasRoutes: boolean;
  routeBase: string;
  schemaVersion: number;
  fields: CollectionFieldDef[];
  createdAt: string;
  updatedAt: string;
}

export type CollectionEntryStatus = "draft" | "published" | "archived";

export interface CollectionEntryRow {
  id: string;
  slug: string;
  status: CollectionEntryStatus;
  version: number;
  publishedVersion: number;
  sortOrder: number;
  data: Record<string, unknown>;
  hasUnpublishedChanges: boolean;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CollectionEntryDetail extends CollectionEntryRow {
  publishedData: Record<string, unknown> | null;
}

export interface CollectionEntryRevision {
  id: string;
  revisionNumber: number;
  label: string | null;
  changeKind: string;
  createdByUserId: string | null;
  createdAt: string;
  content?: { data?: Record<string, unknown>; slug?: string } | null;
}

/** Render-map entry (published data only — what the public site resolves). */
export interface RenderCollectionEntry {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  image: string | null;
  publishedAt: string | null;
  publishedVersion: number;
  sortOrder: number;
  data: Record<string, unknown>;
}

export interface RenderCollection {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  hasRoutes: boolean;
  settings: CollectionSettings;
  fields: CollectionFieldDef[];
  entries: RenderCollectionEntry[];
}
