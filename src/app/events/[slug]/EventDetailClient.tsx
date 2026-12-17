"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Share2, Calendar, Clock, MapPin, ExternalLink, CheckCircle2 } from "lucide-react";
import { ConnectEvent } from "@/lib/data/events";
import type { PublishedEventGalleryResult } from "@/lib/firebase/gallery";
import { EventGallerySection } from "@/components/events/EventGallerySection";
import { useAuth } from "@/lib/contexts/AuthContext";
import { toast } from "sonner";
import { escapeHtml, getSafeHref, getSafeMediaUrl } from "@/lib/security/sanitizeUrl";

const formatText = (text?: string) => {
  if (!text) return null;
  const paragraphs = text.split(/\n\s*\n/);

  return paragraphs.map((para, i) => {
    const escaped = escapeHtml(para);
    const formatted = escaped.replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>");
    return (
      <p key={i} className="mb-4 last:mb-0" dangerouslySetInnerHTML={{ __html: formatted }} />
    );
  });
};

export default function EventDetailClient({
  event,
  eventGallery,
  googleDriveUrl,
}: {
  event: ConnectEvent;
  eventGallery?: PublishedEventGalleryResult;
  googleDriveUrl?: string | null;
}) {
  const router = useRouter();
  const { user } = useAuth();
  const [isRegistered, setIsRegistered] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);

    if (user?.uid && event?.id) {
      import("@/lib/firebase/users").then(({ checkEventRegistration }) => {
        checkEventRegistration(user.uid, event.id).then((isReg) => {
          setIsRegistered(isReg);
        });
      });
    }
  }, [user?.uid, event?.id]);

  const handleRegister = (e: React.MouseEvent) => {
    e.preventDefault();
    if (!user) {
      router.push(`/u/login`);
      return;
    }

    // If an external registration link exists, redirect there.
    // Internal registration (Firestore ticket + notification) happens ONLY
    // after the external site confirms via the sync webhook — NOT here.
    const safeRegUrl = getSafeHref(event.registrationLink, { allowRelative: true });
    if (safeRegUrl && event.registrationLink !== "#") {
      window.open(safeRegUrl, "_blank", "noopener,noreferrer");
    } else {
      // No external link yet — show info toast, do NOT auto-register
      toast.info("Registration link coming soon! Check back later.");
    }
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${event.title} | Connect Club`,
          text: `Check out ${event.title} organized by ${event.organizedBy || "Connect Club"}!`,
          url: window.location.href,
        });
      } catch (err) {
        console.error("Error sharing:", err);
      }
    } else {
      navigator.clipboard.writeText(window.location.href);
      toast.success("Link copied to clipboard!");
    }
  };

  return (
    <div className="min-h-screen pt-24 pb-20">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8">

        {/* Top Navigation Bar */}
        <div className="flex items-center justify-between mb-8">
          <button
            onClick={() => router.push("/events")}
            className="flex items-center text-sm font-medium text-white/70 hover:text-white transition-colors gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to events
          </button>

          <button
            onClick={handleShare}
            className="flex items-center text-sm font-medium text-white/70 hover:text-white transition-colors gap-2"
          >
            <Share2 className="w-4 h-4" />
            Share
          </button>
        </div>

        {/* Hero Section Split Layout */}
        <div className="flex flex-col lg:flex-row items-stretch gap-6 mb-12">

          {/* Left: Banner Image */}
          <div className="w-full lg:w-3/5 rounded-2xl overflow-hidden border border-white/5 bg-[#0A0A0C] relative aspect-[16/9] lg:aspect-auto">
            {/* Blurred backdrop to fill empty space seamlessly */}
            <div
              className="absolute inset-0 w-full h-full bg-cover bg-center blur-2xl opacity-40 scale-110 pointer-events-none"
              style={{ backgroundImage: `url(${getSafeMediaUrl(event.banner)})` }}
            />
            <img
              src={getSafeMediaUrl(event.banner)}
              alt={event.title}
              className="absolute inset-0 w-full h-full object-contain p-2 md:p-4 z-10 drop-shadow-2xl"
            />
          </div>

          {/* Right: Event Info Box */}
          <div className="w-full lg:w-2/5 rounded-2xl bg-[#111114] border border-white/[0.05] p-8 md:p-10 flex flex-col">
            <h1 className="text-3xl md:text-4xl font-display font-black text-white tracking-tight leading-tight mb-4 uppercase">
              {event.title}
            </h1>
            <p className="text-white/50 text-sm mb-8">
              Organized By <span className="text-primary font-semibold">{event.organizedBy || "Connect Club"}</span> VCE
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-auto">
              {/* Date Box */}
              <div className="bg-white/[0.02] border border-white/[0.05] rounded-xl p-4 flex flex-col gap-2">
                <div className="flex items-center gap-2 text-white/40 text-xs uppercase tracking-wider font-bold mb-1">
                  <Calendar className="w-4 h-4 text-primary" />
                  Date
                </div>
                <span className="text-white font-medium text-sm">{event.date}</span>
              </div>

              {/* Time Box */}
              {event.time && (
                <div className="bg-white/[0.02] border border-white/[0.05] rounded-xl p-4 flex flex-col gap-2">
                  <div className="flex items-center gap-2 text-white/40 text-xs uppercase tracking-wider font-bold mb-1">
                    <Clock className="w-4 h-4 text-primary" />
                    Time
                  </div>
                  <span className="text-white font-medium text-sm">{event.time}</span>
                </div>
              )}

              {/* Location Box */}
              <div className="bg-white/[0.02] border border-white/[0.05] rounded-xl p-4 flex flex-col gap-2 sm:col-span-2">
                <div className="flex items-center gap-2 text-white/40 text-xs uppercase tracking-wider font-bold mb-1">
                  <MapPin className="w-4 h-4 text-primary" />
                  Location
                </div>
                <span className="text-white font-medium text-sm">{event.venue}</span>
              </div>
            </div>
          </div>

        </div>

        {/* Content Section Split Layout */}
        <div className="flex flex-col lg:flex-row gap-12">

          {/* Left: Detailed Information */}
          <div className="w-full lg:w-[65%] space-y-12 order-2 lg:order-1">

            {/* Certificates Banner for Past Events */}
            {event.status === "Past" && (
              <section className="bg-primary/5 border border-primary/20 rounded-2xl p-6 md:p-8 flex items-center gap-6">
                <div className="p-3 bg-primary/10 rounded-full shrink-0">
                  <CheckCircle2 className="w-8 h-8 text-primary" />
                </div>
                <div>
                  <h3 className="font-bold text-lg text-white">Certificates Provided</h3>
                  <p className="text-white/60 text-sm mt-1">Participants receive a certificate of participation upon completion.</p>
                </div>
              </section>
            )}

            {/* About this event */}
            <section className="bg-[#111114] border border-white/[0.05] rounded-2xl overflow-hidden shadow-lg">
              <div className="p-6 md:p-8 border-b border-white/[0.05]">
                <h2 className="text-xl font-display font-bold text-white tracking-wide">About this event</h2>
              </div>
              <div className="p-6 md:p-8">
                <div className="prose prose-invert max-w-none text-white/70 text-sm md:text-base leading-relaxed">
                  {formatText(event.description)}
                </div>
              </div>
            </section>

            {/* Highlights (if any) */}
            {event.highlights && event.highlights.length > 0 && (
              <section className="bg-[#111114] border border-white/[0.05] rounded-2xl overflow-hidden">
                <div className="p-6 md:p-8 border-b border-white/[0.05]">
                  <h2 className="text-xl font-bold text-white">Highlights</h2>
                </div>
                <div className="p-6 md:p-8">
                  <ul className="space-y-4">
                    {event.highlights.map((highlight, idx) => (
                      <li key={idx} className="flex items-start gap-3">
                        <div className="mt-1 w-1.5 h-1.5 rounded-full bg-primary shrink-0" />
                        <span className="text-white/70 text-sm md:text-base leading-relaxed">{highlight}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            )}

            {/* Speakers (if any) */}
            {event.speakers && event.speakers.length > 0 && (
              <section className="bg-[#111114] border border-white/[0.05] rounded-2xl overflow-hidden">
                <div className="p-6 md:p-8 border-b border-white/[0.05]">
                  <h2 className="text-xl font-bold text-white">Speakers</h2>
                </div>
                <div className="p-6 md:p-8">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {event.speakers.map((speaker, idx) => (
                      <div key={idx} className="flex items-center gap-4 bg-white/[0.02] border border-white/[0.05] p-4 rounded-xl">
                        <div className="w-12 h-12 rounded-full bg-gradient-to-br from-primary/40 to-transparent border border-primary/20 flex items-center justify-center text-white font-bold text-lg">
                          {speaker.charAt(0)}
                        </div>
                        <span className="text-white font-medium">{speaker}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            )}

            {/* Agenda (if any) */}
            {event.agenda && event.agenda.length > 0 && (
              <section className="bg-[#111114] border border-white/[0.05] rounded-2xl overflow-hidden">
                <div className="p-6 md:p-8 border-b border-white/[0.05]">
                  <h2 className="text-xl font-bold text-white">Agenda</h2>
                </div>
                <div className="p-6 md:p-8 space-y-6">
                  {event.agenda.map((item, idx) => (
                    <div key={idx} className="flex flex-col sm:flex-row gap-4 sm:gap-6">
                      <div className="sm:w-32 text-primary font-bold text-sm tracking-wider uppercase shrink-0">
                        {item.time}
                      </div>
                      <div>
                        <h4 className="text-white font-bold mb-1">{item.title}</h4>
                        {item.description && (
                          <p className="text-white/60 text-sm leading-relaxed">{item.description}</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* FAQs (if any) */}
            {event.faqs && event.faqs.length > 0 && (
              <section className="bg-[#111114] border border-white/[0.05] rounded-2xl overflow-hidden">
                <div className="p-6 md:p-8 border-b border-white/[0.05]">
                  <h2 className="text-xl font-bold text-white">Frequently Asked Questions</h2>
                </div>
                <div className="p-6 md:p-8 space-y-6">
                  {event.faqs.map((faq, idx) => (
                    <div key={idx} className="bg-white/[0.02] border border-white/[0.05] p-5 rounded-xl">
                      <h4 className="text-white font-bold mb-2 flex items-start gap-2">
                        <span className="text-primary mt-0.5">Q.</span>
                        {faq.question}
                      </h4>
                      <div className="text-white/60 text-sm leading-relaxed pl-6">
                        {formatText(faq.answer)}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

          </div>

          {/* Right: Sticky Sidebar (Venue & Entry) */}
          <div className="w-full lg:w-[35%] relative order-1 lg:order-2">
            <div className="sticky top-28 bg-[#111114] border border-white/[0.05] rounded-2xl overflow-hidden shadow-2xl">

              <div className="p-6 md:p-8 space-y-6">
                {/* Venue Details */}
                <div>
                  <div className="text-white/40 text-[10px] uppercase tracking-widest font-bold mb-3">Venue</div>
                  <div className="flex items-start gap-3">
                    <MapPin className="w-5 h-5 text-primary shrink-0 mt-0.5" />
                    <div className="text-white/80 text-sm font-medium leading-relaxed">
                      {event.venue}
                    </div>
                  </div>
                </div>

                <div className="h-px w-full bg-white/[0.05]" />

                {/* Entry Price & Registration */}
                <div className="flex flex-col gap-4">
                  <div className="flex justify-between items-center">
                    <div className="text-white/40 text-[10px] uppercase tracking-widest font-bold">Entry</div>
                    <div className="text-white font-bold text-xl">{event.price || "Free"}</div>
                  </div>

                  {isRegistered ? (
                    <div className="w-full py-4 rounded-xl bg-green-500/20 border border-green-500/30 text-green-400 font-bold text-sm flex justify-center items-center gap-2 shadow-lg">
                      <CheckCircle2 className="w-5 h-5" />
                      Registered
                    </div>
                  ) : event.status === "Upcoming" && event.registrationLink ? (
                    <button
                      onClick={handleRegister}
                      className="w-full py-4 rounded-xl bg-primary hover:bg-primary/90 text-white font-bold text-sm flex justify-center items-center gap-2 transition-all shadow-lg hover:shadow-primary/20"
                    >
                      <ExternalLink className="w-4 h-4" />
                      Register Now
                    </button>
                  ) : event.status === "Upcoming" ? (
                    <div className="w-full py-4 rounded-xl bg-white/5 border border-white/10 text-white/50 font-bold text-sm text-center">
                      Registration unavailable
                    </div>
                  ) : event.status === "Ongoing" ? (
                    <div className="w-full py-4 rounded-xl bg-green-500/20 border border-green-500/30 text-green-400 font-bold text-sm flex justify-center items-center">
                      Happening Now
                    </div>
                  ) : (
                    <div className="w-full py-4 rounded-xl bg-white/[0.05] border border-white/10 text-white/40 font-bold text-sm flex justify-center items-center">
                      Event Concluded
                    </div>
                  )}
                </div>
              </div>

              {/* Special Badges (Like Pro Benefit) */}
              <div className="bg-[#16161a] p-4 border-t border-white/[0.05] flex items-center gap-3">
                <CheckCircle2 className="w-4 h-4 text-primary" />
                <div className="flex flex-col">
                  <span className="text-primary text-xs font-bold">Verified Event</span>
                  <span className="text-white/40 text-[10px]">Organized by Connect Club</span>
                </div>
              </div>

            </div>
          </div>

        </div>

        {/* Event-Specific Photo Gallery (below event details, before footer) */}
        <EventGallerySection
          eventTitle={event.title}
          album={eventGallery?.album ?? null}
          initialPhotos={eventGallery?.photos ?? []}
          initialNextCursor={eventGallery?.nextCursor ?? null}
          initialHasMore={eventGallery?.hasMore ?? false}
          googleDriveUrl={googleDriveUrl ?? null}
          legacyMedia={event.galleryAlbums ?? []}
        />

      </div>
    </div>
  );
}
