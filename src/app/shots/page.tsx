"use client";
/* TEST VERSION ONLY, never merged: each prototype screen at iPhone size, with made-up posts. */
import { useEffect, useState } from "react";
const FB = "https://www.facebook.com/share/r/";
const top = "9:41 5G 87\nReels\nMade Up Kitchen · Follow\nCreamy Lemon Chicken Orzo 🍋\n🛒 INGREDIENTS 🛒\n1.5 lbs boneless chicken thighs, cut\ninto bite size pieces\n2 tbsp olive oil\n1 cup dry orzo\n2 1/2 cups chicken broth\n1/2 cup heavy cream";
const rest = "9:41 5G 87\n2 1/2 cups chicken broth\n1/2 cup heavy cream\nJuice of 1 lemon\n👩‍🍳 DIRECTIONS 👇\n1. Season the chicken and brown it in the oil\nfor 6 minutes.\n2. Stir in the orzo and broth. Simmer covered for\n10 minutes.\n3. Add the cream and lemon.\n#onepan #dinner\nSee less\nLike Comment Share";
const none = "9:41 5G 87\nReels\nMade Up Kitchen · Follow\nCrispy Lemon Potatoes 🍋\nComment RECIPE and I will send it to you!\nSee less\nLike Comment Share";
const go = (t: string, l: string) => `/recipes/new?s=${l.slice(-4)}#text=${encodeURIComponent(t)}&link=${l}`;
const SHOTS: Record<string, string> = {
  setup: "/recipes/from-facebook", whole: go(`${top}\n${rest.split("\n").slice(3).join("\n")}`, `${FB}whole1`), half: go(top, `${FB}half1`), second: go(rest, `${FB}half1`),
  none: go(none, `${FB}none1`), site: go("Some words from a web page", "https://example.com/lemon-soup"), saved: "/recipes/r3",
};
export default function Shots() {
  const [on, setOn] = useState<string[]>([]);
  useEffect(() => {
    sessionStorage.setItem("test-in", "1");
    setOn((new URLSearchParams(location.search).get("show") ?? "setup,whole,none").split(","));
  }, []);
  return <main style={{ display: "flex", gap: 20, padding: 10, background: "#8a938d", width: "max-content" }}>{on.map((n) => <iframe key={n} title={n} src={SHOTS[n]} width={390} height={800} style={{ border: 0, borderRadius: 24, background: "#fff", flex: "none" }} />)}</main>;
}
