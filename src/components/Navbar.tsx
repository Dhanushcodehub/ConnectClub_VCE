"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  motion,
  AnimatePresence,
  useScroll,
  useSpring,
  useTransform,
  useReducedMotion,
  type MotionStyle,
  type MotionValue,
} from "framer-motion";
import { Menu, X, Sparkles } from "lucide-react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

import { ProfileButton } from "./ProfileButton";
import { CTAButton } from "@/components/ui/CTAButton";

const navLinks = [
  { name: "Events",    href: "/events" },
  { name: "Projects",  href: "/projects" },
  { name: "Timeline",  href: "/timeline" },
  { name: "Team",      href: "/team" },
  { name: "Gallery",   href: "/gallery" },
  { name: "Contact",   href: "/contact" },
];

type NavbarPillStyle = MotionStyle & {
  "--nav-t": MotionValue<number>;
};

export function Navbar() {
  const [openPathname, setOpenPathname] = useState<string | null>(null);
  const pathname = usePathname();
  const mobileOpen = openPathname === pathname;
  const shouldReduceMotion = Boolean(useReducedMotion());

  // Single scroll listener driving both top progress bar and floating pill transform
  const { scrollY, scrollYProgress } = useScroll();
  const progressBarScaleX = useSpring(scrollYProgress, {
    stiffness: 120,
    damping: 30,
    restDelta: 0.001,
  });
  const scaleX = shouldReduceMotion ? scrollYProgress : progressBarScaleX;

  // Normalized 0 -> 1 scroll ratio between 0px and 120px scroll
  const rawNavProgress = useTransform(scrollY, [0, 120], [0, 1]);
  const smoothNavProgress = useSpring(rawNavProgress, {
    stiffness: 260,
    damping: 32,
    mass: 0.7,
    restDelta: 0.001,
  });
  const navT = shouldReduceMotion ? rawNavProgress : smoothNavProgress;

  // Glassmorphic pill visual tokens tied smoothly to scroll
  const navBg = useTransform(
    navT,
    [0, 1],
    ["rgba(9, 9, 11, 0.42)", "rgba(12, 12, 18, 0.84)"]
  );
  const navBlur = useTransform(
    navT,
    [0, 1],
    ["blur(12px) saturate(140%)", "blur(24px) saturate(180%)"]
  );
  const navBorder = useTransform(
    navT,
    [0, 1],
    ["rgba(255, 255, 255, 0.05)", "rgba(255, 255, 255, 0.14)"]
  );
  const navRadius = useTransform(navT, [0, 1], ["20px", "36px"]);
  const navShadow = useTransform(
    navT,
    [0, 1],
    [
      "0 4px 20px rgba(0, 0, 0, 0.25)",
      "0 18px 44px -10px rgba(0, 0, 0, 0.78), 0 0 28px -6px rgba(147, 51, 234, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.12)",
    ]
  );

  const pillStyle: NavbarPillStyle = {
    "--nav-t": navT,
    backgroundColor: navBg,
    backdropFilter: navBlur,
    WebkitBackdropFilter: navBlur,
    borderColor: navBorder,
    borderRadius: navRadius,
    boxShadow: navShadow,
    borderWidth: "1px",
    borderStyle: "solid",
  };

  return (
    <>
      {/* Scroll progress bar */}
      <motion.div
        className="fixed top-0 left-0 right-0 h-[2px] z-[100] origin-left"
        style={{
          scaleX,
          background: "var(--primary)",
        }}
      />

      <div className="fixed top-3 sm:top-5 left-0 right-0 z-50 flex justify-center px-3 sm:px-4 pointer-events-none md:pr-[15px]">
        <motion.header
          initial={shouldReduceMotion ? false : { y: -72, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={
            shouldReduceMotion
              ? { duration: 0 }
              : { duration: 0.7, ease: [0.22, 1, 0.36, 1], delay: 0.15 }
          }
          className="w-full pointer-events-auto flex justify-center"
        >
          {/* Animated glass pill tied smoothly to scroll */}
          <motion.div
            className="navbar-pill mx-auto overflow-visible flex items-center justify-between gap-2"
            style={pillStyle}
          >
            {/* Logo */}
            <Link
              href="/"
              className="flex items-center gap-2 sm:gap-2.5 group flex-shrink-0 z-50 relative min-w-0"
            >
              <Image
                src="/logo/navbarlogo.png"
                alt="Connect Club Logo"
                width={120}
                height={32}
                priority
                className="h-7 sm:h-8 w-auto object-contain brightness-0 invert transition-transform duration-300 group-hover:scale-105"
              />
              <div className="hidden sm:flex items-baseline">
                <span className="font-black text-xl tracking-tighter text-white group-hover:text-white transition-colors">
                  Connect
                </span>
                <span className="text-secondary font-black text-xl leading-none ml-1.5">
                  Club
                </span>
                <motion.span
                  animate={shouldReduceMotion ? undefined : { opacity: [1, 0.4, 1] }}
                  transition={
                    shouldReduceMotion
                      ? undefined
                      : { duration: 2.5, repeat: Infinity, ease: "easeInOut" }
                  }
                  className="text-secondary font-black text-xl leading-none"
                >
                  .
                </motion.span>
              </div>
            </Link>

            {/* Desktop Nav */}
            <nav className="hidden lg:flex items-center gap-5 xl:gap-6">
              {navLinks.map((link) => (
                <Link
                  key={link.name}
                  href={link.href}
                  className={cn(
                    "relative py-1 text-[11px] xl:text-[12px] font-display font-black uppercase tracking-wider transition-colors duration-300 group whitespace-nowrap",
                    pathname === link.href
                      ? "text-white"
                      : "text-white/60 hover:text-white"
                  )}
                >
                  <span className="relative z-10">{link.name}</span>
                  <span
                    className={cn(
                      "absolute -bottom-1 left-0 h-[2px] bg-primary transition-all duration-300 z-0",
                      pathname === link.href ? "w-full" : "w-0 group-hover:w-full"
                    )}
                  />
                </Link>
              ))}
            </nav>

            {/* CTA + hamburger */}
            <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
              <div className="hidden lg:block">
                <CTAButton
                  href="/connect-ai"
                  variant="primary"
                  size="sm"
                  icon={<Sparkles className="w-3.5 h-3.5 text-current" />}
                  iconPosition="left"
                >
                  Connect AI
                </CTAButton>
              </div>

              <ProfileButton />

              <button
                type="button"
                className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-white/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                onClick={() => setOpenPathname(mobileOpen ? null : pathname)}
                aria-label="Toggle menu"
                aria-expanded={mobileOpen}
              >
                <AnimatePresence mode="wait" initial={false}>
                  {mobileOpen ? (
                    <motion.span
                      key="x"
                      initial={shouldReduceMotion ? false : { rotate: -90, scale: 0.5, opacity: 0 }}
                      animate={{ rotate: 0, scale: 1, opacity: 1 }}
                      exit={shouldReduceMotion ? undefined : { rotate: 90, scale: 0.5, opacity: 0 }}
                      transition={{ duration: shouldReduceMotion ? 0 : 0.2 }}
                    >
                      <X className="w-5 h-5" />
                    </motion.span>
                  ) : (
                    <motion.span
                      key="m"
                      initial={shouldReduceMotion ? false : { rotate: 90, scale: 0.5, opacity: 0 }}
                      animate={{ rotate: 0, scale: 1, opacity: 1 }}
                      exit={shouldReduceMotion ? undefined : { rotate: -90, scale: 0.5, opacity: 0 }}
                      transition={{ duration: shouldReduceMotion ? 0 : 0.2 }}
                    >
                      <Menu className="w-5 h-5" />
                    </motion.span>
                  )}
                </AnimatePresence>
              </button>
            </div>
          </motion.div>
        </motion.header>
      </div>

      {/* Mobile dropdown */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed top-[76px] sm:top-[88px] inset-x-3 sm:inset-x-4 z-40 flex justify-center pointer-events-none">
            <motion.div
              initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, height: 0, y: -10 }}
              animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, height: "auto", y: 0 }}
              exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, height: 0, y: -10 }}
              transition={{ duration: shouldReduceMotion ? 0 : 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="w-full overflow-hidden pointer-events-auto"
              style={{ maxWidth: "750px" }}
            >
              <div className="p-3 max-h-[calc(100svh-96px)] overflow-y-auto flex flex-col gap-1 bg-[rgba(12,12,14,0.98)] backdrop-blur-3xl rounded-2xl border border-white/10 shadow-2xl">
                {navLinks.map((link, i) => (
                  <motion.div
                    key={link.name}
                    initial={shouldReduceMotion ? false : { opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={
                      shouldReduceMotion ? { duration: 0 } : { delay: i * 0.05 + 0.1 }
                    }
                  >
                    <Link
                      href={link.href}
                      onClick={() => setOpenPathname(null)}
                      className={cn(
                        "flex items-center min-h-[44px] px-4 py-2.5 rounded-xl text-[14px] font-display font-black italic uppercase tracking-widest transition-all",
                        pathname === link.href
                          ? "text-white bg-white/10 border border-white/10"
                          : "text-white/60 hover:text-white hover:bg-white/5"
                      )}
                    >
                      {link.name}
                    </Link>
                  </motion.div>
                ))}
                <div className="p-2 mt-2 border-t border-white/10 flex flex-col gap-2">
                  <CTAButton
                    href="/connect-ai"
                    variant="primary"
                    size="md"
                    fullWidth
                    icon={<Sparkles className="w-4 h-4 text-current" />}
                    iconPosition="left"
                  >
                    Connect AI
                  </CTAButton>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
