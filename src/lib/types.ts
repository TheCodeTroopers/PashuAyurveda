export type UserRole = "viewer" | "editor" | "reviewer" | "admin";

export type EntryCategory = "Fundamentals" | "Disease" | "Preventive Care";

export type EntryStatus = "draft" | "in_review" | "published" | "archived";

export interface EntrySection {
  title: string;
  html: string;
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
