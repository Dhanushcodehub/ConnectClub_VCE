"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/lib/contexts/AuthContext";
import { getUserProjects, updateUserProject, deleteUserProject, UserProject } from "@/lib/firebase/users";
import { motion, AnimatePresence } from "framer-motion";
import { FolderGit2, Plus, Heart, MessageCircle, ExternalLink, GitBranch, Clock, CheckCircle2, XCircle, Edit2, Trash2, X, Save, Loader2 } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { getSafeHref } from "@/lib/security/sanitizeUrl";
import { toast } from "sonner";

export default function MyProjectsPage() {
  const { user } = useAuth();
  const [projects, setProjects] = useState<UserProject[]>([]);
  const [loading, setLoading] = useState(true);

  // Edit Modal State
  const [editingProject, setEditingProject] = useState<UserProject | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editFormData, setEditFormData] = useState({
    title: "",
    description: "",
    technologies: [] as string[],
    githubUrl: "",
    demoUrl: "",
    bannerUrl: "",
  });
  const [editTechInput, setEditTechInput] = useState("");

  const fetchUserProjects = useCallback(async (targetUid: string) => {
    try {
      const projs = await getUserProjects(targetUid);
      setProjects(projs);
    } catch (error) {
      console.error("Failed to fetch projects:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const currentUid = user?.uid;
    if (!currentUid) {
      const timer = setTimeout(() => {
        if (active) setLoading(false);
      }, 0);
      return () => {
        active = false;
        clearTimeout(timer);
      };
    }
    getUserProjects(currentUid).then((projs) => {
      if (active) {
        setProjects(projs);
        setLoading(false);
      }
    }).catch(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [user?.uid]);

  const handleOpenEdit = (project: UserProject) => {
    setEditingProject(project);
    setEditFormData({
      title: project.title || "",
      description: project.description || "",
      technologies: project.technologies || [],
      githubUrl: project.githubUrl || "",
      demoUrl: project.demoUrl || "",
      bannerUrl: project.banner || "",
    });
    setEditTechInput("");
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProject || !user?.uid) return;

    if (editFormData.description.trim().length < 50) {
      toast.error("Description must be at least 50 characters.");
      return;
    }

    setSavingEdit(true);
    try {
      await updateUserProject(editingProject.id, {
        title: editFormData.title.trim(),
        description: editFormData.description.trim(),
        technologies: editFormData.technologies,
        githubUrl: editFormData.githubUrl.trim(),
        demoUrl: editFormData.demoUrl.trim(),
        banner: editFormData.bannerUrl.trim(),
      });
      toast.success("Project updated successfully!");
      setEditingProject(null);
      await fetchUserProjects(user.uid);
    } catch (error: unknown) {
      console.error("Error saving project edits:", error);
      const msg = error instanceof Error ? error.message : "Failed to update project.";
      toast.error(msg);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (projectId: string, projectTitle: string) => {
    if (!user?.uid) return;
    if (!confirm(`Are you sure you want to delete "${projectTitle}"? This cannot be undone.`)) {
      return;
    }

    try {
      await deleteUserProject(projectId, user.uid);
      setProjects((prev) => prev.filter((p) => p.id !== projectId));
      toast.success("Project deleted successfully.");
    } catch (error: unknown) {
      console.error("Error deleting project:", error);
      const msg = error instanceof Error ? error.message : "Failed to delete project.";
      toast.error(msg);
    }
  };

  const handleAddEditTech = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      const tech = editTechInput.trim().replace(",", "");
      if (tech && !editFormData.technologies.includes(tech)) {
        setEditFormData((prev) => ({
          ...prev,
          technologies: [...prev.technologies, tech],
        }));
        setEditTechInput("");
      }
    }
  };

  const removeEditTech = (techToRemove: string) => {
    setEditFormData((prev) => ({
      ...prev,
      technologies: prev.technologies.filter((t) => t !== techToRemove),
    }));
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'approved':
        return <span className="bg-green-500/10 text-green-400 border border-green-500/20 px-3 py-1 rounded-full text-xs font-medium flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5" /> Approved</span>;
      case 'rejected':
        return <span className="bg-red-500/10 text-red-400 border border-red-500/20 px-3 py-1 rounded-full text-xs font-medium flex items-center gap-1.5"><XCircle className="w-3.5 h-3.5" /> Rejected</span>;
      default:
        return <span className="bg-yellow-500/10 text-yellow-400 border border-yellow-500/20 px-3 py-1 rounded-full text-xs font-medium flex items-center gap-1.5"><Clock className="w-3.5 h-3.5" /> Pending</span>;
    }
  };

  return (
    <div className="p-8 md:p-12 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6 mb-10">
        <motion.div
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          className="flex items-center gap-4"
        >
          <div className="w-12 h-12 rounded-2xl bg-purple-400/10 text-purple-400 flex items-center justify-center shrink-0">
            <FolderGit2 className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-3xl md:text-4xl font-display font-bold text-white mb-2">
              My Projects
            </h1>
            <p className="text-white/50">
              Manage projects you&apos;ve shared with the community.
            </p>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
        >
          <Link
            href="/u/projects/submit"
            className="flex items-center gap-2 bg-primary hover:bg-primary/90 text-white font-bold py-3 px-6 rounded-xl transition-colors shrink-0"
          >
            <Plus className="w-5 h-5" />
            <span>Submit New Project</span>
          </Link>
        </motion.div>
      </div>

      {loading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin"></div>
        </div>
      ) : projects.length > 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
          {projects.map((project, i) => (
            <motion.div
              key={project.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.1 }}
              className="bg-[#0C0C0E] border border-white/[0.06] rounded-3xl overflow-hidden flex flex-col h-full hover:border-white/10 transition-colors"
            >
              {project.banner ? (
                <div className="relative h-48 w-full bg-white/5">
                  <Image src={project.banner} alt={project.title} fill className="object-cover" />
                </div>
              ) : (
                <div className="h-32 w-full bg-gradient-to-br from-white/5 to-transparent flex items-center justify-center border-b border-white/[0.06]">
                  <FolderGit2 className="w-10 h-10 text-white/20" />
                </div>
              )}
              
              <div className="p-6 flex-1 flex flex-col">
                <div className="flex justify-between items-start gap-4 mb-3">
                  <h3 className="text-xl font-display font-bold text-white line-clamp-1">
                    {project.title}
                  </h3>
                  {getStatusBadge(project.status || 'pending')}
                </div>
                
                <p className="text-white/60 text-sm mb-6 line-clamp-2 flex-1">
                  {project.description}
                </p>

                {project.technologies && project.technologies.length > 0 && (
                  <div className="flex flex-wrap gap-2 mb-6">
                    {project.technologies.slice(0, 3).map((tech: string, idx: number) => (
                      <span key={idx} className="px-2.5 py-1 bg-white/5 text-white/70 text-xs rounded-lg border border-white/10">
                        {tech}
                      </span>
                    ))}
                    {project.technologies.length > 3 && (
                      <span className="px-2.5 py-1 bg-white/5 text-white/50 text-xs rounded-lg border border-white/10">
                        +{project.technologies.length - 3}
                      </span>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between pt-4 border-t border-white/[0.06]">
                  <div className="flex items-center gap-4">
                    <div className="flex items-center gap-1.5 text-white/50 text-sm">
                      <Heart className="w-4 h-4" /> {project.likes || 0}
                    </div>
                    <div className="flex items-center gap-1.5 text-white/50 text-sm">
                      <MessageCircle className="w-4 h-4" /> {project.commentsCount ?? 0}
                    </div>
                  </div>
                  
                  <div className="flex items-center gap-1.5">
                    {(() => {
                      const gh = getSafeHref(project.githubUrl, { allowRelative: false });
                      return gh ? (
                        <a href={gh} target="_blank" rel="noopener noreferrer" className="p-2 text-white/50 hover:text-white hover:bg-white/5 rounded-lg transition-colors" title="GitHub">
                          <GitBranch className="w-4 h-4" />
                        </a>
                      ) : null;
                    })()}
                    {(() => {
                      const demo = getSafeHref(project.demoUrl, { allowRelative: false });
                      return demo ? (
                        <a href={demo} target="_blank" rel="noopener noreferrer" className="p-2 text-white/50 hover:text-white hover:bg-white/5 rounded-lg transition-colors" title="Live Demo">
                          <ExternalLink className="w-4 h-4" />
                        </a>
                      ) : null;
                    })()}
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(project)}
                      className="p-2 text-white/50 hover:text-primary hover:bg-white/5 rounded-lg transition-colors"
                      title="Edit Submission"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(project.id, project.title)}
                      className="p-2 text-white/50 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
                      title="Delete Project"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      ) : (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="bg-[#0C0C0E] border border-white/[0.06] rounded-3xl p-12 text-center max-w-2xl mx-auto mt-10"
        >
          <div className="w-20 h-20 bg-white/5 rounded-full flex items-center justify-center mx-auto mb-6">
            <FolderGit2 className="w-10 h-10 text-white/20" />
          </div>
          <h2 className="text-2xl font-display font-bold text-white mb-4">No projects yet</h2>
          <p className="text-white/50 mb-8 max-w-md mx-auto">
            Share your work with the Connect Club community. Get feedback, likes, and build your portfolio.
          </p>
          <Link 
            href="/u/projects/submit"
            className="inline-flex items-center gap-2 bg-primary hover:bg-primary/90 text-white font-bold py-3 px-8 rounded-xl transition-colors"
          >
            Submit First Project
          </Link>
        </motion.div>
      )}

      {/* Edit Project Modal */}
      <AnimatePresence>
        {editingProject && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-[#111116] border border-zinc-800 rounded-3xl p-6 md:p-8 max-w-2xl w-full max-h-[90vh] overflow-y-auto space-y-6 shadow-2xl"
            >
              <div className="flex items-center justify-between pb-4 border-b border-zinc-800">
                <div>
                  <h2 className="text-xl font-bold text-white font-heading">Edit Project</h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Update details for &quot;{editingProject.title}&quot;
                  </p>
                </div>
                <button
                  onClick={() => setEditingProject(null)}
                  className="p-2 text-zinc-400 hover:text-white rounded-xl hover:bg-zinc-800 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveEdit} className="space-y-5">
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-zinc-300">Project Title</label>
                  <input
                    type="text"
                    required
                    value={editFormData.title}
                    onChange={(e) => setEditFormData((prev) => ({ ...prev, title: e.target.value }))}
                    className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-primary"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-semibold text-zinc-300">Description (min 50 chars)</label>
                  <textarea
                    rows={4}
                    required
                    value={editFormData.description}
                    onChange={(e) => setEditFormData((prev) => ({ ...prev, description: e.target.value }))}
                    className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-primary resize-none"
                  />
                  <div className="text-right text-[11px] text-zinc-500">
                    {editFormData.description.length} / 50 min
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-semibold text-zinc-300">Technologies</label>
                  <div className="w-full bg-zinc-900 border border-zinc-700 rounded-xl p-3 flex flex-wrap gap-2">
                    {editFormData.technologies.map((tech) => (
                      <span key={tech} className="bg-zinc-800 text-white text-xs px-2.5 py-1 rounded-lg flex items-center gap-1.5 border border-zinc-700">
                        {tech}
                        <button type="button" onClick={() => removeEditTech(tech)} className="hover:text-red-400">
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                    <input
                      type="text"
                      value={editTechInput}
                      onChange={(e) => setEditTechInput(e.target.value)}
                      onKeyDown={handleAddEditTech}
                      placeholder="Add tech & press Enter..."
                      className="bg-transparent border-none outline-none text-xs text-white placeholder-zinc-500 flex-1 min-w-[120px]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-zinc-300">GitHub URL</label>
                    <input
                      type="url"
                      value={editFormData.githubUrl}
                      onChange={(e) => setEditFormData((prev) => ({ ...prev, githubUrl: e.target.value }))}
                      placeholder="https://github.com/..."
                      className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-4 py-3 text-xs text-white focus:outline-none focus:border-primary"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-zinc-300">Live Demo URL</label>
                    <input
                      type="url"
                      value={editFormData.demoUrl}
                      onChange={(e) => setEditFormData((prev) => ({ ...prev, demoUrl: e.target.value }))}
                      placeholder="https://..."
                      className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-4 py-3 text-xs text-white focus:outline-none focus:border-primary"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-semibold text-zinc-300">Banner Image URL</label>
                  <input
                    type="url"
                    value={editFormData.bannerUrl}
                    onChange={(e) => setEditFormData((prev) => ({ ...prev, bannerUrl: e.target.value }))}
                    placeholder="https://..."
                    className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-4 py-3 text-xs text-white focus:outline-none focus:border-primary"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-800">
                  <button
                    type="button"
                    onClick={() => setEditingProject(null)}
                    className="px-4 py-2.5 rounded-xl text-xs font-medium text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="flex items-center gap-2 bg-primary hover:bg-primary/90 text-white text-xs font-bold px-6 py-2.5 rounded-xl transition-colors disabled:opacity-50"
                  >
                    {savingEdit ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4" />
                    )}
                    <span>Save Changes</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
