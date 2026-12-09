export interface CompendiumArticle {
  id: string;
  title: string;
  body: string;
}

export interface CompendiumSection {
  id: string;
  name: string;
  color: string;
  cssClass: string;
  entries: CompendiumArticle[];
}

export interface CompendiumDocument {
  version: number;
  updatedAt: string;
  sections: CompendiumSection[];
}

export const SECTION_COLOR_PALETTE = [
  "#8f4a2c",
  "#a8780f",
  "#2f6b45",
  "#a23b4a",
  "#25686d",
  "#a05a14",
  "#3a5f8a",
] as const;

export const SECTION_BANNER_OPTIONS: Array<{
  cssClass: string;
  label: string;
}> = [
  { cssClass: "i-pre", label: "Manuscript / Preface" },
  { cssClass: "i-sid", label: "Lamp / Principles (Siddhanta)" },
  { cssClass: "i-dra", label: "Botanical / Herbs (Dravyaguna)" },
  { cssClass: "i-rog", label: "Cattle / Diseases (Roga)" },
  { cssClass: "i-chi", label: "Leaves / Treatment (Chikitsa)" },
  { cssClass: "i-aus", label: "Pot / Formulations (Aushadha)" },
  { cssClass: "i-ref", label: "Books / Reference" },
];

export function slugifyCompendiumId(value: string): string {
  return (
    value
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 72) || "item"
  );
}

export function inferSectionBannerClass(name: string): string {
  const n = name.toLowerCase();
  if (n.startsWith("preface")) return "i-pre";
  if (n.startsWith("siddh")) return "i-sid";
  if (n.startsWith("dravy")) return "i-dra";
  if (n.startsWith("roga")) return "i-rog";
  if (n.startsWith("chik")) return "i-chi";
  if (n.startsWith("aush")) return "i-aus";
  if (n.startsWith("refer")) return "i-ref";
  return "i-dra";
}
