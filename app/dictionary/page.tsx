import type { Metadata } from "next";
import { DictionaryBrowser } from "@/components/dictionary-browser";

export const metadata: Metadata = {
  title: "Dictionary",
  description: "Spelling Bee words, world records, and personal bests.",
};

export default function DictionaryPage() {
  return <DictionaryBrowser />;
}
