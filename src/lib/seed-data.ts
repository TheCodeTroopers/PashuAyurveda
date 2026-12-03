import { ClinicalEntry } from "./types";

const NOW = "2026-01-15T08:00:00.000Z";

export const SEED_ENTRIES: ClinicalEntry[] = [
  {
    id: "11111111-1111-4111-8111-111111111101",
    slug: "fundamentals",
    category: "Fundamentals",
    icon: "📕",
    title: "How Ayurveda Reads Disease in Animals",
    sanskrit_name: "Nidana Panchaka · Trividha & Saptavidha Vyadhi",
    dosha_tags: ["Vata", "Pitta", "Kapha", "Agni / Ama"],
    species_tags: ["Cattle", "Buffalo", "Calves"],
    summary:
      "The core framework behind every entry in this reference: Nidana Panchaka, Trividha & Saptavidha Vyadhi, and Dhatu-based naming.",
    author_id: null,
    author_name: "Dr. Ravi Bhat",
    reviewed_by: null,
    status: "published",
    review_note: "",
    published_at: NOW,
    sort_order: 1,
    created_at: NOW,
    updated_at: NOW,
    images: [],
    sections: [
      {
        title: "Disease as a process, not a symptom",
        html: `<p>Ayurveda defines <strong>Vyadhi</strong> (disease) as a state where the <strong>Tridosha</strong> (Vata, Pitta, Kapha) go out of balance, <strong>Agni</strong> (digestive-metabolic fire) weakens, and <strong>Ama</strong> (toxic, improperly processed residue) forms and lodges in a weak tissue (<em>dhatu</em>). Diagnosis and treatment both trace this chain back to its root rather than treating the visible symptom in isolation.</p>`,
      },
      {
        title: "Nidana Panchaka in a veterinary setting",
        html: `<table class="data-table">
        <tr><th>Component</th><th>Pashu application</th></tr>
        <tr><td>Nidana</td><td>Herd-level causes &mdash; feed quality/change, water, housing, season, overwork, poor calving management</td></tr>
        <tr><td>Purvarupa</td><td>Early, non-specific signs a herdsman/vet would catch before overt illness &mdash; reduced appetite, dull coat, off-milk-yield, mild lethargy</td></tr>
        <tr><td>Rupa</td><td>The overt clinical presentation used for correlation to modern diagnosis (udder swelling &rarr; Stanashotha, distended rumen &rarr; Adhmana)</td></tr>
        <tr><td>Upashaya</td><td>Since animals can't report symptoms verbally, therapeutic trial becomes more central diagnostically &mdash; e.g. if a carminative (Hingu, Ajwain) relieves bloat, it confirms Vata-Kapha obstruction</td></tr>
        <tr><td>Samprapti / Shatkriyakala</td><td>Maps onto herd health monitoring &mdash; catching the Sanchaya/Prakopa stage (early, reversible) through routine observation, before a disease reaches Vyakti (full manifestation)</td></tr>
      </table>`,
      },
      {
        title: "Disease classification applied to animals",
        html: `<p><strong>Trividha Vyadhi</strong>: Adhyatmika (dosha-driven internal disease), Adhibhautika (trauma, bites, retained placenta from difficult calving), Adhidaivika (epidemic disease &mdash; FMD, Haemorrhagic Septicaemia, treated classically under Jwara).</p>
      <table class="data-table">
        <tr><th>Class</th><th>What it means</th><th>Bovine example</th></tr>
        <tr><td>Adhyatmika</td><td>Disease arising from within &mdash; dosha imbalance, no external agent</td><td>A cow on rich, heavy, cold fodder develops ruminal tympany (Adhmana) &mdash; pure Vata-Kapha vitiation from within</td></tr>
        <tr><td>Adhibhautika</td><td>Disease from an external physical agent</td><td>A difficult calving causes retained placenta; a tick bite transmitting Theileriosis/Babesiosis</td></tr>
        <tr><td>Adhidaivika</td><td>Disease from forces beyond the individual's control &mdash; seasonal, epidemic</td><td>FMD or Haemorrhagic Septicaemia sweeping through a herd during a season change</td></tr>
      </table>
      <p>This 3-way split tells a farmer what kind of prevention applies: Adhyatmika &rarr; fix feeding/management; Adhibhautika &rarr; improve calving assistance/biosecurity; Adhidaivika &rarr; vaccination + seasonal herd measures.</p>
      <p><strong>Saptavidha Vyadhi</strong> &mdash; particularly relevant are Doshabala Pravritta (acquired, from feeding/management &mdash; the largest and most correctable category) and Daivabala/Samsargaja (contagious disease, e.g. FMD/HS).</p>
      <table class="data-table">
        <tr><th>Sub-type</th><th>Bovine example</th></tr>
        <tr><td>Adibala Pravritta (hereditary)</td><td>A bull line passing down poor udder conformation, predisposing offspring to recurrent mastitis</td></tr>
        <tr><td>Janmabala Pravritta (congenital)</td><td>A calf born with limb deformity from nutritional deficiency/stress during gestation</td></tr>
        <tr><td>Doshabala Pravritta (acquired)</td><td>A high-yielding cow on excess concentrate develops ruminal acidosis &mdash; entirely correctable by feed correction</td></tr>
        <tr><td>Sanghatabala Pravritta (traumatic)</td><td>A cow injured by a horn gore or barbed wire</td></tr>
        <tr><td>Daivabala Pravritta (contagious)</td><td>FMD spreading herd-wide through shared water and feeding troughs</td></tr>
        <tr><td>Kalabala Pravritta (seasonal)</td><td>Increased bloat incidence in early monsoon when lush fodder suddenly becomes available</td></tr>
        <tr><td>Svabhavabala Pravritta (natural)</td><td>An aged cow's declining milk yield and slower digestion from natural ageing (Jara)</td></tr>
      </table>
      <p><strong>Dhatu-based naming</strong>: e.g. Anaemia (Pandu Roga) reflects Rasa-Rakta Dhatu involvement.</p>
      <table class="data-table">
        <tr><th>Dhatu affected</th><th>Bovine disease example</th><th>Clinical note</th></tr>
        <tr><td>Rasaja (plasma/lymph)</td><td>Anaemia from Theileriosis/Babesiosis (Pandu Roga)</td><td>Pallor of mucosa, weakness, reduced productivity &mdash; treated with haematinic therapy</td></tr>
        <tr><td>Shonitaja (blood)</td><td>Ringworm/Dermatophytosis (Kushtha)</td><td>Skin lesions, scaling, discolouration &mdash; blood-purifying herbs + local antifungal</td></tr>
        <tr><td>Mamsaja (muscle)</td><td>Chronic abscess, granuloma, injection-site swelling</td><td>Firm localized swelling; surgical drainage where indicated</td></tr>
        <tr><td>Medoja (fat)</td><td>Overconditioning with reduced fertility in high-yield cows</td><td>Managed through fat-reducing (Lekhana) therapy and feed correction</td></tr>
        <tr><td>Shukraja (reproductive tissue)</td><td>Repeat-breeder cows/bulls with poor semen quality</td><td>Addressed with reproductive-tissue-nourishing therapy (Ashwagandha, Shatavari)</td></tr>
      </table>`,
      },
      {
        title: "Why this matters on a real farm",
        html: `<p>Most medicines used in Pashu Ayurveda &mdash; Haridra (turmeric), Nimba (neem), Hingu (asafoetida), Ajwain, Sunthi (dry ginger) &mdash; are locally grown, kitchen-garden or farm-boundary plants, not imported or patented formulations. Preparation (decoction, powder, local paste) needs no specialised equipment, so treatment scales down to a single-animal household, not just an organised dairy.</p>
      <p>There are also two converging public-health reasons to lean on this system for mild/subclinical cases: <strong>antimicrobial resistance</strong> from repeated, often unsupervised antibiotic use (a concern flagged jointly by WHO, FAO and OIE/WOAH), and <strong>drug residues in milk</strong> when withdrawal periods aren't respected. Herbal first-line options (e.g. Haridra&ndash;Nimba&ndash;Triphala protocols for mild mastitis) support antibiotic stewardship &mdash; reserving antibiotics for cases where they're genuinely indicated, rather than replacing modern medicine outright.</p>`,
      },
    ],
  },
  {
    id: "11111111-1111-4111-8111-111111111102",
    slug: "mastitis",
    category: "Disease",
    icon: "🥛",
    title: "Mastitis",
    sanskrit_name: "Stanashotha · Stana Vidradhi",
    dosha_tags: ["Vata", "Pitta", "Kapha", "Rakta"],
    species_tags: ["Cattle", "Buffalo", "Dairy Goat"],
    summary:
      "Udder inflammation & infection — clinical vs subclinical signs, the Vidradhi (abscess) staging system, and herbal + drainage protocols.",
    author_id: null,
    author_name: "Dr. Ravi Bhat",
    reviewed_by: null,
    status: "published",
    review_note: "",
    published_at: NOW,
    sort_order: 2,
    created_at: NOW,
    updated_at: NOW,
    images: [],
    sections: [
      {
        title: "What is mastitis?",
        html: `<p>Inflammation (swelling + infection) of the udder, usually caused by bacteria entering through the teat opening.</p>`,
      },
      {
        title: "Signs you can see",
        html: `<table class="data-table">
        <tr><th>Type</th><th>What you'll notice</th></tr>
        <tr><td>Clinical (obvious)</td><td>Swollen, hot, painful udder; watery/clotted/bloody milk; less milk from that quarter; sometimes fever, dullness, loss of appetite</td></tr>
        <tr><td>Subclinical (hidden)</td><td>Udder and milk look normal &mdash; only detected by CMT/SCC &mdash; but yield and milk quality quietly drop</td></tr>
      </table>`,
      },
      {
        title: "What causes it",
        html: `<table class="data-table">
        <tr><th>Cause group</th><th>Examples</th></tr>
        <tr><td>Germs (infection)</td><td>Bacteria spreading cow-to-cow (Staph, Strep), or from dirty bedding/water (E. coli, Klebsiella)</td></tr>
        <tr><td>Entry point</td><td>Teat canal &mdash; the only "door" bacteria use to get in</td></tr>
        <tr><td>Management mistakes</td><td>Dirty milking hands/equipment, no teat dip after milking, irregular milking</td></tr>
        <tr><td>Injuries</td><td>Teat cracks, machine damage, bites, thorns</td></tr>
        <tr><td>Weak defence</td><td>Poor nutrition (low Vitamin E/Selenium), stress, weak immunity after calving</td></tr>
      </table>
      <p><em>Simple rule:</em> germs cause the infection &mdash; but poor hygiene, injury and weak immunity are what let the germs win.</p>`,
      },
      {
        title: "Nidana Panchaka — the 5-step diagnosis",
        html: `<table class="data-table">
        <tr><th>Step</th><th>Simple meaning</th><th>In mastitis</th></tr>
        <tr><td>1. Nidana (cause)</td><td>Why did it happen?</td><td>Dirty milking, injury, contagious spread, poor nutrition</td></tr>
        <tr><td>2. Purvarupa (early warning)</td><td>Faint signs before real disease shows</td><td>Slight resistance to milking, tiny drop in yield, no swelling yet (subclinical stage)</td></tr>
        <tr><td>3. Rupa (full disease)</td><td>Clear, visible signs</td><td>Swollen, hot, painful udder + abnormal milk (clinical stage)</td></tr>
        <tr><td>4. Upashaya (trial &amp; response)</td><td>Test by treating</td><td>If anti-inflammatory herbal paste reduces swelling &rarr; confirms diagnosis; if nothing improves, infection is deeper/resistant</td></tr>
        <tr><td>5. Samprapti (disease journey)</td><td>How it built up step by step</td><td>See the 6-stage journey below</td></tr>
      </table>`,
      },
      {
        title: "The 6-stage journey (Samprapti / Shatkriyakala)",
        html: `<div class="flow">
        <span class="step">Sanchaya</span><span class="arrow">&rarr;</span>
        <span class="step">Prakopa</span><span class="arrow">&rarr;</span>
        <span class="step">Prasara</span><span class="arrow">&rarr;</span>
        <span class="step">Sthanasamshraya</span><span class="arrow">&rarr;</span>
        <span class="step">Vyakti</span><span class="arrow">&rarr;</span>
        <span class="step">Bheda</span>
      </div>
      <table class="data-table">
        <tr><th>Stage</th><th>What's happening</th><th>Reversible?</th></tr>
        <tr><td>Sanchaya</td><td>Germs/dirt start building up locally</td><td>Yes &mdash; fully, just fix hygiene</td></tr>
        <tr><td>Prakopa</td><td>Irritation increases, still hidden</td><td>Yes &mdash; still reversible</td></tr>
        <tr><td>Prasara</td><td>Infection starts spreading</td><td>Becoming harder</td></tr>
        <tr><td>Sthanasamshraya</td><td>Infection settles in the udder tissue</td><td>Subclinical mastitis (Purvarupa)</td></tr>
        <tr><td>Vyakti</td><td>Full mastitis appears</td><td>Clinical mastitis (Rupa)</td></tr>
        <tr><td>Bheda</td><td>Complications</td><td>Gangrene, permanent damage, severe illness</td></tr>
      </table>
      <p><em>Why this matters:</em> the earlier you catch it (stage 1&ndash;3), the easier and cheaper it is to fix. Once it reaches stage 5&ndash;6, it needs serious treatment and the cow may suffer lasting damage.</p>
      <p><strong>Khavaigunya:</strong> even in the same dirty shed, usually only the cow with a pre-existing "weak spot" (old injury, poor teat shape, low immunity) develops mastitis &mdash; infection settles wherever the body is already weakest.</p>`,
      },
      {
        title: "Mastitis abscess (Vidradhi) — the 3-stage check",
        html: `<table class="data-table">
        <tr><th>Stage</th><th>What's happening</th><th>How you'd check</th></tr>
        <tr><td>1. Amavastha (early)</td><td>Pus hasn't formed yet, just a hard, painful swelling</td><td>Press it &mdash; feels firm/solid throughout</td></tr>
        <tr><td>2. Pachyamana (ripening)</td><td>Pus is starting to form inside</td><td>Swelling softens in the middle; pain and heat increase</td></tr>
        <tr><td>3. Pakva (ripe/ready)</td><td>Pus is fully formed, sitting in a pocket</td><td>Press one side &mdash; you feel a wave/give on the other side (like a water balloon), confirming pus</td></tr>
      </table>
      <div class="callout">The fluctuation test (Kshepana Pariksha) at Pakva Avastha is the classical trigger for incision &amp; drainage &mdash; the same logic as modern practice of lancing a mature mammary abscess rather than continuing medical management alone. Before Pakva: herbal Shotha-hara therapy (Haridra, Nimba, Triphala) is appropriate. Once Pakva is confirmed: herbs alone are no longer sufficient &mdash; drainage is needed to prevent progression to gangrene, systemic toxaemia or permanent quarter loss.</div>`,
      },
      {
        title: "Doshic types of abscess",
        html: `<table class="data-table">
        <tr><th>Type</th><th>Signs at the udder</th><th>What it tells you</th></tr>
        <tr><td>Vataja</td><td>Severe, throbbing, shifting pain; poorly localized; skin may look dark/dusky; less heat than Pittaja</td><td>Pain out of proportion to visible swelling</td></tr>
        <tr><td>Pittaja</td><td>Marked heat, redness, rapid onset, ripens quickly</td><td>Most common in acute/peracute mastitis &mdash; needs urgent anti-inflammatory &plusmn; drainage</td></tr>
        <tr><td>Kaphaja</td><td>Hard swelling, less painful, slow to mature, near-normal skin colour, cool initially</td><td>Chronic, low-grade or subclinical mastitis &mdash; allows a conservative approach</td></tr>
        <tr><td>Raktaja</td><td>Like Pittaja but with more discolouration/blood-tinged discharge</td><td>Correlates with blood-tinged milk in severe clinical mastitis</td></tr>
        <tr><td>Sannipataja</td><td>Mixed, severe, with systemic involvement</td><td>Correlates with peracute/gangrenous mastitis with toxaemia</td></tr>
        <tr><td>Agantuja</td><td>Follows a known injury that later becomes infected</td><td>Traumatic origin, secondarily infected</td></tr>
      </table>`,
      },
      {
        title: "Remove the cause first",
        html: `<p>Clean milking hands/equipment, teat-dip after milking, dry bedding, good nutrition, fly control. This alone prevents most cases.</p>`,
      },
      {
        title: "Herbal treatment",
        html: `<table class="data-table">
        <caption>Single herbs</caption>
        <tr><th>Herb</th><th>What it does</th><th>How it works</th><th>Limitation</th></tr>
        <tr><td>Haridra (turmeric)</td><td>Reduces swelling, pain, redness</td><td>Blocks inflammation pathways (COX-2, NF-&kappa;B)</td><td>Poorly absorbed orally &mdash; best with milk/honey, or as local paste</td></tr>
        <tr><td>Nimba (neem)</td><td>Kills bacteria, reduces inflammation</td><td>Nimbidin blocks pus-forming immune overreaction</td><td>Works best applied locally, not just oral</td></tr>
        <tr><td>Manjistha</td><td>Helps with blood-tinged discharge</td><td>Blood-purifying, reduces local congestion</td><td>Limited modern trial data &mdash; mainly classical use</td></tr>
      </table>
      <table class="data-table">
        <caption>Ready-made polyherbal products</caption>
        <tr><th>Product</th><th>Made from</th><th>Result</th></tr>
        <tr><td>Mastilep (gel/spray)</td><td>Aloe vera + turmeric + lime</td><td>Reduced infection; cut antibiotic residue in milk by 18&ndash;49%</td></tr>
        <tr><td>Masticure</td><td>Multi-herb blend</td><td>Better recovery when added to normal treatment</td></tr>
        <tr><td>IMMU-21</td><td>Herbal immune booster</td><td>Helps body's own defence cells fight infection</td></tr>
      </table>
      <table class="data-table">
        <caption>Classical polyherbal formulations</caption>
        <tr><th>Formulation</th><th>Main ingredients</th><th>Purpose</th></tr>
        <tr><td>Kaishore Guggulu</td><td>Guggulu + Triphala + Trikatu + Vasa etc.</td><td>Reduces inflammation, clears Pitta-driven heat/swelling</td></tr>
        <tr><td>Yograj Guggulu</td><td>Guggulu + Vata/Kapha-balancing herbs</td><td>Reduces swelling, supports overall recovery</td></tr>
        <tr><td>Nimbadi Churna</td><td>Nimba + bitter/anti-inflammatory herbs</td><td>Antibacterial, reduces pus/discharge</td></tr>
        <tr><td>Panchatikta Ghrita</td><td>Nimba, Guduchi, Patola, Vasa, Kantakari in ghee</td><td>Blood-purifying, anti-inflammatory, skin/tissue-deep infections</td></tr>
        <tr><td>Triphala Guggulu</td><td>Triphala + Guggulu</td><td>Anti-inflammatory + wound-healing support</td></tr>
      </table>
      <table class="data-table">
        <caption>Local application</caption>
        <tr><th>Application</th><th>Purpose</th></tr>
        <tr><td>Haridra&ndash;Chuna paste</td><td>Reduces swelling &amp; kills bacteria</td></tr>
        <tr><td>Triphala wash</td><td>Cleans wound, helps tissue heal, used after pus drains</td></tr>
      </table>`,
      },
      {
        title: "Dosage guide",
        html: `<table class="data-table">
        <tr><th>Preparation</th><th>Dose/application</th><th>Frequency</th><th>Notes</th></tr>
        <tr><td>Haridra powder, oral</td><td>10&ndash;20 g with milk or honey</td><td>Twice daily</td><td>Poor oral absorption &mdash; local paste is more effective</td></tr>
        <tr><td>Haridra&ndash;Chuna paste, local</td><td>Thick paste over affected quarter</td><td>Twice daily</td><td>Wash before reapplying</td></tr>
        <tr><td>Nimba leaf paste, local</td><td>Applied over swelling</td><td>Once/twice daily</td><td>Do not apply on open/ulcerated skin without cleaning first</td></tr>
        <tr><td>Kaishore Guggulu</td><td>2&ndash;3 tablets (~10&ndash;15 g)</td><td>Twice daily</td><td>Given as bolus with jaggery</td></tr>
        <tr><td>Triphala wash (post-drainage)</td><td>Decoction to clean wound</td><td>Once/twice daily</td><td>Standard wound-cleaning use after abscess drains</td></tr>
      </table>`,
      },
      {
        title: "Treatment by stage",
        html: `<table class="data-table">
        <tr><th>Stage</th><th>What to do</th></tr>
        <tr><td>Amavastha (hard, no pus)</td><td>Herbal paste + oral herbs &mdash; usually enough</td></tr>
        <tr><td>Pachyamana (softening)</td><td>Continue herbal paste, watch closely</td></tr>
        <tr><td>Pakva (pus confirmed)</td><td>Must drain surgically &mdash; herbs alone won't work</td></tr>
      </table>`,
      },
    ],
  },
  {
    id: "11111111-1111-4111-8111-111111111103",
    slug: "bloat",
    category: "Disease",
    icon: "🎈",
    title: "Ruminal Tympany / Bloat",
    sanskrit_name: "Adhmana · Anaha",
    dosha_tags: ["Vata", "Kapha"],
    species_tags: ["Cattle", "Buffalo", "Sheep & Goat"],
    summary:
      "Adhmana (Vata–Kapha) — gas trapped in the rumen. Causes, carminative treatment, and Hingu/Ajwain dosages.",
    author_id: null,
    author_name: "Dr. Ravi Bhat",
    reviewed_by: null,
    status: "published",
    review_note: "",
    published_at: NOW,
    sort_order: 3,
    created_at: NOW,
    updated_at: NOW,
    images: [],
    sections: [
      {
        title: "What is bloat?",
        html: `<p>Gas builds up in the rumen (first stomach) and can't escape &mdash; the belly swells up, mainly on the left side.</p>
      <p><strong>Ayurvedic name:</strong> Adhmana / Anaha &middot; <strong>Dosha involved:</strong> Vata&ndash;Kapha.</p>
      <p><em>Simple logic:</em> Vata normally pushes gas/waste downward and out. When Vata gets blocked (by Kapha &mdash; heavy, sticky, gas-producing feed), gas gets trapped instead of released and the belly swells.</p>`,
      },
      {
        title: "Nidana Panchaka — the 5-step diagnosis",
        html: `<table class="data-table">
        <tr><th>Step</th><th>Meaning</th><th>In bloat</th></tr>
        <tr><td>1. Nidana (cause)</td><td>Why it happened</td><td>Sudden rich/wet fodder, overeating, cold heavy feed, irregular feeding</td></tr>
        <tr><td>2. Purvarupa (early sign)</td><td>Faint warning before full disease</td><td>Slight restlessness, mild discomfort, animal briefly stops chewing cud</td></tr>
        <tr><td>3. Rupa (full disease)</td><td>Clear signs</td><td>Left-side belly swelling, discomfort, kicking at belly, breathing difficulty, reduced appetite</td></tr>
        <tr><td>4. Upashaya (trial &amp; response)</td><td>Test by treating</td><td>Giving a carminative (Hingu/Ajwain) relieves gas &rarr; confirms Vata-Kapha bloat</td></tr>
        <tr><td>5. Samprapti (disease journey)</td><td>How it built up</td><td>Rich/wet feed traps Vata &rarr; gas can't escape &rarr; belly swells</td></tr>
      </table>`,
      },
      {
        title: "Causes",
        html: `<ul>
        <li>Sudden access to lush green/wet fodder (especially after rain)</li>
        <li>Overeating leguminous fodder (berseem, lucerne)</li>
        <li>Irregular feeding timings</li>
        <li>Cold, heavy, hard-to-digest feed</li>
        <li>Weak digestion (Agni) from prior illness</li>
      </ul>`,
      },
      {
        title: "Treatment principle",
        html: `<p><strong>Vata-anulomana</strong> (push trapped gas/wind downward and out) + <strong>Deepana-Pachana</strong> (improve digestion so it doesn't recur).</p>
      <table class="data-table">
        <tr><th>Medicine</th><th>Role</th></tr>
        <tr><td>Hingu (asafoetida)</td><td>Relieves gas, relaxes gut muscle</td></tr>
        <tr><td>Ajwain</td><td>Carminative, antispasmodic</td></tr>
        <tr><td>Saindhava Lavana (rock salt)</td><td>Stimulates digestion</td></tr>
        <tr><td>Sunthi (dry ginger)</td><td>Improves gut movement</td></tr>
        <tr><td>Vacha</td><td>Clears obstruction, aids digestion</td></tr>
      </table>
      <p><em>One-line summary:</em> rich/wet feed traps Vata, gas can't escape, belly swells &mdash; treat by expelling gas (Hingu/Ajwain) and fixing feeding habits.</p>`,
      },
      {
        title: "Remove the cause first",
        html: `<p>Avoid sudden access to lush/wet fodder, feed at regular times, avoid overfeeding legumes (berseem/lucerne). This prevents most cases.</p>`,
      },
      {
        title: "Herbal treatment",
        html: `<table class="data-table">
        <caption>Single herbs</caption>
        <tr><th>Herb</th><th>What it does</th><th>How it works</th><th>Limitation</th></tr>
        <tr><td>Hingu (asafoetida)</td><td>Relieves gas, relaxes gut spasm</td><td>Antispasmodic; inhibits gas-forming gut bacteria</td><td>Strong smell/taste limits dose; best as powder in water</td></tr>
        <tr><td>Ajwain (thymol)</td><td>Relieves bloating, gas, spasm</td><td>Thymol/carvacrol block calcium entry into gut muscle</td><td>Only mild alone &mdash; works better in combination</td></tr>
        <tr><td>Sunthi (dry ginger)</td><td>Improves gut movement, reduces gas</td><td>Gingerols increase gut motility</td><td>Generally safe, few limitations</td></tr>
      </table>
      <table class="data-table">
        <caption>Classical polyherbal formulations</caption>
        <tr><th>Formulation</th><th>Ingredients</th><th>Purpose</th></tr>
        <tr><td>Hingwashtak Churna</td><td>Hingu + rock salt + Ajwain + Sunthi</td><td>Standard go-to for gas/bloating</td></tr>
        <tr><td>Hingu Trikatu Churna</td><td>Hingu + Pippali + Maricha + Sunthi</td><td>For recurring/chronic bloat with weak digestion</td></tr>
        <tr><td>Lashunadi Vati</td><td>Garlic-based tablet</td><td>Carminative, used for stubborn gas cases</td></tr>
      </table>`,
      },
      {
        title: "Dosage guide",
        html: `<table class="data-table">
        <tr><th>Medicine</th><th>Adult cattle dose</th><th>Calf dose</th><th>Frequency</th><th>Notes</th></tr>
        <tr><td>Hingu (asafoetida)</td><td>5&ndash;10 g in 200&ndash;300 ml warm water</td><td>1&ndash;2 g</td><td>Single dose, repeat after 2&ndash;3 hrs if needed</td><td>Can also be applied as a paste on flank/navel alongside oral dose</td></tr>
        <tr><td>Hingwashtak Churna</td><td>25&ndash;50 g</td><td>8&ndash;10 g</td><td>Twice daily</td><td>Same as indigestion protocol</td></tr>
        <tr><td>Ajwain</td><td>20&ndash;30 g</td><td>5&ndash;8 g</td><td>Twice daily</td><td>&mdash;</td></tr>
        <tr><td>Saindhava Lavana</td><td>20&ndash;30 g with above mix</td><td>5 g</td><td>Once/twice</td><td>Helps stimulate salivation and rumen motility</td></tr>
      </table>`,
      },
    ],
  },
  {
    id: "11111111-1111-4111-8111-111111111104",
    slug: "indigestion",
    category: "Disease",
    icon: "🤒",
    title: "Indigestion / Ruminal Acidosis",
    sanskrit_name: "Agnimandya · Ajirna",
    dosha_tags: ["Vata", "Kapha", "Agni / Ama"],
    species_tags: ["Cattle", "Buffalo", "Calves"],
    summary:
      "Agnimandya & Ajirna — weak rumen fermentation from feeding mistakes, treated by rekindling Agni with Trikatu-based protocols.",
    author_id: null,
    author_name: "Dr. Ravi Bhat",
    reviewed_by: null,
    status: "published",
    review_note: "",
    published_at: NOW,
    sort_order: 4,
    created_at: NOW,
    updated_at: NOW,
    images: [],
    sections: [
      {
        title: "What is it?",
        html: `<p>A disturbance of normal rumen fermentation where feed is either under-digested (indigestion/Ajirna) or over-fermented into excess acid (acidosis) &mdash; usually from feeding mistakes &mdash; causing discomfort, reduced appetite, and poor productivity.</p>`,
      },
      {
        title: "Signs you can see",
        html: `<table class="data-table">
        <tr><th>Type</th><th>What you'll notice</th></tr>
        <tr><td>Clinical (obvious)</td><td>Reduced/absent appetite, stops chewing cud, dull and depressed, loose or pasty dung, mild bloating, grinding teeth (pain sign), reduced milk yield</td></tr>
        <tr><td>Subclinical (hidden)</td><td>No dramatic signs &mdash; animal eats less, milk yield quietly drops, rumen motility slightly reduced</td></tr>
      </table>`,
      },
      {
        title: "What causes it",
        html: `<table class="data-table">
        <tr><th>Cause group</th><th>Examples</th></tr>
        <tr><td>Sudden diet change</td><td>Abrupt shift to high-concentrate/grain feed, sudden green fodder access</td></tr>
        <tr><td>Overfeeding</td><td>Excess grain/concentrate beyond what rumen microbes can handle</td></tr>
        <tr><td>Irregular feeding</td><td>Erratic timings, large infrequent meals instead of steady intake</td></tr>
        <tr><td>Poor feed quality</td><td>Spoiled, fermented, or contaminated feed</td></tr>
        <tr><td>Weak digestion</td><td>Prior illness, stress after calving, low-grade chronic Agni weakness</td></tr>
      </table>
      <p><em>Simple rule:</em> sudden or excess feed overwhelms rumen microbes faster than they can adapt &mdash; undigested starch ferments into excess acid and normal digestion breaks down.</p>`,
      },
      {
        title: "Nidana Panchaka",
        html: `<table class="data-table">
        <tr><th>Step</th><th>Simple meaning</th><th>In indigestion/acidosis</th></tr>
        <tr><td>1. Nidana</td><td>Why did it happen?</td><td>Sudden feed change, overfeeding grain, irregular timings, weak Agni</td></tr>
        <tr><td>2. Purvarupa</td><td>Faint signs before real disease</td><td>Slightly reduced cud-chewing, mild dullness, slower feed intake</td></tr>
        <tr><td>3. Rupa</td><td>Clear, visible signs</td><td>Anorexia, depression, loose/pasty dung, reduced rumen motility, discomfort</td></tr>
        <tr><td>4. Upashaya</td><td>Test by treating</td><td>Deepana-Pachana herbs (Trikatu, Hingvashtak) restore appetite/normal dung &rarr; confirms Agnimandya/Ajirna</td></tr>
        <tr><td>5. Samprapti</td><td>How it built up</td><td>Ama builds up from feed excess &rarr; Agni weakens further &rarr; fermentation disturbance spreads through the rumen &rarr; subclinical then clinical indigestion/acidosis &rarr; if untreated, chronic rumen dysfunction, laminitis, or liver abscess</td></tr>
      </table>`,
      },
      {
        title: "Ayurvedic correlation",
        html: `<table class="data-table">
        <tr><th>Ayurvedic term</th><th>Modern correlation</th><th>Dosha involved</th></tr>
        <tr><td>Agnimandya</td><td>Weak/sluggish digestive fire &mdash; underlying chronic indigestion</td><td>Vata predominant, Agni dushti</td></tr>
        <tr><td>Ajirna</td><td>Acute indigestion from improperly digested feed</td><td>Vata&ndash;Kapha, Agni dushti</td></tr>
      </table>
      <p><strong>Treatment principle:</strong> Agni Deepana (rekindle digestive fire) + Pachana (fully digest existing Ama) to restore normal rumen fermentation.</p>`,
      },
      {
        title: "Remove the cause first",
        html: `<p>Gradual feed transitions, consistent feeding timings, avoid sudden grain/concentrate loading, ensure adequate roughage-to-concentrate ratio. This alone prevents most cases.</p>`,
      },
      {
        title: "Herbal treatment",
        html: `<table class="data-table">
        <caption>Single herbs</caption>
        <tr><th>Herb</th><th>What it does</th><th>How it works</th><th>Limitation</th></tr>
        <tr><td>Sunthi (dry ginger)</td><td>Improves gut motility, reduces gas/discomfort</td><td>Gingerols increase gastric motility and amylase/lipase activity</td><td>Mild alone &mdash; best combined</td></tr>
        <tr><td>Maricha (black pepper)</td><td>Stimulates digestive fire</td><td>Piperine boosts bioavailability of co-administered actives, stimulates digestive enzymes</td><td>Can be pungent in high doses</td></tr>
        <tr><td>Pippali (long pepper)</td><td>Appetite stimulant, improves Agni over time</td><td>Synergises with piperine to boost enzyme activity</td><td>Slow-acting; needs consistent dosing</td></tr>
        <tr><td>Ajwain</td><td>Carminative, relieves gas and spasm</td><td>Thymol/carvacrol relax gut smooth muscle</td><td>Better in combination than alone</td></tr>
      </table>
      <table class="data-table">
        <caption>Classical polyherbal formulations</caption>
        <tr><th>Formulation</th><th>Main ingredients</th><th>Purpose</th></tr>
        <tr><td>Trikatu Churna</td><td>Sunthi + Maricha + Pippali</td><td>Core Deepana-Pachana combination</td></tr>
        <tr><td>Chitrakadi Vati</td><td>Chitraka + Trikatu + digestive herbs</td><td>Stronger Agni-stimulant for chronic Agnimandya</td></tr>
        <tr><td>Hingvashtak Churna</td><td>Hingu + rock salt + Ajwain + Sunthi</td><td>Combined carminative + digestive stimulant</td></tr>
        <tr><td>Ajwani preparation</td><td>Ajwain-based formulation</td><td>Quick-relief carminative for acute discomfort</td></tr>
      </table>`,
      },
      {
        title: "Dosage guide",
        html: `<table class="data-table">
        <tr><th>Medicine</th><th>Adult cattle</th><th>Calf</th><th>Frequency</th><th>Duration</th><th>Notes</th></tr>
        <tr><td>Trikatu Churna</td><td>20&ndash;30 g</td><td>5&ndash;8 g</td><td>Twice daily</td><td>3&ndash;5 days</td><td>With warm water/jaggery; avoid on empty stomach in weak animals</td></tr>
        <tr><td>Chitrakadi Vati</td><td>2&ndash;3 tablets (~10&ndash;15 g)</td><td>&frac12;&ndash;1 tablet</td><td>Twice daily</td><td>5&ndash;7 days</td><td>With jaggery or honey</td></tr>
        <tr><td>Hingvashtak Churna</td><td>25&ndash;50 g</td><td>8&ndash;10 g</td><td>Twice daily</td><td>3&ndash;5 days</td><td>Reduce dose if already loose motions</td></tr>
        <tr><td>Ajwain powder</td><td>20&ndash;30 g</td><td>5&ndash;8 g</td><td>Twice daily</td><td>3&ndash;4 days</td><td>Can combine with Hingu for faster relief</td></tr>
        <tr><td>Sunthi powder</td><td>20&ndash;25 g</td><td>5&ndash;7 g</td><td>Twice daily</td><td>3&ndash;5 days</td><td>Safe for prolonged use if needed</td></tr>
      </table>`,
      },
      {
        title: "Treatment by stage",
        html: `<table class="data-table">
        <tr><th>Stage</th><th>What to do</th></tr>
        <tr><td>Sanchaya&ndash;Prakopa (early, mild)</td><td>Correct feed immediately; mild Ajwain/Sunthi preparation usually enough</td></tr>
        <tr><td>Prasara&ndash;Sthanasamshraya (subclinical/building)</td><td>Trikatu or Hingvashtak Churna course; monitor appetite and dung</td></tr>
        <tr><td>Vyakti (clinical/full indigestion)</td><td>Chitrakadi Vati or stronger Deepana-Pachana combination; correct diet strictly</td></tr>
        <tr><td>Bheda (complications)</td><td>Veterinary intervention for rumen correction (acidosis management, fluids) &mdash; herbal Agni support alongside, not instead of, modern treatment</td></tr>
      </table>`,
      },
    ],
  },
  {
    id: "11111111-1111-4111-8111-111111111105",
    slug: "diarrhoea",
    category: "Disease",
    icon: "💧",
    title: "Diarrhoea / Enteritis",
    sanskrit_name: "Atisara",
    dosha_tags: ["Vata", "Pitta", "Kapha", "Agni / Ama"],
    species_tags: ["Cattle", "Buffalo", "Calves"],
    summary:
      "Atisara — doshic types, Kutaja-led Grahi (binding) therapy, and why fluids matter as much as herbs, especially in calves.",
    author_id: null,
    author_name: "Dr. Ravi Bhat",
    reviewed_by: null,
    status: "published",
    review_note: "",
    published_at: NOW,
    sort_order: 5,
    created_at: NOW,
    updated_at: NOW,
    images: [],
    sections: [
      {
        title: "What is it?",
        html: `<p>Frequent passage of loose, watery, or unformed stools due to inflammation or infection of the intestinal lining, leading to fluid loss, weakness, and &mdash; in calves especially &mdash; rapid dehydration if untreated.</p>`,
      },
      {
        title: "Signs you can see",
        html: `<table class="data-table">
        <tr><th>Type</th><th>What you'll notice</th></tr>
        <tr><td>Clinical (obvious)</td><td>Frequent loose/watery stools, foul odour, sometimes blood or mucus, dehydration (sunken eyes, dry muzzle, skin tenting), weakness, reduced appetite, fever in infective cases</td></tr>
        <tr><td>Subclinical/early</td><td>Slightly softer-than-normal dung, mild reduction in appetite, animal slightly duller than usual</td></tr>
      </table>`,
      },
      {
        title: "What causes it",
        html: `<table class="data-table">
        <tr><th>Cause group</th><th>Examples</th></tr>
        <tr><td>Infective</td><td>Bacterial (E. coli, Salmonella), viral (Rotavirus, Coronavirus in calves), parasitic (coccidiosis, worms)</td></tr>
        <tr><td>Dietary</td><td>Sudden feed/milk change, overfeeding milk in calves, spoiled/fermented feed, excess green fodder</td></tr>
        <tr><td>Management</td><td>Dirty water source, poor hygiene of feeding utensils (calf buckets/bottles), overcrowding, stress (weaning, transport)</td></tr>
        <tr><td>Weak digestion</td><td>Low Agni from prior illness, especially in neonatal calves</td></tr>
      </table>`,
      },
      {
        title: "Nidana Panchaka",
        html: `<table class="data-table">
        <tr><th>Step</th><th>Simple meaning</th><th>In diarrhoea/enteritis</th></tr>
        <tr><td>1. Nidana</td><td>Why did it happen?</td><td>Contaminated feed/water, sudden milk/feed change, infection, weaning stress, weak Agni</td></tr>
        <tr><td>2. Purvarupa</td><td>Faint signs before real disease</td><td>Slightly softer dung, mild dullness, minor drop in appetite</td></tr>
        <tr><td>3. Rupa</td><td>Clear, visible signs</td><td>Frequent watery/loose stools, dehydration, weakness, sometimes blood/mucus, fever</td></tr>
        <tr><td>4. Upashaya</td><td>Test by treating</td><td>Kutaja-based Grahi (binding) therapy firms up stools within 1&ndash;2 days &rarr; confirms Atisara</td></tr>
        <tr><td>5. Samprapti</td><td>How it built up</td><td>Ama + vitiated Pitta/Kapha accumulate in gut &rarr; Vata pushes contents down abnormally fast &rarr; loose motions begin mild &rarr; frequency/fluid loss increase &rarr; full Atisara &rarr; if untreated, severe dehydration, electrolyte loss, collapse/death in calves</td></tr>
      </table>`,
      },
      {
        title: "Doshic types",
        html: `<table class="data-table">
        <tr><th>Type</th><th>Signs</th><th>What it tells you</th></tr>
        <tr><td>Vataja</td><td>Frothy, scanty, dark stools with gurgling sounds, abdominal pain, straining without much output</td><td>Gas-associated, often stress/feed-related</td></tr>
        <tr><td>Pittaja</td><td>Yellowish/greenish stool, foul odour, burning, may have blood streaks, thirst, mild fever</td><td>Active infective/inflammatory process &mdash; needs prompt attention</td></tr>
        <tr><td>Kaphaja</td><td>Mucus-laden, whitish, slimy stools, less frequent but persistent, animal dull rather than distressed</td><td>Chronic/low-grade, linked to poor digestion and overfeeding</td></tr>
        <tr><td>Sannipataja</td><td>Mixed features, severe, systemic weakness, dehydration, fever</td><td>Most serious &mdash; severe infective enteritis with systemic involvement</td></tr>
      </table>
      <p><strong>Treatment principle:</strong> predominantly Grahi (binding/absorbent) therapy to firm up stools, combined with Deepana&ndash;Pachana to correct weak digestion, plus Vata-anulomana where gas/obstruction contributes.</p>`,
      },
      {
        title: "Remove the cause first",
        html: `<p>Clean drinking water, avoid sudden milk/feed changes (especially in calves), hygienic feeding utensils, isolate affected animals, correct overfeeding. This prevents a large share of dietary-origin cases.</p>`,
      },
      {
        title: "Herbal treatment",
        html: `<table class="data-table">
        <caption>Single herbs</caption>
        <tr><th>Herb</th><th>What it does</th><th>How it works</th><th>Adult dose</th><th>Calf dose</th></tr>
        <tr><td>Kutaja bark powder</td><td>Binds loose stools, controls infection</td><td>Conessine alkaloids: antiamoebic, antibacterial, anti-motility</td><td>20&ndash;30 g powder, or 200&ndash;300 ml decoction</td><td>3&ndash;5 g powder, or 30&ndash;50 ml decoction</td></tr>
        <tr><td>Bilva unripe fruit pulp</td><td>Soothes inflamed gut lining</td><td>Mucilage and tannins coat the irritated mucosa</td><td>20&ndash;30 g</td><td>5&ndash;8 g</td></tr>
        <tr><td>Musta powder</td><td>Deepana-Pachana, mild antidiarrhoeal</td><td>Sesquiterpenes aid digestion, mild antimicrobial/antispasmodic</td><td>15&ndash;20 g</td><td>3&ndash;5 g</td></tr>
        <tr><td>Dadima (pomegranate rind)</td><td>Astringent, firms up stool</td><td>Tannins via mucosal protein precipitation</td><td>20&ndash;30 g, or 200 ml decoction</td><td>5 g, or 30&ndash;50 ml decoction</td></tr>
      </table>
      <p style="font-size:.85rem; color:var(--ink-soft);">All above: twice daily for 3&ndash;5 days.</p>
      <table class="data-table">
        <caption>Classical polyherbal formulations</caption>
        <tr><th>Formulation</th><th>Main ingredients</th><th>Purpose</th><th>Adult dose</th></tr>
        <tr><td>Kutajarishta / Kutaja Kashaya</td><td>Kutaja bark &plusmn; supporting herbs</td><td>Standard first-line for Atisara across doshic types</td><td>100&ndash;150 ml decoction, or 30&ndash;50 ml arishta, twice daily</td></tr>
        <tr><td>Bilwadi Churna</td><td>Bilva + supporting digestive herbs</td><td>Gut-soothing + Deepana-Pachana</td><td>20&ndash;30 g twice daily</td></tr>
        <tr><td>Mustakadi Kashaya</td><td>Musta + Kutaja</td><td>For Pittaja/Kaphaja diarrhoea with digestive weakness</td><td>100&ndash;150 ml twice daily</td></tr>
      </table>
      <p><strong>Supportive:</strong> oral rehydration (buttermilk/electrolyte gruel) is essential alongside herbal treatment, especially in calves &mdash; herbs alone do not replace lost fluids. Jeeraka-buttermilk mixture can be given between doses for mild Deepana support.</p>`,
      },
      {
        title: "Treatment by severity",
        html: `<table class="data-table">
        <tr><th>Stage/severity</th><th>What to do</th></tr>
        <tr><td>Early/mild (soft stool, animal bright)</td><td>Musta + mild Kutaja powder; correct diet immediately</td></tr>
        <tr><td>Established/moderate (watery diarrhoea, animal alert)</td><td>Kutaja Kashaya or Bilwadi Churna, 3&ndash;5 days; add Dadima if loose after 2 days</td></tr>
        <tr><td>Severe/Sannipataja (dehydration, weakness, fever, blood/mucus)</td><td>Combine herbal Grahi therapy with oral/IV fluid and electrolyte support; escalate to veterinary care &mdash; can be fatal in calves without fluid correction</td></tr>
      </table>`,
      },
    ],
  },
  {
    id: "11111111-1111-4111-8111-111111111106",
    slug: "febrile",
    category: "Disease",
    icon: "🌡️",
    title: "Febrile Conditions (FMD / HS)",
    sanskrit_name: "Jwara",
    dosha_tags: ["Pitta", "Agni / Ama", "Rakta"],
    species_tags: ["Cattle", "Buffalo", "Calves"],
    summary:
      "Jwara — fever as the body's Pitta-driven defence response, its staged Dhatu progression, and Guduchi/Tulsi/Sudarshan-based support.",
    author_id: null,
    author_name: "Dr. Ravi Bhat",
    reviewed_by: null,
    status: "published",
    review_note: "",
    published_at: NOW,
    sort_order: 6,
    created_at: NOW,
    updated_at: NOW,
    images: [],
    sections: [
      {
        title: "What are febrile conditions?",
        html: `<p>A rise in body temperature above normal, usually accompanying infectious or contagious disease (like Foot-and-Mouth Disease or Haemorrhagic Septicaemia), where the body's own defence response drives up heat while appetite, energy, and milk yield drop sharply.</p>`,
      },
      {
        title: "Signs you can see",
        html: `<table class="data-table">
        <tr><th>Type</th><th>What you'll notice</th></tr>
        <tr><td>Clinical (obvious)</td><td>Raised temperature, dullness, appetite loss, drooping ears, reduced rumination, shivering/panting, reduced milk yield; mouth/foot lesions and drooling in FMD; sudden high fever with respiratory distress/swelling in HS</td></tr>
        <tr><td>Subclinical/early</td><td>Slight rise in temperature, animal slightly off feed, mild lethargy &mdash; before full febrile picture and lesions</td></tr>
      </table>`,
      },
      {
        title: "What causes it",
        html: `<table class="data-table">
        <tr><th>Cause group</th><th>Examples</th></tr>
        <tr><td>Viral infection</td><td>FMD virus, spreading via direct contact, contaminated feed/water, or airborne route in a herd</td></tr>
        <tr><td>Bacterial infection</td><td>Pasteurella multocida causing HS, often triggered by stress, monsoon onset, overcrowding</td></tr>
        <tr><td>Seasonal/epidemic</td><td>Sudden weather change, monsoon onset, herd mixing at fairs/markets</td></tr>
        <tr><td>Weak immunity</td><td>Poor nutrition, concurrent parasitic load, young/debilitated animals</td></tr>
      </table>
      <p><em>Simple rule:</em> fever itself is not the disease &mdash; it's the body's Pitta-driven defence response to an underlying infective agent; treatment supports the body through this response while addressing the causative infection directly.</p>`,
      },
      {
        title: "Nidana Panchaka",
        html: `<table class="data-table">
        <tr><th>Step</th><th>Simple meaning</th><th>In febrile conditions</th></tr>
        <tr><td>1. Nidana</td><td>Why did it happen?</td><td>Contagious exposure (FMD), Pasteurella infection (HS), seasonal change, weak immunity</td></tr>
        <tr><td>2. Purvarupa</td><td>Faint signs before real disease</td><td>Slight temperature rise, mild dullness, off feed &mdash; before lesions</td></tr>
        <tr><td>3. Rupa</td><td>Clear, visible signs</td><td>High fever, dullness, appetite loss, disease-specific lesions (FMD) or systemic signs (HS)</td></tr>
        <tr><td>4. Upashaya</td><td>Test by treating</td><td>Langhana + Pitta-shamana therapy brings down fever and appetite returns in 1&ndash;2 days &rarr; confirms uncomplicated Jwara</td></tr>
        <tr><td>5. Samprapti</td><td>How it built up</td><td>Ama enters the Amashaya &rarr; spreads to Rasa Dhatu, provoking systemic Pitta and fever &rarr; if unchecked, progresses to Rakta, Mamsa, Meda Dhatus &rarr; deeper systemic signs (lesions, toxaemia, prostration) &rarr; without treatment, secondary infection, severe dehydration, or death in acute HS</td></tr>
      </table>`,
      },
      {
        title: "Staged progression (Amashayagata to Medogata)",
        html: `<table class="data-table">
        <tr><th>Stage</th><th>What's happening</th><th>Clinical correlation</th></tr>
        <tr><td>Amashayagata</td><td>Ama first localizes in the stomach/upper digestive tract</td><td>Very early infection &mdash; mild fever, reduced appetite, no lesions yet</td></tr>
        <tr><td>Rasagata</td><td>Ama spreads into Rasa Dhatu (plasma/lymph)</td><td>Established fever, lethargy, dropping milk yield</td></tr>
        <tr><td>Raktagata</td><td>Involvement of Rakta (blood)</td><td>More marked systemic illness, possible early lesion formation (FMD) or blood-related signs in HS</td></tr>
        <tr><td>Mamsagata</td><td>Involvement of Mamsa (muscle)</td><td>Muscle stiffness/weakness, reluctance to move, lameness in FMD</td></tr>
        <tr><td>Medogata</td><td>Involvement of Meda (fat) &mdash; deepest, most chronic</td><td>Prolonged debility, severe weight loss, delayed recovery, higher complication risk</td></tr>
      </table>
      <p><strong>Treatment principle</strong> &mdash; staged: Langhana (fasting/light feed) initially, then Pitta-shamana antipyretic therapy, then Ama-pachana to clear systemic toxins.</p>`,
      },
      {
        title: "Remove the cause first",
        html: `<p>Isolate febrile animals immediately, disinfect shared water/feeding troughs, restrict herd movement during outbreaks, and follow scheduled FMD/HS vaccination &mdash; this is the single biggest lever against these contagious diseases. Herbal therapy supports recovery, it does not replace this.</p>`,
      },
      {
        title: "Herbal treatment",
        html: `<table class="data-table">
        <caption>Single herbs</caption>
        <tr><th>Herb</th><th>What it does</th><th>How it works</th><th>Adult dose</th><th>Calf dose</th></tr>
        <tr><td>Guduchi stem powder/juice</td><td>Reduces fever, supports immune recovery</td><td>Alkaloids show documented immunomodulatory action via macrophage activation + antipyretic effect</td><td>30&ndash;50 g powder, or 100&ndash;150 ml juice</td><td>8&ndash;10 g powder, or 20&ndash;30 ml juice</td></tr>
        <tr><td>Tulsi leaf paste/juice</td><td>Antipyretic, anti-inflammatory, antimicrobial</td><td>Eugenol content</td><td>50&ndash;100 g fresh leaves, or 100 ml juice</td><td>15&ndash;20 g fresh leaves</td></tr>
        <tr><td>Sunthi decoction</td><td>Supports digestion during fever, mild Ama-pachana</td><td>Gingerols aid digestion, mild anti-inflammatory support</td><td>200&ndash;300 ml</td><td>30&ndash;50 ml</td></tr>
      </table>
      <p style="font-size:.85rem; color:var(--ink-soft);">Guduchi &amp; Tulsi: twice daily for 5&ndash;7 days. Sunthi: twice daily for 3&ndash;5 days.</p>
      <table class="data-table">
        <caption>Classical polyherbal formulations</caption>
        <tr><th>Formulation</th><th>Main ingredients</th><th>Purpose</th><th>Adult dose</th></tr>
        <tr><td>Sudarshan Churna</td><td>Multi-herb bitter blend incl. Kirata-tikta</td><td>Broad-spectrum classical antipyretic &mdash; clears Ama, pacifies Pitta fever</td><td>20&ndash;30 g with warm water, twice daily for 5&ndash;7 days</td></tr>
        <tr><td>Guduchi Ghana Vati / Churna</td><td>Concentrated Guduchi extract</td><td>Stronger immunomodulatory support in prolonged/recurrent fever</td><td>15&ndash;20 g churna, or 3&ndash;5 tablets ghana vati, twice daily for 7 days</td></tr>
      </table>
      <p><strong>Supportive care:</strong> Langhana (controlled fasting/light feed) reduces digestive burden, resume feed gradually as appetite returns; adequate fluids prevent dehydration (crucial in HS); shade and rest reduce additional heat stress.</p>`,
      },
      {
        title: "Treatment by stage",
        html: `<table class="data-table">
        <tr><th>Stage</th><th>What to do</th></tr>
        <tr><td>Amashayagata / early Purvarupa (mild fever, appetite dip)</td><td>Langhana + Sunthi decoction; monitor temperature closely</td></tr>
        <tr><td>Rasagata / established fever (Rupa)</td><td>Add Tulsi and Guduchi; continue Sudarshan Churna twice daily</td></tr>
        <tr><td>Raktagata&ndash;Mamsagata (lesions, lameness, deeper signs &mdash; typical FMD/HS)</td><td>Full Guduchi + Tulsi + Sudarshan Churna protocol; veterinary evaluation essential (fluids, anti-inflammatories, secondary infection control)</td></tr>
        <tr><td>Medogata (chronic, severely debilitated)</td><td>Intensive veterinary supportive care; Guduchi-based Rasayana therapy during prolonged convalescence</td></tr>
      </table>`,
      },
    ],
  },
  {
    id: "11111111-1111-4111-8111-111111111107",
    slug: "ectoparasites",
    category: "Disease",
    icon: "🪲",
    title: "Ectoparasitic Infestations",
    sanskrit_name: "Krimi Roga · Kacchu · Pama",
    dosha_tags: ["Kapha", "Rakta", "Vata"],
    species_tags: ["Cattle", "Buffalo", "Sheep & Goat"],
    summary:
      "Ticks, lice, mites/mange and flies — Krimi Roga and Kacchu, with Neem/Karanja-based acaricidal protocols.",
    author_id: null,
    author_name: "Dr. Ravi Bhat",
    reviewed_by: null,
    status: "published",
    review_note: "",
    published_at: NOW,
    sort_order: 7,
    created_at: NOW,
    updated_at: NOW,
    images: [],
    sections: [
      {
        title: "What are ectoparasites?",
        html: `<p>External parasites that live on the skin or coat and feed on blood, skin debris, or tissue fluid &mdash; ticks, lice, mites, and biting/nuisance flies &mdash; leading to irritation, blood loss, skin damage, and in ticks, disease transmission (Theileriosis, Babesiosis, Anaplasmosis).</p>`,
      },
      {
        title: "Signs you can see",
        html: `<table class="data-table">
        <tr><th>Type</th><th>What you'll notice</th></tr>
        <tr><td>Clinical (obvious)</td><td>Visible ticks/lice on skin (ears, neck, udder, tail base, groin), intense rubbing/scratching, hair loss, thickened/scaly skin (chronic mange), restlessness, reduced grazing from fly worry, anaemia in heavy tick loads</td></tr>
        <tr><td>Subclinical/early</td><td>Mild scratching or tail-swishing, few parasites visible only on close inspection, slight dullness of coat</td></tr>
      </table>`,
      },
      {
        title: "What causes it",
        html: `<table class="data-table">
        <tr><th>Cause group</th><th>Examples</th></tr>
        <tr><td>Environmental</td><td>Damp, unclean bedding; overgrown vegetation/shrubs around housing (tick habitat); poor drainage</td></tr>
        <tr><td>Contact/spread</td><td>Direct animal-to-animal contact, shared scratching posts, untreated new animals</td></tr>
        <tr><td>Management gaps</td><td>No regular grooming/tick-checking, irregular acaricide application, overcrowding</td></tr>
        <tr><td>Weak immunity</td><td>Poor nutrition, concurrent illness, young/debilitated animals</td></tr>
      </table>`,
      },
      {
        title: "Nidana Panchaka",
        html: `<table class="data-table">
        <tr><th>Step</th><th>Simple meaning</th><th>In ectoparasitic infestation</th></tr>
        <tr><td>1. Nidana</td><td>Why did it happen?</td><td>Unhygienic housing, damp bedding, contact spread, weak Kapha&ndash;Rakta skin resistance</td></tr>
        <tr><td>2. Purvarupa</td><td>Faint signs before real disease</td><td>Mild itching, occasional rubbing, a few parasites on close check</td></tr>
        <tr><td>3. Rupa</td><td>Clear, visible signs</td><td>Heavy tick/lice load, intense pruritus, hair loss, thickened/scaly skin, anaemia in severe tick cases</td></tr>
        <tr><td>4. Upashaya</td><td>Test by treating</td><td>A Krimighna herbal wash reduces parasite numbers and itching within days &rarr; confirms simple Kaphaja/Krimi involvement</td></tr>
        <tr><td>5. Samprapti</td><td>How it built up</td><td>Poor hygiene/damp conditions favour skin surface &rarr; Kapha&ndash;Rakta accumulate, weakening resistance &rarr; parasites multiply &rarr; irritation/scratching damage skin &rarr; deeper mite burrowing or secondary infection &rarr; chronic mange, hide damage, or systemic tick-borne disease</td></tr>
      </table>`,
      },
      {
        title: "Ayurvedic correlation",
        html: `<table class="data-table">
        <tr><th>Ayurvedic term</th><th>Modern correlation</th><th>Dosha involved</th></tr>
        <tr><td>Krimi Roga (Twak Krimi)</td><td>General ectoparasitic infestation &mdash; ticks, lice, mites</td><td>Kapha&ndash;Rakta predominant</td></tr>
        <tr><td>Kacchu</td><td>Mange/scabies-type mite infestation with intense itching, skin thickening</td><td>Kapha&ndash;Vata</td></tr>
        <tr><td>Pama</td><td>Chronic itchy skin eruptions from prolonged infestation</td><td>Kapha&ndash;Pitta</td></tr>
      </table>
      <p><strong>Treatment principle:</strong> Krimighna (parasiticidal) therapy to kill/repel parasites, combined with Kapha&ndash;Rakta shodhana (purification) to restore healthy skin, and Vrana Ropana (wound healing) where skin damage/secondary infection has occurred.</p>`,
      },
      {
        title: "Remove the cause first",
        html: `<p>Keep bedding dry and clean, clear shrubs/tall grass around housing (tick habitat), quarantine and treat new animals before introducing to the herd, and inspect animals regularly (ears, neck, tail base, udder, groin) for early detection.</p>`,
      },
      {
        title: "Herbal treatment",
        html: `<table class="data-table">
        <caption>Single herbs</caption>
        <tr><th>Herb</th><th>What it does</th><th>Preparation</th><th>Application</th><th>Frequency</th></tr>
        <tr><td>Nimba (neem) leaf/seed oil</td><td>Kills/repels ticks, lice, mites (azadirachtin, nimbidin disrupt growth/moulting; antifeedant)</td><td>Leaf decoction wash, or diluted neem oil (1:10 with water)</td><td>Whole-body wash/spray, focus ears/neck/tail base/groin</td><td>Every 3&ndash;4 days for 2&ndash;3 weeks</td></tr>
        <tr><td>Karanja seed oil</td><td>Acaricidal, repellent (karanjin, pongamol)</td><td>Diluted oil (1:10)</td><td>Spot/whole-body application</td><td>2&ndash;3 times/week for 2 weeks</td></tr>
        <tr><td>Custard apple seed extract/oil</td><td>Kills lice and mites on contact (acetogenins)</td><td>Crushed seed paste/oil, diluted</td><td>Local application over affected areas</td><td>Twice weekly for 2 weeks</td></tr>
        <tr><td>Vidanga powder/paste</td><td>Krimighna, also used for skin Krimi (embelin)</td><td>Paste with water/oil</td><td>Applied locally on affected skin</td><td>Once daily for 5&ndash;7 days</td></tr>
        <tr><td>Tobacco leaf decoction</td><td>Strong tick/lice killer (nicotine, directly toxic to parasites)</td><td>Well diluted decoction</td><td>External wash only &mdash; never oral</td><td>Once, repeat after 7 days if needed</td></tr>
      </table>
      <table class="data-table">
        <caption>Classical polyherbal formulations</caption>
        <tr><th>Formulation</th><th>Main ingredients</th><th>Purpose</th><th>Application</th></tr>
        <tr><td>Nimbadi Taila</td><td>Neem + supporting Krimighna herbs in oil base</td><td>Broad-spectrum external parasiticide and skin-soothing</td><td>Topical, 2&ndash;3 times weekly</td></tr>
        <tr><td>Karanja&ndash;Nimba oil wash</td><td>Karanja oil + neem oil, diluted</td><td>Enhanced acaricidal effect for heavier loads</td><td>Whole-body wash every 3&ndash;4 days for 2&ndash;3 weeks</td></tr>
      </table>`,
      },
      {
        title: "Treatment by severity",
        html: `<table class="data-table">
        <tr><th>Severity</th><th>What to do</th></tr>
        <tr><td>Mild/early (few parasites, minimal itching)</td><td>Neem leaf decoction wash 2&ndash;3 times weekly; improve housing hygiene</td></tr>
        <tr><td>Moderate (visible tick/lice load, scratching, some hair loss)</td><td>Neem or Karanja oil every 3&ndash;4 days for 2&ndash;3 weeks; treat all in-contact animals</td></tr>
        <tr><td>Severe (heavy mange, thickened/scaly skin, secondary infection)</td><td>Combined Nimbadi Taila + Vidanga paste protocol; veterinary evaluation for secondary infection and, in heavy tick loads, tick-borne disease monitoring</td></tr>
      </table>
      <div class="callout">Heavy tick infestations carry a real risk of transmitting Theileriosis, Babesiosis, or Anaplasmosis. Herbal acaricidal treatment reduces tick load and skin irritation, but an animal showing fever, pale mucous membranes, or dark urine alongside tick infestation needs prompt veterinary blood-parasite testing &mdash; this is beyond what topical herbal therapy alone can address.</div>`,
      },
    ],
  },
  {
    id: "11111111-1111-4111-8111-111111111108",
    slug: "endoparasites",
    category: "Disease",
    icon: "🪱",
    title: "Endoparasitic Infestations",
    sanskrit_name: "Antah Krimi · Yakrit Krimi",
    dosha_tags: ["Kapha", "Pitta", "Agni / Ama"],
    species_tags: ["Cattle", "Buffalo", "Calves"],
    summary:
      "GI worms, liver flukes & coccidia — Krimi Roga with Vidanga/Palasha anthelmintic protocols and haematinic support for chronic burden.",
    author_id: null,
    author_name: "Dr. Ravi Bhat",
    reviewed_by: null,
    status: "published",
    review_note: "",
    published_at: NOW,
    sort_order: 8,
    created_at: NOW,
    updated_at: NOW,
    images: [],
    sections: [
      {
        title: "What are endoparasites?",
        html: `<p>Internal parasites living in the gut, liver, or blood &mdash; roundworms, tapeworms, liver flukes (Fasciola), and coccidia &mdash; that compete for nutrients, damage tissue, and cause weight loss, poor growth, and reduced productivity, often without dramatic obvious signs until the load is heavy.</p>`,
      },
      {
        title: "Signs you can see",
        html: `<table class="data-table">
        <tr><th>Type</th><th>What you'll notice</th></tr>
        <tr><td>Clinical (obvious)</td><td>Progressive weight loss despite normal feeding, rough/dull coat, pot-bellied appearance (especially calves), diarrhoea or intermittent loose dung, anaemia (pale gums), bottle jaw in heavy fluke/worm burden, reduced calf growth rate</td></tr>
        <tr><td>Subclinical/early</td><td>Slightly reduced weight gain, coat slightly duller than herd-mates, mild intermittent softness of dung &mdash; often missed without faecal examination</td></tr>
      </table>`,
      },
      {
        title: "What causes it",
        html: `<table class="data-table">
        <tr><th>Cause group</th><th>Examples</th></tr>
        <tr><td>Pasture-borne</td><td>Grazing on contaminated pasture, especially low-lying/waterlogged areas (fluke), overgrazing short grass</td></tr>
        <tr><td>Water-borne</td><td>Drinking from stagnant/contaminated water (fluke intermediate host snails thrive here)</td></tr>
        <tr><td>Management</td><td>Overcrowding, lack of pasture rotation, no deworming schedule, mixing young and adult stock</td></tr>
        <tr><td>Age/immunity</td><td>Calves and young stock most susceptible; concurrent poor nutrition worsens impact</td></tr>
      </table>
      <p><em>Simple rule:</em> endoparasites build up silently &mdash; by the time weight loss or diarrhoea is obvious, the worm burden is often already significant, which is why scheduled deworming matters more than waiting for visible signs.</p>`,
      },
      {
        title: "Nidana Panchaka",
        html: `<table class="data-table">
        <tr><th>Step</th><th>Simple meaning</th><th>In endoparasitic infestation</th></tr>
        <tr><td>1. Nidana</td><td>Why did it happen?</td><td>Contaminated pasture/water, overcrowding, no deworming schedule, weak Agni allowing Krimi to establish</td></tr>
        <tr><td>2. Purvarupa</td><td>Faint signs before real disease</td><td>Slightly reduced weight gain, dull coat, mild intermittent dung softness</td></tr>
        <tr><td>3. Rupa</td><td>Clear, visible signs</td><td>Marked weight loss, pot belly, rough coat, anaemia, diarrhoea, bottle jaw in heavy fluke burden</td></tr>
        <tr><td>4. Upashaya</td><td>Test by treating</td><td>A course of Krimighna herbs (Vidanga, Palasha seed) improves appetite, coat, dung consistency over 1&ndash;2 weeks &rarr; confirms Krimi Roga</td></tr>
        <tr><td>5. Samprapti</td><td>How it built up</td><td>Ingested larvae/eggs establish in gut/liver &rarr; weak Agni fails to destroy them &rarr; parasites multiply, compete for nutrients, damage tissue &rarr; Ama + Rasa-Rakta depletion &rarr; weight loss, anaemia, diarrhoea &rarr; severe emaciation, bottle jaw, liver damage, death in heavy burden</td></tr>
      </table>`,
      },
      {
        title: "Ayurvedic correlation",
        html: `<table class="data-table">
        <tr><th>Ayurvedic term</th><th>Modern correlation</th><th>Dosha involved</th></tr>
        <tr><td>Krimi Roga (Antah/Kostha Krimi)</td><td>Internal gut worm infestation (roundworms, tapeworms)</td><td>Kapha&ndash;Pitta predominant, with Agni dushti</td></tr>
        <tr><td>Yakrit Krimi</td><td>Liver fluke infestation with liver involvement</td><td>Kapha&ndash;Pitta, Rakta-Yakrit (liver-blood axis)</td></tr>
        <tr><td>Pandu Roga (overlap)</td><td>Anaemia arising from chronic heavy parasitism</td><td>Rasa-Rakta Dhatu depletion</td></tr>
      </table>
      <p><strong>Treatment principle:</strong> Krimighna (anthelmintic) therapy to expel/kill internal parasites, combined with Deepana&ndash;Pachana to restore weakened Agni, and Rasayana/haematinic support in chronic cases with anaemia and weight loss.</p>`,
      },
      {
        title: "Remove the cause first",
        html: `<p>Rotate grazing pastures, avoid low-lying/waterlogged fields (fluke risk), provide clean drinking water, separate young stock from adults where possible, and follow a scheduled deworming program rather than treating only when signs appear.</p>`,
      },
      {
        title: "Herbal treatment",
        html: `<table class="data-table">
        <caption>Single herbs</caption>
        <tr><th>Herb</th><th>What it does</th><th>How it works</th><th>Adult dose</th><th>Calf dose</th></tr>
        <tr><td>Vidanga powder</td><td>Classical primary anthelmintic</td><td>Embelin shows documented anthelmintic action, reducing intestinal worm burden</td><td>20&ndash;30 g with warm water/jaggery</td><td>5&ndash;8 g</td></tr>
        <tr><td>Palasha seed powder</td><td>Traditional anthelmintic for roundworms/tapeworms</td><td>Palasonin shows documented anthelmintic activity</td><td>15&ndash;20 g</td><td>3&ndash;5 g</td></tr>
        <tr><td>Kalmegh powder/juice</td><td>Supports liver function, mild antiparasitic, esp. fluke/liver involvement</td><td>Andrographolide has hepatoprotective and mild antiparasitic action</td><td>15&ndash;20 g powder, or 50 ml juice</td><td>5 g</td></tr>
        <tr><td>Kutaja bark powder</td><td>Binds loose stools accompanying heavy worm burden</td><td>Conessine alkaloids, antimicrobial + anti-motility</td><td>20&ndash;30 g</td><td>3&ndash;5 g</td></tr>
      </table>
      <table class="data-table">
        <caption>Classical polyherbal formulations</caption>
        <tr><th>Formulation</th><th>Main ingredients</th><th>Purpose</th><th>Adult dose</th></tr>
        <tr><td>Vidangarishta / Vidanga Churna</td><td>Vidanga + supporting Deepana herbs</td><td>Standard broad-spectrum classical anthelmintic course</td><td>30&ndash;50 ml arishta or 20&ndash;30 g churna, once daily for 3 days, repeat after 2 weeks</td></tr>
        <tr><td>Krimighna Churna</td><td>Vidanga + Palasha seed + Trikatu</td><td>Combined anthelmintic with digestive support</td><td>20&ndash;30 g once daily for 3 days</td></tr>
        <tr><td>Punarnavadi Mandura</td><td>Punarnava + Mandura Bhasma (iron) + supporting herbs</td><td>Chronic cases with anaemia from long-standing parasitism</td><td>10&ndash;15 g twice daily for 3&ndash;4 weeks</td></tr>
      </table>`,
      },
      {
        title: "Treatment by severity",
        html: `<table class="data-table">
        <tr><th>Severity</th><th>What to do</th></tr>
        <tr><td>Mild/subclinical (reduced growth, dull coat)</td><td>Vidanga Churna course; correct grazing/water management</td></tr>
        <tr><td>Moderate (weight loss, rough coat, intermittent loose dung)</td><td>Full Krimighna Churna course, repeat after 2 weeks per standard deworming interval</td></tr>
        <tr><td>Severe (marked wasting, anaemia, bottle jaw)</td><td>Combine Krimighna herbs with Punarnavadi Mandura for anaemia; veterinary faecal egg count and, where indicated, a modern flukicide/anthelmintic strongly advised &mdash; heavy fluke burden can cause fatal liver damage if managed by herbs alone</td></tr>
      </table>`,
      },
    ],
  },
  {
    id: "11111111-1111-4111-8111-111111111109",
    slug: "preventive-care",
    category: "Preventive Care",
    icon: "🌿",
    title: "Health Promotion & Productivity Enhancement",
    sanskrit_name: "Ksheera Vardhaka · Bala Vardhana · Vyadhikshamatva",
    dosha_tags: ["Vata", "Pitta", "Kapha", "Agni / Ama"],
    species_tags: ["Cattle", "Buffalo", "Calves"],
    summary:
      "Preventive, upstream Ayurveda — galactogogue, milk quality, calf immunity, and herd-wide Vyadhikshamatva protocols.",
    author_id: null,
    author_name: "Dr. Ravi Bhat",
    reviewed_by: null,
    status: "published",
    review_note: "",
    published_at: NOW,
    sort_order: 9,
    created_at: NOW,
    updated_at: NOW,
    images: [],
    sections: [
      {
        title: "Introduction",
        html: `<p>Most of Ayurveda's classical attention to animal health is reactive &mdash; recognising a disease, tracing it to its root, and correcting it. But an equally important branch is preventive and productivity-oriented care: an animal with strong Agni, well-nourished Dhatus, and good <strong>Vyadhikshamatva</strong> (natural disease resistance) rarely reaches the point of needing the interventions covered elsewhere in this reference. This branch works upstream, supporting the body's own capacity to stay in balance, produce well, and resist disease in the first place &mdash; better milk yield, better milk quality, stronger reproductive performance, fewer disease episodes, through low-cost, farm-accessible herbal support.</p>`,
      },
      {
        title: "1. Milk yield enhancement (Ksheera Vardhaka)",
        html: `<p><strong>Principle:</strong> Stanya-vardhana (milk augmentation) through Rasa Dhatu poshana (nourishment of plasma/nutrient tissue) &mdash; Stanya (milk) is classically an Upadhatu (secondary tissue product) of Rasa Dhatu.</p>
      <p><strong>Medicines:</strong> Shatavari, Ashwagandha, Jeera (cumin), Til (sesame), cow's milk as vehicle.</p>
      <p><strong>Rationale:</strong> Shatavari is the classical galactogogue of choice &mdash; its sweet, unctuous quality nourishes Rasa Dhatu, from which Stanya forms. Ashwagandha adds general Rasayana support; Jeera and Til assist digestion and provide nourishing fat/oil that complements the main galactogogue action. Shatavari saponins (notably shatavarin IV) show prolactin-releasing and mild oestrogenic-like activity, with galactogogue effects documented across species.</p>
      <table class="data-table">
        <tr><th>Medicine</th><th>Adult cattle dose</th><th>Preparation/vehicle</th><th>Frequency &amp; duration</th></tr>
        <tr><td>Shatavari root powder</td><td>30&ndash;50 g</td><td>With warm milk or jaggery</td><td>Once/twice daily for 3&ndash;4 weeks, esp. early-to-peak lactation</td></tr>
        <tr><td>Ashwagandha root powder</td><td>20&ndash;30 g</td><td>With warm milk</td><td>Once daily for 3&ndash;4 weeks</td></tr>
        <tr><td>Jeera powder</td><td>10&ndash;15 g</td><td>Added to feed or buttermilk</td><td>Once daily, ongoing as feed supplement</td></tr>
        <tr><td>Til, whole or crushed</td><td>50&ndash;100 g</td><td>Mixed into daily feed</td><td>Daily through lactation</td></tr>
        <tr><td>Shatavari + Ashwagandha combination</td><td>40&ndash;50 g combined</td><td>With warm milk</td><td>Once daily for 4&ndash;6 weeks, repeatable each lactation cycle</td></tr>
      </table>`,
      },
      {
        title: "2. Milk quality improvement (Stanya Shuddhi)",
        html: `<p><strong>Principle:</strong> Rasa Dhatu shodhana (purification) combined with Agni balancing, to optimise nutrient conversion into milk constituents (fat, SNF) and keep the udder free of subclinical inflammation.</p>
      <p><strong>Medicines:</strong> Triphala, Guduchi, Amalaki.</p>
      <p><strong>Rationale:</strong> Clearing Ama from Rasa Dhatu is believed to improve overall milk quality, while reducing subclinical udder inflammation helps maintain lower somatic cell count (SCC) &mdash; a direct dairy-quality and cooperative-compliance parameter. Amalaki's vitamin C and antioxidant polyphenols reduce oxidative stress in mammary tissue; Guduchi's immunomodulatory action (macrophage activation) helps limit subclinical inflammation that can elevate SCC even without overt mastitis.</p>
      <table class="data-table">
        <tr><th>Medicine</th><th>Adult cattle dose</th><th>Preparation/vehicle</th><th>Frequency &amp; duration</th></tr>
        <tr><td>Triphala Churna</td><td>20&ndash;30 g</td><td>With warm water, after feed</td><td>Once daily for 3&ndash;4 weeks</td></tr>
        <tr><td>Guduchi (powder or juice)</td><td>30&ndash;50 g powder, or 100&ndash;150 ml juice</td><td>With warm water or jaggery</td><td>Once daily for 3&ndash;4 weeks, esp. high-SCC or high-risk periods</td></tr>
        <tr><td>Amalaki (fresh or dried)</td><td>20&ndash;30 g powder, or 2&ndash;3 fresh fruits</td><td>With jaggery or feed</td><td>Once daily, ongoing antioxidant support</td></tr>
        <tr><td>Triphala + Guduchi combination</td><td>20 g + 20 g</td><td>With warm water</td><td>Once daily for 4 weeks &mdash; useful preventive SCC-management protocol herd-wide</td></tr>
      </table>`,
      },
      {
        title: "3. Immunity & growth in calves (Bala Vardhana)",
        html: `<p><strong>Principle:</strong> Enhancement of Bala (strength/vitality) through Rasayana and Brimhana (nourishing, bulk-promoting) therapy, aimed at the growing calf's tissue-building demands and developing immune defences.</p>
      <p><strong>Medicines:</strong> Ashwagandha, Guduchi, Shatavari, Bala (Sida cordifolia).</p>
      <p><strong>Rationale:</strong> These Balya drugs build Mamsa and Rasa Dhatu together, enhancing non-specific immunity and supporting steady growth precisely in the window (birth to weaning, first year) where calves are most vulnerable to diarrhoea, fever, and respiratory infection. Withanolides in Ashwagandha show adaptogenic/immunomodulatory action with a documented anabolic effect on weight gain; Guduchi polysaccharides activate macrophage function.</p>
      <table class="data-table">
        <tr><th>Medicine</th><th>Calf (up to 6 mo)</th><th>Young stock (6 mo&ndash;2 yr)</th><th>Vehicle</th><th>Frequency &amp; duration</th></tr>
        <tr><td>Ashwagandha root powder</td><td>5&ndash;8 g</td><td>10&ndash;15 g</td><td>Warm milk or jaggery</td><td>Once daily 4&ndash;6 weeks, esp. post-weaning</td></tr>
        <tr><td>Guduchi (powder or juice)</td><td>8&ndash;10 g powder, or 20&ndash;30 ml juice</td><td>15&ndash;20 g powder</td><td>Warm water or jaggery</td><td>Once daily for 4 weeks, repeatable every 2&ndash;3 months</td></tr>
        <tr><td>Shatavari root powder</td><td>5&ndash;8 g</td><td>10&ndash;15 g</td><td>Warm milk</td><td>Once daily for 4 weeks &mdash; useful in undernourished/slow-growing calves</td></tr>
        <tr><td>Bala root powder</td><td>5&ndash;8 g</td><td>10&ndash;15 g</td><td>Warm milk or jaggery</td><td>Once daily for 3&ndash;4 weeks</td></tr>
        <tr><td>Combined Balya Churna (Ashwagandha+Guduchi+Bala, equal parts)</td><td>10&ndash;12 g</td><td>20&ndash;25 g</td><td>Warm milk</td><td>Once daily 4&ndash;6 weeks &mdash; ideal post-weaning growth-support course</td></tr>
      </table>`,
      },
      {
        title: "4. Herd-level disease resistance (Vyadhikshamatva)",
        html: `<p><strong>Principle:</strong> Building immunocompetence through combined Rasayana and Ama-pachana therapy, administered as a preventive, herd-level measure rather than a response to individual illness.</p>
      <p><strong>Medicines:</strong> Guduchi, Tulsi, Haridra, Amalaki.</p>
      <p><strong>Rationale:</strong> Regular, scheduled herd-wide administration is intended to build non-specific resistance, reducing incidence and severity of outbreaks such as FMD and HS. This is explicitly a <em>preventive complement</em> to biosecurity and vaccination &mdash; not a substitute &mdash; most useful during high-risk windows like season change, monsoon onset, or after introducing new animals.</p>
      <table class="data-table">
        <tr><th>Medicine</th><th>Adult cattle dose</th><th>Calf dose</th><th>Frequency &amp; duration</th></tr>
        <tr><td>Guduchi (powder or juice)</td><td>30&ndash;50 g powder, or 100 ml juice</td><td>8&ndash;10 g powder</td><td>Once daily for 7&ndash;10 days, repeated every 1&ndash;2 months, esp. before seasonal risk periods</td></tr>
        <tr><td>Tulsi leaf paste/juice</td><td>50 g fresh leaves, or 50&ndash;100 ml juice</td><td>15&ndash;20 g fresh leaves</td><td>Once daily for 7 days, repeatable monthly</td></tr>
        <tr><td>Haridra powder</td><td>20&ndash;30 g</td><td>5&ndash;8 g</td><td>Once daily for 7&ndash;10 days, repeatable monthly</td></tr>
        <tr><td>Amalaki (fresh or powder)</td><td>20&ndash;30 g powder, or 2&ndash;3 fresh fruits</td><td>5&ndash;8 g powder</td><td>Ongoing general preventive supplement</td></tr>
        <tr><td>Combined Vyadhikshamatva Churna (Guduchi+Haridra+Amalaki, equal parts)</td><td>30&ndash;40 g</td><td>8&ndash;10 g</td><td>Once daily for 7&ndash;10 days each month, esp. through outbreak-risk seasons</td></tr>
      </table>
      <div class="callout good">Best run as a herd-wide, calendar-based course &mdash; e.g. a 7&ndash;10 day round every month, or intensified just before monsoon/season change when FMD and HS risk typically rises &mdash; and always alongside, not instead of, the farm's existing vaccination schedule and biosecurity practices.</div>`,
      },
    ],
  },
];
