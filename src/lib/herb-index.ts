import { ClinicalEntry } from "./types";
import { stripHtmlToText } from "./sanitize";

export interface HerbReference {
  name: string;
  botanicalOrCommon: string;
  kind: "Single Herb" | "Polyherbal Formulation" | "Mineral / Vehicle";
  primaryActions: string;
  entries: {
    slug: string;
    title: string;
    icon: string;
    category: string;
    snippets: string[];
  }[];
}

const KNOWN_MATERIA_MEDICA: Array<{
  name: string;
  aliases: string[];
  botanicalOrCommon: string;
  kind: "Single Herb" | "Polyherbal Formulation" | "Mineral / Vehicle";
  primaryActions: string;
}> = [
  {
    name: "Haridra",
    aliases: ["Haridra", "turmeric"],
    botanicalOrCommon: "Curcuma longa (Turmeric)",
    kind: "Single Herb",
    primaryActions: "Shothahara (anti-inflammatory), Vrana Ropana, COX-2/NF-κB modulation, herd immunity.",
  },
  {
    name: "Nimba",
    aliases: ["Nimba", "Neem"],
    botanicalOrCommon: "Azadirachta indica (Neem)",
    kind: "Single Herb",
    primaryActions: "Krimighna (acaricidal/antibacterial), local paste for mastitis & ectoparasites.",
  },
  {
    name: "Guduchi",
    aliases: ["Guduchi"],
    botanicalOrCommon: "Tinospora cordifolia (Giloy)",
    kind: "Single Herb",
    primaryActions: "Jwaraghna (antipyretic), Rasayana, macrophage activation & SCC reduction.",
  },
  {
    name: "Hingu",
    aliases: ["Hingu", "asafoetida"],
    botanicalOrCommon: "Ferula assa-foetida (Asafoetida)",
    kind: "Single Herb",
    primaryActions: "Vata-anulomana, antispasmodic carminative for ruminal tympany (bloat).",
  },
  {
    name: "Ajwain",
    aliases: ["Ajwain", "Ajwani"],
    botanicalOrCommon: "Trachyspermum ammi (Carom seed)",
    kind: "Single Herb",
    primaryActions: "Thymol-rich carminative, smooth-muscle relaxant for gas and indigestion.",
  },
  {
    name: "Sunthi",
    aliases: ["Sunthi", "dry ginger"],
    botanicalOrCommon: "Zingiber officinale (Dry ginger)",
    kind: "Single Herb",
    primaryActions: "Deepana-Pachana, gingerols boost gastric motility and digestive enzymes.",
  },
  {
    name: "Kutaja",
    aliases: ["Kutaja", "Kutajarishta"],
    botanicalOrCommon: "Holarrhena antidysenterica",
    kind: "Single Herb",
    primaryActions: "Grahi (stool-binding), conessine-mediated antimicrobial & anti-motility for Atisara.",
  },
  {
    name: "Bilva",
    aliases: ["Bilva", "Bilwadi"],
    botanicalOrCommon: "Aegle marmelos (Bael unripe fruit)",
    kind: "Single Herb",
    primaryActions: "Mucosal soothing (mucilage & tannins), Deepana-Pachana in enteritis.",
  },
  {
    name: "Vidanga",
    aliases: ["Vidanga", "Vidangarishta"],
    botanicalOrCommon: "Embelia ribes",
    kind: "Single Herb",
    primaryActions: "Primary Krimighna (anthelmintic via embelin) for gut worms and skin Krimi.",
  },
  {
    name: "Palasha",
    aliases: ["Palasha"],
    botanicalOrCommon: "Butea monosperma (Seed)",
    kind: "Single Herb",
    primaryActions: "Palasonin-mediated anthelmintic against roundworms and tapeworms.",
  },
  {
    name: "Tulsi",
    aliases: ["Tulsi"],
    botanicalOrCommon: "Ocimum tenuiflorum (Holy Basil)",
    kind: "Single Herb",
    primaryActions: "Eugenol-driven antipyretic, antimicrobial & Vyadhikshamatva respiratory support.",
  },
  {
    name: "Shatavari",
    aliases: ["Shatavari"],
    botanicalOrCommon: "Asparagus racemosus",
    kind: "Single Herb",
    primaryActions: "Stanya-vardhana (galactogogue via shatavarin IV), Rasa Dhatu nourishment.",
  },
  {
    name: "Ashwagandha",
    aliases: ["Ashwagandha"],
    botanicalOrCommon: "Withania somnifera",
    kind: "Single Herb",
    primaryActions: "Balya & Rasayana (withanolides), calf growth, reproductive tissue & lactation support.",
  },
  {
    name: "Amalaki",
    aliases: ["Amalaki"],
    botanicalOrCommon: "Phyllanthus emblica (Amla)",
    kind: "Single Herb",
    primaryActions: "Antioxidant Rasayana, mammary tissue support & Vyadhikshamatva.",
  },
  {
    name: "Karanja",
    aliases: ["Karanja"],
    botanicalOrCommon: "Pongamia pinnata (Seed oil)",
    kind: "Single Herb",
    primaryActions: "Karanjin/pongamol topical acaricide and tick/mite repellent.",
  },
  {
    name: "Trikatu Churna",
    aliases: ["Trikatu"],
    botanicalOrCommon: "Sunthi + Maricha + Pippali",
    kind: "Polyherbal Formulation",
    primaryActions: "Core Agni Deepana-Pachana formula; piperine enhances herbal bioavailability.",
  },
  {
    name: "Hingwashtak Churna",
    aliases: ["Hingwashtak", "Hingvashtak"],
    botanicalOrCommon: "Hingu + Saindhava + Ajwain + Sunthi",
    kind: "Polyherbal Formulation",
    primaryActions: "First-line carminative & digestive stimulant for bloat and Agnimandya.",
  },
  {
    name: "Triphala",
    aliases: ["Triphala"],
    botanicalOrCommon: "Amalaki + Bibhitaki + Haritaki",
    kind: "Polyherbal Formulation",
    primaryActions: "Rasa Dhatu shodhana (SCC control), post-drainage antiseptic wound wash.",
  },
  {
    name: "Kaishore Guggulu",
    aliases: ["Kaishore Guggulu"],
    botanicalOrCommon: "Guggulu + Triphala + Trikatu + Guduchi",
    kind: "Polyherbal Formulation",
    primaryActions: "Clears Pitta-driven heat, swelling & inflammation in acute mastitis.",
  },
  {
    name: "Sudarshan Churna",
    aliases: ["Sudarshan Churna"],
    botanicalOrCommon: "Kirata-tikta bitter polyherbal blend",
    kind: "Polyherbal Formulation",
    primaryActions: "Broad-spectrum classical antipyretic clearing systemic Ama in Jwara (FMD/HS).",
  },
  {
    name: "Punarnavadi Mandura",
    aliases: ["Punarnavadi Mandura"],
    botanicalOrCommon: "Punarnava + Mandura Bhasma + herbs",
    kind: "Polyherbal Formulation",
    primaryActions: "Haematinic support for Pandu Roga (anaemia) in chronic parasitism.",
  },
  {
    name: "Saindhava Lavana",
    aliases: ["Saindhava Lavana", "rock salt"],
    botanicalOrCommon: "Rock salt",
    kind: "Mineral / Vehicle",
    primaryActions: "Stimulates salivation, rumen motility and digestive secretions.",
  },
];

export function buildHerbIndex(entries: ClinicalEntry[]): HerbReference[] {
  const publishedOrAll = entries;
  const knownRefs: HerbReference[] = KNOWN_MATERIA_MEDICA.map((item) => {
    const matchedEntries: HerbReference["entries"] = [];

    for (const entry of publishedOrAll) {
      const snippets: string[] = [];
      for (const sec of entry.sections) {
        const plain = stripHtmlToText(sec.html);
        const hit = item.aliases.some((alias) =>
          plain.toLowerCase().includes(alias.toLowerCase()) ||
          entry.title.toLowerCase().includes(alias.toLowerCase())
        );
        if (hit) {
          snippets.push(sec.title);
        }
      }
      if (snippets.length > 0) {
        matchedEntries.push({
          slug: entry.slug,
          title: entry.title,
          icon: entry.icon,
          category: entry.category,
          snippets,
        });
      }
    }

    return {
      name: item.name,
      botanicalOrCommon: item.botanicalOrCommon,
      kind: item.kind,
      primaryActions: item.primaryActions,
      entries: matchedEntries,
    };
  }).filter((h) => h.entries.length > 0);

  // Also surface standalone botanical/formulation entries stored in Supabase
  // whose primary title isn't already listed in KNOWN_MATERIA_MEDICA.
  const knownNamesLower = new Set(
    KNOWN_MATERIA_MEDICA.flatMap((k) => [
      k.name.toLowerCase(),
      ...k.aliases.map((a) => a.toLowerCase()),
    ])
  );

  const dynamicBotanicalOrFormulationPattern =
    /\b(botanical|medicinal plant|herb|bark|rhizome|seed|leaf|roots?|churna|kwatha|kashaya|taila|ghrita|formulation|extract|phytochem|acacia|shikakai)\b/i;

  for (const entry of publishedOrAll) {
    const titleLower = entry.title.trim().toLowerCase();
    if (!titleLower || knownNamesLower.has(titleLower)) continue;

    const combinedText = `${entry.title} ${entry.sanskrit_name} ${entry.summary} ${entry.sections
      .map((s) => `${s.title} ${stripHtmlToText(s.html)}`)
      .join(" ")}`;

    if (
      entry.category !== "Disease" &&
      dynamicBotanicalOrFormulationPattern.test(combinedText)
    ) {
      const isFormulation = /\b(churna|kwatha|kashaya|taila|ghrita|formulation|blend|decoction)\b/i.test(
        entry.title
      );
      knownRefs.push({
        name: entry.title,
        botanicalOrCommon: entry.sanskrit_name || "Curated Veterinary Entry",
        kind: isFormulation ? "Polyherbal Formulation" : "Single Herb",
        primaryActions:
          entry.summary ||
          "Source-backed Pashu Ayurveda monograph published from curated repository documents.",
        entries: [
          {
            slug: entry.slug,
            title: entry.title,
            icon: entry.icon,
            category: entry.category,
            snippets: entry.sections.slice(0, 3).map((s) => s.title),
          },
        ],
      });
    }
  }

  return knownRefs;
}
