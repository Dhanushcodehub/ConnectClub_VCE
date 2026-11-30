"use client";

import { useState, useEffect } from "react";
import { Heart } from "lucide-react";
import { toggleProjectLike } from "@/lib/firebase/api";
import { useAuth } from "@/lib/contexts/AuthContext";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

export default function ProjectLikeButton({ 
  projectId, 
  initialLikes,
  collectionName
}: { 
  projectId: string; 
  initialLikes: number;
  collectionName: string;
}) {
  const { user } = useAuth();
  const router = useRouter();
  const [likes, setLikes] = useState(initialLikes);
  const [isLiked, setIsLiked] = useState(false);
  const [isLiking, setIsLiking] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      const storageKey = user?.uid ? `likedProjects_${user.uid}` : "likedProjects";
      const likedProjects = JSON.parse(localStorage.getItem(storageKey) || "{}");
      if (likedProjects[projectId]) {
        setIsLiked(true);
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [projectId, user?.uid]);

  const handleLike = async () => {
    if (!user) {
      toast.error("Please sign in to like this project.", {
        action: {
          label: "Sign In",
          onClick: () => router.push("/u/login"),
        },
      });
      return;
    }

    if (isLiking) return;
    setIsLiking(true);

    const storageKey = `likedProjects_${user.uid}`;
    const likedProjects = JSON.parse(localStorage.getItem(storageKey) || "{}");
    const currentlyLiked = isLiked;
    const nextLiked = !currentlyLiked;
    
    // Optimistic update
    setIsLiked(nextLiked);
    setLikes(prev => nextLiked ? prev + 1 : Math.max(0, prev - 1));

    if (nextLiked) {
      likedProjects[projectId] = true;
    } else {
      delete likedProjects[projectId];
    }
    localStorage.setItem(storageKey, JSON.stringify(likedProjects));

    // Send to Firebase with userId to update Firestore counter and profile
    const success = await toggleProjectLike(projectId, nextLiked, collectionName, user.uid);
    
    if (!success) {
      // Revert if failed
      setIsLiked(currentlyLiked);
      setLikes(prev => currentlyLiked ? prev + 1 : Math.max(0, prev - 1));
      if (currentlyLiked) {
        likedProjects[projectId] = true;
      } else {
        delete likedProjects[projectId];
      }
      localStorage.setItem(storageKey, JSON.stringify(likedProjects));
      toast.error("Could not update like. Please try again.");
    }

    setIsLiking(false);
  };

  return (
    <button
      onClick={handleLike}
      disabled={isLiking}
      className={`group flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl text-xs font-display font-black uppercase tracking-widest border transition-all ${
        isLiked 
          ? "bg-[#2A0C1A] text-red-500 border-red-500/30 hover:bg-[#3D1226] hover:border-red-500/50 hover:shadow-[0_0_15px_rgba(239,68,68,0.2)]" 
          : "bg-[#0A0B14] text-white/60 border-white/10 hover:bg-[#13151F] hover:text-white hover:border-white/25"
      }`}
    >
      <Heart className={`w-4 h-4 ${isLiked ? "fill-red-500" : ""}`} />
      {likes} {likes === 1 ? "Like" : "Likes"}
    </button>
  );
}
