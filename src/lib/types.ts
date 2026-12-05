export type UserRole = "viewer" | "editor" | "reviewer" | "admin";

export type EntryCategory = "Fundamentals" | "Disease" | "Preventive Care";

export type EntryStatus = "draft" | "in_review" | "published" | "archived";

export interface SectionSourceRef {
  source_document_id: string;
  document_title: string;
  page_numbers?: number[];
  page_range?: string;
  excerpt?: string;
}

export interface EntrySection {
  title: string;
  html: string;
  sources?: SectionSourceRef[];
}

export interface EntryImage {
  url: string;
  caption?: string;
}

export interface ClinicalEntry {
  id: string;
  slug: string;
  category: EntryCategory;
  icon: string;
  title: string;
  sanskrit_name: string;
  dosha_tags: string[];
  species_tags: string[];
  summary: string;
  sections: EntrySection[];
  images: EntryImage[];
  status: EntryStatus;
  review_note: string;
  author_id: string | null;
  author_name: string;
  reviewed_by: string | null;
  published_at: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  title: string;
  role: UserRole;
  created_at: string;
  updated_at: string;
}

export interface AuditLog {
  id: string;
  actor_id: string | null;
  actor_email: string;
  action: string;
  target_type: string;
  target_id: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface AuthSessionState {
  configured: boolean;
  user: {
    id: string;
    email: string;
  } | null;
  profile: UserProfile | null;
  role: UserRole;
  isDemoPreview: boolean;
}

export const ROLE_META: Record<
  UserRole,
  {
    label: string;
    shortLabel: string;
    description: string;
    badgeClass: string;
    capabilities: string[];
  }
> = {
  viewer: {
    label: "Viewer / Practitioner",
    shortLabel: "Viewer",
    description: "Read published protocols, search Materia Medica, print dosage sheets, and manage personal bookmarks.",
    badgeClass: "border-stone-400/70 bg-stone-100/80 text-stone-700",
    capabilities: [
      "Read all published clinical protocols",
      "Cross-reference herbs & formulations",
      "Bookmark protocols & print dosage sheets",
    ],
  },
  editor: {
    label: "Editor / Clinician",
    shortLabel: "Editor",
    description: "Draft new clinical monographs, update drafts or pending submissions, and upload clinical photos.",
    badgeClass: "border-[#6E7A4C]/50 bg-[#EFF2E6] text-[#44502A]",
    capabilities: [
      "Create new protocol drafts",
      "Edit drafts & in-review submissions",
      "Submit protocols for clinical review",
      "Upload clinical photography",
    ],
  },
  reviewer: {
    label: "Clinical Reviewer",
    shortLabel: "Reviewer",
    description: "Inspect clinical submissions, verify dosages & safety notes, approve for publication, or request revisions.",
    badgeClass: "border-[#BE7A2B]/50 bg-[#FBF2E4] text-[#8C5416]",
    capabilities: [
      "Inspect all drafts & review queue entries",
      "Approve & publish protocols to the public ledger",
      "Request revisions with clinical review notes",
      "Archive outdated protocols",
    ],
  },
  admin: {
    label: "Administrator",
    shortLabel: "Admin",
    description: "Full editorial & system authority: manage user RBAC roles, delete records, import/export backups, and inspect audit logs.",
    badgeClass: "border-[#A2503C]/50 bg-[#FBEFE8] text-[#843826]",
    capabilities: [
      "Full CRUD across all protocol statuses",
      "Assign & revoke user RBAC roles",
      "Seed database & import/export JSON backups",
      "Inspect full system audit trail",
    ],
  },
};

export const STATUS_META: Record<
  EntryStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  published: {
    label: "Published",
    badgeClass: "border-[#6E7A4C]/45 bg-[#EFF2E6] text-[#44502A]",
    dotClass: "bg-[#535E39]",
  },
  in_review: {
    label: "In Review",
    badgeClass: "border-[#BE7A2B]/45 bg-[#FBF2E4] text-[#8C5416]",
    dotClass: "bg-[#BE7A2B]",
  },
  draft: {
    label: "Draft",
    badgeClass: "border-stone-400/60 bg-stone-100 text-stone-700",
    dotClass: "bg-stone-500",
  },
  archived: {
    label: "Archived",
    badgeClass: "border-[#A2503C]/40 bg-[#FBEFE8] text-[#843826]",
    dotClass: "bg-[#A2503C]",
  },
};

export const CATEGORY_LABELS: Record<EntryCategory, string> = {
  Fundamentals: "Fundamentals",
  Disease: "Disease",
  "Preventive Care": "Preventive & Productivity Care",
};

export function canAccessStudio(role: UserRole): boolean {
  return role === "editor" || role === "reviewer" || role === "admin";
}

export function canCreateEntry(role: UserRole): boolean {
  return role === "editor" || role === "admin";
}

export function canEditEntry(role: UserRole, entry: ClinicalEntry): boolean {
  if (role === "admin" || role === "reviewer") return true;
  if (role === "editor") {
    return entry.status === "draft" || entry.status === "in_review";
  }
  return false;
}

export function canReviewEntry(role: UserRole): boolean {
  return role === "reviewer" || role === "admin";
}

export function canDeleteEntry(
  role: UserRole,
  entry: ClinicalEntry,
  userId?: string | null
): boolean {
  if (role === "admin") return true;
  if (
    role === "editor" &&
    entry.status === "draft" &&
    Boolean(userId) &&
    entry.author_id === userId
  ) {
    return true;
  }
  return false;
}

export function canManageUsers(role: UserRole): boolean {
  return role === "admin";
}

// ============================================================================
// Stage 2: Document Ingestion & Provenance Domain Models
// ============================================================================

export type SourceMimeType =
  | "application/pdf"
  | "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export type SourceProcessingStatus =
  | "pending"
  | "queued"
  | "processing"
  | "extracted"
  | "completed"
  | "failed"
  | "archived";

export interface SourceDocument {
  id: string;
  filename: string;
  drive_file_id: string | null;
  drive_web_view_link: string;
  mime_type: SourceMimeType;
  file_size: number;
  checksum: string;
  storage_path: string;
  page_count: number | null;
  processing_status: SourceProcessingStatus;
  uploaded_by: string | null;
  created_at: string;
  updated_at: string;
}

export type IngestionJobStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled";

export type IngestionStage =
  | "init"
  | "downloading"
  | "validating"
  | "extracting"
  | "ocr"
  | "segmenting"
  | "saving"
  | "matching"
  | "structuring"
  | "staging"
  | "done"
  | "completed";

export interface IngestionJob {
  id: string;
  source_document_id: string;
  idempotency_key: string | null;
  status: IngestionJobStatus;
  current_stage: IngestionStage;
  progress: number;
  retry_count: number;
  max_retries?: number;
  worker_id?: string | null;
  lease_expires_at?: string | null;
  last_heartbeat_at?: string | null;
  failure_stage?: string | null;
  extraction_metadata?: Record<string, unknown>;
  error_details: Record<string, unknown>;
  triggered_by: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface SourceDocumentWithJob extends SourceDocument {
  latest_job?: IngestionJob | null;
  segment_count?: number;
}

export interface DocumentSegment {
  id: string;
  source_document_id: string;
  ingestion_job_id: string;
  segment_order: number;
  detected_heading: string;
  extracted_text: string;
  structured_extraction: Record<string, unknown>;
  start_page: number | null;
  end_page: number | null;
  detected_concept: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export type StagedAction = "create" | "merge";

export type KnowledgeCategory =
  | "disease"
  | "symptom"
  | "medicinal_plant"
  | "formulation"
  | "formulation_ingredient"
  | "preparation_method"
  | "treatment_procedure"
  | "concept_relationship";

export type AIExtractionJobStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled";

export type AIExtractionStage =
  | "init"
  | "loading_segments"
  | "matching"
  | "extracting"
  | "validating"
  | "saving"
  | "done"
  | "failed";

export interface AIExtractionJob {
  id: string;
  source_document_id: string;
  source_ingestion_job_id: string;
  idempotency_key: string | null;
  status: AIExtractionJobStatus;
  current_stage: AIExtractionStage;
  progress: number;
  total_batches: number;
  completed_batches: number;
  retry_count: number;
  max_retries: number;
  worker_id: string | null;
  lease_expires_at: string | null;
  last_heartbeat_at: string | null;
  failure_stage: string | null;
  error_details: Record<string, unknown>;
  provider_name: string;
  model_name: string;
  prompt_version: string;
  proposals_created: number;
  extraction_metadata: Record<string, unknown>;
  triggered_by: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export type StagedReviewStatus =
  | "pending"
  | "needs_revision"
  | "approved"
  | "rejected"
  | "published";

export interface StagedEntryPayload {
  sanskrit_name: string;
  summary: string;
  dosha_tags: string[];
  species_tags: string[];
  sections: EntrySection[];
  images: EntryImage[];
  source_segment_ids: string[];
  knowledge_category?: KnowledgeCategory;
  original_term?: string;
  proposed_display_term?: string;
  description?: string;
  attributes?: Record<string, unknown>;
  related_concepts?: Array<{
    term: string;
    category?: KnowledgeCategory | null;
    relationship_type?: string;
  }>;
  relationship_type?: string | null;
  evidence_strength?: "explicit" | "mentioned_without_detail";
  uncertainty_note?: string | null;
  confidence_disclaimer?: string;
  evidence?: {
    supporting_quote?: string;
    source_document_id?: string;
    source_segment_id?: string;
    segment_order?: number;
    heading?: string;
    start_page?: number | null;
    end_page?: number | null;
    page_range_label?: string | null;
    segment_extraction_metadata?: Record<string, unknown>;
  };
  match_suggestions?: Array<{
    match_source: string;
    record_id: string;
    title: string;
    slug?: string;
    category: string;
    match_type: string;
    score: number;
    rationale: string;
  }>;
  extraction_metadata?: Record<string, unknown>;
}

export interface ReviewedStagedPayload {
  title: string;
  slug: string;
  category: EntryCategory;
  icon?: string;
  sanskrit_name: string;
  summary: string;
  dosha_tags: string[];
  species_tags: string[];
  sections: EntrySection[];
  knowledge_category?: KnowledgeCategory | null;
  original_term?: string;
  relationship_type?: EntrySourceRelationship;
  clinical_notes?: string;
}

export interface StagedEntry {
  id: string;
  ingestion_job_id: string;
  ai_extraction_job_id?: string | null;
  source_document_id: string;
  source_segment_id?: string | null;
  knowledge_category?: KnowledgeCategory | null;
  original_term?: string;
  proposal_fingerprint?: string | null;
  proposed_title: string;
  proposed_slug: string;
  proposed_category: EntryCategory;
  matched_entry_id: string | null;
  reviewed_entry_id?: string | null;
  published_entry_id: string | null;
  proposed_action: StagedAction;
  confidence_score: number;
  extracted_payload: StagedEntryPayload;
  reviewed_payload?: ReviewedStagedPayload | Record<string, unknown> | null;
  review_status: StagedReviewStatus;
  reviewer_notes: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  last_edited_by?: string | null;
  last_edited_at?: string | null;
  review_version?: number;
  created_at: string;
  updated_at: string;
}

export type EntrySourceRelationship =
  | "primary_source"
  | "supplemental"
  | "dosage_reference"
  | "case_study"
  | "image_source";

export interface PageRange {
  start: number;
  end: number;
}

export interface EntrySource {
  id: string;
  entry_id: string;
  source_document_id: string;
  staged_entry_id: string | null;
  page_ranges: PageRange[];
  page_range_label: string;
  relationship_type: EntrySourceRelationship;
  verified_by: string | null;
  verified_at: string;
}
