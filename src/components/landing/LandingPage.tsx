"use client";

import React from "react";
import { MotionConfig } from "framer-motion";
import { LandingNavbar } from "./LandingNavbar";
import { HeroSection } from "./HeroSection";
import { ProductShowcase } from "./ProductShowcase";
import { CapabilitiesGrid } from "./CapabilitiesGrid";
import { PrivacySection } from "./PrivacySection";
import { FaqSection } from "./FaqSection";
import { LandingFooter } from "./LandingFooter";

interface LandingPageProps {
  isAuthenticated?: boolean;
}

export function LandingPage({ isAuthenticated = false }: LandingPageProps) {
  return (
    <MotionConfig reducedMotion="user">
      <div
        data-theme="dark"
        className="min-h-screen bg-[#031010] aster-atmosphere text-[var(--text-primary)] selection:bg-[var(--accent-muted)] selection:text-[var(--text-primary)]"
      >
        <LandingNavbar isAuthenticated={isAuthenticated} />
        <main>
          <HeroSection isAuthenticated={isAuthenticated} />
          <ProductShowcase />
          <CapabilitiesGrid />
          <PrivacySection />
          <FaqSection />
        </main>
        <LandingFooter isAuthenticated={isAuthenticated} />
      </div>
    </MotionConfig>
  );
}
