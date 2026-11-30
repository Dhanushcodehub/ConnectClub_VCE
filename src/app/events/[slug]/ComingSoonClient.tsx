"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { ArrowLeft, Bell, BellRing, Calendar, MapPin, Loader2, Sparkles } from "lucide-react";
import { db } from "@/lib/firebase/config";
import { toast } from "sonner";
import { ConnectEvent } from "@/lib/data/events";
import { useAuth } from "@/lib/contexts/AuthContext";
import { getSafeMediaUrl } from "@/lib/security/sanitizeUrl";

export default function ComingSoonClient({ event }: { event: ConnectEvent }) {
  const router = useRouter();
  const { user } = useAuth();
  const [mounted, setMounted] = useState(false);
  const [checking, setChecking] = useState(true);
  const [notified, setNotified] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);
    setMounted(true);
  }, []);

  useEffect(() => {
    let active = true;

    if (!user?.uid) {
      setNotified(false);
      setChecking(false);
      return;
    }

    setChecking(true);
    getDoc(doc(db, "event_interests", `${event.id}_${user.uid}`))
      .then((snap) => {
        if (active) setNotified(snap.exists());
      })
      .catch(() => {})
      .finally(() => {
        if (active) setChecking(false);
      });

    return () => {
      active = false;
    };
  }, [user?.uid, event.id]);

  const handleNotify = async () => {
    if (!user) {
      router.push("/u/login");
      return;
    }
    if (notified || saving) return;

    setSaving(true);
    try {
      await setDoc(
        doc(db, "event_interests", `${event.id}_${user.uid}`),
        {
          eventId: event.id,
          eventTitle: event.title,
          userId: user.uid,
          email: user.email || null,
          createdAt: serverTimestamp(),
        },
        { merge: true }
      );
      setNotified(true);
      toast.success("You're on the list! We'll notify you when this event goes live.");
    } catch (error) {
      console.error("Error saving event interest:", error);
      toast.error("Couldn't save your interest. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  if (!mounted) return null;

  return (
    <div className="min-h-screen pt-24 pb-20">
      <div className="max-w-[900px] mx-auto px-4 sm:px-6 lg:px-8">
        <Link
          href="/events"
          className="inline-flex items-center text-sm font-medium text-white/70 hover:text-white transition-colors gap-2 mb-8"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to events
        </Link>

        <div className="relative rounded-3xl overflow-hidden border border-white/[0.06] bg-[#111114] shadow-2xl">
          {event.banner && (
            <div className="relative h-48 sm:h-64 overflow-hidden">
              <div
                className="absolute inset-0 w-full h-full bg-cover bg-center blur-2xl opacity-40 scale-110 pointer-events-none"
                style={{ backgroundImage: `url(${getSafeMediaUrl(event.banner)})` }}
              />
              <img
                src={getSafeMediaUrl(event.banner)}
                alt={event.title}
                className="relative z-10 w-full h-full object-contain p-2"
              />
              <div className="absolute inset-0 z-20 bg-gradient-to-t from-[#111114] via-[#111114]/30 to-transparent" />
            </div>
          )}

          <div className="p-8 sm:p-10 text-center">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/15 border border-primary/30 text-primary text-[11px] font-bold uppercase tracking-widest">
              <Sparkles className="w-3.5 h-3.5" />
              Coming Soon
            </span>

            <h1 className="mt-5 text-3xl sm:text-4xl md:text-5xl font-display font-black text-white uppercase tracking-tight leading-[1.1]">
              {event.title}
            </h1>

            <p className="mt-4 text-white/60 text-sm sm:text-base max-w-xl mx-auto leading-relaxed">
              We&apos;re putting the finishing touches on this one. Full details, schedule and
              registrations will go live shortly.
            </p>

            <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3 text-sm text-white/70">
              {event.date && (
                <span className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                  <Calendar className="w-4 h-4 text-primary" />
                  {event.date}
                </span>
              )}
              {event.venue && (
                <span className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                  <MapPin className="w-4 h-4 text-primary" />
                  {event.venue}
                </span>
              )}
            </div>

            <div className="mt-10">
              {notified ? (
                <div className="inline-flex items-center gap-2 px-6 py-4 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 font-bold text-sm">
                  <BellRing className="w-5 h-5" />
                  You&apos;ll be notified
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleNotify}
                  disabled={saving || checking}
                  className="inline-flex items-center gap-2 px-6 py-4 rounded-xl bg-primary hover:bg-primary/90 disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold text-sm transition-all shadow-lg hover:shadow-primary/20"
                >
                  {saving ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Bell className="w-5 h-5" />
                  )}
                  Notify me when it&apos;s live
                </button>
              )}

              <p className="mt-4 text-xs text-white/40">
                {user
                  ? "We'll send a notification to your account and email."
                  : "You'll be asked to sign in first so we know where to reach you."}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
