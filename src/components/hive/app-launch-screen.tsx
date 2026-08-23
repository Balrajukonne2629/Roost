import React, { useEffect, useState, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";

const LAUNCH_STORAGE_KEY = "roost_app_launch_shown";
const MAX_SAFETY_TIMEOUT_MS = 1500;
const ANIMATION_TRANSITION_START_MS = 1250;
const REDUCED_MOTION_TRANSITION_START_MS = 380;

export const LAUNCH_ANIMATION_TIMELINE = {
  strokeA: { start: 0, end: 980, duration: 0.98, delay: 0, fromY: -115, opacity: [0, 1] },
  strokeB: { start: 0, end: 1020, duration: 1.02, delay: 0, fromY: -135, opacity: [0, 1] },
  strokeC: { start: 0, end: 960, duration: 0.96, delay: 0, fromY: -105, opacity: [0, 1] },
  personCenter: { start: 330, end: 920, duration: 0.59, delay: 0.33, fromY: 58, fromScale: 0.72, opacity: [0, 1] },
  personLeft: { start: 690, end: 1120, duration: 0.43, delay: 0.69, fromX: 72, fromY: 10, fromScale: 0.72, opacity: [0, 1] },
  personRight: { start: 690, end: 1120, duration: 0.43, delay: 0.69, fromX: -72, fromY: 10, fromScale: 0.72, opacity: [0, 1] },
} as const;

export const LAUNCH_EASING: [number, number, number, number] = [0.65, 0, 0.35, 1];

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

    // 2. Schedule exit transition (1250ms timeline or 380ms reduced motion)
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
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-[#000000] overflow-hidden select-none pointer-events-none"
            style={{ width: "100vw", height: "100vh" }}
            role="presentation"
            aria-hidden="true"
          >
            {/* Ambient Brand Radial Glow */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  "radial-gradient(circle at 50% 50%, rgba(59, 130, 246, 0.12) 0%, rgba(0, 0, 0, 0) 65%)",
              }}
            />

            {/* Responsive Stage Frame */}
            <div
              className="relative flex items-center justify-center w-[min(60vw,60vh)] h-[min(60vw,60vh)] max-w-[420px] max-h-[420px] min-w-[140px] min-h-[140px]"
            >
              <svg
                viewBox="0 0 1095 1095"
                className="w-full h-full overflow-visible"
                xmlns="http://www.w3.org/2000/svg"
              >
                {/* 1. Stroke A */}
                <motion.g
                  id="strokeA"
                  fill="#FCFCFC"
                  style={{ transformBox: "fill-box", transformOrigin: "center" }}
                  initial={
                    prefersReducedMotion
                      ? { opacity: 0 }
                      : { y: LAUNCH_ANIMATION_TIMELINE.strokeA.fromY, opacity: 0 }
                  }
                  animate={
                    prefersReducedMotion
                      ? { opacity: 1 }
                      : { y: 0, opacity: 1 }
                  }
                  transition={
                    prefersReducedMotion
                      ? { duration: 0.25, ease: "easeOut" }
                      : {
                          duration: LAUNCH_ANIMATION_TIMELINE.strokeA.duration,
                          delay: LAUNCH_ANIMATION_TIMELINE.strokeA.delay,
                          ease: LAUNCH_EASING,
                        }
                  }
                >
                  <path d="M553.81 688.5C545.1 693.05 536.36 697.56 527.69 702.21C524.38 703.98 520.27 707.62 516.5 707.99C509.75 708.67 501.03 705.66 494.46 704.15C478.28 700.43 462.11 696.57 446.38 691.19C377.12 667.52 306.42 627.58 273.22 559.29C225.52 461.15 267.32 343.22 348.96 277.48C365.48 264.18 392.67 245.73 412.79 239.39C427.89 234.63 439.62 253.54 428.5 264.99C423.52 270.12 412.24 272.74 405.65 276.16C390.18 284.2 375.39 293.29 361.96 304.48C313.71 344.72 278.35 410.74 280.3 474.5C280.81 491.1 283.28 507.51 288.18 523.39C312.6 602.47 393.72 646.54 467.64 669.76C486.24 675.61 505.51 680.36 524.74 683.59C533.1 685 546.45 685.35 553.81 688.5Z" />
                </motion.g>

                {/* 2. Stroke B */}
                <motion.g
                  id="strokeB"
                  fill="#FCFCFC"
                  style={{ transformBox: "fill-box", transformOrigin: "center" }}
                  initial={
                    prefersReducedMotion
                      ? { opacity: 0 }
                      : { y: LAUNCH_ANIMATION_TIMELINE.strokeB.fromY, opacity: 0 }
                  }
                  animate={
                    prefersReducedMotion
                      ? { opacity: 1 }
                      : { y: 0, opacity: 1 }
                  }
                  transition={
                    prefersReducedMotion
                      ? { duration: 0.25, ease: "easeOut" }
                      : {
                          duration: LAUNCH_ANIMATION_TIMELINE.strokeB.duration,
                          delay: LAUNCH_ANIMATION_TIMELINE.strokeB.delay,
                          ease: LAUNCH_EASING,
                        }
                  }
                >
                  <path d="M337.76 721.5C352.69 734.26 369.1 745.54 385.99 755.51C463.86 801.47 548.47 820.33 638.5 805.89C671.07 800.66 702.94 791.62 733.35 778.84C743.26 774.67 753.2 770.28 762.69 765.21C767.91 762.42 774 757.74 779.77 756.4C792.04 753.55 802.2 766.68 797.48 777.99C794.89 784.19 789.09 786.25 783.53 789.04C774.35 793.65 765.22 798.29 755.76 802.3C711.87 820.9 666.07 833.59 618.5 838.06C571.83 842.45 525.1 839.32 479.63 827.75C426.43 814.22 377.99 787.68 333.78 755.7C294.33 727.15 258.92 693.73 230.1 654.37C206.25 621.8 188.69 585.98 179.84 546.54C177.46 535.96 176.37 525.32 175.77 514.5C175.51 509.95 174.5 504.87 175.74 500.41C179.19 488 197.24 485.47 203.5 496.98C207.07 503.55 205.49 512.28 206.13 519.5C207.15 530.87 209.7 542.54 213.18 553.4C227.78 598.86 257.16 636.99 295.95 664.53C402.23 740.01 546.03 725.06 658.43 670.93C722.32 640.16 783.66 591.39 804.38 520.79C809.43 503.54 812.92 485.56 812.77 467.5C812.61 448.09 808.88 428.89 803.19 410.39C796.84 389.74 787.04 369.53 774.78 351.72C753.58 320.91 725.26 296 692.57 277.95C681.43 271.8 659.54 267.96 663.41 250.78C665.36 242.11 673.89 237.13 682.46 239.07C686.97 240.08 691.34 242.98 695.45 245.02C721.79 258.05 745.91 276.09 766.69 296.81C787.97 318.02 805.32 343.26 818.1 370.41C828.39 392.28 835.02 415.39 838.39 439.3C840.92 457.34 840.73 475.51 838.17 493.51C835.78 510.32 831.33 526.77 825.13 542.59C787.8 637.89 697.43 690.11 604.7 721.27C581.87 728.95 558.26 734.97 534.47 738.8C490.8 745.85 446.18 746.57 402.56 738.74C388.04 736.14 373.54 732.56 359.52 727.98C353.81 726.11 343.09 721 337.76 721.5Z" />
                </motion.g>

                {/* 3. Stroke C */}
                <motion.g
                  id="strokeC"
                  fill="#FCFCFC"
                  style={{ transformBox: "fill-box", transformOrigin: "center" }}
                  initial={
                    prefersReducedMotion
                      ? { opacity: 0 }
                      : { y: LAUNCH_ANIMATION_TIMELINE.strokeC.fromY, opacity: 0 }
                  }
                  animate={
                    prefersReducedMotion
                      ? { opacity: 1 }
                      : { y: 0, opacity: 1 }
                  }
                  transition={
                    prefersReducedMotion
                      ? { duration: 0.25, ease: "easeOut" }
                      : {
                          duration: LAUNCH_ANIMATION_TIMELINE.strokeC.duration,
                          delay: LAUNCH_ANIMATION_TIMELINE.strokeC.delay,
                          ease: LAUNCH_EASING,
                        }
                  }
                >
                  <path d="M615.09 749.5C642.68 742.52 669.09 730.05 695.79 720.35C715.76 713.1 736.14 706.97 755.4 697.88C791.42 680.9 823.63 655.94 847.3 623.78C863.87 601.29 878.73 571.68 884.66 544.32C886.57 535.49 888.31 526.51 889.02 517.5C889.49 511.66 888.59 504.62 890.56 499.1C894.25 488.75 908.8 486.21 915.94 494.56C922.42 502.13 919.13 515.53 918.11 524.5C914.9 552.67 905.78 579.63 893.56 605.07C855.07 685.21 774.55 736.12 687.55 747.31C671.89 749.33 656.27 749.94 640.5 750.34C632.47 750.54 622.81 751.69 615.09 749.5Z" />
                </motion.g>

                {/* 4. Person Center */}
                <motion.g
                  id="personCenter"
                  fill="#FCFCFC"
                  style={{ transformBox: "fill-box", transformOrigin: "center" }}
                  initial={
                    prefersReducedMotion
                      ? { opacity: 0 }
                      : {
                          y: LAUNCH_ANIMATION_TIMELINE.personCenter.fromY,
                          scale: LAUNCH_ANIMATION_TIMELINE.personCenter.fromScale,
                          opacity: 0,
                        }
                  }
                  animate={
                    prefersReducedMotion
                      ? { opacity: 1 }
                      : { y: 0, scale: 1, opacity: 1 }
                  }
                  transition={
                    prefersReducedMotion
                      ? { duration: 0.25, ease: "easeOut" }
                      : {
                          duration: LAUNCH_ANIMATION_TIMELINE.personCenter.duration,
                          delay: LAUNCH_ANIMATION_TIMELINE.personCenter.delay,
                          ease: LAUNCH_EASING,
                        }
                  }
                >
                  <path d="M540.65 453.35C546.73 452.51 552.72 453.06 558.6 454.76C597.61 466.06 604.2 520.02 568.59 540.06C563.39 542.98 557.36 544.99 551.44 545.66C545.68 546.32 540.01 545.72 534.48 544.02C487.75 529.62 492.64 459.99 540.65 453.35Z" />
                  <path d="M635.5 645.36C624.13 650.37 610.65 651.92 598.5 654.05C565.88 659.79 532.11 659.63 499.44 654.3C488.27 652.48 468.16 649.84 458.5 644.78C458.23 632.79 463.78 619.27 469.37 608.86C485.06 579.72 515.22 561.28 548.5 561.39C585.75 561.51 620.67 588.84 631.4 624.19C633.44 630.92 635.67 638.32 635.5 645.36Z" />
                </motion.g>

                {/* 5. Person Left */}
                <motion.g
                  id="personLeft"
                  fill="#FCFCFC"
                  style={{ transformBox: "fill-box", transformOrigin: "center" }}
                  initial={
                    prefersReducedMotion
                      ? { opacity: 0 }
                      : {
                          x: LAUNCH_ANIMATION_TIMELINE.personLeft.fromX,
                          y: LAUNCH_ANIMATION_TIMELINE.personLeft.fromY,
                          scale: LAUNCH_ANIMATION_TIMELINE.personLeft.fromScale,
                          opacity: 0,
                        }
                  }
                  animate={
                    prefersReducedMotion
                      ? { opacity: 1 }
                      : { x: 0, y: 0, scale: 1, opacity: 1 }
                  }
                  transition={
                    prefersReducedMotion
                      ? { duration: 0.25, ease: "easeOut" }
                      : {
                          duration: LAUNCH_ANIMATION_TIMELINE.personLeft.duration,
                          delay: LAUNCH_ANIMATION_TIMELINE.personLeft.delay,
                          ease: LAUNCH_EASING,
                        }
                  }
                >
                  <path d="M418.73 486.39C423.31 485.69 427.96 486 432.43 487.18C466.54 496.2 463.23 547.86 428.45 552.76C424.2 553.36 419.68 553.08 415.54 551.94C381.53 542.52 383.52 491.82 418.73 486.39Z" />
                  <path d="M468.92 586.5C454.11 603.88 450.13 619.08 445.5 640.84C438.06 639.8 430.42 635.96 423.54 632.92C411.91 627.8 400.49 622.36 389.46 616.01C383.29 612.46 375.38 608.88 370.5 603.71C371.26 598.86 374 594.22 376.54 590.05C392.5 563.85 429.54 558.26 454.7 573.8C460.06 577.11 465.54 581.1 468.92 586.5Z" />
                </motion.g>

                {/* 6. Person Right */}
                <motion.g
                  id="personRight"
                  fill="#FCFCFC"
                  style={{ transformBox: "fill-box", transformOrigin: "center" }}
                  initial={
                    prefersReducedMotion
                      ? { opacity: 0 }
                      : {
                          x: LAUNCH_ANIMATION_TIMELINE.personRight.fromX,
                          y: LAUNCH_ANIMATION_TIMELINE.personRight.fromY,
                          scale: LAUNCH_ANIMATION_TIMELINE.personRight.fromScale,
                          opacity: 0,
                        }
                  }
                  animate={
                    prefersReducedMotion
                      ? { opacity: 1 }
                      : { x: 0, y: 0, scale: 1, opacity: 1 }
                  }
                  transition={
                    prefersReducedMotion
                      ? { duration: 0.25, ease: "easeOut" }
                      : {
                          duration: LAUNCH_ANIMATION_TIMELINE.personRight.duration,
                          delay: LAUNCH_ANIMATION_TIMELINE.personRight.delay,
                          ease: LAUNCH_EASING,
                        }
                  }
                >
                  <path d="M664.78 486.43C669.06 485.73 673.3 485.89 677.5 486.95C713.04 496 709.88 548.5 673.49 552.83C668.76 553.4 663.92 552.75 659.47 551.09C627.43 539.12 630.54 492 664.78 486.43Z" />
                  <path d="M724.35 604.5C711.24 616.01 691.38 625.02 675.38 631.83C667.05 635.38 657.82 639.99 648.9 641.5C646.28 634.34 646.09 626.06 643.78 618.65C640.08 606.73 633.45 595.85 625.28 586.5C629.05 577.7 643.66 570.46 652.41 567.79C680.17 559.34 717.58 573.8 724.35 604.5Z" />
                </motion.g>
              </svg>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
