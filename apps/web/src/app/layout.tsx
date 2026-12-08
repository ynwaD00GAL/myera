import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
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
  title: { default: "MyEra", template: "%s · MyEra" },
  description: "Premier League stats from the season you started watching.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <header className="border-b border-foreground/10">
          <div className="mx-auto flex max-w-5xl items-center gap-6 px-4 py-3">
            <Link href="/" className="text-lg font-bold tracking-tight">
              MyEra
            </Link>
            <nav className="flex gap-4 text-sm text-foreground/70">
              <Link href="/" className="hover:text-foreground">
                This season
              </Link>
              <Link href="/seasons" className="hover:text-foreground">
                All seasons
              </Link>
              <Link href="/players" className="hover:text-foreground">
                Players
              </Link>
              <Link href="/matches" className="hover:text-foreground">
                Matches
              </Link>
              <Link href="/goals" className="hover:text-foreground">
                Goals
              </Link>
              <Link href="/era" className="hover:text-foreground">
                Your era
              </Link>
            </nav>
          </div>
        </header>
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">{children}</main>
        <footer className="border-t border-foreground/10 py-4 text-center text-xs text-foreground/50">
          Data: openfootball, Wikipedia (CC BY-SA), football-data.org, ESPN
        </footer>
      </body>
    </html>
  );
}
