"use client";

import { useState, useEffect, use } from "react";
import { useRouter } from "next/navigation";
import { doc, getDoc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import { ArrowLeft, Save, Loader2, Plus, Trash2, Lock, Unlock } from "lucide-react";
import Link from "next/link";
import ImageUploader from "@/components/ImageUploader";
import { EventStatus, ConnectEvent } from "@/lib/data/events";
import { cn } from "@/lib/utils";

export default function EditEventPage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter();
  const { id } = use(params);
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  
  const [formData, setFormData] = useState<ConnectEvent>({
    id: "",
    title: "",
    description: "",
    date: "",
    venue: "",
    status: "Upcoming",
    banner: "",
    registrationLink: "",
    speakers: [],
    agenda: [],
    faqs: [],
    galleryAlbums: [],
    highlights: [],
    certificates: false,
    isClosed: false,
    hidden: false,
    comingSoon: false,
  });

  useEffect(() => {
    const fetchEvent = async () => {
      try {
        const docRef = doc(db, "events", id);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          const data = docSnap.data() as ConnectEvent;
          setFormData({
            ...data,
            isClosed: Boolean(data.isClosed),
            hidden: Boolean(data.hidden),
            comingSoon: Boolean(data.comingSoon),
          });
        } else {
          alert("Event not found");
          router.push("/member/events");
        }
      } catch (err) {
        console.error("Error fetching event:", err);
      } finally {
        setInitialLoading(false);
      }
    };
    fetchEvent();
  }, [id, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title || !formData.banner) {
      alert("Please fill in the title and upload a banner.");
      return;
    }

    setLoading(true);
    try {
      await updateDoc(doc(db, "events", id), {
        ...formData,
        isClosed: Boolean(formData.isClosed),
        hidden: Boolean(formData.hidden),
        comingSoon: Boolean(formData.comingSoon),
      });
      router.push("/member/events");
    } catch (error) {
      console.error("Error updating event:", error);
      alert("Failed to update event.");
      setLoading(false);
    }
  };

  const handleArrayStringAdd = (field: "speakers" | "highlights" | "galleryAlbums") => {
    setFormData({ ...formData, [field]: [...(formData[field] || []), ""] });
  };

  const handleArrayStringChange = (field: "speakers" | "highlights" | "galleryAlbums", index: number, value: string) => {
    const newArray = [...(formData[field] || [])];
    newArray[index] = value;
    setFormData({ ...formData, [field]: newArray });
  };

  const handleArrayStringRemove = (field: "speakers" | "highlights" | "galleryAlbums", index: number) => {
    const newArray = [...(formData[field] || [])];
    newArray.splice(index, 1);
    setFormData({ ...formData, [field]: newArray });
  };

  const handleAgendaAdd = () => {
    setFormData({ ...formData, agenda: [...(formData.agenda || []), { time: "", title: "", description: "" }] });
  };

  const handleFaqAdd = () => {
    setFormData({ ...formData, faqs: [...(formData.faqs || []), { question: "", answer: "" }] });
  };

  if (initialLoading) {
    return <div className="min-h-screen bg-background flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>;
  }

  return (
    <div className="flex min-h-screen bg-background">
      <main className="flex-1 overflow-y-auto">
        <header className="px-4 sm:px-6 md:px-8 py-3.5 sm:py-5 border-b border-white/5 flex items-center justify-between gap-3 sm:gap-4 sticky top-0 bg-background/90 backdrop-blur-md z-10">
          <div className="flex items-center space-x-2.5 sm:space-x-4 min-w-0">
            <Link href="/member/events" className="p-2 bg-white/5 hover:bg-white/10 rounded-lg sm:rounded-xl transition-colors text-white shrink-0">
              <ArrowLeft className="w-4 h-4 sm:w-5 sm:h-5" />
            </Link>
            <h1 className="text-lg sm:text-xl md:text-2xl font-bold text-white tracking-tight truncate whitespace-nowrap">Edit Event</h1>
          </div>
          <button 
            onClick={handleSubmit}
            disabled={loading}
            className="bg-primary hover:bg-primary/90 text-white px-3 sm:px-5 py-2 rounded-lg sm:rounded-xl font-medium text-xs sm:text-sm flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 transition-colors shadow-md active:scale-95 disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 mr-1 sm:mr-1.5 animate-spin shrink-0" /> : <Save className="w-3.5 h-3.5 sm:w-4 sm:h-4 mr-1 sm:mr-1.5 shrink-0" />}
            <span>Update Event</span>
          </button>
        </header>

        <div className="p-4 sm:p-6 md:p-8 max-w-5xl mx-auto pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 sm:gap-8">
            <div className="lg:col-span-2 space-y-6">
              
              {/* Basic Information */}
              <div className="bg-card border border-white/5 p-4 sm:p-6 rounded-2xl sm:rounded-3xl space-y-4">
                <h2 className="text-base sm:text-lg font-bold text-white mb-3 sm:mb-4">Basic Information</h2>
                <div className="space-y-1.5">
                  <label className="text-xs sm:text-sm font-medium text-white/80">Event Title</label>
                  <input
                    type="text"
                    required
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    className="w-full bg-background border border-white/10 rounded-xl px-3.5 sm:px-4 py-2.5 sm:py-3 text-sm text-white focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                    placeholder="e.g. InspireX 2026"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-white/80">Description</label>
                  <textarea
                    required
                    rows={4}
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    className="w-full bg-background border border-white/10 rounded-md px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all resize-none"
                    placeholder="A brief description of the event..."
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium text-white/80">Date & Time</label>
                    <input
                      type="text"
                      required
                      value={formData.date}
                      onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                      className="w-full bg-background border border-white/10 rounded-md px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                      placeholder="e.g. March 15, 2026"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium text-white/80">Venue</label>
                    <input
                      type="text"
                      required
                      value={formData.venue}
                      onChange={(e) => setFormData({ ...formData, venue: e.target.value })}
                      className="w-full bg-background border border-white/10 rounded-md px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                      placeholder="e.g. Main Auditorium"
                    />
                  </div>
                </div>
              </div>

              {/* Dynamic Array Fields */}
              {/* Speakers */}
              <div className="bg-card border border-white/5 p-4 sm:p-6 rounded-2xl sm:rounded-3xl space-y-4">
                <div className="flex items-center justify-between mb-3 sm:mb-4">
                  <h2 className="text-base sm:text-lg font-bold text-white">Speakers</h2>
                  <button type="button" onClick={() => handleArrayStringAdd("speakers")} className="text-xs bg-white/10 hover:bg-white/20 text-white px-2.5 sm:px-3 py-1.5 rounded-lg flex items-center shrink-0">
                    <Plus className="w-3 h-3 mr-1" /> Add Speaker
                  </button>
                </div>
                {formData.speakers?.map((speaker, i) => (
                  <div key={i} className="flex gap-2">
                    <input
                      type="text"
                      value={speaker}
                      onChange={(e) => handleArrayStringChange("speakers", i, e.target.value)}
                      className="flex-1 bg-background border border-white/10 rounded-xl px-3.5 sm:px-4 py-2 text-white focus:outline-none focus:ring-2 focus:ring-primary/50 text-sm transition-all"
                    />
                    <button type="button" onClick={() => handleArrayStringRemove("speakers", i)} className="p-2 bg-red-500/10 text-red-500 rounded-xl hover:bg-red-500/20 shrink-0">
                      <Trash2 className="w-4 h-4 sm:w-5 sm:h-5" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Highlights */}
              <div className="bg-card border border-white/5 p-4 sm:p-6 rounded-2xl sm:rounded-3xl space-y-4">
                <div className="flex items-center justify-between mb-3 sm:mb-4">
                  <h2 className="text-base sm:text-lg font-bold text-white">Event Highlights</h2>
                  <button type="button" onClick={() => handleArrayStringAdd("highlights")} className="text-xs bg-white/10 hover:bg-white/20 text-white px-2.5 sm:px-3 py-1.5 rounded-lg flex items-center shrink-0">
                    <Plus className="w-3 h-3 mr-1" /> Add Highlight
                  </button>
                </div>
                {formData.highlights?.map((hl, i) => (
                  <div key={i} className="flex gap-2">
                    <input
                      type="text"
                      value={hl}
                      onChange={(e) => handleArrayStringChange("highlights", i, e.target.value)}
                      className="flex-1 bg-background border border-white/10 rounded-xl px-3.5 sm:px-4 py-2 text-white focus:outline-none focus:ring-2 focus:ring-primary/50 text-sm transition-all"
                    />
                    <button type="button" onClick={() => handleArrayStringRemove("highlights", i)} className="p-2 bg-red-500/10 text-red-500 rounded-xl hover:bg-red-500/20 shrink-0">
                      <Trash2 className="w-4 h-4 sm:w-5 sm:h-5" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Agenda */}
              <div className="bg-card border border-white/5 p-4 sm:p-6 rounded-2xl sm:rounded-3xl space-y-4">
                <div className="flex items-center justify-between mb-3 sm:mb-4">
                  <h2 className="text-base sm:text-lg font-bold text-white">Agenda</h2>
                  <button type="button" onClick={handleAgendaAdd} className="text-xs bg-white/10 hover:bg-white/20 text-white px-2.5 sm:px-3 py-1.5 rounded-lg flex items-center shrink-0">
                    <Plus className="w-3 h-3 mr-1" /> Add Item
                  </button>
                </div>
                {formData.agenda?.map((item, i) => (
                  <div key={i} className="flex gap-2 items-start bg-background p-3.5 sm:p-4 rounded-xl border border-white/5">
                    <div className="flex-1 space-y-3">
                      <input
                        type="text"
                        value={item.time}
                        onChange={(e) => {
                          const newAgenda = [...(formData.agenda || [])];
                          newAgenda[i].time = e.target.value;
                          setFormData({ ...formData, agenda: newAgenda });
                        }}
                        className="w-full bg-white/5 border border-white/10 rounded-lg px-3.5 py-2 text-white focus:outline-none text-sm"
                        placeholder="Time (e.g. 10:00 AM)"
                      />
                      <input
                        type="text"
                        value={item.title}
                        onChange={(e) => {
                          const newAgenda = [...(formData.agenda || [])];
                          newAgenda[i].title = e.target.value;
                          setFormData({ ...formData, agenda: newAgenda });
                        }}
                        className="w-full bg-white/5 border border-white/10 rounded-lg px-3.5 py-2 text-white focus:outline-none text-sm"
                        placeholder="Title"
                      />
                      <textarea
                        value={item.description}
                        onChange={(e) => {
                          const newAgenda = [...(formData.agenda || [])];
                          newAgenda[i].description = e.target.value;
                          setFormData({ ...formData, agenda: newAgenda });
                        }}
                        className="w-full bg-white/5 border border-white/10 rounded-lg px-3.5 py-2 text-white focus:outline-none text-sm resize-none"
                        placeholder="Description (Optional)"
                        rows={2}
                      />
                    </div>
                    <button type="button" onClick={() => {
                      const newAgenda = [...(formData.agenda || [])];
                      newAgenda.splice(i, 1);
                      setFormData({ ...formData, agenda: newAgenda });
                    }} className="p-2 bg-red-500/10 text-red-500 rounded-lg hover:bg-red-500/20 mt-1 shrink-0">
                      <Trash2 className="w-4 h-4 sm:w-5 sm:h-5" />
                    </button>
                  </div>
                ))}
              </div>

              {/* FAQs */}
              <div className="bg-card border border-white/5 p-4 sm:p-6 rounded-2xl sm:rounded-3xl space-y-4">
                <div className="flex items-center justify-between mb-3 sm:mb-4">
                  <h2 className="text-base sm:text-lg font-bold text-white">FAQs</h2>
                  <button type="button" onClick={handleFaqAdd} className="text-xs bg-white/10 hover:bg-white/20 text-white px-2.5 sm:px-3 py-1.5 rounded-lg flex items-center shrink-0">
                    <Plus className="w-3 h-3 mr-1" /> Add FAQ
                  </button>
                </div>
                {formData.faqs?.map((faq, i) => (
                  <div key={i} className="flex gap-2 items-start bg-background p-3.5 sm:p-4 rounded-xl border border-white/5">
                    <div className="flex-1 space-y-3">
                      <input
                        type="text"
                        value={faq.question}
                        onChange={(e) => {
                          const newFaqs = [...(formData.faqs || [])];
                          newFaqs[i].question = e.target.value;
                          setFormData({ ...formData, faqs: newFaqs });
                        }}
                        className="w-full bg-white/5 border border-white/10 rounded-lg px-3.5 py-2 text-white focus:outline-none text-sm font-medium"
                        placeholder="Question"
                      />
                      <textarea
                        value={faq.answer}
                        onChange={(e) => {
                          const newFaqs = [...(formData.faqs || [])];
                          newFaqs[i].answer = e.target.value;
                          setFormData({ ...formData, faqs: newFaqs });
                        }}
                        className="w-full bg-white/5 border border-white/10 rounded-lg px-3.5 py-2 text-white focus:outline-none text-sm resize-none text-white/70"
                        placeholder="Answer"
                        rows={3}
                      />
                    </div>
                    <button type="button" onClick={() => {
                      const newFaqs = [...(formData.faqs || [])];
                      newFaqs.splice(i, 1);
                      setFormData({ ...formData, faqs: newFaqs });
                    }} className="p-2 bg-red-500/10 text-red-500 rounded-lg hover:bg-red-500/20 mt-1 shrink-0">
                      <Trash2 className="w-4 h-4 sm:w-5 sm:h-5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-6">
              {/* Status */}
              <div className="bg-card border border-white/5 p-4 sm:p-6 rounded-2xl sm:rounded-3xl space-y-4">
                <h2 className="text-base sm:text-lg font-bold text-white mb-3 sm:mb-4">Status & Registration</h2>
                <div className="space-y-1.5 mb-4">
                  <label className="text-xs sm:text-sm font-medium text-white/80">Event Status</label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value as EventStatus })}
                    className="w-full bg-background border border-white/10 rounded-xl px-3.5 sm:px-4 py-2.5 sm:py-3 text-sm text-white focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                  >
                    <option value="Upcoming">Upcoming</option>
                    <option value="Ongoing">Ongoing</option>
                    <option value="Past">Past</option>
                  </select>
                </div>

                {/* Event Registration Open / Closed Toggle */}
                <div className="p-3.5 sm:p-4 rounded-xl border bg-white/[0.02] border-white/10 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs sm:text-sm font-semibold text-white flex items-center gap-2">
                        <span>Event Registration</span>
                        <span className={cn(
                          "px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border",
                          formData.isClosed
                            ? "bg-red-500/15 text-red-400 border-red-500/30"
                            : "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                        )}>
                          {formData.isClosed ? "Closed" : "Open"}
                        </span>
                      </div>
                      <p className="text-[11px] text-white/50 mt-0.5">
                        {formData.isClosed
                          ? "Registration is closed. The Register button is disabled on event pages."
                          : "Registration is open. Students can click Register Now."}
                      </p>
                    </div>

                    {/* Interactive Switch */}
                    <button
                      type="button"
                      role="switch"
                      aria-checked={!formData.isClosed}
                      onClick={() => setFormData({ ...formData, isClosed: !formData.isClosed })}
                      className={cn(
                        "relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-primary/50",
                        !formData.isClosed ? "bg-emerald-600" : "bg-white/20"
                      )}
                      title={formData.isClosed ? "Click to open registrations" : "Click to close registrations"}
                    >
                      <span
                        className={cn(
                          "pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out",
                          !formData.isClosed ? "translate-x-5" : "translate-x-0"
                        )}
                      />
                    </button>
                  </div>

                  {/* Dual Mode Switch Buttons */}
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, isClosed: false })}
                      className={cn(
                        "py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 border",
                        !formData.isClosed
                          ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40 shadow-sm"
                          : "bg-white/[0.03] text-white/50 border-white/5 hover:bg-white/[0.06] hover:text-white"
                      )}
                    >
                      <Unlock className="w-3.5 h-3.5 text-emerald-400" />
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, isClosed: true })}
                      className={cn(
                        "py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 border",
                        formData.isClosed
                          ? "bg-red-500/20 text-red-300 border-red-500/40 shadow-sm"
                          : "bg-white/[0.03] text-white/50 border-white/5 hover:bg-white/[0.06] hover:text-white"
                      )}
                    >
                      <Lock className="w-3.5 h-3.5 text-red-400" />
                      Closed
                    </button>
                  </div>
                </div>

                {/* Event Visibility Badge (Read-only for members) */}
                <div className="p-3.5 sm:p-4 rounded-xl border border-white/10 bg-white/[0.02]">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-white">
                        <span>Public Visibility</span>
                        <span className={cn(
                          "px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border",
                          formData.hidden
                            ? "bg-amber-500/15 text-amber-400 border-amber-500/30"
                            : "bg-blue-500/15 text-blue-400 border-blue-500/30"
                        )}>
                          {formData.hidden ? "Hidden" : "Public"}
                        </span>
                      </div>
                      <p className="text-[11px] text-white/50 mt-0.5">
                        {formData.hidden
                          ? "Hidden from public website. Visibility can only be changed by an Administrator."
                          : "Visible on public website. Visibility can only be changed by an Administrator."}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Coming Soon Toggle */}
                <div className="p-3.5 sm:p-4 rounded-xl border border-white/10 bg-white/[0.02]">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-white">
                        <span>Coming Soon</span>
                        <span className={cn(
                          "px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border",
                          formData.comingSoon
                            ? "bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/30"
                            : "bg-white/5 text-white/50 border-white/10"
                        )}>
                          {formData.comingSoon ? "On" : "Off"}
                        </span>
                      </div>
                      <p className="text-[11px] text-white/50 mt-0.5">
                        {formData.comingSoon
                          ? "Public visitors see a Coming Soon page with a Notify me button instead of the event details."
                          : "Public visitors see the full event page with the registration button."}
                      </p>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={Boolean(formData.comingSoon)}
                      onClick={() => setFormData({ ...formData, comingSoon: !formData.comingSoon })}
                      className={cn(
                        "relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-primary/50",
                        formData.comingSoon ? "bg-fuchsia-600" : "bg-white/20"
                      )}
                      title={formData.comingSoon ? "Click to reveal the full event page" : "Click to show a Coming Soon page"}
                    >
                      <span
                        className={cn(
                          "pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out",
                          formData.comingSoon ? "translate-x-5" : "translate-x-0"
                        )}
                      />
                    </button>
                  </div>
                </div>

                <div className="flex items-center space-x-3 mb-4 pt-2">
                  <input
                    type="checkbox"
                    id="certificates"
                    checked={formData.certificates}
                    onChange={(e) => setFormData({ ...formData, certificates: e.target.checked })}
                    className="w-5 h-5 rounded border-white/10 bg-background accent-primary"
                  />
                  <label htmlFor="certificates" className="text-sm font-medium text-white/80">
                    Provides Certificates
                  </label>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs sm:text-sm font-medium text-white/80">Registration Link</label>
                  <input
                    type="url"
                    value={formData.registrationLink}
                    onChange={(e) => setFormData({ ...formData, registrationLink: e.target.value })}
                    className="w-full bg-background border border-white/10 rounded-xl px-3.5 sm:px-4 py-2.5 sm:py-3 text-sm text-white focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all"
                    placeholder="https://forms.gle/..."
                  />
                </div>
              </div>

              {/* Banner */}
              <div className="bg-card border border-white/5 p-4 sm:p-6 rounded-2xl sm:rounded-3xl space-y-4">
                <h2 className="text-base sm:text-lg font-bold text-white mb-3 sm:mb-4">Banner Image</h2>
                <ImageUploader 
                  className="h-48 rounded-xl"
                  onUpload={(url) => setFormData({ ...formData, banner: url })}
                  defaultImage={formData.banner}
                />
              </div>

              {/* Gallery Albums */}
              <div className="bg-card border border-white/5 p-4 sm:p-6 rounded-2xl sm:rounded-3xl space-y-4">
                <div className="flex items-center justify-between mb-3 sm:mb-4">
                  <h2 className="text-base sm:text-lg font-bold text-white">Gallery Album Links</h2>
                </div>
                <div className="space-y-4">
                  {formData.galleryAlbums?.map((url, i) => (
                    <div key={i} className="flex gap-2">
                      <input
                        type="url"
                        value={url}
                        onChange={(e) => handleArrayStringChange("galleryAlbums", i, e.target.value)}
                        className="flex-1 bg-background border border-white/10 rounded-xl px-3.5 sm:px-4 py-2 text-white text-sm"
                        placeholder="Google Drive / Photos link"
                      />
                      <button type="button" onClick={() => handleArrayStringRemove("galleryAlbums", i)} className="p-2 bg-red-500/10 text-red-500 rounded-xl hover:bg-red-500/20 shrink-0">
                        <Trash2 className="w-4 h-4 sm:w-5 sm:h-5" />
                      </button>
                    </div>
                  ))}
                  <button type="button" onClick={() => handleArrayStringAdd("galleryAlbums")} className="w-full text-xs bg-white/5 hover:bg-white/10 text-white px-3 py-2 rounded-xl flex items-center justify-center">
                    <Plus className="w-3 h-3 mr-1" /> Add Album Link
                  </button>
                </div>
              </div>

            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
