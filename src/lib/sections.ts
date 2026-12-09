import type { ClinicalEntry } from "./types";

export type CompendiumSectionId =
  | "preface"
  | "siddhanta"
  | "dravyaguna"
  | "roga"
  | "chikitsa"
  | "aushadha";

export interface CompendiumSectionMeta {
  id: CompendiumSectionId;
  name: string;
  emoji: string;
  color: string;
  cssClass: string;
}

export const COMPENDIUM_SECTIONS: CompendiumSectionMeta[] = [
  {
    id: "preface",
    name: "Preface & Editor's Note",
    emoji: "📜",
    color: "#8f4a2c",
    cssClass: "i-pre",
  },
  {
    id: "siddhanta",
    name: "Siddhanta (Principles)",
    emoji: "🪔",
    color: "#a8780f",
    cssClass: "i-sid",
  },
  {
    id: "dravyaguna",
    name: "Dravyaguna (Materia Medica)",
    emoji: "🌿",
    color: "#2f6b45",
    cssClass: "i-dra",
  },
  {
    id: "roga",
    name: "Roga (Diseases)",
    emoji: "🐄",
    color: "#a23b4a",
    cssClass: "i-rog",
  },
  {
    id: "chikitsa",
    name: "Chikitsa (Treatment)",
    emoji: "🍃",
    color: "#25686d",
    cssClass: "i-chi",
  },
  {
    id: "aushadha",
    name: "Aushadha Yoga (Formulations)",
    emoji: "🏺",
    color: "#a05a14",
    cssClass: "i-aus",
  },
];

export function classifyEntryToSection(
  entry: ClinicalEntry
): CompendiumSectionId {
  const slugLower = entry.slug.toLowerCase();
  const titleLower = entry.title.toLowerCase();
  if (
    slugLower === "preface" ||
    slugLower.startsWith("preface-") ||
    slugLower === "editors-note" ||
    slugLower === "chapters-and-authors" ||
    titleLower === "preface" ||
    titleLower === "editor's note"
  ) {
    return "preface";
  }

  const kcs = new Set(entry.knowledge_categories ?? []);
  if (kcs.has("disease") || kcs.has("symptom")) {
    return "roga";
  }
  if (kcs.has("medicinal_plant") || kcs.has("formulation_ingredient")) {
    return "dravyaguna";
  }
  if (kcs.has("formulation") || kcs.has("preparation_method")) {
    return "aushadha";
  }
  if (kcs.has("treatment_procedure")) {
    return "chikitsa";
  }
  if (kcs.has("concept_relationship")) {
    return "siddhanta";
  }

  if (entry.category === "Disease") return "roga";
  if (entry.category === "Preventive Care") return "chikitsa";
  return "siddhanta";
}
