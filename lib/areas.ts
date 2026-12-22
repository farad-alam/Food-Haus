// Local area pages (/areas/[slug], R5.8, R11.6). One reusable template; a page exists ONLY for a postcode
// district that is an active delivery zone right now (so a district that stops being served disappears).
//
// Each district listed in AREA_COPY has unique local delivery copy grounded in real Luton neighbourhoods
// served from 314-318 Selbourne Road, Luton LU4 8NU.

export type AreaCopy = {
  /** Unique, local introduction (a few sentences). */
  intro: string;
  /** Short list of real local neighbourhoods or landmarks served. */
  places?: string[];
};

export const AREA_COPY: Record<string, AreaCopy> = {
  lu1: {
    intro:
      "Order freshly cooked 100% halal smash burgers, crispy wings, tenders, wraps and loaded fries delivered direct to LU1 across Luton Town Centre, Bury Park and Dallow. Order straight from our kitchen on Selbourne Road for delivery or fast collection with no third-party app markups.",
    places: ["Luton Town Centre", "Bury Park", "Dallow", "Farley Hill", "New Town", "High Town (south)"],
  },
  lu2: {
    intro:
      "Craving halal smash burgers, hot honey wings or chicken loaded fries in LU2? Food Haus delivers hot from our Luton kitchen across Stopsley, Wigmore, Round Green and Stopsley Village, with online card payment or cash on delivery.",
    places: ["Stopsley", "Wigmore", "Round Green", "High Town (north)", "Crawley Green", "Putteridge"],
  },
  lu3: {
    intro:
      "Food Haus delivers 100% halal smash burgers, peri peri wings, boneless tenders and loaded fries straight to LU3. Whether you are in Marsh Farm, Sundon Park, Bramingham or Limbury, order direct online for hot delivery or quick collection from Selbourne Road.",
    places: ["Sundon Park", "Bramingham", "Limbury", "Marsh Farm", "Biscot", "Barnfield"],
  },
  lu4: {
    intro:
      "Based right in the heart of LU4 at 314-318 Selbourne Road, Food Haus is your local halal smash burger and wings takeaway for Leagrave, Challney, Hockwell Ring and Lewsey. Order online for super-fresh delivery across LU4 or pop in for collection.",
    places: ["Selbourne Road", "Leagrave", "Challney", "Hockwell Ring", "Lewsey Park", "Lewsey Farm"],
  },
  lu5: {
    intro:
      "Enjoy 100% halal smash burgers, loaded fries, wraps and glazed wings delivered to LU5 from Food Haus Luton. We cover Houghton Regis, Dunstable (north and east), Chalton and Toddington Road areas with direct online ordering and clear delivery times.",
    places: ["Houghton Regis", "Dunstable (North & East)", "Tithe Farm", "Parkside", "Bidwell"],
  },
  lu6: {
    intro:
      "Order halal smash burgers, crispy wings, tenders and loaded fries for delivery to LU6 from Food Haus. Serving Dunstable town and surrounding LU6 neighbourhoods, our menu is cooked fresh to order and delivered hot to your door.",
    places: ["Dunstable Town Centre", "Downside", "Beecroft", "Manshead", "West Street area"],
  },
};

const SLUG_RE = /^[a-z]{1,2}\d{1,2}[a-z]?$/;

export const areaSlug = (district: string) => district.trim().toLowerCase();
export const isAreaSlug = (s: string) => SLUG_RE.test(s);

/** Indexable (in the sitemap, no noindex) only once there is real local copy for the district. */
export const areaIsIndexable = (slug: string, copy: Record<string, AreaCopy> = AREA_COPY) => !!copy[slug]?.intro.trim();
