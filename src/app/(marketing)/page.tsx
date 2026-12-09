import { Hero } from "@/components/marketing/hero";
import { HomePage } from "@/components/marketing/home/home-page";

export const metadata = {
  title: "Redial · Your AI phone assistant answers and screens calls",
  description:
    "Redial's AI assistant answers your calls, finds out who's calling and why, and puts through only what matters. Every call is recorded and summarized.",
  alternates: { canonical: "/" },
};

export default function LandingPage() {
  return <HomePage hero={<Hero />} />;
}
