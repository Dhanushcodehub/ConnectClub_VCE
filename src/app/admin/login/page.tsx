"use client";

import { useState } from "react";
import { sendPasswordResetEmail, signInWithEmailAndPassword, signOut, User } from "firebase/auth";
import { auth, db } from "@/lib/firebase/config";
import { collection, addDoc } from "firebase/firestore";
import { useRouter } from "next/navigation";
import { Loader2, Lock, ShieldCheck, ArrowRight, ArrowLeft, Terminal, ShieldAlert, KeyRound, CheckCircle2 } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { getFirebaseErrorMessage } from "@/lib/utils";
import Link from "next/link";
import AuthPasswordInput from "@/components/auth/AuthPasswordInput";

export default function AdminLoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryEmail, setRecoveryEmail] = useState("");
  const [recoveryMessage, setRecoveryMessage] = useState("");

  const [requires2FA, setRequires2FA] = useState(false);
  const [totpCode, setTotpCode] = useState("");
  const [otpValues, setOtpValues] = useState(["", "", "", "", "", ""]);
  const [tempUser, setTempUser] = useState<User | null>(null);

  const router = useRouter();

  const logLoginHistory = async (user: User) => {
    try {
      await addDoc(collection(db, "loginHistory"), {
        uid: user.uid,
        email: user.email,
        timestamp: new Date().toISOString(),
        userAgent: navigator.userAgent,
      });
    } catch (e) {
      console.error("Failed to log history", e);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const userCredential = await signInWithEmailAndPassword(auth, email.trim(), password);
      const user = userCredential.user;
      const idToken = await user.getIdToken(true);

      const statusRes = await fetch("/api/admin/2fa", {
        headers: { Authorization: `Bearer ${idToken}` },
      });

      if (!statusRes.ok) {
        await signOut(auth).catch(() => {});
        const data = await statusRes.json().catch(() => ({}));
        throw new Error(data.error || "This account does not have administrator access.");
      }

      const statusData = await statusRes.json();
      if (statusData.twoFactorEnabled && !statusData.verified) {
        setTempUser(user);
        setRequires2FA(true);
        setLoading(false);
        return;
      }

      if (typeof window !== "undefined") {
        sessionStorage.setItem("2fa_verified", "true");
      }
      await logLoginHistory(user);
      router.push("/admin");
    } catch (err: unknown) {
      console.error(err);
      setError(getFirebaseErrorMessage(err));
      setLoading(false);
    }
  };

  const handlePasswordRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setRecoveryMessage("");
    setLoading(true);

    try {
      const targetEmail = (recoveryEmail || email).trim().toLowerCase();
      if (!targetEmail) {
        setError("Please enter your admin email address.");
        setLoading(false);
        return;
      }
      await sendPasswordResetEmail(auth, targetEmail);
      setRecoveryMessage("If this account is registered, a password-reset email has been sent. Check your inbox.");
      setRecoveryEmail("");
    } catch (err: unknown) {
      console.error(err);
      setError(getFirebaseErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const handle2FAVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tempUser) return;
    setError("");
    setLoading(true);

    try {
      const idToken = await tempUser.getIdToken();
      const res = await fetch("/api/admin/2fa", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ action: "verify", token: totpCode }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "Invalid code. Please try again.");
        setLoading(false);
        return;
      }

      if (typeof window !== "undefined") {
        sessionStorage.setItem("2fa_verified", "true");
      }
      await logLoginHistory(tempUser);
      router.push("/admin");
    } catch {
      setError("Verification failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleCancel2FA = async () => {
    await signOut(auth);
    setRequires2FA(false);
    setTotpCode("");
    setOtpValues(["", "", "", "", "", ""]);
    setTempUser(null);
    setError("");
  };

  const handleOtpChange = (index: number, value: string) => {
    if (!/^\d*$/.test(value)) return;

    const newOtpValues = [...otpValues];
    newOtpValues[index] = value;
    setOtpValues(newOtpValues);
    setTotpCode(newOtpValues.join(""));

    // Auto-focus next input
    if (value && index < 5) {
      const nextInput = document.getElementById(`otp-input-${index + 1}`);
      nextInput?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !otpValues[index] && index > 0) {
      const prevInput = document.getElementById(`otp-input-${index - 1}`);
      prevInput?.focus();
    } else if (e.key === "ArrowLeft" && index > 0) {
      const prevInput = document.getElementById(`otp-input-${index - 1}`);
      prevInput?.focus();
    } else if (e.key === "ArrowRight" && index < 5) {
      const nextInput = document.getElementById(`otp-input-${index + 1}`);
      nextInput?.focus();
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const pastedData = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pastedData) return;

    const newOtpValues = [...otpValues];
    for (let i = 0; i < pastedData.length; i++) {
      newOtpValues[i] = pastedData[i];
    }
    setOtpValues(newOtpValues);
    setTotpCode(newOtpValues.join(""));

    const nextIndex = Math.min(pastedData.length, 5);
    const nextInput = document.getElementById(`otp-input-${nextIndex}`);
    nextInput?.focus();
  };

  return (
    <div className="min-h-screen w-full bg-[#07080e] flex flex-col lg:flex-row relative overflow-hidden font-sans">
      {/* Ambient background glows */}
      <div className="absolute top-1/4 -right-24 w-80 sm:w-96 h-80 sm:h-96 bg-purple-600/10 rounded-full blur-[128px] pointer-events-none" />
      <div className="absolute bottom-1/4 -left-24 w-80 sm:w-96 h-80 sm:h-96 bg-primary/20 rounded-full blur-[128px] pointer-events-none" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(168,85,247,0.1),rgba(255,255,255,0))] pointer-events-none" />

      {/* Left Side - Admin Branding (Desktop/Large screens) */}
      <div className="hidden lg:flex lg:w-1/2 relative flex-col justify-between p-10 xl:p-14 2xl:p-16 border-r border-white/5 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-primary/10 via-transparent to-purple-950/20 pointer-events-none" />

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

        {/* System Administration Messaging */}
        <div className="relative z-10 max-w-lg my-auto py-8">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <div className="inline-flex items-center space-x-2 px-3 py-1 bg-white/5 border border-white/10 rounded-full text-xs font-semibold text-white/80 mb-6 backdrop-blur-md">
              <Terminal className="w-3.5 h-3.5 text-primary" />
              <span className="tracking-wide">Connect OS Administration</span>
            </div>

            <h1 className="text-4xl xl:text-5xl 2xl:text-6xl font-black font-heading text-white leading-[1.12] tracking-tight mb-5">
              Command Center{" "}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary via-purple-300 to-indigo-400">
                Security
              </span>
            </h1>

            <p className="text-base text-white/60 leading-relaxed max-w-md mb-8">
              Authorized access point for executive administrators. Manage events, evaluate member submissions, dispatch notifications, and oversee database integrity.
            </p>

            <div className="grid grid-cols-2 gap-3.5 pt-2">
              <div className="flex items-center space-x-2.5 p-3 rounded-xl bg-white/[0.02] border border-white/5">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="text-xs font-medium text-white/75 truncate">2FA Hardware/TOTP</span>
              </div>
              <div className="flex items-center space-x-2.5 p-3 rounded-xl bg-white/[0.02] border border-white/5">
                <KeyRound className="w-4 h-4 text-primary shrink-0" />
                <span className="text-xs font-medium text-white/75 truncate">Audit Logging & RBAC</span>
              </div>
            </div>
          </motion.div>
        </div>

        {/* Left Footer */}
        <div className="relative z-10 flex items-center space-x-2 text-xs font-medium text-white/40">
          <ShieldAlert className="w-3.5 h-3.5 text-emerald-400" />
          <span>Encrypted Session • Vardhaman College of Engineering</span>
        </div>
      </div>

      {/* Right Side - Login / 2FA / Password Reset Card */}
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
              <Terminal className="w-3 h-3" />
              <span>Admin Portal</span>
            </div>
          </div>

          {/* Glassmorphic Auth Card */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="bg-[#0c0d15]/85 backdrop-blur-2xl border border-white/10 rounded-2xl sm:rounded-3xl p-6 sm:p-8 md:p-10 shadow-2xl relative overflow-hidden group hover:border-white/15 transition-all duration-300"
          >
            {/* Top accent line */}
            <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-primary to-transparent opacity-60 group-hover:opacity-100 transition-opacity" />

            <AnimatePresence mode="wait">
              {!requires2FA ? (
                !recoveryOpen ? (
                  <motion.div
                    key="login-view"
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 10 }}
                    transition={{ duration: 0.2 }}
                  >
                    <div className="mb-6 sm:mb-8">
                      <h2 className="text-2xl sm:text-3xl font-black font-heading text-white tracking-tight mb-2">
                        Admin Portal
                      </h2>
                      <p className="text-white/55 text-xs sm:text-sm font-normal">
                        Authenticate with administrator credentials
                      </p>
                    </div>

                    {error && (
                      <motion.div
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="mb-5 p-3.5 bg-red-500/10 border border-red-500/25 text-red-400 rounded-xl text-xs sm:text-sm font-medium flex items-start gap-2.5"
                      >
                        <ShieldAlert className="w-4 h-4 text-red-400 mt-0.5 shrink-0" />
                        <span className="flex-1 leading-snug">{error}</span>
                      </motion.div>
                    )}

                    <form onSubmit={handleLogin} className="space-y-4 sm:space-y-4.5">
                      {/* Email Field */}
                      <div className="space-y-1.5">
                        <label
                          htmlFor="admin-email"
                          className="block text-[11px] font-bold uppercase tracking-wider text-white/50 ml-0.5"
                        >
                          Email Address
                        </label>
                        <input
                          id="admin-email"
                          type="email"
                          required
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          className="w-full bg-black/50 border border-white/10 rounded-xl sm:rounded-2xl px-4 sm:px-5 py-3 sm:py-3.5 text-white placeholder-white/20 text-sm font-medium focus:outline-none focus:border-primary focus:bg-white/[0.04] focus:ring-2 focus:ring-primary/40 transition-all duration-200"
                          placeholder="admin@connectclubvce.in"
                        />
                      </div>

                      {/* Password Field with Visibility Toggle */}
                      <div className="space-y-1.5">
                        <label
                          htmlFor="admin-password"
                          className="block text-[11px] font-bold uppercase tracking-wider text-white/50 ml-0.5"
                        >
                          Password
                        </label>
                        <AuthPasswordInput
                          id="admin-password"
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
                        className="w-full min-h-[46px] sm:min-h-[50px] bg-white text-black hover:bg-white/90 font-bold py-3 sm:py-3.5 px-5 rounded-xl sm:rounded-2xl transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center mt-5 shadow-[0_0_20px_rgba(255,255,255,0.2)] hover:shadow-[0_0_28px_rgba(255,255,255,0.35)] active:scale-[0.99] uppercase tracking-wider text-xs group/btn cursor-pointer"
                      >
                        {loading ? (
                          <Loader2 className="w-5 h-5 animate-spin" />
                        ) : (
                          <>
                            <span>Authenticate</span>
                            <ArrowRight className="w-4 h-4 ml-2 group-hover/btn:translate-x-1 transition-transform duration-200" />
                          </>
                        )}
                      </button>
                    </form>
                  </motion.div>
                ) : (
                  <motion.div
                    key="recovery-view"
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    transition={{ duration: 0.2 }}
                  >
                    <div className="mb-6 sm:mb-8">
                      <div className="w-10 h-10 rounded-xl bg-primary/15 border border-primary/25 flex items-center justify-center text-primary mb-3">
                        <KeyRound className="w-5 h-5" />
                      </div>
                      <h2 className="text-2xl sm:text-3xl font-black font-heading text-white tracking-tight mb-2">
                        Recover Account
                      </h2>
                      <p className="text-white/55 text-xs sm:text-sm font-normal">
                        Enter your registered administrator email to receive a password reset link.
                      </p>
                    </div>

                    {error && (
                      <div className="mb-5 p-3.5 bg-red-500/10 border border-red-500/25 text-red-400 rounded-xl text-xs sm:text-sm font-medium flex items-start gap-2.5">
                        <ShieldAlert className="w-4 h-4 text-red-400 mt-0.5 shrink-0" />
                        <span className="flex-1 leading-snug">{error}</span>
                      </div>
                    )}

                    {recoveryMessage && (
                      <div className="mb-5 p-3.5 bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 rounded-xl text-xs sm:text-sm font-medium flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                        <span className="flex-1 leading-snug">{recoveryMessage}</span>
                      </div>
                    )}

                    <form onSubmit={handlePasswordRecovery} className="space-y-4 sm:space-y-4.5">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="admin-recovery-email"
                          className="block text-[11px] font-bold uppercase tracking-wider text-white/50 ml-0.5"
                        >
                          Admin Email Address
                        </label>
                        <input
                          id="admin-recovery-email"
                          type="email"
                          required
                          autoComplete="email"
                          value={recoveryEmail}
                          onChange={(e) => setRecoveryEmail(e.target.value)}
                          className="w-full bg-black/50 border border-white/10 rounded-xl sm:rounded-2xl px-4 sm:px-5 py-3 sm:py-3.5 text-white placeholder-white/20 text-sm font-medium focus:outline-none focus:border-primary focus:bg-white/[0.04] focus:ring-2 focus:ring-primary/40 transition-all duration-200"
                          placeholder="admin@connectclubvce.in"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={loading || !recoveryEmail.trim()}
                        className="w-full min-h-[46px] sm:min-h-[50px] bg-primary hover:bg-primary/90 text-white font-bold py-3 sm:py-3.5 px-5 rounded-xl sm:rounded-2xl transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center uppercase tracking-wider text-xs shadow-md active:scale-[0.99] cursor-pointer"
                      >
                        {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : "Send Reset Link"}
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
                )
              ) : (
                <motion.div
                  key="2fa-view"
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.25 }}
                >
                  <div className="flex flex-col items-center mb-6 sm:mb-8 text-center">
                    <div className="w-14 h-14 sm:w-16 sm:h-16 bg-emerald-500/10 border border-emerald-500/25 rounded-2xl flex items-center justify-center mb-4 shadow-[0_0_25px_rgba(16,185,129,0.2)]">
                      <Lock className="w-6 h-6 sm:w-7 sm:h-7 text-emerald-400" />
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-black font-heading text-white tracking-tight">
                      Security Verification
                    </h2>
                    <p className="text-white/55 text-xs sm:text-sm mt-1.5 max-w-xs leading-relaxed">
                      Enter the 6-digit code from your authenticator app to complete sign-in.
                    </p>
                  </div>

                  {error && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="mb-5 p-3.5 bg-red-500/10 border border-red-500/25 text-red-400 rounded-xl text-xs sm:text-sm font-medium flex items-start gap-2.5"
                    >
                      <ShieldAlert className="w-4 h-4 text-red-400 mt-0.5 shrink-0" />
                      <span className="flex-1 leading-snug">{error}</span>
                    </motion.div>
                  )}

                  <form onSubmit={handle2FAVerify} className="space-y-6">
                    {/* Responsive 6-digit OTP Inputs (Adapts from 320px mobile to desktop) */}
                    <div
                      className="flex justify-center items-center gap-1.5 sm:gap-2.5"
                      onPaste={handleOtpPaste}
                    >
                      {otpValues.map((digit, idx) => (
                        <input
                          key={idx}
                          id={`otp-input-${idx}`}
                          type="text"
                          inputMode="numeric"
                          maxLength={1}
                          value={digit}
                          onChange={(e) => handleOtpChange(idx, e.target.value)}
                          onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                          aria-label={`Digit ${idx + 1} of two-factor code`}
                          className="w-10 sm:w-12 h-12 sm:h-14 bg-black/50 border border-white/10 rounded-xl text-white text-center text-xl sm:text-2xl font-bold font-mono focus:outline-none focus:border-emerald-500 focus:bg-white/[0.04] focus:ring-2 focus:ring-emerald-500/40 transition-all shadow-inner"
                          autoFocus={idx === 0}
                        />
                      ))}
                    </div>

                    <div className="flex flex-col space-y-3 pt-2">
                      <button
                        type="submit"
                        disabled={loading || totpCode.length !== 6}
                        className="w-full min-h-[46px] sm:min-h-[50px] bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 sm:py-3.5 px-5 rounded-xl sm:rounded-2xl transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center uppercase tracking-wider text-xs shadow-[0_0_20px_rgba(16,185,129,0.3)] hover:shadow-[0_0_28px_rgba(16,185,129,0.45)] active:scale-[0.99] cursor-pointer"
                      >
                        {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : "Verify & Sign In"}
                      </button>

                      <button
                        type="button"
                        onClick={handleCancel2FA}
                        disabled={loading}
                        className="w-full min-h-[44px] bg-transparent hover:bg-white/[0.05] text-white/50 hover:text-white font-medium py-2.5 px-4 rounded-xl transition-all duration-200 disabled:opacity-50 text-xs flex items-center justify-center cursor-pointer"
                      >
                        Cancel & Return
                      </button>
                    </div>
                  </form>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>

          {/* Footer note */}
          <div className="mt-6 sm:mt-8 text-center flex items-center justify-center gap-2 text-white/30 text-[10px] font-bold uppercase tracking-[0.2em]">
            <Terminal className="w-3 h-3 text-primary" />
            <span>Connect Club Operating System</span>
          </div>
        </div>
      </div>
    </div>
  );
}
