import { createServerSupabaseClient } from "./supabase/server";
import { createServiceRoleSupabaseClient } from "./supabase/admin";
import { isSupabaseConfigured } from "./supabase/config";
import { SEED_ENTRIES } from "./seed-data";
import {
  normalizeUserRole,
  type AuditLog,
  type ClinicalEntry,
  type EntryCategory,
  type EntryImage,
  type EntrySection,
  type EntryStatus,
  type KnowledgeCategory,
  type PublicEntrySourceCitation,
  type SourceDocument,
  type UserProfile,
} from "./types";

interface RawEntryRow {
  id: string;
  slug: string;
  category: EntryCategory;
  icon: string;
  title: string;
  sanskrit_name: string;
  dosha_tags: string[] | null;
  species_tags: string[] | null;
  summary: string;
  sections: EntrySection[] | null;
  images: Array<EntryImage | string> | null;
  status: EntryStatus;
  review_note: string | null;
  author_id: string | null;
  author_name: string | null;
  reviewed_by: string | null;
  published_at: string | null;
  sort_order: number | null;
  created_at: string;
  updated_at: string;
}

function normalizeEntry(row: RawEntryRow): ClinicalEntry {
  const images: EntryImage[] = (row.images ?? []).map((img) =>
    typeof img === "string" ? { url: img } : img
  );
  return {
    id: row.id,
    slug: row.slug,
    category: row.category,
    icon: row.icon || "📜",
    title: row.title,
    sanskrit_name: row.sanskrit_name || "",
    dosha_tags: row.dosha_tags ?? [],
    species_tags: row.species_tags ?? ["Cattle", "Buffalo"],
    summary: row.summary || "",
    sections: Array.isArray(row.sections) ? row.sections : [],
    images,
    status: row.status || "published",
    review_note: row.review_note || "",
    author_id: row.author_id,
    author_name: row.author_name || "Dr. Ravi Bhat",
    reviewed_by: row.reviewed_by,
    published_at: row.published_at,
    sort_order: row.sort_order ?? 100,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export interface EntriesResult {
  entries: ClinicalEntry[];
  source: "supabase" | "seed-fallback";
  dbEmpty: boolean;
}

export async function listEntries(options?: {
  includeNonPublished?: boolean;
}): Promise<EntriesResult> {
  const includeNonPublished = options?.includeNonPublished ?? false;

  if (!isSupabaseConfigured()) {
    const filtered = includeNonPublished
      ? SEED_ENTRIES
      : SEED_ENTRIES.filter((e) => e.status === "published");
    return { entries: filtered, source: "seed-fallback", dbEmpty: false };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return { entries: SEED_ENTRIES, source: "seed-fallback", dbEmpty: false };
  }

  let query = supabase
    .from("entries")
    .select("*")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false });

  if (!includeNonPublished) {
    query = query.eq("status", "published");
  }

  const { data, error } = await query;

  if (error) {
    return { entries: SEED_ENTRIES, source: "seed-fallback", dbEmpty: false };
  }

  if (!data || data.length === 0) {
    // Check if database has any entries at all
    const { count } = await supabase
      .from("entries")
      .select("id", { count: "exact", head: true });
    if (!count || count === 0) {
      const fallback = includeNonPublished
        ? SEED_ENTRIES
        : SEED_ENTRIES.filter((e) => e.status === "published");
      return { entries: fallback, source: "seed-fallback", dbEmpty: true };
    }
    return { entries: [], source: "supabase", dbEmpty: false };
  }

  const normalizedEntries = (data as RawEntryRow[]).map(normalizeEntry);

  // Enrich published entries with their linked staged knowledge_category (used to
  // organize entries into Siddhanta / Dravyaguna / Roga / Chikitsa / Aushadha Yoga).
  try {
    const metaClient = createServiceRoleSupabaseClient() ?? supabase;
    const { data: stagedLinks } = await metaClient
      .from("staged_entries")
      .select("published_entry_id, knowledge_category")
      .not("published_entry_id", "is", null)
      .not("knowledge_category", "is", null);

    if (Array.isArray(stagedLinks) && stagedLinks.length > 0) {
      const kcMap = new Map<string, Set<KnowledgeCategory>>();
      for (const row of stagedLinks as Array<{
        published_entry_id: string | null;
        knowledge_category: KnowledgeCategory | null;
      }>) {
        if (!row.published_entry_id || !row.knowledge_category) continue;
        let set = kcMap.get(row.published_entry_id);
        if (!set) {
          set = new Set<KnowledgeCategory>();
          kcMap.set(row.published_entry_id, set);
        }
        set.add(row.knowledge_category);
      }
      for (const entry of normalizedEntries) {
        const kcs = kcMap.get(entry.id);
        if (kcs && kcs.size > 0) {
          entry.knowledge_categories = Array.from(kcs);
        }
      }
    }
  } catch {
    // Non-fatal: classification falls back cleanly to entry.category when metadata is unavailable.
  }

  return {
    entries: normalizedEntries,
    source: "supabase",
    dbEmpty: false,
  };
}

export async function getEntryBySlug(slug: string): Promise<{
  entry: ClinicalEntry | null;
  source: "supabase" | "seed-fallback";
}> {
  if (!isSupabaseConfigured()) {
    const found = SEED_ENTRIES.find((e) => e.slug === slug) ?? null;
    return { entry: found, source: "seed-fallback" };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      entry: SEED_ENTRIES.find((e) => e.slug === slug) ?? null,
      source: "seed-fallback",
    };
  }

  const { data, error } = await supabase
    .from("entries")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();

  if (!error && data) {
    return { entry: normalizeEntry(data as RawEntryRow), source: "supabase" };
  }

  // Fallback to seed data if DB hasn't been seeded yet
  const { count } = await supabase
    .from("entries")
    .select("id", { count: "exact", head: true });
  if (!count || count === 0) {
    return {
      entry: SEED_ENTRIES.find((e) => e.slug === slug) ?? null,
      source: "seed-fallback",
    };
  }

  return { entry: null, source: "supabase" };
}

export async function getEntryById(id: string): Promise<ClinicalEntry | null> {
  if (!isSupabaseConfigured()) {
    return SEED_ENTRIES.find((e) => e.id === id) ?? null;
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("entries")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error || !data) {
    return SEED_ENTRIES.find((e) => e.id === id) ?? null;
  }
  return normalizeEntry(data as RawEntryRow);
}

export async function getUserBookmarkIds(userId: string | null): Promise<string[]> {
  if (!userId || !isSupabaseConfigured()) return [];
  const supabase = await createServerSupabaseClient();
  if (!supabase) return [];

  const { data } = await supabase
    .from("bookmarks")
    .select("entry_id")
    .eq("user_id", userId);

  return (data ?? []).map((r: { entry_id: string }) => r.entry_id);
}

export async function listAllProfiles(): Promise<UserProfile[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createServerSupabaseClient();
  if (!supabase) return [];

  const { data } = await supabase
    .from("profiles")
    .select("*")
    .order("created_at", { ascending: true });

  return ((data as Array<Record<string, unknown>> | null) ?? []).map((row) => ({
    ...(row as unknown as UserProfile),
    role: normalizeUserRole(row.role),
  }));
}

export async function getEntrySourcesByEntryId(
  entryId: string
): Promise<PublicEntrySourceCitation[]> {
  if (!entryId || !isSupabaseConfigured()) return [];
  const supabase = await createServerSupabaseClient();
  if (!supabase) return [];

  const { data: sourceRows, error } = await supabase
    .from("entry_sources")
    .select(
      "id, entry_id, source_document_id, staged_entry_id, relationship_type, page_ranges, page_range_label, verified_by, verified_at"
    )
    .eq("entry_id", entryId)
    .order("verified_at", { ascending: true });

  if (error || !sourceRows || sourceRows.length === 0) return [];

  const docIds = Array.from(
    new Set(
      sourceRows
        .map((r: { source_document_id?: string }) => r.source_document_id)
        .filter((v): v is string => Boolean(v))
    )
  );

  const docMap = new Map<
    string,
    { id: string; filename: string; mime_type: string }
  >();
  if (docIds.length > 0) {
    const { data: docs } = await supabase
      .from("source_documents")
      .select("id, filename, mime_type")
      .in("id", docIds);
    for (const d of (docs ?? []) as Array<{
      id: string;
      filename: string;
      mime_type: string;
    }>) {
      docMap.set(d.id, d);
    }
  }

  return sourceRows.map((row: Record<string, unknown>) => {
    const docId = String(row.source_document_id ?? "");
    const doc = docMap.get(docId);
    const rawRanges = Array.isArray(row.page_ranges) ? row.page_ranges : [];
    return {
      id: String(row.id ?? ""),
      entry_id: String(row.entry_id ?? entryId),
      source_document_id: docId,
      staged_entry_id: row.staged_entry_id ? String(row.staged_entry_id) : null,
      document_filename: doc?.filename ?? "Source Document",
      document_mime_type: doc?.mime_type ?? "",
      relationship_type:
        (row.relationship_type as PublicEntrySourceCitation["relationship_type"]) ??
        "primary_source",
      page_ranges: rawRanges
        .filter((r): r is { start: number; end: number } => Boolean(r && typeof r === "object"))
        .map((r) => ({
          start: Number(r.start ?? 0),
          end: Number(r.end ?? r.start ?? 0),
        })),
      page_range_label: String(row.page_range_label ?? ""),
      verified_by: row.verified_by ? String(row.verified_by) : null,
      verified_at: String(row.verified_at ?? ""),
    };
  });
}

export async function listAuditLogs(limit = 50): Promise<AuditLog[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createServerSupabaseClient();
  if (!supabase) return [];

  const { data } = await supabase
    .from("audit_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);

  return (data as AuditLog[] | null) ?? [];
}

export async function listSourceDocuments(
  limit = 250
): Promise<SourceDocument[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createServerSupabaseClient();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("source_documents")
    .select(
      "id, filename, drive_file_id, drive_web_view_link, mime_type, file_size, checksum, storage_path, page_count, processing_status, uploaded_by, created_at, updated_at"
    )
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error || !data) return [];
  return data as SourceDocument[];
}
