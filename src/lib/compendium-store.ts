import { revalidatePath, revalidateTag, unstable_cache } from "next/cache";
import zipCompendiumJson from "@/data/zip-compendium.json";
import { createServiceRoleSupabaseClient } from "./supabase/admin";
import { sanitizeClinicalHtml } from "./sanitize";
import type {
  CompendiumArticle,
  CompendiumDocument,
  CompendiumSection,
} from "./compendium-types";

export const COMPENDIUM_CACHE_TAG = "compendium-cms";
const STORAGE_BUCKET = "source-documents";
const STORAGE_PATH = "cms/compendium-data.json";

export function getBundledZipCompendium(): CompendiumDocument {
  const raw = zipCompendiumJson as CompendiumDocument;
  return {
    version: raw.version ?? 1,
    updatedAt: raw.updatedAt ?? new Date().toISOString(),
    sections: (raw.sections ?? []).map((s) => ({
      id: s.id,
      name: s.name,
      color: s.color,
      cssClass: s.cssClass,
      entries: (s.entries ?? []).map((e) => ({
        id: e.id,
        title: e.title,
        body: e.body,
      })),
    })),
  };
}

function normalizeDocument(raw: unknown): CompendiumDocument {
  const fallback = getBundledZipCompendium();
  if (!raw || typeof raw !== "object") return fallback;
  const obj = raw as Partial<CompendiumDocument>;
  if (!Array.isArray(obj.sections)) return fallback;

  const sections: CompendiumSection[] = obj.sections
    .filter((s): s is CompendiumSection => Boolean(s && typeof s.id === "string" && typeof s.name === "string"))
    .map((s) => ({
      id: s.id,
      name: s.name.trim() || "Untitled Section",
      color: s.color || "#2f6b45",
      cssClass: s.cssClass || "i-dra",
      entries: Array.isArray(s.entries)
        ? s.entries
            .filter((e): e is CompendiumArticle => Boolean(e && typeof e.id === "string" && typeof e.title === "string"))
            .map((e) => ({
              id: e.id,
              title: e.title.trim() || "Untitled Topic",
              body: typeof e.body === "string" ? e.body : "",
            }))
        : [],
    }));

  return {
    version: typeof obj.version === "number" ? obj.version : 1,
    updatedAt:
      typeof obj.updatedAt === "string" ? obj.updatedAt : new Date().toISOString(),
    sections,
  };
}

export async function fetchCompendiumUncached(): Promise<CompendiumDocument> {
  const serviceClient = createServiceRoleSupabaseClient();
  if (!serviceClient) {
    return getBundledZipCompendium();
  }

  try {
    const { data, error } = await serviceClient.storage
      .from(STORAGE_BUCKET)
      .download(STORAGE_PATH);

    if (error || !data) {
      return getBundledZipCompendium();
    }

    const text = await data.text();
    return normalizeDocument(JSON.parse(text));
  } catch {
    return getBundledZipCompendium();
  }
}

const getCachedCompendium = unstable_cache(
  fetchCompendiumUncached,
  ["compendium-cms-doc-v1"],
  {
    tags: [COMPENDIUM_CACHE_TAG],
    revalidate: 300,
  }
);

export async function getCompendiumData(): Promise<CompendiumDocument> {
  return getCachedCompendium();
}

export async function saveCompendiumData(
  doc: CompendiumDocument
): Promise<{ ok: boolean; error?: string; document?: CompendiumDocument }> {
  const serviceClient = createServiceRoleSupabaseClient();
  if (!serviceClient) {
    return {
      ok: false,
      error:
        "Supabase service role key is not configured. Set SUPABASE_SERVICE_ROLE_KEY in environment variables.",
    };
  }

  const sanitized: CompendiumDocument = {
    version: (doc.version ?? 1) + 1,
    updatedAt: new Date().toISOString(),
    sections: doc.sections.map((sec) => ({
      id: sec.id,
      name: sec.name.trim(),
      color: sec.color,
      cssClass: sec.cssClass,
      entries: sec.entries.map((entry) => ({
        id: entry.id,
        title: entry.title.trim(),
        body: sanitizeClinicalHtml(entry.body),
      })),
    })),
  };

  const payloadBuffer = Buffer.from(JSON.stringify(sanitized), "utf8");
  const { error } = await serviceClient.storage
    .from(STORAGE_BUCKET)
    .upload(STORAGE_PATH, payloadBuffer, {
      contentType: "application/json",
      upsert: true,
    });

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidateTag(COMPENDIUM_CACHE_TAG, { expire: 0 });
  revalidatePath("/");
  revalidatePath("/admin");
  revalidatePath("/herbs");

  return { ok: true, document: sanitized };
}
