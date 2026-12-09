"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Save,
  Trash2,
  ArrowUp,
  ArrowDown,
  ImagePlus,
  Loader2,
  Code2,
  Eye,
  Pencil,
  FolderPlus,
  FilePlus2,
  Check,
  X,
} from "lucide-react";
import {
  SECTION_BANNER_OPTIONS,
  SECTION_COLOR_PALETTE,
  type CompendiumDocument,
  type CompendiumSection,
} from "@/lib/compendium-types";
import { sanitizeClinicalHtml } from "@/lib/sanitize";
import { useToast } from "./ToastContext";

interface AdminCompendiumEditorProps {
  initialDocument: CompendiumDocument;
  configured: boolean;
  initialSectionId?: string;
  initialArticleId?: string;
}

const NEW_SECTION_VALUE = "__NEW_SECTION__";
const NEW_ARTICLE_VALUE = "__NEW_ARTICLE__";

interface VisualEditableCanvasProps {
  initialHtml: string;
  editorRef: React.RefObject<HTMLDivElement | null>;
  onInput: () => void;
  onKeyUp: () => void;
  onMouseUp: () => void;
  onClick: (e: React.MouseEvent<HTMLDivElement>) => void;
  onPaste: (e: React.ClipboardEvent<HTMLDivElement>) => void;
  onDrop: (e: React.DragEvent<HTMLDivElement>) => void;
}

function VisualEditableCanvas({
  initialHtml,
  editorRef,
  onInput,
  onKeyUp,
  onMouseUp,
  onClick,
  onPaste,
  onDrop,
}: VisualEditableCanvasProps) {
  useEffect(() => {
    if (editorRef.current) {
      editorRef.current.innerHTML = sanitizeClinicalHtml(initialHtml);
    }
    // Intentionally set only on mount (parent remounts via key when switching articles/modes)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      ref={editorRef}
      contentEditable
      suppressContentEditableWarning
      onInput={onInput}
      onKeyUp={onKeyUp}
      onMouseUp={onMouseUp}
      onClick={onClick}
      onPaste={onPaste}
      onDrop={onDrop}
      className="pa-body min-h-[420px] max-h-[65vh] overflow-y-auto rounded-2xl border border-[var(--line-strong)] bg-[var(--card)] p-6 focus:outline-none focus:ring-2 focus:ring-[var(--gold)]"
    />
  );
}

export function AdminCompendiumEditor({
  initialDocument,
  configured,
  initialSectionId,
  initialArticleId,
}: AdminCompendiumEditorProps) {
  const [doc, setDoc] = useState<CompendiumDocument>(initialDocument);
  const firstSection =
    (initialSectionId
      ? doc.sections.find((s) => s.id === initialSectionId)
      : undefined) ?? doc.sections[0];
  const firstArticle =
    (initialArticleId
      ? firstSection?.entries.find((e) => e.id === initialArticleId)
      : undefined) ?? firstSection?.entries[0];

  const [selectedSectionId, setSelectedSectionId] = useState<string>(
    firstSection?.id ?? ""
  );
  const [selectedArticleId, setSelectedArticleId] = useState<string>(
    firstArticle?.id ?? NEW_ARTICLE_VALUE
  );

  // Create/Rename Section inline state
  const [creatingSection, setCreatingSection] = useState(false);
  const [renamingSection, setRenamingSection] = useState(false);
  const [sectionNameInput, setSectionNameInput] = useState("");
  const [sectionColorInput, setSectionColorInput] = useState<string>(
    SECTION_COLOR_PALETTE[0]
  );
  const [sectionBannerInput, setSectionBannerInput] = useState<string>("i-dra");

  // Article editor state
  const [articleTitle, setArticleTitle] = useState<string>(
    firstArticle?.title ?? ""
  );
  const [articleBodyHtml, setArticleBodyHtml] = useState<string>(
    firstArticle?.body ?? ""
  );
  const [targetSectionId, setTargetSectionId] = useState<string>(
    firstSection?.id ?? ""
  );
  const [editorMode, setEditorMode] = useState<"visual" | "html">("visual");
  const [tableRows, setTableRows] = useState(3);
  const [tableCols, setTableCols] = useState(3);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [selectedImgAlt, setSelectedImgAlt] = useState<string | null>(null);

  const editorRef = useRef<HTMLDivElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const selectedImgRef = useRef<HTMLImageElement | null>(null);

  const { showToast } = useToast();
  const router = useRouter();

  const currentSection: CompendiumSection | undefined = doc.sections.find(
    (s) => s.id === selectedSectionId
  );

  const syncEditorDom = (html: string) => {
    const clean = sanitizeClinicalHtml(html);
    setArticleBodyHtml(clean);
    if (editorRef.current) {
      editorRef.current.innerHTML = clean;
    }
  };

  const loadArticleIntoEditor = (sectionId: string, articleId: string, sourceDoc = doc) => {
    const sec = sourceDoc.sections.find((s) => s.id === sectionId);
    setSelectedSectionId(sectionId);
    setTargetSectionId(sectionId);
    setSelectedImgAlt(null);
    selectedImgRef.current = null;

    if (articleId === NEW_ARTICLE_VALUE || !sec) {
      setSelectedArticleId(NEW_ARTICLE_VALUE);
      setArticleTitle("");
      syncEditorDom("");
      return;
    }

    const found = sec.entries.find((e) => e.id === articleId);
    if (!found) {
      setSelectedArticleId(NEW_ARTICLE_VALUE);
      setArticleTitle("");
      syncEditorDom("");
      return;
    }

    setSelectedArticleId(found.id);
    setArticleTitle(found.title);
    syncEditorDom(found.body);
  };

  const handleMainSectionChange = (value: string) => {
    if (value === NEW_SECTION_VALUE) {
      setCreatingSection(true);
      setRenamingSection(false);
      setSectionNameInput("");
      setSectionColorInput(
        SECTION_COLOR_PALETTE[doc.sections.length % SECTION_COLOR_PALETTE.length]
      );
      setSectionBannerInput("i-dra");
      return;
    }
    setCreatingSection(false);
    setRenamingSection(false);
    const nextSec = doc.sections.find((s) => s.id === value);
    const nextArtId = nextSec?.entries[0]?.id ?? NEW_ARTICLE_VALUE;
    loadArticleIntoEditor(value, nextArtId);
  };

  const handleSubsectionChange = (value: string) => {
    loadArticleIntoEditor(selectedSectionId, value);
  };

  const callCmsApi = async (body: Record<string, unknown>) => {
    const res = await fetch("/api/cms/compendium", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || "CMS request failed.");
    }
    return data as {
      ok: boolean;
      document: CompendiumDocument;
      sectionId?: string;
      articleId?: string;
    };
  };

  const handleCreateSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sectionNameInput.trim()) {
      showToast("Please enter a main section name.", "error");
      return;
    }
    setSaving(true);
    try {
      const res = await callCmsApi({
        action: "create_section",
        name: sectionNameInput.trim(),
        color: sectionColorInput,
        cssClass: sectionBannerInput,
      });
      setDoc(res.document);
      setCreatingSection(false);
      const newSecId = res.sectionId || res.document.sections.at(-1)?.id || "";
      loadArticleIntoEditor(newSecId, NEW_ARTICLE_VALUE, res.document);
      showToast(`Created section "${sectionNameInput.trim()}".`, "success");
      router.refresh();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to create section.",
        "error"
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRenameSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentSection || !sectionNameInput.trim()) return;
    setSaving(true);
    try {
      const res = await callCmsApi({
        action: "rename_section",
        sectionId: currentSection.id,
        name: sectionNameInput.trim(),
        color: sectionColorInput,
        cssClass: sectionBannerInput,
      });
      setDoc(res.document);
      setRenamingSection(false);
      showToast("Section updated.", "success");
      router.refresh();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to update section.",
        "error"
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSection = async () => {
    if (!currentSection) return;
    if (
      !confirm(
        `Delete main section "${currentSection.name}" and all ${currentSection.entries.length} articles inside it?`
      )
    ) {
      return;
    }
    setSaving(true);
    try {
      const res = await callCmsApi({
        action: "delete_section",
        sectionId: currentSection.id,
      });
      setDoc(res.document);
      const nextSec = res.document.sections[0];
      loadArticleIntoEditor(
        nextSec?.id ?? "",
        nextSec?.entries[0]?.id ?? NEW_ARTICLE_VALUE,
        res.document
      );
      showToast("Section deleted.", "info");
      router.refresh();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to delete section.",
        "error"
      );
    } finally {
      setSaving(false);
    }
  };

  // Capture selection range before clicking toolbar buttons or opening file dialog
  const captureSelection = () => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !editorRef.current) return;
    const range = sel.getRangeAt(0);
    if (editorRef.current.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange();
    }
  };

  const restoreSelection = () => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();
    const sel = window.getSelection();
    if (!sel) return;
    if (savedRangeRef.current && editor.contains(savedRangeRef.current.commonAncestorContainer)) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    }
  };

  const syncFromEditorDom = () => {
    if (editorRef.current) {
      setArticleBodyHtml(editorRef.current.innerHTML);
    }
  };

  const execCmd = (command: string, value?: string) => {
    restoreSelection();
    document.execCommand(command, false, value);
    syncFromEditorDom();
    captureSelection();
  };

  const insertHtmlAtCursor = (htmlSnippet: string) => {
    if (editorMode === "html") {
      setArticleBodyHtml((prev) => `${prev}\n${htmlSnippet}`);
      return;
    }
    restoreSelection();
    document.execCommand("insertHTML", false, htmlSnippet);
    syncFromEditorDom();
    captureSelection();
  };

  const insertTableAtCursor = () => {
    const r = Math.max(1, Math.min(20, tableRows));
    const c = Math.max(1, Math.min(10, tableCols));
    const makeRow = (tag: "th" | "td") =>
      `<tr>${`<${tag}>&nbsp;</${tag}>`.repeat(c)}</tr>`;
    const html = `<table><thead>${makeRow("th")}</thead><tbody>${makeRow("td").repeat(Math.max(1, r - 1))}</tbody></table><p><br></p>`;
    insertHtmlAtCursor(html);
  };

  const insertQrefBox = () => {
    insertHtmlAtCursor(
      `<div class="qref"><h4>Quick reference</h4><p><strong>Key points:</strong> Write or paste summary details here.</p></div><p><br></p>`
    );
  };

  const uploadAndInsertImage = async (file: File) => {
    if (!configured) {
      showToast("Connect Supabase to upload images to storage.", "error");
      return;
    }
    setUploadingImage(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/cms/upload-image", {
        method: "POST",
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) {
        throw new Error(data.error || "Image upload failed.");
      }

      const safeAlt = (file.name || "Article image")
        .replace(/\.[^.]+$/, "")
        .replace(/"/g, "&quot;");
      insertHtmlAtCursor(
        `<figure><img src="${data.url}" alt="${safeAlt}" /></figure><p><br></p>`
      );
      showToast("Image uploaded and placed in article.", "success");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to upload image.",
        "error"
      );
    } finally {
      setUploadingImage(false);
    }
  };

  const handleImageFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    await uploadAndInsertImage(file);
  };

  const handleEditorPaste = async (
    e: React.ClipboardEvent<HTMLDivElement>
  ) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const imageItem = items.find((it) => it.type.startsWith("image/"));
    if (imageItem) {
      const imgFile = imageItem.getAsFile();
      if (imgFile) {
        e.preventDefault();
        captureSelection();
        await uploadAndInsertImage(imgFile);
        return;
      }
    }

    const html = e.clipboardData?.getData("text/html");
    if (html) {
      e.preventDefault();
      const cleaned = sanitizeClinicalHtml(html);
      document.execCommand("insertHTML", false, cleaned);
      syncFromEditorDom();
    }
  };

  const handleEditorDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    const file = e.dataTransfer?.files?.[0];
    if (file && file.type.startsWith("image/")) {
      e.preventDefault();
      await uploadAndInsertImage(file);
    }
  };

  const handleEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    captureSelection();
    const target = e.target as HTMLElement;
    if (target && target.tagName === "IMG") {
      const imgEl = target as HTMLImageElement;
      selectedImgRef.current = imgEl;
      setSelectedImgAlt(imgEl.alt ?? "");
    } else {
      selectedImgRef.current = null;
      setSelectedImgAlt(null);
    }
  };

  const updateSelectedImageAlt = (nextAlt: string) => {
    setSelectedImgAlt(nextAlt);
    if (selectedImgRef.current) {
      selectedImgRef.current.alt = nextAlt;
      syncFromEditorDom();
    }
  };

  const removeSelectedImage = () => {
    if (!selectedImgRef.current) return;
    const fig = selectedImgRef.current.closest("figure");
    if (fig) {
      fig.remove();
    } else {
      selectedImgRef.current.remove();
    }
    selectedImgRef.current = null;
    setSelectedImgAlt(null);
    syncFromEditorDom();
  };

  const handleSaveArticle = async () => {
    const title = articleTitle.trim();
    if (!title) {
      showToast("Please enter a subsection / article title.", "error");
      return;
    }
    const rawHtml =
      editorMode === "visual" && editorRef.current
        ? editorRef.current.innerHTML
        : articleBodyHtml;

    setSaving(true);
    try {
      const isNew = selectedArticleId === NEW_ARTICLE_VALUE;
      const res = await callCmsApi({
        action: "save_article",
        sectionId: selectedSectionId,
        targetSectionId: targetSectionId || selectedSectionId,
        articleId: isNew ? undefined : selectedArticleId,
        title,
        body: rawHtml,
      });
      setDoc(res.document);
      const savedSecId = res.sectionId || targetSectionId || selectedSectionId;
      const savedArtId = res.articleId || selectedArticleId;
      loadArticleIntoEditor(savedSecId, savedArtId, res.document);
      showToast(
        isNew
          ? `Added "${title}" to section.`
          : `Saved changes to "${title}".`,
        "success"
      );
      router.refresh();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to save article.",
        "error"
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteArticle = async () => {
    if (
      !currentSection ||
      !selectedArticleId ||
      selectedArticleId === NEW_ARTICLE_VALUE
    ) {
      return;
    }
    if (!confirm(`Delete "${articleTitle}" from ${currentSection.name}?`)) {
      return;
    }
    setSaving(true);
    try {
      const res = await callCmsApi({
        action: "delete_article",
        sectionId: currentSection.id,
        articleId: selectedArticleId,
      });
      setDoc(res.document);
      const updatedSec = res.document.sections.find(
        (s) => s.id === currentSection.id
      );
      const nextArtId = updatedSec?.entries[0]?.id ?? NEW_ARTICLE_VALUE;
      loadArticleIntoEditor(currentSection.id, nextArtId, res.document);
      showToast("Article deleted.", "info");
      router.refresh();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to delete article.",
        "error"
      );
    } finally {
      setSaving(false);
    }
  };

  const handleMoveArticle = async (direction: "up" | "down") => {
    if (
      !currentSection ||
      !selectedArticleId ||
      selectedArticleId === NEW_ARTICLE_VALUE
    ) {
      return;
    }
    setSaving(true);
    try {
      const res = await callCmsApi({
        action: "move_article",
        sectionId: currentSection.id,
        articleId: selectedArticleId,
        direction,
      });
      setDoc(res.document);
      showToast(`Moved article ${direction}.`, "success");
      router.refresh();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to reorder article.",
        "error"
      );
    } finally {
      setSaving(false);
    }
  };

  const toggleEditorMode = (nextMode: "visual" | "html") => {
    if (nextMode === editorMode) return;
    if (nextMode === "html") {
      if (editorRef.current) {
        setArticleBodyHtml(editorRef.current.innerHTML);
      }
      setEditorMode("html");
    } else {
      const clean = sanitizeClinicalHtml(articleBodyHtml);
      setArticleBodyHtml(clean);
      setEditorMode("visual");
      window.setTimeout(() => {
        if (editorRef.current) {
          editorRef.current.innerHTML = clean;
        }
      }, 0);
    }
  };

  const currentEntries = currentSection?.entries ?? [];
  const currentEntryIndex = currentEntries.findIndex(
    (e) => e.id === selectedArticleId
  );

  return (
    <div className="space-y-6">
      {/* Step 1: Main Section & Subsection Dropdown Selectors */}
      <section className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-serif text-xl font-semibold">
              Section &amp; Subsection Selector
            </h3>
            <p className="text-xs sm:text-sm text-[var(--ink-soft)]">
              Choose an existing Main Section and Subsection to edit, or select{" "}
              <strong>+ Add New</strong> to create one.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleMainSectionChange(NEW_SECTION_VALUE)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--paper)] px-3.5 py-1.5 text-xs font-medium hover:bg-[var(--paper-subtle)] cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5 text-[var(--sage-deep)]" />
              <span>+ New Main Section</span>
            </button>
            <button
              type="button"
              onClick={() =>
                loadArticleIntoEditor(selectedSectionId, NEW_ARTICLE_VALUE)
              }
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--sage-deep)] text-white px-3.5 py-1.5 text-xs font-medium hover:opacity-90 cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>+ New Subsection / Article</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Main Section Dropdown */}
          <div className="space-y-2">
            <label
              htmlFor="cms-main-section"
              className="block text-xs font-semibold uppercase tracking-wider text-[var(--ink-soft)]"
            >
              1. Main Section
            </label>
            <div className="flex items-center gap-2">
              <select
                id="cms-main-section"
                value={creatingSection ? NEW_SECTION_VALUE : selectedSectionId}
                onChange={(e) => handleMainSectionChange(e.target.value)}
                className="flex-1 rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] px-3.5 py-2.5 text-sm font-medium text-[var(--ink)] focus:border-[var(--sage)] focus:outline-none"
              >
                {doc.sections.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    {sec.name} ({sec.entries.length}{" "}
                    {sec.entries.length === 1 ? "topic" : "topics"})
                  </option>
                ))}
                <option value={NEW_SECTION_VALUE}>
                  + Add New Main Section...
                </option>
              </select>

              {currentSection && !creatingSection && (
                <>
                  <button
                    type="button"
                    title="Rename / customize section"
                    onClick={() => {
                      setRenamingSection((v) => !v);
                      setSectionNameInput(currentSection.name);
                      setSectionColorInput(currentSection.color);
                      setSectionBannerInput(currentSection.cssClass);
                    }}
                    className="rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] p-2.5 text-[var(--ink-soft)] hover:text-[var(--ink)] cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    title="Delete main section"
                    disabled={saving || doc.sections.length <= 1}
                    onClick={handleDeleteSection}
                    className="rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] p-2.5 text-[var(--brick)] hover:bg-[#FBEFE8] disabled:opacity-40 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Subsection / Article Dropdown */}
          <div className="space-y-2">
            <label
              htmlFor="cms-subsection"
              className="block text-xs font-semibold uppercase tracking-wider text-[var(--ink-soft)]"
            >
              2. Subsection / Topic Article
            </label>
            <div className="flex items-center gap-2">
              <select
                id="cms-subsection"
                value={selectedArticleId}
                onChange={(e) => handleSubsectionChange(e.target.value)}
                disabled={creatingSection}
                className="flex-1 rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] px-3.5 py-2.5 text-sm font-medium text-[var(--ink)] focus:border-[var(--sage)] focus:outline-none disabled:opacity-50"
              >
                <option value={NEW_ARTICLE_VALUE}>
                  + Add New Subsection / Article...
                </option>
                {currentEntries.map((entry, idx) => (
                  <option key={entry.id} value={entry.id}>
                    {idx + 1}. {entry.title}
                  </option>
                ))}
              </select>

              {selectedArticleId !== NEW_ARTICLE_VALUE && (
                <>
                  <button
                    type="button"
                    title="Move up"
                    disabled={saving || currentEntryIndex <= 0}
                    onClick={() => handleMoveArticle("up")}
                    className="rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] p-2.5 text-[var(--ink-soft)] hover:text-[var(--ink)] disabled:opacity-40 cursor-pointer"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    title="Move down"
                    disabled={
                      saving ||
                      currentEntryIndex === -1 ||
                      currentEntryIndex >= currentEntries.length - 1
                    }
                    onClick={() => handleMoveArticle("down")}
                    className="rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] p-2.5 text-[var(--ink-soft)] hover:text-[var(--ink)] disabled:opacity-40 cursor-pointer"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    title="Delete this subsection / article"
                    disabled={saving}
                    onClick={handleDeleteArticle}
                    className="rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] p-2.5 text-[var(--brick)] hover:bg-[#FBEFE8] disabled:opacity-40 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Inline Form for Creating or Renaming a Main Section */}
        {(creatingSection || renamingSection) && (
          <form
            onSubmit={
              creatingSection ? handleCreateSection : handleRenameSection
            }
            className="rounded-xl border border-[var(--gold)] bg-[var(--paper)] p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--sage-deep)]">
                {creatingSection
                  ? "Create New Main Section"
                  : `Edit Section: ${currentSection?.name}`}
              </span>
              <button
                type="button"
                onClick={() => {
                  setCreatingSection(false);
                  setRenamingSection(false);
                }}
                className="text-[var(--ink-soft)] hover:text-[var(--ink)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">
                  Section Name
                </label>
                <input
                  type="text"
                  required
                  value={sectionNameInput}
                  onChange={(e) => setSectionNameInput(e.target.value)}
                  placeholder="e.g., References or Pashu Chikitsa"
                  className="w-full rounded-lg border border-[var(--line-strong)] bg-[var(--paper-raised)] px-3 py-2 text-sm focus:border-[var(--sage)] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">
                  Banner Image Style
                </label>
                <select
                  value={sectionBannerInput}
                  onChange={(e) => setSectionBannerInput(e.target.value)}
                  className="w-full rounded-lg border border-[var(--line-strong)] bg-[var(--paper-raised)] px-3 py-2 text-sm focus:border-[var(--sage)] focus:outline-none"
                >
                  {SECTION_BANNER_OPTIONS.map((opt) => (
                    <option key={opt.cssClass} value={opt.cssClass}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">
                  Accent Color
                </label>
                <div className="flex items-center gap-1.5 py-1">
                  {SECTION_COLOR_PALETTE.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setSectionColorInput(c)}
                      className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                        sectionColorInput === c
                          ? "border-[var(--ink)] scale-110"
                          : "border-transparent"
                      }`}
                      style={{ backgroundColor: c }}
                      aria-label={`Color ${c}`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setCreatingSection(false);
                  setRenamingSection(false);
                }}
                className="rounded-full border border-[var(--line-strong)] px-4 py-1.5 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--sage-deep)] text-white px-4 py-1.5 text-xs font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                <span>
                  {creatingSection ? "Create Section" : "Save Section"}
                </span>
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Step 2: Rich Article Writing & Editing Workbench */}
      <section
        className="rounded-2xl border border-[var(--line-strong)] bg-[var(--paper-raised)] p-5 sm:p-6 space-y-4"
        style={
          {
            "--c": currentSection?.color ?? "#2f6b45",
          } as React.CSSProperties
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--sage-deep)]">
              {selectedArticleId === NEW_ARTICLE_VALUE
                ? "Writing New Article"
                : "Editing Existing Article"}
            </div>
            <h3 className="font-serif text-xl font-semibold">
              {selectedArticleId === NEW_ARTICLE_VALUE
                ? "Compose or Paste Content"
                : articleTitle || "Untitled Topic"}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => toggleEditorMode("visual")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium cursor-pointer ${
                editorMode === "visual"
                  ? "bg-[var(--ink)] text-[var(--paper-raised)]"
                  : "border border-[var(--line-strong)] bg-[var(--paper)] text-[var(--ink-soft)]"
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Visual Editor</span>
            </button>
            <button
              type="button"
              onClick={() => toggleEditorMode("html")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium cursor-pointer ${
                editorMode === "html"
                  ? "bg-[var(--ink)] text-[var(--paper-raised)]"
                  : "border border-[var(--line-strong)] bg-[var(--paper)] text-[var(--ink-soft)]"
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>HTML Source</span>
            </button>

            <button
              type="button"
              disabled={saving || uploadingImage}
              onClick={handleSaveArticle}
              className="inline-flex items-center gap-2 rounded-full bg-[var(--sage-deep)] text-white px-5 py-2 text-xs sm:text-sm font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>
                {selectedArticleId === NEW_ARTICLE_VALUE
                  ? "Publish New Article"
                  : "Save Changes"}
              </span>
            </button>
          </div>
        </div>

        {/* Title & Destination Section */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2 space-y-1.5">
            <label
              htmlFor="cms-article-title"
              className="block text-xs font-semibold uppercase tracking-wider text-[var(--ink-soft)]"
            >
              Subsection / Article Title
            </label>
            <input
              id="cms-article-title"
              type="text"
              value={articleTitle}
              onChange={(e) => setArticleTitle(e.target.value)}
              placeholder="Enter article or topic title..."
              className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] px-4 py-2.5 text-sm font-medium text-[var(--ink)] focus:border-[var(--sage)] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="cms-target-section"
              className="block text-xs font-semibold uppercase tracking-wider text-[var(--ink-soft)]"
            >
              Assign to Main Section
            </label>
            <select
              id="cms-target-section"
              value={targetSectionId}
              onChange={(e) => setTargetSectionId(e.target.value)}
              className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] px-3.5 py-2.5 text-sm text-[var(--ink)] focus:border-[var(--sage)] focus:outline-none"
            >
              {doc.sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Rich Article Formatting & Image Insertion Toolbar */}
        <div className="rounded-xl border border-[var(--line-strong)] bg-[var(--paper)] p-2.5 flex flex-wrap items-center gap-1.5">
          {editorMode === "visual" && (
            <>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => execCmd("bold")}
                className="rounded-lg border border-[var(--line)] bg-[var(--paper-raised)] px-2.5 py-1 text-xs font-bold hover:border-[var(--ink)] cursor-pointer"
                title="Bold"
              >
                B
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => execCmd("italic")}
                className="rounded-lg border border-[var(--line)] bg-[var(--paper-raised)] px-2.5 py-1 text-xs italic hover:border-[var(--ink)] cursor-pointer"
                title="Italic"
              >
                I
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => execCmd("underline")}
                className="rounded-lg border border-[var(--line)] bg-[var(--paper-raised)] px-2.5 py-1 text-xs underline hover:border-[var(--ink)] cursor-pointer"
                title="Underline"
              >
                U
              </button>

              <span className="h-5 w-px bg-[var(--line)] mx-0.5" />

              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => execCmd("formatBlock", "<h3>")}
                className="rounded-lg border border-[var(--line)] bg-[var(--paper-raised)] px-2.5 py-1 text-xs font-medium hover:border-[var(--ink)] cursor-pointer"
              >
                H3
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => execCmd("formatBlock", "<h4>")}
                className="rounded-lg border border-[var(--line)] bg-[var(--paper-raised)] px-2.5 py-1 text-xs font-medium hover:border-[var(--ink)] cursor-pointer"
              >
                H4
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => execCmd("formatBlock", "<p>")}
                className="rounded-lg border border-[var(--line)] bg-[var(--paper-raised)] px-2.5 py-1 text-xs font-medium hover:border-[var(--ink)] cursor-pointer"
              >
                Paragraph
              </button>

              <span className="h-5 w-px bg-[var(--line)] mx-0.5" />

              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => execCmd("insertUnorderedList")}
                className="rounded-lg border border-[var(--line)] bg-[var(--paper-raised)] px-2.5 py-1 text-xs font-medium hover:border-[var(--ink)] cursor-pointer"
              >
                • Bullets
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => execCmd("insertOrderedList")}
                className="rounded-lg border border-[var(--line)] bg-[var(--paper-raised)] px-2.5 py-1 text-xs font-medium hover:border-[var(--ink)] cursor-pointer"
              >
                1. Numbers
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => execCmd("formatBlock", "<blockquote>")}
                className="rounded-lg border border-[var(--line)] bg-[var(--paper-raised)] px-2.5 py-1 text-xs font-medium hover:border-[var(--ink)] cursor-pointer"
              >
                Quote
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={insertQrefBox}
                className="rounded-lg border border-[var(--line)] bg-[var(--paper-raised)] px-2.5 py-1 text-xs font-medium hover:border-[var(--ink)] cursor-pointer"
              >
                Quick Ref Box
              </button>

              <span className="h-5 w-px bg-[var(--line)] mx-0.5" />

              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={insertTableAtCursor}
                  className="rounded-lg border border-[var(--line)] bg-[var(--paper-raised)] px-2.5 py-1 text-xs font-medium hover:border-[var(--ink)] cursor-pointer"
                >
                  + Table
                </button>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={tableRows}
                  onChange={(e) => setTableRows(Number(e.target.value) || 3)}
                  title="Table rows"
                  className="w-11 rounded-md border border-[var(--line)] bg-[var(--paper-raised)] px-1.5 py-0.5 text-xs text-center"
                />
                <span className="text-xs text-[var(--ink-soft)]">×</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={tableCols}
                  onChange={(e) => setTableCols(Number(e.target.value) || 3)}
                  title="Table columns"
                  className="w-11 rounded-md border border-[var(--line)] bg-[var(--paper-raised)] px-1.5 py-0.5 text-xs text-center"
                />
              </div>

              <span className="h-5 w-px bg-[var(--line)] mx-0.5" />

              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => execCmd("undo")}
                className="rounded-lg border border-[var(--line)] bg-[var(--paper-raised)] px-2 py-1 text-xs hover:border-[var(--ink)] cursor-pointer"
              >
                Undo
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => execCmd("redo")}
                className="rounded-lg border border-[var(--line)] bg-[var(--paper-raised)] px-2 py-1 text-xs hover:border-[var(--ink)] cursor-pointer"
              >
                Redo
              </button>
            </>
          )}

          {/* Upload & Insert Image at Cursor */}
          <button
            type="button"
            disabled={uploadingImage}
            onMouseDown={(e) => {
              e.preventDefault();
              captureSelection();
            }}
            onClick={() => imageInputRef.current?.click()}
            className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-[var(--forest2)] text-white px-3.5 py-1.5 text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
            title="Place cursor anywhere in the article, then upload an image to insert it right there"
          >
            {uploadingImage ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ImagePlus className="w-3.5 h-3.5" />
            )}
            <span>
              {uploadingImage
                ? "Uploading..."
                : "Upload & Place Image at Cursor"}
            </span>
          </button>
          <input
            ref={imageInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={handleImageFileSelected}
            className="hidden"
          />
        </div>

        {/* Selected Image Inspector Bar */}
        {editorMode === "visual" && selectedImgAlt !== null && (
          <div className="rounded-xl border border-[var(--gold)] bg-[var(--paper)] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 flex-1 min-w-[200px]">
              <span className="font-semibold text-[var(--sage-deep)]">
                Selected Image Alt / Caption:
              </span>
              <input
                type="text"
                value={selectedImgAlt}
                onChange={(e) => updateSelectedImageAlt(e.target.value)}
                placeholder="Image description..."
                className="flex-1 rounded-lg border border-[var(--line-strong)] bg-[var(--paper-raised)] px-2.5 py-1 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={removeSelectedImage}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--brick)]/40 bg-[#FBEFE8] text-[var(--brick)] px-3 py-1 font-medium cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>Remove Image</span>
            </button>
          </div>
        )}

        {/* Editor Canvas */}
        {editorMode === "visual" ? (
          <div className="space-y-1.5">
            <p className="text-[11px] text-[var(--ink-soft)]">
              Tip: Copy &amp; paste formatted text or tables from Word/Google Docs
              directly below. Click anywhere to place your cursor, then click{" "}
              <strong>Upload &amp; Place Image at Cursor</strong> (or drag &amp;
              drop / paste an image directly).
            </p>
            <VisualEditableCanvas
              key={`${selectedSectionId}::${selectedArticleId}::${editorMode}`}
              initialHtml={articleBodyHtml}
              editorRef={editorRef}
              onInput={syncFromEditorDom}
              onKeyUp={captureSelection}
              onMouseUp={captureSelection}
              onClick={handleEditorClick}
              onPaste={handleEditorPaste}
              onDrop={handleEditorDrop}
            />
          </div>
        ) : (
          <div className="space-y-1.5">
            <p className="text-[11px] text-[var(--ink-soft)]">
              Edit or paste raw HTML directly (sanitized safely on save).
            </p>
            <textarea
              value={articleBodyHtml}
              onChange={(e) => setArticleBodyHtml(e.target.value)}
              rows={18}
              className="w-full rounded-2xl border border-[var(--line-strong)] bg-[var(--paper)] p-4 font-mono text-xs text-[var(--ink)] focus:border-[var(--sage)] focus:outline-none"
            />
          </div>
        )}
      </section>
    </div>
  );
}
