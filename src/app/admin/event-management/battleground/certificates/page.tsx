"use client";

import React, { useState, useEffect, useRef } from "react";
import { db } from "@/lib/firebase/config";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { toast } from "sonner";
import { 
  Image as ImageIcon, 
  Save, 
  ChevronRight, 
  ChevronLeft,
  Loader2,
  Type,
  ExternalLink
} from "lucide-react";
import Link from "next/link";
import { useAuth } from "@/lib/contexts/AuthContext";
import StaticCertificateLibrary from "@/components/certificates/StaticCertificateLibrary";

interface TemplateConfig {
  imageUrl: string;
  name: { x: number; y: number; size: number; color: string; visible: boolean };
  branch: { x: number; y: number; size: number; color: string; visible: boolean };
  fontFamily?: string;
}

interface Participant {
  id?: string;
  name: string;
  rollNo?: string;
  email?: string;
  branch?: string;
  role?: string;
  bgId?: string;
}

const DEFAULT_CONFIG: TemplateConfig = {
  imageUrl: "",
  name: { x: 0.5, y: 0.4, size: 56, color: "#1a1a1a", visible: true },
  branch: { x: 0.5, y: 0.5, size: 24, color: "#666666", visible: true },
  fontFamily: "Cormorant Garamond",
};

const FONT_OPTIONS = [
  { label: "Cormorant Garamond", value: "Cormorant Garamond" },
  { label: "Playfair Display", value: "Playfair Display" },
  { label: "Libre Baskerville", value: "Libre Baskerville" },
  { label: "Montserrat", value: "Montserrat" },
];

export default function BattlegroundCertificateStudio() {
  const { user } = useAuth();
  const [config, setConfig] = useState<TemplateConfig>(DEFAULT_CONFIG);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [previewIndex, setPreviewIndex] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);

  const eventId = "battlegrounds";
  const templateDocRef = doc(db, "event_templates", eventId);

  useEffect(() => {
    let isMounted = true;

    const fetchData = async () => {
      try {
        const docSnap = await getDoc(templateDocRef);
        if (docSnap.exists() && isMounted) {
          const tplData = docSnap.data() as TemplateConfig;
          setConfig(tplData);
          if (tplData.imageUrl) {
            loadImage(tplData.imageUrl);
          }
        }

        const token = await user?.getIdToken();
        const res = await fetch("/api/battleground-registrations", {
          headers: { ...(token && { 'Authorization': `Bearer ${token}` }) }
        });
        const data = await res.json();

        if (!res.ok) throw new Error(data.error || "Failed to load registrations");

        if (isMounted) {
          const allRegistrations = Array.isArray(data.data) ? data.data : [];
          const flatParticipants: Participant[] = [];
           // Certificates are prepared for every participant in the Battleground
           // registration database. Payment verification and attendance do not
           // remove a lead or member from the certificate preview.
           allRegistrations.forEach((team: any) => {
            if (team.leadName) {
              flatParticipants.push({
                name: team.leadName,
                rollNo: team.leadRollNo,
                role: "Lead",
                bgId: team.bgId
              });
            }
            if (team.members && Array.isArray(team.members)) {
              team.members.forEach((m: any) => {
                if (m.name) {
                  flatParticipants.push({
                    name: m.name,
                    rollNo: m.roll || m.rollNo,
                    role: "Member",
                    bgId: team.bgId
                  });
                }
              });
            }
          });

          setParticipants(flatParticipants);
          setPreviewIndex(0);
        }
      } catch (err) {
        toast.error("Failed to load studio data");
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchData();
    return () => { isMounted = false; };
  }, [user]);

  useEffect(() => {
    const fontLinkId = 'cormorant-garamond-font';
    if (!document.getElementById(fontLinkId)) {
      const link = document.createElement('link');
      link.id = fontLinkId;
      link.href = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@1,600&family=Libre+Baskerville:ital,wght@0,400;1,400&family=Montserrat:wght@500;600;700&family=Playfair+Display:ital,wght@0,600;1,600&display=swap';
      link.rel = 'stylesheet';
      document.head.appendChild(link);

      const div = document.createElement('div');
      div.style.fontFamily = "'Cormorant Garamond', serif";
      div.style.fontStyle = 'italic';
      div.style.fontWeight = '600';
      div.style.position = 'absolute';
      div.style.visibility = 'hidden';
      div.innerText = 'preload';
      document.body.appendChild(div);
      
      document.fonts.ready.then(() => renderCanvas()).catch(console.error);
    }
  }, []);

  const loadImage = (url: string) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      imageRef.current = img;
      renderCanvas();
    };
    img.src = url;
  };

  const renderCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (imageRef.current) {
      canvas.width = imageRef.current.naturalWidth;
      canvas.height = imageRef.current.naturalHeight;
      ctx.drawImage(imageRef.current, 0, 0, canvas.width, canvas.height);
    } else {
      canvas.width = 1024;
      canvas.height = 768;
      ctx.fillStyle = "#f3f4f6";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#9ca3af";
      ctx.font = "30px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Upload Template Image", canvas.width / 2, canvas.height / 2);
    }

    const currentParticipant = participants[previewIndex];
    if (!currentParticipant) return;

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    if (config.name.visible && currentParticipant.name) {
      const fontFamily = config.fontFamily || DEFAULT_CONFIG.fontFamily;
      const fontStyle = fontFamily === "Montserrat" ? "600" : "italic 600";
      ctx.font = `${fontStyle} ${config.name.size}px '${fontFamily}', sans-serif`;
      ctx.fillStyle = config.name.color;
      ctx.fillText(currentParticipant.name, config.name.x * canvas.width, config.name.y * canvas.height);
    }

  };

  useEffect(() => {
    renderCanvas();
  }, [config, previewIndex, participants]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      const reader = new FileReader();
      reader.onloadend = async () => {
        try {
          const base64String = reader.result as string;
          const uploadToken = await user?.getIdToken();
          const res = await fetch("/api/upload", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(uploadToken ? { Authorization: `Bearer ${uploadToken}` } : {}),
            },
            body: JSON.stringify({ file: base64String }),
          });

          if (!res.ok) throw new Error("Upload failed");
          const data = await res.json();
          const url = data.secure_url;
          
          setConfig(prev => ({ ...prev, imageUrl: url }));
          loadImage(url);
          toast.success("Template uploaded!");
        } catch (error: any) {
          toast.error("Upload failed: " + error.message);
        } finally {
          setUploading(false);
        }
      };
      reader.onerror = () => {
        toast.error("Failed to read file on client.");
        setUploading(false);
      };
      reader.readAsDataURL(file);
    } catch (error: any) {
      toast.error("Upload process failed: " + error.message);
      setUploading(false);
    }
  };

  const handleSave = async () => {
    if (!config.imageUrl) {
      toast.error("Please upload a template image first");
      return;
    }
    setSaving(true);
    try {
      await setDoc(templateDocRef, config);
      toast.success("Certificate Configuration Saved!");
    } catch (error) {
      toast.error("Failed to save configuration");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-orange-500" /></div>;
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#0c0c0e] p-4 md:p-8">
      {/* Header */}
      <div className="flex items-center justify-between mb-6 flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold font-display text-white">Certificate Studio - Battlegrounds</h1>
          <p className="text-white/60 text-sm">Design templates and manage certificates published from the public folder</p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <Link href={`/admin/event-management/battleground`} className="px-4 py-2 text-sm text-white/70 hover:text-white transition-colors">
            Back
          </Link>
          <button 
            onClick={handleSave}
            disabled={saving || !config.imageUrl}
            className="flex items-center gap-2 px-5 py-2.5 bg-orange-500 text-black font-bold rounded-lg hover:bg-orange-600 disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save Configuration
          </button>
          <Link
            href="/certificates/battleground"
            target="_blank"
            className="flex items-center gap-2 px-5 py-2.5 bg-white/10 text-white font-bold rounded-lg hover:bg-white/20 border border-white/20 transition-colors"
          >
            <ExternalLink className="w-4 h-4" />
            Open Certificate Page
          </Link>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-6 flex-1 min-h-0">
        
        {/* Sidebar Controls */}
        <div className="w-full lg:w-80 flex flex-col gap-6 overflow-y-auto pr-2 pb-10 custom-scrollbar">
          
          <div className="bg-[#111114] border border-white/5 p-5 rounded-xl">
            <h2 className="text-sm font-bold text-orange-500 mb-4 flex items-center gap-2 uppercase tracking-wider">
              <ImageIcon className="w-4 h-4" /> Background Template
            </h2>
            <label className="block w-full border-2 border-dashed border-orange-500/30 hover:border-orange-500/60 bg-orange-500/5 rounded-lg p-6 text-center cursor-pointer transition-colors">
              <input type="file" accept="image/*" className="hidden" onChange={handleFileUpload} />
              {uploading ? (
                <div className="flex flex-col items-center gap-2 text-orange-500">
                  <Loader2 className="w-6 h-6 animate-spin" />
                  <span className="text-sm">Uploading...</span>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2 text-white/70">
                  <ImageIcon className="w-6 h-6 mb-1 text-orange-500" />
                  <span className="text-sm font-medium text-white">Click to upload image</span>
                  <span className="text-xs">PNG or JPG</span>
                </div>
              )}
            </label>
          </div>

          <div className="bg-[#111114] border border-white/5 p-5 rounded-xl space-y-4">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-sm font-bold text-orange-500 flex items-center gap-2 uppercase tracking-wider">
                <Type className="w-4 h-4" /> Name Field
              </h2>
              <input 
                type="checkbox" 
                checked={config.name.visible} 
                onChange={(e) => setConfig({ ...config, name: { ...config.name, visible: e.target.checked } })}
                className="accent-orange-500 w-4 h-4"
              />
            </div>
            
            <div className="space-y-1">
              <label className="text-xs text-white/50 uppercase tracking-widest font-bold">X Position ({config.name.x.toFixed(2)})</label>
              <input type="range" min="0" max="1" step="0.01" value={config.name.x} 
                onChange={(e) => setConfig({ ...config, name: { ...config.name, x: parseFloat(e.target.value) } })}
                className="w-full accent-orange-500" />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-white/50 uppercase tracking-widest font-bold">Y Position ({config.name.y.toFixed(2)})</label>
              <input type="range" min="0" max="1" step="0.01" value={config.name.y} 
                onChange={(e) => setConfig({ ...config, name: { ...config.name, y: parseFloat(e.target.value) } })}
                className="w-full accent-orange-500" />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-white/50 uppercase tracking-widest font-bold">Size ({config.name.size}px)</label>
              <input type="range" min="10" max="150" step="1" value={config.name.size} 
                onChange={(e) => setConfig({ ...config, name: { ...config.name, size: parseInt(e.target.value) } })}
                className="w-full accent-orange-500" />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-white/50 uppercase tracking-widest font-bold">Color</label>
              <input type="color" value={config.name.color} 
                onChange={(e) => setConfig({ ...config, name: { ...config.name, color: e.target.value } })}
                className="w-full h-10 rounded cursor-pointer bg-transparent border border-white/10 p-1" />
            </div>
            <div className="space-y-1 pt-1">
              <label htmlFor="certificate-font" className="text-xs text-white/50 uppercase tracking-widest font-bold">Font style</label>
              <select
                id="certificate-font"
                value={config.fontFamily || DEFAULT_CONFIG.fontFamily}
                onChange={(e) => setConfig({ ...config, fontFamily: e.target.value })}
                className="h-10 w-full rounded border border-white/10 bg-black/20 px-3 text-sm text-white outline-none focus:border-orange-500"
              >
                {FONT_OPTIONS.map((font) => <option key={font.value} value={font.value} className="bg-[#111114]">{font.label}</option>)}
              </select>
            </div>
          </div>

        </div>

        {/* Live Preview Area */}
        <div className="flex-1 bg-[#111114] border border-white/5 rounded-2xl flex flex-col items-center justify-center overflow-hidden p-6 relative min-h-[500px]">
          
          {participants.length > 0 ? (
            <div className="absolute top-4 right-4 z-10 flex items-center gap-3 bg-black/50 backdrop-blur border border-white/10 px-4 py-2 rounded-full">
              <button 
                onClick={() => setPreviewIndex((prev) => Math.max(0, prev - 1))}
                disabled={previewIndex === 0}
                className="text-white/70 hover:text-white disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                aria-label="Previous participant"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <div className="text-xs font-bold whitespace-nowrap text-white">
                Preview: {participants[previewIndex]?.name} ({previewIndex + 1}/{participants.length})
              </div>
              <button 
                onClick={() => setPreviewIndex((prev) => Math.min(participants.length - 1, prev + 1))}
                disabled={previewIndex >= participants.length - 1}
                className="text-white/70 hover:text-white disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                aria-label="Next participant"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>
          ) : (
            <div className="absolute top-4 right-4 z-10 flex items-center gap-2 bg-black/60 backdrop-blur border border-amber-500/30 text-amber-300 px-4 py-2 rounded-full text-xs font-medium">
               No registered participants found.
            </div>
          )}

          <div className="w-full h-full flex items-center justify-center overflow-auto custom-scrollbar">
            <canvas 
              ref={canvasRef} 
              className="max-w-full max-h-full object-contain shadow-2xl rounded-sm border border-white/10"
            />
          </div>
        </div>

      </div>

      <StaticCertificateLibrary
        template={{ imageUrl: config.imageUrl, fontFamily: config.fontFamily, name: config.name }}
        participants={participants}
      />
    </div>
  );
}
