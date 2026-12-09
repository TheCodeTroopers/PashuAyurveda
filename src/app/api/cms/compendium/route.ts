import { NextRequest, NextResponse } from "next/server";
import { requireAdminApiContext } from "@/lib/supabase/api-auth";
import {
  fetchCompendiumUncached,
  saveCompendiumData,
} from "@/lib/compendium-store";
import {
  SECTION_COLOR_PALETTE,
  inferSectionBannerClass,
  slugifyCompendiumId,
  type CompendiumArticle,
  type CompendiumSection,
} from "@/lib/compendium-types";
import { sanitizeClinicalHtml } from "@/lib/sanitize";

type CmsActionBody =
  | {
      action: "create_section";
      name: string;
      color?: string;
      cssClass?: string;
    }
  | {
      action: "rename_section";
      sectionId: string;
      name: string;
      color?: string;
      cssClass?: string;
    }
  | {
      action: "delete_section";
      sectionId: string;
    }
  | {
      action: "save_article";
      sectionId: string;
      targetSectionId?: string;
      articleId?: string;
      title: string;
      body: string;
    }
  | {
      action: "delete_article";
      sectionId: string;
      articleId: string;
    }
  | {
      action: "move_article";
      sectionId: string;
      articleId: string;
      direction: "up" | "down";
    };

export async function GET() {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;

  const document = await fetchCompendiumUncached();
  return NextResponse.json({ ok: true, document });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;

  let payload: CmsActionBody;
  try {
    payload = (await req.json()) as CmsActionBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const doc = await fetchCompendiumUncached();

  if (payload.action === "create_section") {
    const name = String(payload.name ?? "").trim();
    if (!name) {
      return NextResponse.json(
        { error: "Section name is required." },
        { status: 400 }
      );
    }

    const baseId = slugifyCompendiumId(name);
    let sectionId = baseId;
    let suffix = 2;
    const existingIds = new Set(doc.sections.map((s) => s.id));
    while (existingIds.has(sectionId)) {
      sectionId = `${baseId}-${suffix}`;
      suffix += 1;
    }

    const color =
      payload.color?.trim() ||
      SECTION_COLOR_PALETTE[doc.sections.length % SECTION_COLOR_PALETTE.length];
    const cssClass = payload.cssClass?.trim() || inferSectionBannerClass(name);

    const newSection: CompendiumSection = {
      id: sectionId,
      name,
      color,
      cssClass,
      entries: [],
    };

    const nextDoc = {
      ...doc,
      sections: [...doc.sections, newSection],
    };

    const saved = await saveCompendiumData(nextDoc);
    if (!saved.ok) {
      return NextResponse.json({ error: saved.error }, { status: 500 });
    }
    return NextResponse.json({
      ok: true,
      document: saved.document,
      sectionId,
    });
  }

  if (payload.action === "rename_section") {
    const name = String(payload.name ?? "").trim();
    if (!name) {
      return NextResponse.json(
        { error: "Section name is required." },
        { status: 400 }
      );
    }
    const idx = doc.sections.findIndex((s) => s.id === payload.sectionId);
    if (idx === -1) {
      return NextResponse.json(
        { error: "Section not found." },
        { status: 404 }
      );
    }

    const existing = doc.sections[idx];
    const updatedSection: CompendiumSection = {
      ...existing,
      name,
      color: payload.color?.trim() || existing.color,
      cssClass: payload.cssClass?.trim() || existing.cssClass,
    };

    const nextSections = [...doc.sections];
    nextSections[idx] = updatedSection;

    const saved = await saveCompendiumData({ ...doc, sections: nextSections });
    if (!saved.ok) {
      return NextResponse.json({ error: saved.error }, { status: 500 });
    }
    return NextResponse.json({
      ok: true,
      document: saved.document,
      sectionId: updatedSection.id,
    });
  }

  if (payload.action === "delete_section") {
    if (doc.sections.length <= 1) {
      return NextResponse.json(
        { error: "At least one section must remain in the compendium." },
        { status: 400 }
      );
    }
    const nextSections = doc.sections.filter((s) => s.id !== payload.sectionId);
    if (nextSections.length === doc.sections.length) {
      return NextResponse.json(
        { error: "Section not found." },
        { status: 404 }
      );
    }
    const saved = await saveCompendiumData({ ...doc, sections: nextSections });
    if (!saved.ok) {
      return NextResponse.json({ error: saved.error }, { status: 500 });
    }
    return NextResponse.json({ ok: true, document: saved.document });
  }

  if (payload.action === "save_article") {
    const title = String(payload.title ?? "").trim();
    if (!title) {
      return NextResponse.json(
        { error: "Subsection / article title is required." },
        { status: 400 }
      );
    }

    const destSectionId = payload.targetSectionId || payload.sectionId;
    const destIdx = doc.sections.findIndex((s) => s.id === destSectionId);
    if (destIdx === -1) {
      return NextResponse.json(
        { error: "Target main section not found." },
        { status: 404 }
      );
    }

    const cleanBody = sanitizeClinicalHtml(String(payload.body ?? ""));
    const nextSections = doc.sections.map((s) => ({
      ...s,
      entries: [...s.entries],
    }));

    let articleId = payload.articleId?.trim() || "";
    let foundSourceSecIdx = -1;
    let foundEntryIdx = -1;

    if (articleId) {
      for (let i = 0; i < nextSections.length; i += 1) {
        const j = nextSections[i].entries.findIndex((e) => e.id === articleId);
        if (j !== -1) {
          foundSourceSecIdx = i;
          foundEntryIdx = j;
          break;
        }
      }
    }

    if (foundSourceSecIdx !== -1 && foundEntryIdx !== -1) {
      const updatedEntry: CompendiumArticle = {
        id: articleId,
        title,
        body: cleanBody,
      };
      if (foundSourceSecIdx === destIdx) {
        nextSections[destIdx].entries[foundEntryIdx] = updatedEntry;
      } else {
        nextSections[foundSourceSecIdx].entries.splice(foundEntryIdx, 1);
        nextSections[destIdx].entries.push(updatedEntry);
      }
    } else {
      const baseId = `${destSectionId}--${slugifyCompendiumId(title)}`;
      const usedIds = new Set(
        nextSections.flatMap((s) => s.entries.map((e) => e.id))
      );
      articleId = baseId;
      let counter = 2;
      while (usedIds.has(articleId)) {
        articleId = `${baseId}-${counter}`;
        counter += 1;
      }
      nextSections[destIdx].entries.push({
        id: articleId,
        title,
        body: cleanBody,
      });
    }

    const saved = await saveCompendiumData({ ...doc, sections: nextSections });
    if (!saved.ok) {
      return NextResponse.json({ error: saved.error }, { status: 500 });
    }
    return NextResponse.json({
      ok: true,
      document: saved.document,
      sectionId: destSectionId,
      articleId,
    });
  }

  if (payload.action === "delete_article") {
    const secIdx = doc.sections.findIndex((s) => s.id === payload.sectionId);
    if (secIdx === -1) {
      return NextResponse.json(
        { error: "Section not found." },
        { status: 404 }
      );
    }

    const nextSections = doc.sections.map((s, idx) =>
      idx === secIdx
        ? {
            ...s,
            entries: s.entries.filter((e) => e.id !== payload.articleId),
          }
        : s
    );

    const saved = await saveCompendiumData({ ...doc, sections: nextSections });
    if (!saved.ok) {
      return NextResponse.json({ error: saved.error }, { status: 500 });
    }
    return NextResponse.json({ ok: true, document: saved.document });
  }

  if (payload.action === "move_article") {
    const secIdx = doc.sections.findIndex((s) => s.id === payload.sectionId);
    if (secIdx === -1) {
      return NextResponse.json(
        { error: "Section not found." },
        { status: 404 }
      );
    }

    const entries = [...doc.sections[secIdx].entries];
    const pos = entries.findIndex((e) => e.id === payload.articleId);
    if (pos === -1) {
      return NextResponse.json(
        { error: "Article not found." },
        { status: 404 }
      );
    }

    const swapWith = payload.direction === "up" ? pos - 1 : pos + 1;
    if (swapWith >= 0 && swapWith < entries.length) {
      [entries[pos], entries[swapWith]] = [entries[swapWith], entries[pos]];
    }

    const nextSections = [...doc.sections];
    nextSections[secIdx] = { ...nextSections[secIdx], entries };

    const saved = await saveCompendiumData({ ...doc, sections: nextSections });
    if (!saved.ok) {
      return NextResponse.json({ error: saved.error }, { status: 500 });
    }
    return NextResponse.json({ ok: true, document: saved.document });
  }

  return NextResponse.json({ error: "Unsupported CMS action." }, { status: 400 });
}
