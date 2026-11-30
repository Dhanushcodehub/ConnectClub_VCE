"use client";

import { useState, useEffect } from "react";
import { signInWithEmailAndPassword, sendPasswordResetEmail } from "firebase/auth";
import { auth, isFirebaseConfigured } from "@/lib/firebase/config";
import { useRouter } from "next/navigation";
import { Loader2, ArrowRight, ArrowLeft, Sparkles, Users, Shield, CheckCircle2 } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "@/lib/contexts/AuthContext";
import Link from "next/link";
import AuthPasswordInput from "@/components/auth/AuthPasswordInput";

export default function MemberLoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Forgot Password state
  const [view, setView] = useState<"login" | "reset">("login");
  const [resetSuccess, setResetSuccess] = useState("");
  const [resetError, setResetError] = useState("");
  const [resetLoading, setResetLoading] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  const router = useRouter();
  const { user, loading: authLoading } = useAuth();

  useEffect(() => {
    if (!authLoading && user) {
      router.push("/member/dashboard");
    }
  }, [user, authLoading, router]);

  // Resend cooldown timer
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      if (!isFirebaseConfigured || !auth) {
        throw new Error("Authentication is not configured.");
      }
      await signInWithEmailAndPassword(auth, email.trim(), password);
      // AuthContext will handle the redirect after sign-in
    } catch (err: unknown) {
      console.error(err);
      setError("Invalid email or password. Please try again.");
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (resetLoading || cooldown > 0) return;
    setResetError("");
    setResetSuccess("");

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setResetError("Please enter your email address.");
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      setResetError("Please enter a valid email address.");
      return;
    }

    setResetLoading(true);

    try {
      if (!isFirebaseConfigured || !auth) {
        const cfgErr = new Error("Authentication is not configured. Missing Firebase environment variables.");
        (cfgErr as Error & { code?: string }).code = "auth/configuration-not-found";
        throw cfgErr;
      }
      await sendPasswordResetEmail(auth, cleanEmail);
      setResetSuccess(
        "Password reset instructions have been sent if an account exists with this email address. Please check your inbox and spam folder."
      );
      setCooldown(60);
    } catch (err: unknown) {
      console.error("Password reset error:", err);
      const code = (err as { code?: string })?.code;
      if (code === "auth/user-not-found") {
        // Generic success for security to prevent user enumeration
        setResetSuccess(
          "Password reset instructions have been sent if an account exists with this email address. Please check your inbox and spam folder."
        );
        setCooldown(60);
      } else if (code === "auth/invalid-email") {
        setResetError("Please enter a valid email address.");
      } else if (code === "auth/missing-email") {
        setResetError("Please enter your email address.");
      } else if (code === "auth/too-many-requests") {
        setResetError("Too many requests. Please wait a moment before trying again.");
      } else if (code === "auth/network-request-failed") {
        setResetError("Network error. Please check your internet connection.");
      } else if (code === "auth/configuration-not-found") {
        setResetError("Authentication is not configured. Missing Firebase environment variables.");
      } else {
        setResetError("An error occurred while sending the reset link. Please try again.");
      }
    } finally {
      setResetLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#07080e] flex flex-col lg:flex-row relative overflow-hidden font-sans">
      {/* Ambient background glows */}
      <div className="absolute top-1/4 -right-24 w-80 sm:w-96 h-80 sm:h-96 bg-blue-600/10 rounded-full blur-[128px] pointer-events-none" />
      <div className="absolute bottom-1/4 -left-24 w-80 sm:w-96 h-80 sm:h-96 bg-primary/15 rounded-full blur-[128px] pointer-events-none" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(59,130,246,0.1),rgba(255,255,255,0))] pointer-events-none" />

      {/* Left Side - Member Branding (Desktop/Large Screens) */}
      <div className="hidden lg:flex lg:w-1/2 relative flex-col justify-between p-10 xl:p-14 2xl:p-16 border-r border-white/5 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-bl from-blue-900/20 via-[#07080e] to-primary/10 pointer-events-none" />

        {/* Logo */}
        <div className="relative z-10">
          <Link href="/" className="inline-block focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-xl">
            <img
              src="/logo/logo-transparent.png"
              alt="Connect Club"
              className="h-20 xl:h-24 w-auto object-contain brightness-0 invert"
            />
          </Link>
        </div>

        {/* Member messaging */}
        <div className="relative z-10 max-w-lg my-auto py-8">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <div className="inline-flex items-center space-x-2 px-3 py-1 bg-white/5 border border-white/10 rounded-full text-xs font-semibold text-white/80 mb-6 backdrop-blur-md">
              <Users className="w-3.5 h-3.5 text-blue-400" />
              <span className="tracking-wide">Member Operations Portal</span>
            </div>

            <h1 className="text-4xl xl:text-5xl 2xl:text-6xl font-black font-heading text-white leading-[1.12] tracking-tight mb-5">
              Welcome to the{" "}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 via-purple-300 to-primary">
                Inner Circle.
              </span>
            </h1>

            <p className="text-base text-white/60 leading-relaxed max-w-md mb-8">
              Sign in to collaborate on upcoming hackathons, oversee participant operations, coordinate working teams, and manage club documentation.
            </p>

            <div className="grid grid-cols-2 gap-3.5 pt-2">
              <div className="flex items-center space-x-2.5 p-3 rounded-xl bg-white/[0.02] border border-white/5">
                <Users className="w-4 h-4 text-blue-400 shrink-0" />
                <span className="text-xs font-medium text-white/75 truncate">Committee Workspaces</span>
              </div>
              <div className="flex items-center space-x-2.5 p-3 rounded-xl bg-white/[0.02] border border-white/5">
                <Shield className="w-4 h-4 text-primary shrink-0" />
                <span className="text-xs font-medium text-white/75 truncate">Event Operations Hub</span>
              </div>
            </div>
          </motion.div>
        </div>

        {/* Left Footer */}
        <div className="relative z-10 flex items-center space-x-2 text-xs font-medium text-white/40">
          <Sparkles className="w-3.5 h-3.5 text-blue-400" />
          <span>Empowering student leaders at Vardhaman College of Engineering</span>
        </div>
      </div>

      {/* Right Side - Login / Password Reset Card */}
      <div className="w-full lg:w-1/2 flex items-center justify-center min-h-screen py-8 sm:py-12 md:py-16 px-4 sm:px-6 md:px-10 relative z-10">
        <div className="w-full max-w-[420px] sm:max-w-[440px] md:max-w-[460px]">
          {/* Mobile / Tablet Header with Brand Logo */}
          <div className="lg:hidden flex flex-col items-center text-center mb-6 sm:mb-8">
            <Link href="/" className="inline-block mb-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-xl">
              <img
                src="/logo/logo-transparent.png"
                alt="Connect Club"
                className="h-16 sm:h-20 w-auto object-contain brightness-0 invert"
              />
            </Link>
            <div className="inline-flex items-center space-x-2 px-2.5 py-0.5 bg-blue-500/10 border border-blue-500/20 rounded-full text-[10px] font-bold text-blue-400 uppercase tracking-widest mb-1.5">
              <Users className="w-3 h-3" />
              <span>Member Portal</span>
            </div>
          </div>

          {/* Glassmorphic Auth Card */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="bg-[#0c0d15]/85 backdrop-blur-2xl border border-white/10 rounded-2xl sm:rounded-3xl p-6 sm:p-8 md:p-10 shadow-2xl relative overflow-hidden group hover:border-white/15 transition-all duration-300"
          >
            {/* Top gradient accent line */}
            <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-blue-500 to-transparent opacity-60 group-hover:opacity-100 transition-opacity" />

            <AnimatePresence mode="wait">
              {view === "login" ? (
                <motion.div
                  key="login-view"
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 10 }}
                  transition={{ duration: 0.2 }}
                >
                  <div className="mb-6 sm:mb-8">
                    <h2 className="text-2xl sm:text-3xl font-black font-heading text-white tracking-tight mb-2">
                      Member Login
                    </h2>
                    <p className="text-white/55 text-xs sm:text-sm font-normal">
                      Sign in to access your operations dashboard
                    </p>
                  </div>

                  {error && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="mb-5 p-3.5 bg-red-500/10 border border-red-500/25 text-red-400 rounded-xl text-xs sm:text-sm font-medium flex items-start gap-2.5"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-red-400 mt-1.5 shrink-0" />
                      <span className="flex-1 leading-snug">{error}</span>
                    </motion.div>
                  )}

                  <form onSubmit={handleLogin} className="space-y-4 sm:space-y-4.5">
                    {/* Club Email */}
                    <div className="space-y-1.5">
                      <label
                        htmlFor="member-email"
                        className="block text-[11px] font-bold uppercase tracking-wider text-white/50 ml-0.5"
                      >
                        Club Email
                      </label>
                      <input
                        id="member-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full bg-black/50 border border-white/10 rounded-xl sm:rounded-2xl px-4 sm:px-5 py-3 sm:py-3.5 text-white placeholder-white/20 text-sm font-medium focus:outline-none focus:border-blue-500 focus:bg-white/[0.04] focus:ring-2 focus:ring-blue-500/40 transition-all duration-200"
                        placeholder="member@connectclub.com"
                      />
                    </div>

                    {/* Password with Visibility Toggle */}
                    <div className="space-y-1.5">
                      <label
                        htmlFor="member-password"
                        className="block text-[11px] font-bold uppercase tracking-wider text-white/50 ml-0.5"
                      >
                        Password
                      </label>
                      <AuthPasswordInput
                        id="member-password"
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••••••"
                      />
                      <div className="flex justify-end pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setView("reset");
                            setError("");
                            setResetError("");
                            setResetSuccess("");
                          }}
                          className="text-xs font-semibold text-purple-400 hover:text-purple-300 transition-colors focus:outline-none focus-visible:underline py-0.5 cursor-pointer"
                        >
                          Forgot Password?
                        </button>
                      </div>
                    </div>

                    {/* Submit Button */}
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full min-h-[46px] sm:min-h-[50px] bg-primary hover:bg-primary/90 text-white font-bold py-3 sm:py-3.5 px-5 rounded-xl sm:rounded-2xl transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center mt-5 shadow-[0_0_24px_rgba(147,51,234,0.35)] hover:shadow-[0_0_32px_rgba(147,51,234,0.5)] active:scale-[0.99] uppercase tracking-wider text-xs group/btn cursor-pointer"
                    >
                      {loading ? (
                        <Loader2 className="w-5 h-5 animate-spin" />
                      ) : (
                        <>
                          <span>Sign In</span>
                          <ArrowRight className="w-4 h-4 ml-2 group-hover/btn:translate-x-1 transition-transform duration-200" />
                        </>
                      )}
                    </button>
                  </form>
                </motion.div>
              ) : (
                <motion.div
                  key="reset-view"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  transition={{ duration: 0.2 }}
                >
                  <div className="mb-6 sm:mb-8">
                    <h2 className="text-2xl sm:text-3xl font-black font-heading text-white tracking-tight mb-2">
                      Reset Your Password
                    </h2>
                    <p className="text-white/55 text-xs sm:text-sm font-normal">
                      Enter your registered club email address and we&apos;ll send you a password reset link.
                    </p>
                  </div>

                  {resetError && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="mb-5 p-3.5 bg-red-500/10 border border-red-500/25 text-red-400 rounded-xl text-xs sm:text-sm font-medium flex items-start gap-2.5"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-red-400 mt-1.5 shrink-0" />
                      <span className="flex-1 leading-snug">{resetError}</span>
                    </motion.div>
                  )}

                  {resetSuccess && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="mb-5 p-3.5 bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 rounded-xl text-xs sm:text-sm font-medium flex items-start gap-2.5"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                      <span className="flex-1 leading-snug">{resetSuccess}</span>
                    </motion.div>
                  )}

                  <form onSubmit={handleResetPassword} className="space-y-4 sm:space-y-4.5">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="reset-member-email"
                        className="block text-[11px] font-bold uppercase tracking-wider text-white/50 ml-0.5"
                      >
                        Club Email
                      </label>
                      <input
                        id="reset-member-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full bg-black/50 border border-white/10 rounded-xl sm:rounded-2xl px-4 sm:px-5 py-3 sm:py-3.5 text-white placeholder-white/20 text-sm font-medium focus:outline-none focus:border-purple-500 focus:bg-white/[0.04] focus:ring-2 focus:ring-purple-500/40 transition-all duration-200"
                        placeholder="member@connectclub.com"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={resetLoading || cooldown > 0}
                      className="w-full min-h-[46px] sm:min-h-[50px] bg-primary hover:bg-primary/90 text-white font-bold py-3 sm:py-3.5 px-5 rounded-xl sm:rounded-2xl transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center mt-6 shadow-[0_0_24px_rgba(147,51,234,0.35)] hover:shadow-[0_0_32px_rgba(147,51,234,0.5)] active:scale-[0.99] uppercase tracking-wider text-xs group/btn cursor-pointer"
                    >
                      {resetLoading ? (
                        <Loader2 className="w-5 h-5 animate-spin" />
                      ) : cooldown > 0 ? (
                        `Resend Link in ${cooldown}s`
                      ) : (
                        <>
                          <span>Send Reset Link</span>
                          <ArrowRight className="w-4 h-4 ml-2 group-hover/btn:translate-x-1 transition-transform duration-200" />
                        </>
                      )}
                    </button>

                    <div className="text-center pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setView("login");
                          setError("");
                          setResetError("");
                          setResetSuccess("");
                        }}
                        className="inline-flex items-center text-xs font-semibold text-white/50 hover:text-white transition-colors focus:outline-none focus-visible:underline min-h-[36px] px-3 rounded-lg"
                      >
                        <ArrowLeft className="w-3.5 h-3.5 mr-1.5" />
                        <span>Back to Login</span>
                      </button>
                    </div>
                  </form>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>

          {/* Footer note */}
          <div className="mt-6 sm:mt-8 text-center flex items-center justify-center gap-2 text-white/30 text-[10px] font-bold uppercase tracking-[0.2em]">
            <Sparkles className="w-3 h-3 text-blue-400" />
            <span>Connect Club Working Teams</span>
          </div>
        </div>
      </div>
    </div>
  );
}
