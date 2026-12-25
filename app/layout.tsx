import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { SiteNavigation } from "@/components/site-navigation";
import { SiteDisplaySettings } from "@/components/site-display-settings";
import { YouTubeMusicPlayerProvider } from "@/components/youtube-music-player";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Demon's SB",
  description: "A focused continuous typing test.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full`}
    >
      <body className="min-h-full">
        <SiteDisplaySettings />
        <YouTubeMusicPlayerProvider>
          <SiteNavigation />
          {children}
        </YouTubeMusicPlayerProvider>
      </body>
    </html>
  );
}
