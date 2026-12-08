"use client";

import { useEffect } from "react";
import { THEME_COOKIE } from "@/lib/club-colors";

/**
 * Keeps <html data-club> and the theme cookie in step with the signed-in user's club
 * (null when signed out or no club is saved). The cookie lets the next page load apply
 * the colours before it paints; this fixes it up when the session and cookie disagree,
 * e.g. after the session expires or on a new device.
 */
export function ThemeSync({ club }: { club: string | null }) {
  useEffect(() => {
    const root = document.documentElement;
    if (club) {
      root.dataset.club = club;
      document.cookie = `${THEME_COOKIE}=${club}; path=/; max-age=${60 * 60 * 24 * 400}; samesite=lax`;
    } else if (root.dataset.club) {
      delete root.dataset.club;
      document.cookie = `${THEME_COOKIE}=; path=/; max-age=0; samesite=lax`;
    }
  }, [club]);
  return null;
}
