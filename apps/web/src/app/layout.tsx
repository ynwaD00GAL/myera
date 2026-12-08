import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { Suspense } from "react";
import { UserMenu } from "@/components/user-menu";
import { clubThemeCss, themeBootScript } from "@/lib/club-colors";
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

const NAV = [
  { href: "/", label: "This season" },
  { href: "/seasons", label: "All seasons" },
  { href: "/players", label: "Players" },
  { href: "/matches", label: "Matches" },
  { href: "/goals", label: "Goals" },
  { href: "/era", label: "Your era" },
];

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The boot script sets data-club on <html> before React hydrates.
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <style dangerouslySetInnerHTML={{ __html: clubThemeCss() }} />
        <script dangerouslySetInnerHTML={{ __html: themeBootScript() }} />
      </head>
      <body className="flex min-h-full flex-col">
        <header className="border-b border-foreground/10 bg-header text-header-ink">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
            <Link href="/" className="text-lg font-bold tracking-tight">
              MyEra
            </Link>
            <nav className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-header-ink/75">
              {NAV.map((n) => (
                <Link key={n.href} href={n.href} className="hover:text-header-ink">
                  {n.label}
                </Link>
              ))}
            </nav>
            <div className="ml-auto text-sm">
              <Suspense fallback={null}>
                <UserMenu />
              </Suspense>
            </div>
          </div>
          <div className="h-1 bg-club-accent" />
        </header>
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">{children}</main>
        <footer className="border-t border-foreground/10 py-4 text-center text-xs text-foreground/50">
          Data: openfootball, Wikipedia (CC BY-SA), football-data.org, ESPN
        </footer>
      </body>
    </html>
  );
}
