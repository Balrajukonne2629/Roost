import React, { useEffect, useState, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import roostLogo from "@assets/branding/logo.png";

const LAUNCH_STORAGE_KEY = "roost_app_launch_shown";
const MAX_SAFETY_TIMEOUT_MS = 1500;
const ANIMATION_TRANSITION_START_MS = 1000;
const REDUCED_MOTION_TRANSITION_START_MS = 380;

export interface AppLaunchScreenProps {
  children: React.ReactNode;
}

export function AppLaunchScreen({ children }: AppLaunchScreenProps) {
  const [visible, setVisible] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return sessionStorage.getItem(LAUNCH_STORAGE_KEY) !== "true";
    } catch {
      return true;
    }
  });

  const [phase, setPhase] = useState<"animating" | "exiting">("animating");
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const completedRef = useRef(false);

  const hideNativeSplash = useCallback(() => {
    if (typeof window === "undefined") return;
    try {
      const cap = (window as any).Capacitor;
      if (cap?.Plugins?.SplashScreen?.hide) {
        cap.Plugins.SplashScreen.hide();
      }
    } catch (err) {
      console.warn("[Roost Launch] Native splash hide notice:", err);
    }
  }, []);

  const completeLaunch = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    try {
      sessionStorage.setItem(LAUNCH_STORAGE_KEY, "true");
    } catch {
      // Ignore storage errors in restricted environments
    }
    setPhase("exiting");
  }, []);

  useEffect(() => {
    if (!visible) {
      hideNativeSplash();
      return;
    }

    // Check prefers-reduced-motion
    let mediaQuery: MediaQueryList | null = null;
    try {
      mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
      setPrefersReducedMotion(mediaQuery.matches);
    } catch {
      // Fallback
    }

    // 1. Signal visual readiness to native layer: hide static splash once React launch layer is mounted & painted
    const rafId = requestAnimationFrame(() => {
      hideNativeSplash();
    });

    // 2. Schedule exit transition
    const duration =
      mediaQuery && mediaQuery.matches
        ? REDUCED_MOTION_TRANSITION_START_MS
        : ANIMATION_TRANSITION_START_MS;

    const transitionTimer = setTimeout(() => {
      completeLaunch();
    }, duration);

    // 3. Guaranteed hard safety timeout
    const safetyTimer = setTimeout(() => {
      completeLaunch();
      setVisible(false);
    }, MAX_SAFETY_TIMEOUT_MS);

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(transitionTimer);
      clearTimeout(safetyTimer);
    };
  }, [visible, hideNativeSplash, completeLaunch]);

  return (
    <>
      {children}
      <AnimatePresence onExitComplete={() => setVisible(false)}>
        {visible && phase !== "exiting" && (
          <motion.div
            key="roost-launch-overlay"
            initial={{ opacity: 1 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, scale: 1.02 }}
            transition={{
              duration: prefersReducedMotion ? 0.18 : 0.25,
              ease: [0.16, 1, 0.3, 1],
            }}
            className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-[#0F172A] overflow-hidden select-none pointer-events-none"
            style={{ width: "100vw", height: "100vh" }}
            role="presentation"
            aria-hidden="true"
          >
            {/* Ambient Brand Radial Glow */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  "radial-gradient(circle at 50% 50%, rgba(59, 130, 246, 0.12) 0%, rgba(15, 23, 42, 0) 65%)",
              }}
            />

            {/* CURVED LAYERS (Moving Downward from Top) */}
            {!prefersReducedMotion && (
              <div className="absolute inset-0 pointer-events-none overflow-hidden">
                {/* SVG Curve Layer 1 — Deep Slate Flowing Wave */}
                <motion.svg
                  viewBox="0 0 1440 600"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className="absolute -top-10 left-0 w-full h-[55vh] min-h-[300px]"
                  initial={{ y: "-100%", opacity: 0 }}
                  animate={{ y: "0%", opacity: 1 }}
                  transition={{
                    duration: 0.75,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                >
                  <defs>
                    <linearGradient id="roost-curve-grad-1" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#1E293B" stopOpacity="0.85" />
                      <stop offset="60%" stopColor="#0F172A" stopOpacity="0.75" />
                      <stop offset="100%" stopColor="#1E3A8A" stopOpacity="0.2" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M0 0H1440V240C1280 340 1020 390 720 280C420 170 160 290 0 350V0Z"
                    fill="url(#roost-curve-grad-1)"
                  />
                  <path
                    d="M0 350C160 290 420 170 720 280C1020 390 1280 340 1440 240"
                    stroke="rgba(96, 165, 250, 0.18)"
                    strokeWidth="2"
                    fill="none"
                  />
                </motion.svg>

                {/* SVG Curve Layer 2 — Accent Brand Wave with subtle stagger */}
                <motion.svg
                  viewBox="0 0 1440 500"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className="absolute -top-6 left-0 w-full h-[45vh] min-h-[250px]"
                  initial={{ y: "-120%", opacity: 0 }}
                  animate={{ y: "0%", opacity: 1 }}
                  transition={{
                    duration: 0.72,
                    delay: 0.08,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                >
                  <defs>
                    <linearGradient id="roost-curve-grad-2" x1="100%" y1="0%" x2="0%" y2="100%">
                      <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.22" />
                      <stop offset="50%" stopColor="#1D4ED8" stopOpacity="0.10" />
                      <stop offset="100%" stopColor="#0F172A" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M0 0H1440V160C1180 280 860 140 520 240C240 320 100 220 0 180V0Z"
                    fill="url(#roost-curve-grad-2)"
                  />
                  <path
                    d="M0 180C100 220 240 320 520 240C860 140 1180 280 1440 160"
                    stroke="rgba(147, 197, 253, 0.35)"
                    strokeWidth="1.5"
                    fill="none"
                  />
                </motion.svg>
              </div>
            )}

            {/* HERO ROOST LOGO (Moving Upward from Below) */}
            <div className="relative z-10 flex flex-col items-center justify-center">
              <motion.div
                initial={
                  prefersReducedMotion
                    ? { opacity: 0 }
                    : { y: 36, opacity: 0, scale: 0.94 }
                }
                animate={
                  prefersReducedMotion
                    ? { opacity: 1 }
                    : { y: 0, opacity: 1, scale: 1 }
                }
                transition={
                  prefersReducedMotion
                    ? { duration: 0.25, ease: "easeOut" }
                    : {
                        duration: 0.68,
                        delay: 0.12,
                        ease: [0.16, 1, 0.3, 1],
                      }
                }
                className="relative flex items-center justify-center"
              >
                {/* Subtle backlight aura behind the logo */}
                <div className="absolute -inset-4 bg-primary/10 rounded-full blur-xl pointer-events-none" />

                {/* Authoritative Roost Logo Asset */}
                <img
                  src={roostLogo}
                  alt="Roost"
                  className="w-24 h-24 sm:w-28 sm:h-28 md:w-32 md:h-32 object-contain aspect-square drop-shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
                  loading="eager"
                  decoding="sync"
                />
              </motion.div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
