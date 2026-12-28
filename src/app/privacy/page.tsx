export const metadata = { title: "Privacy · Splooshly" };

const PARTS: [string, string[]][] = [
  ["What Splooshly keeps", ["Your email address, so you can sign in.", "What you add: kitchen items, photos, shopping lists, recipes, meal plans, settings and a history of changes. Everyone in your household can see and change it. Photos open for anyone who has their exact link.", "It’s stored with Supabase, and the app runs on Vercel."]],
  ["Kroger", ["You sign in on Kroger’s own page. Splooshly never sees your Kroger password or card, and it can’t see your cart or place an order.", "Splooshly searches Kroger’s products and stores for you, and adds the items you choose to your cart.", "To find your store, it asks Kroger about the ZIP code you type or, if you allow it, your phone’s rough location, to about half a mile. Splooshly doesn’t save either one.", "Your Kroger connection is kept encrypted on your phone. The items and store you choose are forgotten when you close the app. You can disconnect at any time on the Send to Kroger screen."]],
  ["Other services", ["Receipts are read on your phone, and the picture isn’t sent anywhere.", "A barcode’s number goes to Open Food Facts to look up the product. A recipe link is opened to read the recipe.", "If photo identification is switched on, the photo you take for it goes to OpenAI."]],
  ["What Splooshly doesn’t do", ["It has no ads, and it doesn’t sell your information."]],
  ["Your choices", ["In Settings you can export your items, erase your usage history or reset your kitchen. To have your account removed, ask the person who set Splooshly up for you."]],
];

export default function PrivacyPage() {
  return (
    <main className="mx-auto flex max-w-[620px] flex-col gap-6 px-5 pb-16 pt-10">
      <h1 className="d m-0 text-3xl font-extrabold">Privacy</h1>
      {PARTS.map(([title, lines]) => (
        <section key={title} className="flex flex-col gap-2">
          <h2 className="d m-0 text-xl font-extrabold">{title}</h2>
          {lines.map((l) => (
            <p key={l} className="m-0 text-[15px] leading-relaxed text-muted">
              {l}
            </p>
          ))}
        </section>
      ))}
    </main>
  );
}
