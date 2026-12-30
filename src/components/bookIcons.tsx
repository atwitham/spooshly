import {
  Apple, Banana, Beef, BookOpen, Cake, CandyCane, Carrot, ChefHat, Cherry, Citrus, Clover, Coffee, Cookie, CookingPot, Croissant, CupSoda, Donut, Drumstick, Egg, EggFried, Fish, Flame, Flower2, Ghost, Gift, Grape, Ham, Heart, IceCreamCone, Leaf, LeafyGreen, type LucideIcon, Martini, Milk, Nut, PartyPopper, Pizza, Popcorn, Salad, Sandwich, Snowflake, Soup, Sprout, Sun, TreePalm, TreePine, Trees, Utensils, Wheat, Wine,
} from "lucide-react";

type Group = "Food" | "Seasons and holidays";

/** Drawn to match the rest of the set, which has no pumpkin. */
function Pumpkin({ size = 24, strokeWidth = 2 }: { size?: number | string; strokeWidth?: number | string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 7c0-2 .8-3.6 2.8-4.5" />
      <path d="M12 7.2c-1.9 0-3.2 3-3.2 6.8s1.3 6.8 3.2 6.8 3.2-3 3.2-6.8-1.300-6.8-3.2-6.8Z" />
      <path d="M9.700 7.900C5.600 6.200 2 9.200 2 14c0 4.500 3.400 7.600 7.500 6.300" />
      <path d="M14.300 7.900C18.400 6.200 22 9.200 22 14c0 4.500-3.400 7.600-7.500 6.300" />
    </svg>
  );
}

/** House Staples: a house whose walls are a staple, with its legs bent in, around the sixth star. */
function HouseStaple({ size = 24, strokeWidth = 2 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M2.500 10.200 12 2.700l9.500 7.500" />
      <path d="M17.200 6.300V3.400" />
      <path d="M8.300 21.300 5.200 18.700v-7h13.600v7l-3.100 2.600" strokeWidth={Number(strokeWidth) * 1.2} />
      <path d="m12 13.800.9 1.800 2 .3-1.450 1.400.35 2-1.800-.95-1.800.95.35-2-1.450-1.400 2-.3z" fill="currentColor" strokeWidth={1} />
    </svg>
  );
}

const food = (key: string, label: string, Icon: LucideIcon) => ({ key, label, Icon: Icon as React.ComponentType<IconProps>, group: "Food" as Group });
const season = (key: string, label: string, Icon: React.ComponentType<IconProps>) => ({ key, label, Icon, group: "Seasons and holidays" as Group });
type IconProps = { size?: number | string; strokeWidth?: number | string };

export const BOOK_ICONS = [
  food("book", "Cookbook", BookOpen),
  food("utensils", "Fork and knife", Utensils),
  food("chef", "Chef’s hat", ChefHat),
  food("pot", "Cooking pot", CookingPot),
  food("soup", "Soup", Soup),
  food("salad", "Salad", Salad),
  food("pizza", "Pizza", Pizza),
  food("sandwich", "Sandwich", Sandwich),
  food("beef", "Steak", Beef),
  food("drumstick", "Chicken", Drumstick),
  food("ham", "Ham", Ham),
  food("fish", "Fish", Fish),
  food("egg", "Fried egg", EggFried),
  food("croissant", "Croissant", Croissant),
  food("bread", "Grain", Wheat),
  food("carrot", "Carrot", Carrot),
  food("greens", "Greens", LeafyGreen),
  food("sprout", "Plant based", Sprout),
  food("nut", "Nuts", Nut),
  food("apple", "Apple", Apple),
  food("banana", "Banana", Banana),
  food("cherry", "Cherries", Cherry),
  food("grape", "Grapes", Grape),
  food("citrus", "Citrus", Citrus),
  food("cookie", "Cookie", Cookie),
  food("cake", "Cake", Cake),
  food("donut", "Donut", Donut),
  food("icecream", "Ice cream", IceCreamCone),
  food("popcorn", "Popcorn", Popcorn),
  food("milk", "Milk", Milk),
  food("coffee", "Coffee", Coffee),
  food("soda", "Cold drink", CupSoda),
  food("wine", "Wine", Wine),
  food("cocktail", "Cocktail", Martini),
  season("flower", "Spring", Flower2),
  season("easter", "Easter egg", Egg),
  season("sun", "Summer", Sun),
  season("palm", "Vacation", TreePalm),
  season("grill", "Grilling", Flame),
  season("leaf", "Fall", Leaf),
  season("pumpkin", "Pumpkin", Pumpkin),
  season("ghost", "Halloween", Ghost),
  season("snowflake", "Winter", Snowflake),
  season("tree", "Christmas tree", TreePine),
  season("candycane", "Candy cane", CandyCane),
  season("gift", "Gift", Gift),
  season("party", "Party", PartyPopper),
  season("heart", "Valentine’s", Heart),
  season("clover", "St. Patrick’s", Clover),
  season("camp", "Camping", Trees),
];
const byKey = new Map(BOOK_ICONS.map((i) => [i.key, i.Icon]));
// Kept for the book that fills itself, so it isn't offered for others.
byKey.set("house-staple", HouseStaple);

export function BookIcon({ icon, size = 22, strokeWidth = 1.9 }: { icon?: string | null; size?: number; strokeWidth?: number }) {
  const Icon = byKey.get(icon ?? "book") ?? BookOpen;
  return (
    <span aria-hidden className="inline-flex flex-none">
      <Icon size={size} strokeWidth={strokeWidth} />
    </span>
  );
}
