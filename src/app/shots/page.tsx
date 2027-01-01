"use client";
/* TEST VERSION ONLY, never merged: plays each case in a phone-size frame with made-up posts, and says what came out. */
import { useEffect } from "react";
const FB = "https://www.facebook.com/share/r/";
const W = "Creamy Lemon Chicken Orzo 🍋\nIngredients\n1.5 lbs chicken thighs\n2 tbsp olive oil\n1 cup orzo\n2 1/2 cups chicken broth\nDirections\n1. Brown the chicken for 6 minutes.\n2. Add the orzo and broth.\n3. Simmer for 10 minutes.";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export default function Shots() {
  useEffect(() => {
    sessionStorage.setItem("test-in", "1");
    const root = document.getElementById("stage")!;
    const S: any = {};
    let f: HTMLIFrameElement;
    const D = () => f.contentDocument!;
    const btn = (t: string) => Array.from(D().querySelectorAll<HTMLElement>("button, a")).find((b) => b.textContent!.trim().startsWith(t));
    const until = async (ok: () => unknown, ms = 45000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (ok()) return true; } catch {} await sleep(100); } return false; };
    const tap = async (t: string) => { await until(() => btn(t), 6000); const b = btn(t); if (!b) throw new Error("no button " + t); b.click(); await sleep(250); };
    const type = (el: any, v: string) => { const w: any = f.contentWindow; const p = el.tagName === "TEXTAREA" ? w.HTMLTextAreaElement : w.HTMLInputElement; Object.getOwnPropertyDescriptor(p.prototype, "value")!.set!.call(el, v); el.dispatchEvent(new w.Event("input", { bubbles: true })); };
    const clip = (v: any) => { const c: any = f.contentWindow!.navigator.clipboard; Object.defineProperty(c, "read", { configurable: true, value: async () => { if (v === "dismiss") throw new DOMException("no", "NotAllowedError"); if (v === "empty") return []; if (typeof v === "string") return [{ types: ["text/plain"], getType: async () => new Blob([v]) }]; if (v.html) return [{ types: ["text/html"], getType: async () => new Blob([v.html]) }]; return [{ types: ["image/png"], getType: async () => v }]; } }); };
    const png = async (n: number) => (await fetch(`/test-screens/${n}.png`)).blob();
    const pick = async (...ns: number[]) => { const w: any = f.contentWindow; const dt = new w.DataTransfer(); for (const n of ns) dt.items.add(new w.File([await png(n)], n + ".png", { type: "image/png" })); const i: any = D().querySelector('input[aria-label="Recipe screenshots"]'); i.files = dt.files; i.dispatchEvent(new w.Event("change", { bubbles: true })); };
    const open = async (path = "/recipes/new", keep = false) => { if (!keep) localStorage.removeItem("splooshly-post-link"); root.innerHTML = ""; f = document.createElement("iframe"); f.width = "390"; f.height = "844"; f.style.cssText = "border:0;background:#fff"; f.src = path; root.append(f); await until(() => D().querySelector("h1")); await until(() => !D().body.textContent!.includes("Loading…")); await sleep(500); D().addEventListener("click", (e) => { const a = (e.target as HTMLElement).closest?.("a[target=_blank]"); if (a) e.preventDefault(); }, true); };
    const state = () => ({ h: Array.from(D().querySelectorAll("h1,h2")).map((e) => e.textContent), msg: Array.from(D().querySelectorAll("[role=alert],p[role=status]")).map((e) => e.textContent), v: Array.from(D().querySelectorAll<any>("input:not([type=file]),textarea")).map((e) => e.value).filter(Boolean), t: Array.from(D().querySelectorAll("span,a,p")).map((e) => e.textContent!.trim()).filter((t) => /(linked|link saved|^By |^Original )/.test(t) && t.length < 60), rows: Array.from(D().querySelectorAll("li")).map((e) => e.textContent!.trim().slice(0, 70)).slice(0, 14), ing: Array.from(D().querySelectorAll<HTMLElement>('button[aria-label*="in your kitchen"],button[aria-label*="Edit "]')).map((e) => e.getAttribute("aria-label")!.slice(0, 60)).slice(0, 12), focus: D().activeElement?.tagName, list: (D().querySelector<HTMLElement>('section[aria-labelledby="list-h"]')?.innerText ?? "").replace(/\s*\n\s*/g, " | ").slice(0, 400), ings: (D().querySelector<HTMLElement>('section[aria-labelledby="ing-h"]')?.innerText ?? "").replace(/\s*\n\s*/g, " | ").slice(0, 500), page: f.contentWindow!.location.pathname, wide: D().documentElement.scrollWidth });
    const checked = () => until(() => D().querySelector("h1")!.textContent === "Check the recipe");
    const settled = () => until(() => !/Reading (?:your|the)/.test(D().body.textContent!));
    const TICKS = "Smoky Bean Chili\nWhat you need:\n✅ 2 cans black beans\n✅ 1 lb ground beef\n✅ 1 onion, diced\nHow to make it:\nBrown the beef with the onion.\nAdd the beans and simmer for 30 minutes.";
    const keep = async () => { await tap("Save recipe"); await tap("Save without"); await until(() => D().body.textContent!.includes("Start cooking")); await sleep(500); };
    const list = async () => { await sleep(500); (f.contentWindow as any).next.router.push("/list"); await until(() => D().querySelector("h1")?.textContent !== undefined && /\/list/.test(f.contentWindow!.location.pathname)); await sleep(900); };
    const more = async (n: number) => { for (let i = 0; i < n; i++) { D().querySelector<HTMLElement>('button[aria-label="More"]')!.click(); await sleep(200); } };
    const C: Record<string, () => Promise<unknown>> = {
      add: async () => { await open(); },
      words: async () => { await open(); clip(W); await tap("Paste recipe"); await checked(); },
      wordsWithLink: async () => { await open(); clip(`${FB}abc1\nMade Up Kitchen\n${W}`); await tap("Paste recipe"); await checked(); },
      flat: async () => { await open(); clip(W.replace(/\n/g, " ")); await tap("Paste recipe"); await checked(); },
      html: async () => { await open(); clip({ html: "<div>" + W.split("\n").join("</div><div>") + "</div>" }); await tap("Paste recipe"); await checked(); },
      fbLink: async () => { await open(); clip(`${FB}abc2/?mibextid=wwXIfr`); await tap("Paste recipe"); },
      fbSeen: async () => { await C.fbLink(); await tap("Open the post"); },
      fbAgain: async () => { await C.fbLink(); await tap("Paste recipe"); },
      fbShot: async () => { await C.fbSeen(); await pick(1); await sleep(300); await settled(); await checked(); },
      reopened: async () => { await C.fbSeen(); await open("/recipes/new", true); },
      reopenedCancel: async () => { await C.reopened(); await tap("Change"); await open("/recipes/new", true); },
      shot: async () => { await open(); await pick(1); await sleep(300); await settled(); await checked(); },
      shotDark: async () => { await open(); await pick(2); await sleep(300); await settled(); await checked(); },
      pasteShot: async () => { await open(); clip(await png(1)); await tap("Paste recipe"); await sleep(300); await settled(); await checked(); },
      half: async () => { await open(); await pick(3); await sleep(300); await settled(); },
      halfRest: async () => { await C.half(); await pick(4); await sleep(300); await settled(); await checked(); },
      halfNo: async () => { await C.half(); await tap("Carry on"); await checked(); },
      twoAtOnce: async () => { await open(); await pick(3, 4); await sleep(300); await settled(); await checked(); },
      none: async () => { await open(); clip("Crispy lemon potatoes 🍋\nComment RECIPE and I’ll send it to you!"); await tap("Paste recipe"); },
      noneShot: async () => { await open(); await pick(5); await sleep(300); await settled(); },
      noneEdit: async () => { await C.none(); await tap("Edit these"); },
      site: async () => { await open(); clip("https://www.example.com/lemon-soup"); await tap("Paste recipe"); await checked(); },
      siteThenWords: async () => { await C.site(); await tap("Cancel"); clip(W); await tap("Paste recipe"); await checked(); },
      insta: async () => { await open(); clip("https://www.instagram.com/reel/good1/?igsh=1"); await tap("Paste recipe"); await checked(); },
      instaFails: async () => { await open(); clip("https://www.instagram.com/reel/other/"); await tap("Paste recipe"); await sleep(700); },
      blocked: async () => { await open(); clip("https://blocked.example/soup"); await tap("Paste recipe"); await sleep(700); },
      gone: async () => { await open(); clip("https://gone.example/soup"); await tap("Paste recipe"); await sleep(700); },
      nothing: async () => { await open(); clip("empty"); await tap("Paste recipe"); },
      stray: async () => { await open(); clip("See you at 6"); await tap("Paste recipe"); },
      dismissed: async () => { await open(); clip("dismiss"); await tap("Paste recipe"); },
      twice: async () => { await open(); clip("https://www.facebook.com/share/r/waffle1?mibextid=9"); await tap("Paste recipe"); },
      typed: async () => { await open(); await tap("Type or paste"); type(D().querySelector("textarea"), W); await sleep(200); await tap("Get recipe"); await checked(); },
      credit: async () => { await C.words(); clip(`${FB}abc3`); await tap("Paste the post"); },
      creditBad: async () => { await C.words(); clip("hello"); await tap("Paste the post"); },
      saved: async () => { await C.fbShot(); await tap("Save recipe"); await tap("Save without"); await until(() => D().body.textContent!.includes("Start cooking")); await sleep(500); },
      savedLinkOnly: async () => { await C.credit(); await tap("Save recipe"); await tap("Save without"); await until(() => D().body.textContent!.includes("Start cooking")); await sleep(500); },
      savedNoCredit: async () => { await C.words(); await tap("Save recipe"); await tap("Save without"); await until(() => D().body.textContent!.includes("Start cooking")); await sleep(500); },
      oldDatabase: async () => { sessionStorage.setItem("no-credit", "1"); try { await C.fbShot(); await tap("Save recipe"); await tap("Save without"); await until(() => D().body.textContent!.includes("Start cooking"), 8000); } finally { sessionStorage.removeItem("no-credit"); } },
      oldDatabaseCheck: async () => { sessionStorage.setItem("no-credit", "1"); try { await C.fbShot(); } finally { sessionStorage.removeItem("no-credit"); } },
      edit: async () => { await open("/recipes/r1/edit"); },
      chefSalad: async () => { await open(); clip("Chef Salad\nCrisp, fresh and ready in ten\nIngredients\n1 lb pasta\n1 cup milk\nDirections\n1. Cook."); await tap("Paste recipe"); await checked(); },
      oneLine: async () => { await open(); clip("Garlic Butter Shrimp 1 lb shrimp 4 tbsp butter 5 cloves garlic 1 tsp salt 1 tbsp lemon juice Directions 1. Cook it all. 2. Serve warm with a smile."); await tap("Paste recipe"); await checked(); },
      otherHeads: async () => { await open(); clip("Creamy Garlic Pasta What you need: ✅ 1 lb pasta ✅ 2 tbsp olive oil ✅ 1 cup milk How to make it: Boil the pasta. Stir in the rest. Enjoy with family!"); await tap("Paste recipe"); await checked(); },
      unsure: async () => { await open(); clip("Creamy Garlic Pasta Grab these: ✅ 1 lb pasta ✅ 2 tbsp olive oil ✅ 1 cup milk How to make it: Boil the pasta. Stir in the rest. Enjoy with family!"); await tap("Paste recipe"); await sleep(500); },
      ribs: async () => { await open("/recipes/ribs"); await until(() => btn("Split them up")); },
      ribsSplit: async () => { await C.ribs(); await tap("Split them up"); await until(() => !btn("Split them up"), 6000); await sleep(400); },
      ribsUndo: async () => { await C.ribsSplit(); await tap("Undo"); await until(() => btn("Split them up"), 6000); },
      ribsEdit: async () => { await open("/recipes/ribs/edit"); await until(() => btn("Split them up")); },
      ribsEditSplit: async () => { await C.ribsEdit(); await tap("Split them up"); },
      ribsPaste: async () => { await open(); clip("Made Up Oven Ribs\nIngredients\n1 rack ribs (you can use baby back!) Got mine from @made_up_butcher\n1 tbsp of each: sea salt, garlic powder, chili powder, cumin, paprika, onion powder, pepper\n1/2 cup brown sugar\n3 tbsp butter, 2 tbsp for the pan, 1 tbsp for the sauce\nDirections\n1. Heat the oven to 275.\n2. Coat the ribs on both sides."); await tap("Paste recipe"); await checked(); },
      ribsFlat: async () => { await open(); clip("Made Up Oven Ribs Ingredients 1 rack ribs 1 tbsp of each: sea salt, garlic powder, chili powder, cumin, paprika, onion powder, pepper 1/2 cup brown sugar Directions 1. Heat the oven to 275. 2. Coat the ribs on both sides."); await tap("Paste recipe"); await checked(); },
      ticksPaste: async () => { await open(); clip(TICKS); await tap("Paste recipe"); await checked(); },
      ticksTyped: async () => { await open(); await tap("Type or paste"); type(D().querySelector("textarea"), TICKS); await sleep(200); await tap("Get recipe"); await checked(); },
      ticksList: async () => { await C.ticksPaste(); await keep(); await tap("Add 3 missing"); await list(); },
      ticksTypedList: async () => { await C.ticksTyped(); await keep(); await tap("Add 3 missing"); await list(); },
      ticksMore: async () => { await C.ticksPaste(); await keep(); await more(4); },
      ticksMoreList: async () => { await C.ticksMore(); await tap("Add 3 missing"); await list(); },
      testerShot: async () => { await open(); await pick(6); await sleep(300); await settled(); await checked(); },
      testerShotList: async () => { await C.testerShot(); await keep(); await more(4); await tap("Add 4 missing"); await list(); },
      ...Object.fromEntries([7, 8, 9, 10, 11, 12, 13, 14, 15].map((n) => ["mark" + n, async () => { await open(); await pick(n); await sleep(300); await settled(); await checked(); }])),
      blankShot: async () => { await open(); await pick(16); await sleep(300); await settled(); },
      halfSame: async () => { await C.half(); await pick(3); await sleep(300); await settled(); },
      halfBlank: async () => { await C.half(); await pick(16); await sleep(300); await settled(); },
      halfThenRest: async () => { await C.halfBlank(); await pick(4); await sleep(300); await settled(); await checked(); },
      anyway: async () => { await C.twice(); await tap("Add it anyway"); },
      anywayWords: async () => { await C.anyway(); clip("Waffles\n" + W.split("\n").slice(1).join("\n")); await tap("Paste recipe"); await sleep(600); },
      cursor: async () => { await open(); await tap("Type or paste"); S.focused = D().activeElement === D().querySelector("textarea"); },
      shortPair: async () => { await open(); clip("Test Sauce\nIngredients\n2 T butter 1 t salt\n2 tbsp butter 1 cup broth\nDirections\n1. Melt the butter.\n2. Stir in the broth."); await tap("Paste recipe"); await checked(); },
      shortPairList: async () => { await C.shortPair(); await keep(); await tap("Add 2 missing"); await list(); },
      shortPairSplit: async () => { await C.shortPair(); await tap("Split them up"); },
      ribsMore: async () => { await C.ribs(); await more(2); },
      creditBadTyped: async () => { await C.creditBad(); type(D().querySelector("input[type=url]"), "https://www.facebook.com/share/r/abc3"); await sleep(200); },
      creditDismissed: async () => { await C.words(); clip("dismiss"); await tap("Paste the post"); },
    };
    S.run = async (n: string) => { try { await C[n](); await sleep(350); return state(); } catch (e) { return { error: String(e), ...state() }; } };
    S.names = Object.keys(C);
    S.scroll = (y: number) => { const e = Array.from(D().querySelectorAll<HTMLElement>("*")).find((x) => x.scrollHeight > x.clientHeight + 40 && /auto|scroll/.test(f.contentWindow!.getComputedStyle(x).overflowY)); (e ?? D().scrollingElement!).scrollTop = y; };
    (window as any).shots = S;
  }, []);
  return <main id="stage" style={{ width: 390 }} />;
}
