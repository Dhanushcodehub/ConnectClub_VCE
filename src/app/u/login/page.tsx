"use client";

import { useState, useEffect, useRef } from "react";
import { signInWithEmailAndPassword, sendPasswordResetEmail } from "firebase/auth";
import { auth, isFirebaseConfigured } from "@/lib/firebase/config";
import { signInWithGooglePopup } from "@/lib/firebase/auth";
import { useRouter } from "next/navigation";
import { Loader2, ArrowRight, ArrowLeft, Sparkles, Mail, GraduationCap, Award, Calendar, CheckCircle2 } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "@/lib/contexts/AuthContext";
import OnboardingModal from "@/components/user/OnboardingModal";
import Link from "next/link";
import { getFirebaseErrorMessage } from "@/lib/utils";
import AuthPasswordInput from "@/components/auth/AuthPasswordInput";

export default function UserLoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryEmail, setRecoveryEmail] = useState("");
  const [recoveryMessage, setRecoveryMessage] = useState("");
  const [recoveryLoading, setRecoveryLoading] = useState(false);

  const router = useRouter();
  const { user, role, profile, loading: authLoading } = useAuth();
  const googleInFlightRef = useRef(false);

  const needsOnboarding = Boolean(
    !authLoading && user && user.emailVerified && role !== "member" && !profile
  );

  // onAuthStateChanged in AuthContext detects the user after auth changes.
  // This useEffect reacts to the resolved auth state and routes accordingly.
  useEffect(() => {
    if (!authLoading && user) {
      if (!user.emailVerified) {
        router.push(`/u/verify?email=${encodeURIComponent(user.email || "")}`);
      } else if (role === "member") {
        router.push("/member/dashboard");
      } else if (profile) {
        // Only push to dashboard if they actually have a profile (completed onboarding)
        router.push("/u/dashboard");
      }
    }
  }, [user, role, profile, authLoading, router]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || googleLoading) return;
    setError("");
    setLoading(true);

    try {
      if (!isFirebaseConfigured || !auth) {
        const cfgErr = new Error("Authentication is not configured.");
        (cfgErr as Error & { code?: string }).code = "auth/configuration-not-found";
        throw cfgErr;
      }
      const userCred = await signInWithEmailAndPassword(auth, email.trim(), password);
      if (!userCred.user.emailVerified) {
        await auth.signOut();
        throw new Error("Please verify your email before logging in. Check your inbox.");
      }
      // If verified, useEffect will handle routing
    } catch (err: unknown) {
      console.error(err);
      setError(getFirebaseErrorMessage(err));
      setLoading(false);
    }
  };

  const handlePasswordRecovery = async (e?: { preventDefault(): void }) => {
    e?.preventDefault();
    setError("");
    setRecoveryMessage("");
    setRecoveryLoading(true);

    try {
      if (!isFirebaseConfigured || !auth) {
        const cfgErr = new Error("Authentication is not configured.");
        (cfgErr as Error & { code?: string }).code = "auth/configuration-not-found";
        throw cfgErr;
      }
      const targetEmail = (recoveryEmail || email).trim().toLowerCase();
      if (!targetEmail) {
        setError("Please enter your registered email address.");
        setRecoveryLoading(false);
        return;
      }
      await sendPasswordResetEmail(auth, targetEmail);
      setRecoveryMessage("If this account is registered, a password-reset email has been sent. Check your inbox (and spam).");
      setRecoveryEmail("");
    } catch (err: unknown) {
      console.error(err);
      setError(getFirebaseErrorMessage(err));
    } finally {
      setRecoveryLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (googleInFlightRef.current || loading || googleLoading) return;
    googleInFlightRef.current = true;
    setError("");
    setOnboardingDismissed(false);
    setGoogleLoading(true);

    try {
      await signInWithGooglePopup();
      // Popup resolves and AuthContext + useEffect catch the new user and route them.
    } catch (err: unknown) {
      console.error(err);
      setError(getFirebaseErrorMessage(err));
    } finally {
      googleInFlightRef.current = false;
      setGoogleLoading(false);
    }
  };

  return (
    <>
      <div className="min-h-screen w-full bg-[#07080e] flex flex-col lg:flex-row relative overflow-hidden font-sans">
        {/* Ambient background glows */}
        <div className="absolute top-1/4 -right-24 w-80 sm:w-96 h-80 sm:h-96 bg-blue-600/10 rounded-full blur-[128px] pointer-events-none" />
        <div className="absolute bottom-1/4 -left-24 w-80 sm:w-96 h-80 sm:h-96 bg-primary/15 rounded-full blur-[128px] pointer-events-none" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(147,51,234,0.12),rgba(255,255,255,0))] pointer-events-none" />

        {/* Left Side - Student Community Branding (Desktop/Large screens) */}
        <div className="hidden lg:flex lg:w-1/2 relative flex-col justify-between p-10 xl:p-14 2xl:p-16 border-r border-white/5 overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-br from-primary/10 via-transparent to-blue-950/20 pointer-events-none" />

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

          {/* Value proposition & highlights */}
          <div className="relative z-10 max-w-lg my-auto py-8">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
            >
              <div className="inline-flex items-center space-x-2 px-3 py-1 bg-white/5 border border-white/10 rounded-full text-xs font-semibold text-white/80 mb-6 backdrop-blur-md">
                <GraduationCap className="w-3.5 h-3.5 text-primary" />
                <span className="tracking-wide">Student Innovation Portal</span>
              </div>

              <h1 className="text-4xl xl:text-5xl 2xl:text-6xl font-black font-heading text-white leading-[1.12] tracking-tight mb-5">
                Build the future.{" "}
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary via-purple-300 to-blue-400">
                  Together.
                </span>
              </h1>

              <p className="text-base text-white/60 leading-relaxed max-w-md mb-8">
                Access your campus innovation dashboard to discover hackathons, manage verified certificates, register for club summits, and showcase your engineering projects.
              </p>

              {/* Feature highlights */}
              <div className="grid grid-cols-2 gap-3.5 pt-2">
                <div className="flex items-center space-x-2.5 p-3 rounded-xl bg-white/[0.02] border border-white/5">
                  <Calendar className="w-4 h-4 text-primary shrink-0" />
                  <span className="text-xs font-medium text-white/75 truncate">Event Passes</span>
                </div>
                <div className="flex items-center space-x-2.5 p-3 rounded-xl bg-white/[0.02] border border-white/5">
                  <Award className="w-4 h-4 text-blue-400 shrink-0" />
                  <span className="text-xs font-medium text-white/75 truncate">Verified Certificates</span>
                </div>
              </div>
            </motion.div>
          </div>

          {/* Footer tagline */}
          <div className="relative z-10 flex items-center space-x-2 text-xs font-medium text-white/40">
            <Sparkles className="w-3.5 h-3.5 text-primary" />
            <span>Empowering students across Vardhaman College of Engineering</span>
          </div>
        </div>

        {/* Right Side - Authentication Card */}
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
              <div className="inline-flex items-center space-x-2 px-2.5 py-0.5 bg-primary/10 border border-primary/20 rounded-full text-[10px] font-bold text-primary uppercase tracking-widest mb-1.5">
                <GraduationCap className="w-3 h-3" />
                <span>Student Portal</span>
              </div>
            </div>

            {/* Main Auth Card */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4 }}
              className="bg-[#0c0d15]/85 backdrop-blur-2xl border border-white/10 rounded-2xl sm:rounded-3xl p-6 sm:p-8 md:p-10 shadow-2xl relative overflow-hidden group hover:border-white/15 transition-all duration-300"
            >
              {/* Subtle top ambient border line */}
              <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-primary to-transparent opacity-60 group-hover:opacity-100 transition-opacity" />

              <AnimatePresence mode="wait">
                {!recoveryOpen ? (
                  <motion.div
                    key="login-view"
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 10 }}
                    transition={{ duration: 0.2 }}
                  >
                    {/* Header */}
                    <div className="mb-6 sm:mb-8">
                      <h2 className="text-2xl sm:text-3xl font-black font-heading text-white tracking-tight mb-2">
                        Welcome Back
                      </h2>
                      <p className="text-white/55 text-xs sm:text-sm font-normal">
                        Sign in to access your student dashboard and registrations.
                      </p>
                    </div>

                    {/* Error Banner */}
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

                    {/* Form */}
                    <form onSubmit={handleLogin} className="space-y-4 sm:space-y-4.5">
                      {/* Email field */}
                      <div className="space-y-1.5">
                        <label
                          htmlFor="student-email"
                          className="block text-[11px] font-bold uppercase tracking-wider text-white/50 ml-0.5"
                        >
                          Email
                        </label>
                        <input
                          id="student-email"
                          type="email"
                          required
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          className="w-full bg-black/50 border border-white/10 rounded-xl sm:rounded-2xl px-4 sm:px-5 py-3 sm:py-3.5 text-white placeholder-white/20 text-sm font-medium focus:outline-none focus:border-primary focus:bg-white/[0.04] focus:ring-2 focus:ring-primary/40 transition-all duration-200"
                          placeholder="student@vardhaman.org"
                        />
                      </div>

                      {/* Password field with visibility toggle */}
                      <div className="space-y-1.5">
                        <label
                          htmlFor="student-password"
                          className="block text-[11px] font-bold uppercase tracking-wider text-white/50 ml-0.5"
                        >
                          Password
                        </label>
                        <AuthPasswordInput
                          id="student-password"
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••••••"
                        />
                        <div className="flex justify-end pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setRecoveryOpen(true);
                              setError("");
                              setRecoveryMessage("");
                              setRecoveryEmail(email);
                            }}
                            className="text-xs font-semibold text-blue-400 hover:text-blue-300 transition-colors focus:outline-none focus-visible:underline py-0.5 cursor-pointer"
                          >
                            Forgot password?
                          </button>
                        </div>
                      </div>

                      {/* Submit Button */}
                      <button
                        type="submit"
                        disabled={loading || googleLoading}
                        className="w-full min-h-[46px] sm:min-h-[50px] bg-primary hover:bg-primary/90 text-white font-bold py-3 sm:py-3.5 px-5 rounded-xl sm:rounded-2xl transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center mt-5 shadow-[0_0_24px_rgba(147,51,234,0.35)] hover:shadow-[0_0_32px_rgba(147,51,234,0.5)] active:scale-[0.99] uppercase tracking-wider text-xs group/btn cursor-pointer"
                      >
                        {loading ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <>
                            <span>Sign In</span>
                            <ArrowRight className="w-4 h-4 ml-2 group-hover/btn:translate-x-1 transition-transform duration-200" />
                          </>
                        )}
                      </button>
                    </form>

                    {/* Divider */}
                    <div className="relative my-5 sm:my-6 text-center">
                      <div className="absolute inset-0 flex items-center">
                        <div className="w-full border-t border-white/10" />
                      </div>
                      <div className="relative flex justify-center text-[10px] uppercase tracking-widest font-bold">
                        <span className="bg-[#0c0d15] px-3 text-white/40">Or continue with</span>
                      </div>
                    </div>

                    {/* Google Sign In */}
                    <button
                      type="button"
                      onClick={handleGoogleSignIn}
                      disabled={loading || googleLoading}
                      className="w-full min-h-[46px] sm:min-h-[50px] bg-white text-black hover:bg-white/90 font-bold py-3 sm:py-3.5 px-5 rounded-xl sm:rounded-2xl transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center space-x-3 uppercase tracking-wider text-xs shadow-md active:scale-[0.99] cursor-pointer"
                    >
                      {googleLoading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Connecting...</span>
                        </>
                      ) : (
                        <>
                          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                            <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                            <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                            <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
                          </svg>
                          <span>Sign in with Google</span>
                        </>
                      )}
                    </button>

                    {/* Registration Link */}
                    <div className="mt-6 sm:mt-7 text-center">
                      <p className="text-white/50 text-xs font-medium">
                        Don&apos;t have an account?{" "}
                        <Link
                          href="/u/register"
                          className="text-blue-400 hover:text-blue-300 font-semibold transition-colors underline underline-offset-4 focus:outline-none focus-visible:ring-1 focus-visible:ring-primary rounded"
                        >
                          Register here
                        </Link>
                      </p>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="recovery-view"
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    transition={{ duration: 0.2 }}
                  >
                    {/* Header */}
                    <div className="mb-6">
                      <div className="w-10 h-10 rounded-xl bg-blue-500/15 border border-blue-500/25 flex items-center justify-center text-blue-400 mb-3">
                        <Mail className="w-5 h-5" />
                      </div>
                      <h2 className="text-2xl sm:text-3xl font-black font-heading text-white tracking-tight mb-2">
                        Reset Password
                      </h2>
                      <p className="text-white/55 text-xs sm:text-sm font-normal">
                        Enter your registered college email and we&apos;ll send you a password reset link.
                      </p>
                    </div>

                    {error && (
                      <div className="mb-5 p-3.5 bg-red-500/10 border border-red-500/25 text-red-400 rounded-xl text-xs sm:text-sm font-medium flex items-start gap-2.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-red-400 mt-1.5 shrink-0" />
                        <span className="flex-1 leading-snug">{error}</span>
                      </div>
                    )}

                    {recoveryMessage && (
                      <div className="mb-5 p-3.5 bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 rounded-xl text-xs sm:text-sm font-medium flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                        <span className="flex-1 leading-snug">{recoveryMessage}</span>
                      </div>
                    )}

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handlePasswordRecovery();
                      }}
                      className="space-y-4"
                    >
                      <div className="space-y-1.5">
                        <label
                          htmlFor="recovery-email"
                          className="block text-[11px] font-bold uppercase tracking-wider text-white/50 ml-0.5"
                        >
                          Email Address
                        </label>
                        <input
                          id="recovery-email"
                          type="email"
                          required
                          autoComplete="email"
                          value={recoveryEmail}
                          onChange={(e) => setRecoveryEmail(e.target.value)}
                          className="w-full bg-black/50 border border-white/10 rounded-xl sm:rounded-2xl px-4 sm:px-5 py-3 sm:py-3.5 text-white placeholder-white/20 text-sm font-medium focus:outline-none focus:border-blue-500 focus:bg-white/[0.04] focus:ring-2 focus:ring-blue-500/40 transition-all duration-200"
                          placeholder="student@vardhaman.org"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={recoveryLoading || !recoveryEmail.trim()}
                        className="w-full min-h-[46px] sm:min-h-[50px] bg-blue-600 hover:bg-blue-500 text-white font-bold py-3 sm:py-3.5 px-5 rounded-xl sm:rounded-2xl transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center uppercase tracking-wider text-xs shadow-md active:scale-[0.99] cursor-pointer"
                      >
                        {recoveryLoading ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <>
                            <Mail className="w-4 h-4 mr-2" />
                            <span>Send Reset Link</span>
                          </>
                        )}
                      </button>

                      <div className="text-center pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            setRecoveryOpen(false);
                            setRecoveryMessage("");
                            setError("");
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

            {/* Mobile Footer built badge */}
            <div className="mt-6 sm:mt-8 text-center flex items-center justify-center gap-2 text-white/30 text-[10px] font-bold uppercase tracking-[0.2em]">
              <Sparkles className="w-3 h-3 text-primary" />
              <span>Connect Club VCE</span>
            </div>
          </div>
        </div>
      </div>

      {needsOnboarding && !onboardingDismissed && user && (
        <OnboardingModal
          isOpen={needsOnboarding && !onboardingDismissed}
          onClose={() => setOnboardingDismissed(true)}
          user={user}
        />
      )}
    </>
  );
}
