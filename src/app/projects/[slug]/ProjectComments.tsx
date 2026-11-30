"use client";

import { useState, useEffect, useCallback } from "react";
import { MessageCircle, Send, Trash2, LogIn, Loader2 } from "lucide-react";
import { getProjectComments, addProjectComment, deleteProjectComment, ProjectComment } from "@/lib/firebase/api";
import { useAuth } from "@/lib/contexts/AuthContext";
import { toast } from "sonner";
import Link from "next/link";

export default function ProjectComments({ 
  projectId,
  collectionName
}: { 
  projectId: string;
  collectionName: string;
}) {
  const { user, profile, role } = useAuth();
  const [comments, setComments] = useState<ProjectComment[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [newCommentContent, setNewCommentContent] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fetchComments = useCallback(async () => {
    const data = await getProjectComments(projectId, collectionName);
    setComments(data);
    setIsLoading(false);
  }, [projectId, collectionName]);

  useEffect(() => {
    let active = true;
    getProjectComments(projectId, collectionName).then((data) => {
      if (active) {
        setComments(data);
        setIsLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [projectId, collectionName]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      toast.error("Please sign in to leave a comment.");
      return;
    }
    
    const content = newCommentContent.trim();
    if (!content || isSubmitting) return;

    const authorName = profile?.name || user.displayName || "Anonymous";

    setIsSubmitting(true);
    try {
      const success = await addProjectComment(
        projectId, 
        authorName, 
        content, 
        collectionName,
        user.photoURL || profile?.photoURL || undefined,
        user.uid
      );
      
      if (success) {
        setNewCommentContent("");
        toast.success("Comment posted!");
        await fetchComments();
      } else {
        toast.error("Failed to post comment. Please try again.");
      }
    } catch (err: unknown) {
      console.error("Error submitting comment:", err);
      const msg = err instanceof Error ? err.message : "Failed to post comment.";
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!user) return;
    if (!confirm("Are you sure you want to delete this comment?")) return;

    setDeletingId(commentId);
    try {
      const success = await deleteProjectComment(projectId, commentId, collectionName);
      if (success) {
        setComments(prev => prev.filter(c => c.id !== commentId));
        toast.success("Comment deleted.");
      } else {
        toast.error("Failed to delete comment.");
      }
    } catch (err: unknown) {
      console.error("Error deleting comment:", err);
      const msg = err instanceof Error ? err.message : "Failed to delete comment.";
      toast.error(msg);
    } finally {
      setDeletingId(null);
    }
  };

  // Format timestamp (handles both Firestore Timestamp and JS Date)
  const formatDate = (timestamp: unknown) => {
    if (!timestamp) return "Just now";
    
    let date: Date;
    if (typeof timestamp === "object" && timestamp !== null && "toDate" in timestamp && typeof (timestamp as { toDate: () => Date }).toDate === "function") {
      date = (timestamp as { toDate: () => Date }).toDate();
    } else {
      date = new Date(timestamp as string | number | Date);
    }
    
    if (isNaN(date.getTime())) return "Just now";

    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit"
    }).format(date);
  };

  return (
    <section className="mt-20 pt-10 border-t border-white/10">
      <div className="flex items-center gap-3 mb-8">
        <MessageCircle className="w-6 h-6 text-primary" />
        <h2 className="text-2xl font-bold font-heading text-white">Comments ({comments.length})</h2>
      </div>

      {/* Comment Form or Sign-in Prompt */}
      {user ? (
        <div className="bg-[#0C0C0E] border border-white/[0.06] rounded-2xl p-6 mb-10 shadow-xl">
          <h3 className="text-white font-medium mb-2">Leave a Comment</h3>
          <div className="text-xs text-white/50 mb-4">
            Commenting as <span className="text-white font-medium">{profile?.name || user?.displayName || "Member / Student"}</span>
          </div>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="relative">
              <textarea
                placeholder="What do you think about this project? Share feedback or ask questions..."
                value={newCommentContent}
                onChange={(e) => setNewCommentContent(e.target.value)}
                className="w-full bg-[#111114] border border-white/10 rounded-xl px-4 py-3 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-primary/50 transition-colors min-h-[110px] resize-y"
                required
                maxLength={500}
              />
              <button
                type="submit"
                disabled={isSubmitting || !newCommentContent.trim()}
                className="absolute bottom-3 right-3 p-2 bg-primary hover:bg-primary/90 disabled:bg-primary/50 text-white rounded-lg transition-colors flex items-center justify-center shadow-md"
              >
                {isSubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
              </button>
            </div>
          </form>
        </div>
      ) : (
        <div className="bg-[#0C0C0E] border border-white/[0.06] rounded-2xl p-6 mb-10 text-center flex flex-col items-center justify-center gap-3">
          <p className="text-sm text-white/60">
            Sign in to leave feedback, ask questions, and interact with the builders.
          </p>
          <Link
            href="/u/login"
            className="inline-flex items-center gap-2 bg-white/5 hover:bg-white/10 border border-white/10 text-white text-xs font-semibold px-4 py-2.5 rounded-xl transition-all"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Sign In to Comment</span>
          </Link>
        </div>
      )}

      {/* Comments List */}
      <div className="space-y-4">
        {isLoading ? (
          <div className="text-white/50 text-center py-8 animate-pulse">Loading comments...</div>
        ) : comments.length === 0 ? (
          <div className="text-white/30 text-center py-12 border border-dashed border-white/10 rounded-2xl text-sm">
            No comments yet. Be the first to share your thoughts!
          </div>
        ) : (
          comments.map((comment) => {
            const isAuthor = Boolean(user?.uid && comment.authorId === user.uid);
            const isAdminUser = role === "admin";
            const canDelete = isAuthor || isAdminUser;

            const isCurrentUser = user && (comment.authorName === profile?.name || comment.authorName === user.displayName);
            const displayPhotoUrl = comment.authorPhotoUrl || (isCurrentUser ? (user?.photoURL || profile?.photoURL) : null);

            return (
              <div key={comment.id} className="bg-white/5 border border-white/5 rounded-2xl p-5 hover:border-white/10 transition-colors">
                <div className="flex items-start gap-3.5">
                  {displayPhotoUrl ? (
                    <img 
                      src={displayPhotoUrl} 
                      alt={comment.authorName} 
                      className="w-9 h-9 rounded-full object-cover shrink-0 mt-0.5"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-primary/20 text-primary flex items-center justify-center font-bold font-heading shrink-0 text-sm mt-0.5">
                      {comment.authorName.charAt(0).toUpperCase()}
                    </div>
                  )}

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-1.5 gap-2">
                      <div className="flex items-center gap-2 truncate">
                        <span className="text-white text-sm font-semibold truncate">{comment.authorName}</span>
                        {isAuthor && (
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-purple-500/10 text-purple-300 border border-purple-500/20 font-mono">
                            You
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-white/40 text-xs">{formatDate(comment.timestamp)}</span>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDeleteComment(comment.id)}
                            disabled={deletingId === comment.id}
                            className="p-1 text-white/30 hover:text-red-400 hover:bg-red-500/10 rounded transition-colors"
                            title={isAdminUser && !isAuthor ? "Moderate comment (Admin)" : "Delete your comment"}
                          >
                            {deletingId === comment.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-red-400" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-white/80 leading-relaxed text-sm whitespace-pre-wrap break-words">
                      {comment.content}
                    </p>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
