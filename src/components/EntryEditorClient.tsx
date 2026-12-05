"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Plus,
  Trash2,
  Eye,
  Code2,
  Upload,
  Save,
  Send,
  CheckCircle2,
  Table as TableIcon,
  AlertTriangle,
} from "lucide-react";
import {
  AuthSessionState,
  ClinicalEntry,
  EntryCategory,
  EntryImage,
  EntrySection,
  EntryStatus,
  canDeleteEntry,
  canReviewEntry,
} from "@/lib/types";
import {
  plainTextToClinicalHtml,
  sanitizeClinicalHtml,
  slugifyTitle,
} from "@/lib/sanitize";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { compressImageFile } from "@/lib/image-compress";
import { deleteEntryAction, saveEntryAction } from "@/app/actions";
import { useToast } from "./ToastContext";

interface EntryEditorClientProps {
  initialEntry: ClinicalEntry | null;
  session: AuthSessionState;
}

const ICON_PRESETS = ["🌿", "📕", "🥛", "🎈", "🤒", "💧", "🌡️", "🪲", "🪱", "📜", "🐄", "⚕️"];
const DOSHA_OPTIONS = ["Vata", "Pitta", "Kapha", "Rakta", "Agni / Ama"];
const SPECIES_OPTIONS = ["Cattle", "Buffalo", "Calves", "Sheep & Goat", "Dairy Goat"];

const TABLE_TEMPLATE = `<table class="data-table">
  <tr><th>Medicine</th><th>Adult cattle dose</th><th>Calf dose</th><th>Frequency</th></tr>
  <tr><td>Herb / Formulation</td><td>20&ndash;30 g</td><td>5&ndash;8 g</td><td>Twice daily</td></tr>
</table>`;

const NIDANA_TEMPLATE = `<table class="data-table">
  <tr><th>Step</th><th>Meaning</th><th>In this condition</th></tr>
  <tr><td>1. Nidana</td><td>Why it happened</td><td></td></tr>
  <tr><td>2. Purvarupa</td><td>Early warning signs</td><td></td></tr>
  <tr><td>3. Rupa</td><td>Visible clinical signs</td><td></td></tr>
  <tr><td>4. Upashaya</td><td>Response to trial treatment</td><td></td></tr>
  <tr><td>5. Samprapti</td><td>Disease progression</td><td></td></tr>
</table>`;

const CALLOUT_TEMPLATE = `<div class="callout">Clinical safety note: escalate to prompt veterinary care if systemic signs appear.</div>`;

export function EntryEditorClient({
  initialEntry,
  session,
}: EntryEditorClientProps) {
  const isNew = !initialEntry;
  const [title, setTitle] = useState(initialEntry?.title ?? "");
  const [slug, setSlug] = useState(initialEntry?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(Boolean(initialEntry));
  const [category, setCategory] = useState<EntryCategory>(
    initialEntry?.category ?? "Disease"
  );
  const [icon, setIcon] = useState(initialEntry?.icon ?? "📜");
  const [sanskritName, setSanskritName] = useState(
    initialEntry?.sanskrit_name ?? ""
  );
  const [doshaTags, setDoshaTags] = useState<string[]>(
    initialEntry?.dosha_tags ?? []
  );
  const [speciesTags, setSpeciesTags] = useState<string[]>(
    initialEntry?.species_tags ?? ["Cattle", "Buffalo"]
  );
  const [summary, setSummary] = useState(initialEntry?.summary ?? "");
  const [sections, setSections] = useState<EntrySection[]>(
    initialEntry?.sections.length
      ? initialEntry.sections
      : [
          { title: "What is it?", html: "<p></p>" },
          { title: "Herbal treatment & dosages", html: TABLE_TEMPLATE },
        ]
  );
  const [previewSectionIdx, setPreviewSectionIdx] = useState<Record<number, boolean>>(
    {}
  );
  const [images, setImages] = useState<EntryImage[]>(initialEntry?.images ?? []);
  const [uploading, setUploading] = useState(false);
  const [isPending, startTransition] = useTransition();
  const { showToast } = useToast();
  const router = useRouter();

  const handleTitleChange = (val: string) => {
    setTitle(val);
    if (!slugTouched) {
      setSlug(slugifyTitle(val));
    }
  };

  const toggleTag = (list: string[], setList: (v: string[]) => void, tag: string) => {
    setList(list.includes(tag) ? list.filter((t) => t !== tag) : [...list, tag]);
  };

  const updateSection = (idx: number, patch: Partial<EntrySection>) => {
    setSections((prev) =>
      prev.map((sec, i) => (i === idx ? { ...sec, ...patch } : sec))
    );
  };

  const appendToSection = (idx: number, snippet: string) => {
    setSections((prev) =>
      prev.map((sec, i) =>
        i === idx
          ? { ...sec, html: `${sec.html.trim()}\n${snippet}`.trim() }
          : sec
      )
    );
  };

  const handleImageUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const added: EntryImage[] = [];

      for (const file of Array.from(files)) {
        const compressed = await compressImageFile(file);
        if (supabase && session.configured) {
          const ext = compressed.filename.split(".").pop() || "jpg";
          const path = `${slug || "entry"}/${Date.now()}-${Math.random()
            .toString(36)
            .slice(2, 7)}.${ext}`;
          const { error } = await supabase.storage
            .from("entry-images")
            .upload(path, compressed.blob, {
              contentType: compressed.mimeType,
              upsert: false,
            });

          if (error) {
            showToast(`Upload failed: ${error.message}`, "error");
            continue;
          }
          const { data: pub } = supabase.storage
            .from("entry-images")
            .getPublicUrl(path);
          added.push({ url: pub.publicUrl, caption: file.name });
        } else {
          // Local preview fallback using FileReader
          const dataUrl = await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.readAsDataURL(compressed.blob);
          });
          added.push({ url: dataUrl, caption: file.name });
        }
      }

      if (added.length > 0) {
        setImages((prev) => [...prev, ...added]);
        showToast(`Attached ${added.length} clinical photo(s).`, "success");
      }
    } finally {
      setUploading(false);
    }
  };

  const handleSave = (targetStatus: EntryStatus) => {
    const normalizedSections = sections.map((s) => ({
      title: s.title,
      html: plainTextToClinicalHtml(s.html),
      ...(s.sources?.length ? { sources: s.sources } : {}),
    }));

    startTransition(async () => {
      const res = await saveEntryAction({
        id: initialEntry?.id,
        title,
        slug,
        category,
        icon,
        sanskrit_name: sanskritName,
        dosha_tags: doshaTags,
        species_tags: speciesTags,
        summary,
        sections: normalizedSections,
        images,
        status: targetStatus,
      });

      if (res.ok && res.data) {
        showToast(res.message, "success");
        router.push(`/entries/${res.data.slug}`);
        router.refresh();
      } else {
        showToast(res.message, "error");
      }
    });
  };

  const handleDelete = () => {
    if (!initialEntry) return;
    if (!confirm(`Permanently delete "${initialEntry.title}"?`)) return;
    startTransition(async () => {
      const res = await deleteEntryAction(initialEntry.id);
      showToast(res.message, res.ok ? "success" : "error");
      if (res.ok) {
        router.push("/studio");
        router.refresh();
      }
    });
  };

  const canPublish = canReviewEntry(session.role);
  const canDelete =
    initialEntry &&
    canDeleteEntry(session.role, initialEntry, session.user?.id ?? null);

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/admin?tab=repository"
          className="inline-flex items-center gap-2 rounded-full border border-[var(--line-strong)] bg-[var(--paper-raised)] px-4 py-1.5 text-sm font-medium hover:bg-[var(--paper-subtle)]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Admin Repository</span>
        </Link>

        <span className="text-xs text-[var(--ink-soft)]">
          {isNew ? "New Clinical Protocol" : `Editing: ${initialEntry.title}`}
        </span>
      </div>

      {/* Core Metadata */}
      <div className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-6 space-y-5">
        <h2 className="font-serif text-2xl font-semibold">
          {isNew ? "Create Clinical Monograph" : "Edit Clinical Monograph"}
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-[1fr_180px] gap-4">
          <div>
            <label className="block text-xs font-medium text-[var(--ink-soft)] mb-1">
              Disease / Protocol Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => handleTitleChange(e.target.value)}
              placeholder="e.g. Pneumonia / Shvasa Roga"
              className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] px-3.5 py-2 text-sm focus:border-[var(--sage)] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-soft)] mb-1">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as EntryCategory)}
              className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] px-3 py-2 text-sm focus:border-[var(--sage)] focus:outline-none"
            >
              <option value="Disease">Disease</option>
              <option value="Fundamentals">Fundamentals</option>
              <option value="Preventive Care">Preventive &amp; Productivity Care</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[var(--ink-soft)] mb-1">
              Sanskrit / Classical Correlation
            </label>
            <input
              type="text"
              value={sanskritName}
              onChange={(e) => setSanskritName(e.target.value)}
              placeholder="e.g. Stanashotha · Stana Vidradhi"
              className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] px-3.5 py-2 text-sm focus:border-[var(--sage)] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-soft)] mb-1">
              URL Slug
            </label>
            <input
              type="text"
              value={slug}
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(slugifyTitle(e.target.value));
              }}
              placeholder="pneumonia"
              className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] px-3.5 py-2 font-mono text-xs focus:border-[var(--sage)] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[var(--ink-soft)] mb-1.5">
            Ledger Glyph / Icon
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {ICON_PRESETS.map((ic) => (
              <button
                key={ic}
                type="button"
                onClick={() => setIcon(ic)}
                className={`w-9 h-9 rounded-lg border text-lg flex items-center justify-center transition-colors ${
                  icon === ic
                    ? "border-[var(--ink)] bg-[var(--paper-subtle)]"
                    : "border-[var(--line)] bg-[var(--paper)] hover:border-[var(--line-strong)]"
                }`}
              >
                {ic}
              </button>
            ))}
            <input
              type="text"
              value={icon}
              onChange={(e) => setIcon(e.target.value)}
              maxLength={4}
              className="w-16 rounded-lg border border-[var(--line-strong)] bg-[var(--paper)] px-2.5 py-1.5 text-center text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[var(--ink-soft)] mb-1.5">
              Dosha / Pathophysiology Tags
            </label>
            <div className="flex flex-wrap gap-1.5">
              {DOSHA_OPTIONS.map((tag) => {
                const active = doshaTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(doshaTags, setDoshaTags, tag)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                      active
                        ? "border-[#6E7A4C] bg-[#EFF2E6] text-[#43502D]"
                        : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink-soft)]"
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-soft)] mb-1.5">
              Target Livestock Species
            </label>
            <div className="flex flex-wrap gap-1.5">
              {SPECIES_OPTIONS.map((sp) => {
                const active = speciesTags.includes(sp);
                return (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => toggleTag(speciesTags, setSpeciesTags, sp)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                      active
                        ? "border-[var(--ochre)] bg-[#FBF2E4] text-[#8C5416]"
                        : "border-[var(--line)] bg-[var(--paper)] text-[var(--ink-soft)]"
                    }`}
                  >
                    {sp}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[var(--ink-soft)] mb-1">
            One-line Clinical Summary (shown in ledger cards)
          </label>
          <textarea
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            rows={2}
            placeholder="Concise summary of condition, Doshic involvement, and primary herbal protocol..."
            className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] px-3.5 py-2 text-sm focus:border-[var(--sage)] focus:outline-none"
          />
        </div>
      </div>

      {/* Sections Builder */}
      <div className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="font-serif text-xl font-semibold">
              Clinical Sections &amp; Dosage Tables
            </h3>
            <p className="text-xs text-[var(--ink-soft)]">
              Supports plain text, bullet lists (<code className="font-mono">- item</code>), or rich clinical HTML (<code className="font-mono">table.data-table</code>, <code className="font-mono">div.callout</code>).
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              setSections((prev) => [
                ...prev,
                { title: "New Section", html: "<p></p>" },
              ])
            }
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-3.5 py-1.5 text-xs font-medium hover:bg-[var(--paper-subtle)]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Section</span>
          </button>
        </div>

        <div className="space-y-4">
          {sections.map((sec, idx) => {
            const isPreview = Boolean(previewSectionIdx[idx]);
            return (
              <div
                key={idx}
                className="rounded-xl border border-[var(--line-strong)] bg-[var(--paper)]/55 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <input
                    type="text"
                    value={sec.title}
                    onChange={(e) =>
                      updateSection(idx, { title: e.target.value })
                    }
                    placeholder="Section heading"
                    className="flex-1 min-w-[200px] rounded-lg border border-[var(--line-strong)] bg-[var(--paper-raised)] px-3 py-1.5 text-sm font-semibold focus:border-[var(--sage)] focus:outline-none"
                  />

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewSectionIdx((p) => ({ ...p, [idx]: !p[idx] }))
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--line-strong)] bg-[var(--paper-raised)] px-2.5 py-1.5 text-xs font-medium"
                    >
                      {isPreview ? (
                        <>
                          <Code2 className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          <span>Preview</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setSections((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="rounded-lg border border-[var(--brick)]/35 bg-[#FBEFE8] p-1.5 text-[var(--brick)] hover:bg-[var(--brick)] hover:text-white"
                      aria-label="Remove section"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {!isPreview && (
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => appendToSection(idx, TABLE_TEMPLATE)}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--paper-raised)] px-2 py-1 text-[11px] text-[var(--ink-soft)] hover:text-[var(--ink)]"
                    >
                      <TableIcon className="w-3 h-3" /> + Dosage Table
                    </button>
                    <button
                      type="button"
                      onClick={() => appendToSection(idx, NIDANA_TEMPLATE)}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--paper-raised)] px-2 py-1 text-[11px] text-[var(--ink-soft)] hover:text-[var(--ink)]"
                    >
                      <TableIcon className="w-3 h-3" /> + Nidana Panchaka
                    </button>
                    <button
                      type="button"
                      onClick={() => appendToSection(idx, CALLOUT_TEMPLATE)}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--paper-raised)] px-2 py-1 text-[11px] text-[var(--ink-soft)] hover:text-[var(--ink)]"
                    >
                      <AlertTriangle className="w-3 h-3" /> + Safety Callout
                    </button>
                  </div>
                )}

                {isPreview ? (
                  <div
                    className="clinical-prose rounded-xl border border-[var(--line)] bg-[var(--paper-raised)] p-4"
                    dangerouslySetInnerHTML={{
                      __html: sanitizeClinicalHtml(
                        plainTextToClinicalHtml(sec.html)
                      ),
                    }}
                  />
                ) : (
                  <textarea
                    value={sec.html}
                    onChange={(e) =>
                      updateSection(idx, { html: e.target.value })
                    }
                    rows={6}
                    className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-3 font-mono text-xs leading-relaxed focus:border-[var(--sage)] focus:outline-none"
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Clinical Photos */}
      <div className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-6 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-serif text-lg font-semibold">
              Clinical Photographs
            </h3>
            <p className="text-xs text-[var(--ink-soft)]">
              Automatically resized and compressed before upload to Supabase Storage (<code className="font-mono">entry-images</code> bucket).
            </p>
          </div>
          <label className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-4 py-1.5 text-xs font-medium cursor-pointer hover:bg-[var(--paper-subtle)]">
            <Upload className="w-3.5 h-3.5" />
            <span>{uploading ? "Uploading..." : "Upload Photos"}</span>
            <input
              type="file"
              accept="image/*"
              multiple
              disabled={uploading}
              onChange={(e) => handleImageUpload(e.target.files)}
              className="hidden"
            />
          </label>
        </div>

        {images.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
            {images.map((img, i) => (
              <div
                key={i}
                className="relative rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] p-1.5"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={img.url}
                  alt={img.caption || `Photo ${i + 1}`}
                  className="w-full h-24 object-cover rounded-lg"
                />
                <input
                  type="text"
                  value={img.caption ?? ""}
                  onChange={(e) => {
                    const caption = e.target.value;
                    setImages((prev) =>
                      prev.map((item, idx) =>
                        idx === i ? { ...item, caption } : item
                      )
                    );
                  }}
                  placeholder="Caption..."
                  className="mt-1.5 w-full rounded border border-[var(--line)] bg-[var(--paper-raised)] px-2 py-1 text-[11px] text-[var(--ink)] focus:border-[var(--sage)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    setImages((prev) => prev.filter((_, idx) => idx !== i))
                  }
                  className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-[var(--brick)] text-white text-xs flex items-center justify-center shadow"
                  aria-label="Remove image"
                >
                  &times;
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Action Bar */}
      <div className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          {canDelete && (
            <button
              type="button"
              disabled={isPending}
              onClick={handleDelete}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--brick)]/50 bg-[#FBEFE8] text-[var(--brick)] px-4 py-2 text-xs sm:text-sm font-medium hover:bg-[var(--brick)] hover:text-white transition-colors"
            >
              <Trash2 className="w-4 h-4" />
              <span>Delete Entry</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isPending}
            onClick={() => handleSave("draft")}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-4 py-2 text-xs sm:text-sm font-medium hover:bg-[var(--paper-subtle)]"
          >
            <Save className="w-4 h-4" />
            <span>Save Draft</span>
          </button>

          <button
            type="button"
            disabled={isPending}
            onClick={() => handleSave("in_review")}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ochre)] bg-[#FBF2E4] text-[#8C5416] px-4 py-2 text-xs sm:text-sm font-medium hover:opacity-90"
          >
            <Send className="w-4 h-4" />
            <span>Submit for Review</span>
          </button>

          {canPublish && (
            <button
              type="button"
              disabled={isPending}
              onClick={() => handleSave("published")}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--sage-deep)] text-white px-5 py-2 text-xs sm:text-sm font-medium hover:opacity-90"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Approve &amp; Publish</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
