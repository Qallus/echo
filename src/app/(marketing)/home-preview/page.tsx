import { ScrollHero } from "@/components/marketing/dinner-rush/scroll-hero";
import { HomePage } from "@/components/marketing/home/home-page";

// The homepage with the new layered scroll hero, for review before it replaces
// the live one. Not indexed.
export const metadata = {
  title: "Redial · Your AI phone assistant answers and screens calls",
  robots: { index: false, follow: false },
};

export default function HomePreview() {
  return <HomePage hero={<ScrollHero />} />;
}
