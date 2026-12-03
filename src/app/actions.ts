"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { DEMO_ROLE_COOKIE, getServerSessionState } from "@/lib/supabase/auth-helpers";
import { SEED_ENTRIES } from "@/lib/seed-data";
import {
  normalizeSectionSourceRefs,
  plainTextToClinicalHtml,
  sanitizeClinicalHtml,
  slugifyTitle,
} from "@/lib/sanitize";
import {
  canCreateEntry,
  canDeleteEntry,
  canEditEntry,
  canManageUsers,
  canReviewEntry,
  ClinicalEntry,
  EntryCategory,
  EntryImage,
  EntrySection,
  EntryStatus,
  UserRole,
} from "@/lib/types";

export interface ActionResult<T = unknown> {
  ok: boolean;
  message: string;
  data?: T;
}

async function writeAuditLog(params: {
  actorId: string | null;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  details?: Record<string, unknown>;
}) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return;
  await supabase.from("audit_logs").insert({
    actor_id: params.actorId,
    actor_email: params.actorEmail,
    action: params.action,
    target_type: params.targetType,
    target_id: params.targetId,
    details: params.details ?? {},
  });
}

export async function setDemoRoleAction(role: UserRole): Promise<ActionResult> {
  if (isSupabaseConfigured()) {
    return {
      ok: false,
      message: "Demo role switching is disabled when Supabase Auth is connected.",
    };
  }
  const cookieStore = await cookies();
  cookieStore.set(DEMO_ROLE_COOKIE, role, {
    path: "/",
    httpOnly: false,
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 7,
  });
  revalidatePath("/", "layout");
  return { ok: true, message: `Preview role switched to ${role}.` };
}

export async function signInAction(formData: FormData): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      message: "Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local.",
    };
  }
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) {
    return { ok: false, message: "Email and password are required." };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) return { ok: false, message: "Supabase client unavailable." };

  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    return { ok: false, message: error.message };
  }

  revalidatePath("/", "layout");
  return { ok: true, message: "Signed in successfully." };
}

export async function signUpAction(formData: FormData): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      message: "Supabase is not configured yet.",
    };
  }
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const fullName = String(formData.get("full_name") ?? "").trim();

  if (!email || password.length < 6) {
    return {
      ok: false,
      message: "Provide a valid email and a password of at least 6 characters.",
    };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) return { ok: false, message: "Supabase client unavailable." };

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: fullName || email.split("@")[0],
      },
    },
  });

  if (error) {
    return { ok: false, message: error.message };
  }

  revalidatePath("/", "layout");
  if (data.session) {
    return {
      ok: true,
      message: "Account created and signed in. First user is automatically promoted to Admin.",
    };
  }
  return {
    ok: true,
    message: "Account created! Check your inbox to confirm your email address before signing in.",
  };
}

export async function signOutAction(): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return { ok: true, message: "Signed out of preview." };
  }
  const supabase = await createServerSupabaseClient();
  if (supabase) {
    await supabase.auth.signOut();
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Signed out." };
}

export interface SaveEntryInput {
  id?: string;
  title: string;
  slug?: string;
  category: EntryCategory;
  icon: string;
  sanskrit_name: string;
  dosha_tags: string[];
  species_tags: string[];
  summary: string;
  sections: EntrySection[];
  images: EntryImage[];
  status: EntryStatus;
  review_note?: string;
}

export async function saveEntryAction(
  input: SaveEntryInput
): Promise<ActionResult<{ slug: string; id: string }>> {
  const session = await getServerSessionState();
  if (!session.user) {
    return { ok: false, message: "Please sign in to save protocols." };
  }
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      message: "Supabase is not configured. Connect .env.local to persist edits to Postgres.",
    };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) return { ok: false, message: "Supabase client unavailable." };

  const title = input.title.trim();
  if (!title) return { ok: false, message: "Title is required." };

  const slug = slugifyTitle(input.slug?.trim() || title) || `entry-${Date.now()}`;
  const cleanedSections: EntrySection[] = input.sections
    .filter((s) => s.title.trim() || s.html.trim())
    .map((s) => {
      const sources = normalizeSectionSourceRefs(s.sources);
      return {
        title: s.title.trim() || "Clinical Notes",
        html: sanitizeClinicalHtml(s.html),
        ...(sources ? { sources } : {}),
      };
    });

  // Enforce RBAC status boundaries
  let requestedStatus: EntryStatus = input.status;
  if (session.role === "editor") {
    if (requestedStatus === "published" || requestedStatus === "archived") {
      requestedStatus = "in_review";
    }
  } else if (session.role === "viewer") {
    return { ok: false, message: "Viewers do not have permission to author or edit entries." };
  }

  if (!input.id) {
    if (!canCreateEntry(session.role)) {
      return { ok: false, message: "Only editors and administrators can create new entries." };
    }

    const payload = {
      slug,
      category: input.category,
      icon: input.icon.trim() || "📜",
      title,
      sanskrit_name: input.sanskrit_name.trim(),
      dosha_tags: input.dosha_tags,
      species_tags: input.species_tags.length ? input.species_tags : ["Cattle", "Buffalo"],
      summary: input.summary.trim(),
      sections: cleanedSections,
      images: input.images,
      status: requestedStatus,
      review_note: input.review_note?.trim() ?? "",
      author_id: session.user.id,
      author_name: session.profile?.full_name || session.user.email,
      published_at: requestedStatus === "published" ? new Date().toISOString() : null,
      reviewed_by: requestedStatus === "published" ? session.user.id : null,
    };

    const { data, error } = await supabase
      .from("entries")
      .insert(payload)
      .select("id, slug")
      .single();

    if (error) {
      return { ok: false, message: error.message };
    }

    await writeAuditLog({
      actorId: session.user.id,
      actorEmail: session.user.email,
      action: "entry.create",
      targetType: "entry",
      targetId: data.id,
      details: { title, slug: data.slug, status: requestedStatus },
    });

    revalidatePath("/", "layout");
    return {
      ok: true,
      message:
        requestedStatus === "published"
          ? "Protocol published to the ledger."
          : requestedStatus === "in_review"
            ? "Protocol submitted for clinical review."
            : "Draft saved.",
      data: { id: data.id, slug: data.slug },
    };
  }

  // Updating existing entry
  const { data: existing, error: fetchError } = await supabase
    .from("entries")
    .select("*")
    .eq("id", input.id)
    .single();

  if (fetchError || !existing) {
    return { ok: false, message: "Entry not found in database." };
  }

  const existingEntry = existing as ClinicalEntry;
  if (!canEditEntry(session.role, existingEntry)) {
    return {
      ok: false,
      message: "Your current role cannot edit entries in this workflow status.",
    };
  }

  const updatePayload: Record<string, unknown> = {
    slug,
    category: input.category,
    icon: input.icon.trim() || "📜",
    title,
    sanskrit_name: input.sanskrit_name.trim(),
    dosha_tags: input.dosha_tags,
    species_tags: input.species_tags.length ? input.species_tags : ["Cattle", "Buffalo"],
    summary: input.summary.trim(),
    sections: cleanedSections,
    images: input.images,
    status: requestedStatus,
    review_note: input.review_note?.trim() ?? existingEntry.review_note,
  };

  if (requestedStatus === "published" && !existingEntry.published_at) {
    updatePayload.published_at = new Date().toISOString();
    updatePayload.reviewed_by = session.user.id;
  }

  const { data: updated, error: updateError } = await supabase
    .from("entries")
    .update(updatePayload)
    .eq("id", input.id)
    .select("id, slug")
    .single();

  if (updateError) {
    return { ok: false, message: updateError.message };
  }

  await writeAuditLog({
    actorId: session.user.id,
    actorEmail: session.user.email,
    action: "entry.update",
    targetType: "entry",
    targetId: updated.id,
    details: { title, slug: updated.slug, status: requestedStatus },
  });

  revalidatePath("/", "layout");
  revalidatePath(`/entries/${updated.slug}`);
  return {
    ok: true,
    message: "Protocol updated successfully.",
    data: { id: updated.id, slug: updated.slug },
  };
}

export async function transitionEntryStatusAction(params: {
  id: string;
  status: EntryStatus;
  reviewNote?: string;
}): Promise<ActionResult> {
  const session = await getServerSessionState();
  if (!session.user) return { ok: false, message: "Authentication required." };
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "Connect Supabase to persist workflow transitions." };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) return { ok: false, message: "Supabase unavailable." };

  if (
    (params.status === "published" || params.status === "archived") &&
    !canReviewEntry(session.role)
  ) {
    return {
      ok: false,
      message: "Only Clinical Reviewers and Administrators can publish or archive entries.",
    };
  }

  if (params.status === "draft" || params.status === "in_review") {
    if (session.role === "viewer") {
      return { ok: false, message: "Insufficient permissions." };
    }
  }

  const updates: Record<string, unknown> = {
    status: params.status,
  };
  if (params.reviewNote !== undefined) {
    updates.review_note = params.reviewNote.trim();
  }
  if (params.status === "published") {
    updates.published_at = new Date().toISOString();
    updates.reviewed_by = session.user.id;
  }

  const { data, error } = await supabase
    .from("entries")
    .update(updates)
    .eq("id", params.id)
    .select("id, slug, title")
    .single();

  if (error) return { ok: false, message: error.message };

  await writeAuditLog({
    actorId: session.user.id,
    actorEmail: session.user.email,
    action: `entry.status_${params.status}`,
    targetType: "entry",
    targetId: data.id,
    details: {
      title: data.title,
      status: params.status,
      review_note: params.reviewNote ?? "",
    },
  });

  revalidatePath("/", "layout");
  revalidatePath(`/entries/${data.slug}`);
  return { ok: true, message: `Status updated to ${params.status}.` };
}

export async function deleteEntryAction(id: string): Promise<ActionResult> {
  const session = await getServerSessionState();
  if (!session.user) return { ok: false, message: "Authentication required." };
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "Connect Supabase to delete persisted entries." };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) return { ok: false, message: "Supabase unavailable." };

  const { data: existing } = await supabase
    .from("entries")
    .select("*")
    .eq("id", id)
    .single();

  if (!existing) return { ok: false, message: "Entry not found." };
  const entry = existing as ClinicalEntry;

  if (!canDeleteEntry(session.role, entry, session.user.id)) {
    return {
      ok: false,
      message: "Only Administrators (or the author on their own draft) can delete entries.",
    };
  }

  const { error } = await supabase.from("entries").delete().eq("id", id);
  if (error) return { ok: false, message: error.message };

  await writeAuditLog({
    actorId: session.user.id,
    actorEmail: session.user.email,
    action: "entry.delete",
    targetType: "entry",
    targetId: id,
    details: { title: entry.title, slug: entry.slug },
  });

  revalidatePath("/", "layout");
  return { ok: true, message: `Deleted "${entry.title}".` };
}

export async function toggleBookmarkAction(
  entryId: string,
  currentlyBookmarked: boolean
): Promise<ActionResult> {
  const session = await getServerSessionState();
  if (!session.user) {
    return { ok: false, message: "Sign in to save clinical protocols to your bookmarks." };
  }
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      message: "Bookmarks persist in Supabase Postgres. Connect .env.local to save.",
    };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) return { ok: false, message: "Supabase unavailable." };

  if (currentlyBookmarked) {
    const { error } = await supabase
      .from("bookmarks")
      .delete()
      .eq("user_id", session.user.id)
      .eq("entry_id", entryId);
    if (error) return { ok: false, message: error.message };
  } else {
    const { error } = await supabase.from("bookmarks").insert({
      user_id: session.user.id,
      entry_id: entryId,
    });
    if (error) return { ok: false, message: error.message };
  }

  revalidatePath("/", "layout");
  revalidatePath("/bookmarks");
  return {
    ok: true,
    message: currentlyBookmarked ? "Removed from bookmarks." : "Saved to bookmarks.",
  };
}

export async function updateUserRoleAction(
  targetUserId: string,
  newRole: UserRole
): Promise<ActionResult> {
  const session = await getServerSessionState();
  if (!session.user || !canManageUsers(session.role)) {
    return { ok: false, message: "Only Administrators can modify user roles." };
  }
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "Connect Supabase to manage database user roles." };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) return { ok: false, message: "Supabase unavailable." };

  const { data, error } = await supabase
    .from("profiles")
    .update({ role: newRole })
    .eq("id", targetUserId)
    .select("id, email, role")
    .single();

  if (error) return { ok: false, message: error.message };

  await writeAuditLog({
    actorId: session.user.id,
    actorEmail: session.user.email,
    action: "profile.role_change",
    targetType: "profile",
    targetId: targetUserId,
    details: { target_email: data.email, new_role: newRole },
  });

  revalidatePath("/admin");
  return { ok: true, message: `Updated ${data.email} to ${newRole}.` };
}

export async function seedDefaultEntriesAction(): Promise<ActionResult> {
  const session = await getServerSessionState();
  if (!session.user || !canManageUsers(session.role)) {
    return { ok: false, message: "Only Administrators can seed the clinical repository." };
  }
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "Connect Supabase first." };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) return { ok: false, message: "Supabase unavailable." };

  const rows = SEED_ENTRIES.map((e) => ({
    id: e.id,
    slug: e.slug,
    category: e.category,
    icon: e.icon,
    title: e.title,
    sanskrit_name: e.sanskrit_name,
    dosha_tags: e.dosha_tags,
    species_tags: e.species_tags,
    summary: e.summary,
    sections: e.sections,
    images: e.images,
    status: "published",
    author_id: session.user?.id ?? null,
    author_name: e.author_name,
    reviewed_by: session.user?.id ?? null,
    published_at: e.published_at,
    sort_order: e.sort_order,
  }));

  const { error } = await supabase
    .from("entries")
    .upsert(rows, { onConflict: "slug" });

  if (error) return { ok: false, message: error.message };

  await writeAuditLog({
    actorId: session.user.id,
    actorEmail: session.user.email,
    action: "entries.seed_defaults",
    targetType: "system",
    targetId: "seed",
    details: { count: rows.length },
  });

  revalidatePath("/", "layout");
  return { ok: true, message: `Synced ${rows.length} clinical entries to Supabase.` };
}

export async function importBackupEntriesAction(
  rawJson: string
): Promise<ActionResult> {
  const session = await getServerSessionState();
  if (!session.user || !canManageUsers(session.role)) {
    return { ok: false, message: "Only Administrators can import backups." };
  }
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "Connect Supabase first." };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, message: "Invalid JSON file." };
  }

  if (!Array.isArray(parsed) || parsed.length === 0) {
    return { ok: false, message: "Backup must be a non-empty JSON array of entries." };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) return { ok: false, message: "Supabase unavailable." };

  const rows = parsed.map((item: Record<string, unknown>, idx: number) => {
    const title = String(item.title || item.name || `Imported Entry ${idx + 1}`);
    const rawSlug = String(item.slug || item.id || slugifyTitle(title));
    const categoryRaw = String(item.category || "Disease");
    const category: EntryCategory =
      categoryRaw === "Fundamentals" ||
      categoryRaw === "Disease" ||
      categoryRaw === "Preventive Care"
        ? categoryRaw
        : "Disease";

    const rawSections = Array.isArray(item.sections) ? item.sections : [];
    const sections: EntrySection[] = rawSections.map((s: Record<string, unknown>) => {
      const sources = normalizeSectionSourceRefs(s.sources);
      return {
        title: String(s.title || "Notes"),
        html: plainTextToClinicalHtml(String(s.html || "")),
        ...(sources ? { sources } : {}),
      };
    });

    const rawImages = Array.isArray(item.images) ? item.images : [];
    const images: EntryImage[] = rawImages.map((img: unknown) =>
      typeof img === "string"
        ? { url: img }
        : {
            url: String((img as Record<string, unknown>).url || ""),
            caption: String((img as Record<string, unknown>).caption || ""),
          }
    );

    return {
      slug: slugifyTitle(rawSlug) || `imported-${Date.now()}-${idx}`,
      category,
      icon: String(item.icon || "📜"),
      title,
      sanskrit_name: String(item.sanskrit_name || ""),
      dosha_tags: Array.isArray(item.dosha_tags) ? item.dosha_tags : [],
      species_tags: Array.isArray(item.species_tags)
        ? item.species_tags
        : ["Cattle", "Buffalo"],
      summary: String(item.summary || ""),
      sections,
      images,
      status:
        item.status === "draft" ||
        item.status === "in_review" ||
        item.status === "published" ||
        item.status === "archived"
          ? item.status
          : "published",
      author_id: session.user?.id ?? null,
      author_name: String(item.author_name || item.addedBy || "Dr. Ravi Bhat"),
      sort_order: typeof item.sort_order === "number" ? item.sort_order : 100 + idx,
    };
  });

  const { error } = await supabase
    .from("entries")
    .upsert(rows, { onConflict: "slug" });

  if (error) return { ok: false, message: error.message };

  await writeAuditLog({
    actorId: session.user.id,
    actorEmail: session.user.email,
    action: "entries.import_backup",
    targetType: "system",
    targetId: "backup",
    details: { count: rows.length },
  });

  revalidatePath("/", "layout");
  return { ok: true, message: `Imported ${rows.length} entries into Supabase.` };
}
