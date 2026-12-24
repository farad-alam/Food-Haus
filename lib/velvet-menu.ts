// Cakes (Desserts category) and Milkshakes (Drinks category) imported from Velvet Desserts Menu V2.pdf.
// Shared pure data module used by scripts/sync-velvet-menu.mts and unit tests.

export type VelvetCake = {
  name: string;
  price: number; // pence
  description: string;
};

export type VelvetMilkshake = {
  name: string;
  price: number; // Regular price in pence
  largeExtra: number; // Added for Large size in pence
  group: "house_special" | "cake" | "classic" | "power" | "biscuits" | "fruity";
  description: string;
};

export const VELVET_CAKES: VelvetCake[] = [
  {
    name: "Vanilla Cheesecake",
    price: 449,
    description: "Smooth and creamy classic vanilla cheesecake on a buttery biscuit base.",
  },
  {
    name: "Oreo Cheesecake",
    price: 449,
    description: "Rich creamy cheesecake loaded with crushed Oreo biscuits on a dark biscuit base.",
  },
  {
    name: "Ferrero Cheesecake",
    price: 449,
    description: "Indulgent chocolate hazelnut cheesecake topped with Ferrero Rocher pieces and chocolate drizzle.",
  },
  {
    name: "Lotus Biscoff Cheesecake",
    price: 449,
    description: "Velvety cheesecake swirled with Lotus Biscoff spread and topped with caramelised biscuit crumb.",
  },
  {
    name: "White Chocolate Cheesecake",
    price: 449,
    description: "Silky white chocolate cheesecake finished with white chocolate curls on a crisp biscuit base.",
  },
  {
    name: "Red Velvet Sponge Cake",
    price: 449,
    description: "Moist red velvet sponge layers filled and frosted with smooth cream cheese icing.",
  },
  {
    name: "American Fudge Sponge Cake",
    price: 449,
    description: "Deep, rich chocolate sponge layered with thick glossy chocolate fudge icing.",
  },
  {
    name: "Flake Cheesecake",
    price: 449,
    description: "Creamy chocolate cheesecake topped with generous crumbles of Cadbury Flake.",
  },
  {
    name: "Terry's Chocolate Orange Cheesecake",
    price: 449,
    description: "Zesty chocolate orange cheesecake topped with Terry's Chocolate Orange pieces and chocolate drizzle.",
  },
];

const CLASSIC_DESC = (flavour: string) =>
  `${flavour} blended with fresh milk and vanilla ice cream, topped with whipped cream and your choice of sauce.`;

const POWER_DESC = (flavour: string) =>
  `${flavour} blended with fresh milk and vanilla ice cream, topped with whipped cream and your choice of sauce.`;

const BISCUIT_DESC = (flavour: string) =>
  `${flavour} biscuit blended with fresh milk and vanilla ice cream, topped with whipped cream and your choice of sauce.`;

const FRUITY_DESC = (flavour: string) =>
  `Fresh ${flavour.toLowerCase()} flavour blended with fresh milk and vanilla ice cream, topped with whipped cream and your choice of sauce.`;

export const VELVET_MILKSHAKES: VelvetMilkshake[] = [
  // House Special Shakes — corrected price: Regular £6.99 (699), Large £7.99 (+100)
  {
    name: "Luxurious Ferrero Rocher Shake",
    price: 699,
    largeExtra: 100,
    group: "house_special",
    description: "Ferrero Rocher, Kinder Bueno, chocolate sauce and whipped cream.",
  },
  {
    name: "Caramel Delight Shake",
    price: 699,
    largeExtra: 100,
    group: "house_special",
    description: "Cadbury Caramel, caramel shortbread, caramel sauce and whipped cream.",
  },
  {
    name: "Yummy Oreo Shake",
    price: 699,
    largeExtra: 100,
    group: "house_special",
    description: "Oreo, Reese's Cup, chocolate sauce and whipped cream.",
  },
  {
    name: "Nutty Madagascar Shake",
    price: 699,
    largeExtra: 100,
    group: "house_special",
    description: "Nutella, Ferrero Rocher, chocolate sauce and whipped cream.",
  },
  {
    name: "Sunset Orange Shake",
    price: 699,
    largeExtra: 100,
    group: "house_special",
    description: "Chocolate orange, Jaffa Cake, chocolate sauce and whipped cream.",
  },
  {
    name: "Strawberry Triple Shake",
    price: 699,
    largeExtra: 100,
    group: "house_special",
    description: "Strawberry, Milkybar, strawberry sauce and whipped cream.",
  },
  {
    name: "Muscle Up Shake",
    price: 699,
    largeExtra: 100,
    group: "house_special",
    description: "Banana, peanut butter and your choice of vanilla, strawberry or chocolate protein. Add your protein flavour in the order note.",
  },
  {
    name: "Coffee Twist Shake",
    price: 699,
    largeExtra: 100,
    group: "house_special",
    description: "Coffee, Dairy Milk, chocolate sauce and whipped cream.",
  },
  {
    name: "Demon Brownie Shake",
    price: 699,
    largeExtra: 100,
    group: "house_special",
    description: "Chocolate brownie, Nutella, chocolate sauce and whipped cream.",
  },

  // Cake Milkshakes — Regular £5.99 (599), Large £6.99 (+100)
  {
    name: "Chocolate Fudge Milkshake",
    price: 599,
    largeExtra: 100,
    group: "cake",
    description: "Rich chocolate fudge cake blended with fresh milk and vanilla ice cream, topped with whipped cream and chocolate sauce.",
  },
  {
    name: "Cheesecake Milkshake",
    price: 599,
    largeExtra: 100,
    group: "cake",
    description: "Creamy cheesecake blended with fresh milk and vanilla ice cream, topped with whipped cream and sauce.",
  },
  {
    name: "Red Velvet Milkshake",
    price: 599,
    largeExtra: 100,
    group: "cake",
    description: "Red velvet cake blended with fresh milk and vanilla ice cream, topped with whipped cream and white chocolate drizzle.",
  },

  // Classic Chocolate Milkshakes (18) — Regular £4.99 (499), Large £5.99 (+100)
  { name: "Aero Mint Milkshake", price: 499, largeExtra: 100, group: "classic", description: CLASSIC_DESC("Aero Mint") },
  { name: "Bounty Milkshake", price: 499, largeExtra: 100, group: "classic", description: CLASSIC_DESC("Bounty") },
  { name: "Cadbury Caramel Milkshake", price: 499, largeExtra: 100, group: "classic", description: CLASSIC_DESC("Cadbury Caramel") },
  { name: "Creme Egg Milkshake", price: 499, largeExtra: 100, group: "classic", description: CLASSIC_DESC("Creme Egg") },
  { name: "Dairy Milk Milkshake", price: 499, largeExtra: 100, group: "classic", description: CLASSIC_DESC("Dairy Milk") },
  { name: "Crunchie Milkshake", price: 499, largeExtra: 100, group: "classic", description: CLASSIC_DESC("Crunchie") },
  { name: "Daim Milkshake", price: 499, largeExtra: 100, group: "classic", description: CLASSIC_DESC("Daim") },
  { name: "Ferrero Rocher Milkshake", price: 499, largeExtra: 100, group: "classic", description: CLASSIC_DESC("Ferrero Rocher") },
  { name: "Flake Milkshake", price: 499, largeExtra: 100, group: "classic", description: CLASSIC_DESC("Flake") },
  { name: "Kinder Milkshake", price: 499, largeExtra: 100, group: "classic", description: CLASSIC_DESC("Kinder") },
  { name: "KitKat Milkshake", price: 499, largeExtra: 100, group: "classic", description: CLASSIC_DESC("KitKat") },
  { name: "Maltesers Milkshake", price: 499, largeExtra: 100, group: "classic", description: CLASSIC_DESC("Maltesers") },
  { name: "Milkybar Milkshake", price: 499, largeExtra: 100, group: "classic", description: CLASSIC_DESC("Milkybar") },
  { name: "Reese's Cup Milkshake", price: 499, largeExtra: 100, group: "classic", description: CLASSIC_DESC("Reese's Cup") },
  { name: "Snickers Milkshake", price: 499, largeExtra: 100, group: "classic", description: CLASSIC_DESC("Snickers") },
  { name: "Terry's Chocolate Orange Milkshake", price: 499, largeExtra: 100, group: "classic", description: CLASSIC_DESC("Terry's Chocolate Orange") },
  { name: "Nutella Milkshake", price: 499, largeExtra: 100, group: "classic", description: CLASSIC_DESC("Nutella") },
  { name: "Brownie Milkshake", price: 499, largeExtra: 100, group: "classic", description: CLASSIC_DESC("Chocolate brownie") },

  // Power Shakes (3) — Regular £4.99 (499), Large £5.99 (+100)
  { name: "Strawberry Protein Shake", price: 499, largeExtra: 100, group: "power", description: POWER_DESC("Strawberry protein") },
  { name: "Vanilla Protein Shake", price: 499, largeExtra: 100, group: "power", description: POWER_DESC("Vanilla protein") },
  { name: "Chocolate Protein Shake", price: 499, largeExtra: 100, group: "power", description: POWER_DESC("Chocolate protein") },

  // Biscuits Milkshakes (6) — Regular £4.99 (499), Large £5.99 (+100)
  { name: "Oreo Milkshake", price: 499, largeExtra: 100, group: "biscuits", description: BISCUIT_DESC("Oreo") },
  { name: "Jaffa Cake Milkshake", price: 499, largeExtra: 100, group: "biscuits", description: BISCUIT_DESC("Jaffa Cake") },
  { name: "Jammie Dodger Milkshake", price: 499, largeExtra: 100, group: "biscuits", description: BISCUIT_DESC("Jammie Dodger") },
  { name: "Caramel Shortbread Milkshake", price: 499, largeExtra: 100, group: "biscuits", description: BISCUIT_DESC("Caramel Shortbread") },
  { name: "Peanut Butter Milkshake", price: 499, largeExtra: 100, group: "biscuits", description: CLASSIC_DESC("Creamy peanut butter") },
  { name: "Lotus Biscoff Milkshake", price: 499, largeExtra: 100, group: "biscuits", description: BISCUIT_DESC("Lotus Biscoff") },

  // Fruity Milkshakes (3) — Regular £4.99 (499), Large £5.99 (+100)
  { name: "Strawberry Milkshake", price: 499, largeExtra: 100, group: "fruity", description: FRUITY_DESC("strawberry") },
  { name: "Banana Milkshake", price: 499, largeExtra: 100, group: "fruity", description: FRUITY_DESC("banana") },
  { name: "Mango Milkshake", price: 499, largeExtra: 100, group: "fruity", description: FRUITY_DESC("mango") },
];
