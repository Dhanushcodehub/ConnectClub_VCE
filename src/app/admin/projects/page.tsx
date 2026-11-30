"use client";

import { useEffect, useState } from "react";
import { collection, getDocs, doc, deleteDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import { ConnectProject } from "@/lib/data/projects";
import { Plus, Edit2, Trash2, CheckCircle2, XCircle, Clock, Users, FolderGit2 } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/contexts/AuthContext";
import { getAllCommunityProjects, moderateUserProject, deleteUserProject, createNotification, UserProject } from "@/lib/firebase/users";

export default function AdminProjectsPage() {
  const [activeTab, setActiveTab] = useState<"official" | "community">("official");
  const [projects, setProjects] = useState<ConnectProject[]>([]);
  const [communityProjects, setCommunityProjects] = useState<UserProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [communityLoading, setCommunityLoading] = useState(false);
  const { user } = useAuth();

  useEffect(() => {
    let active = true;
    if (user) {
      getDocs(collection(db, "projects")).then((querySnapshot) => {
        if (!active) return;
        if (!querySnapshot.empty) {
          const projectsData = querySnapshot.docs.map(d => ({ id: d.id, ...d.data() } as ConnectProject));
          setProjects(projectsData);
        } else {
          setProjects([]);
        }
        setLoading(false);
      }).catch(() => {
        if (active) setLoading(false);
      });

      getAllCommunityProjects().then((data) => {
        if (!active) return;
        setCommunityProjects(data);
        setCommunityLoading(false);
      }).catch(() => {
        if (active) setCommunityLoading(false);
      });
    } else {
      const timer = setTimeout(() => {
        if (active) setLoading(false);
      }, 0);
      return () => {
        active = false;
        clearTimeout(timer);
      };
    }
    return () => {
      active = false;
    };
  }, [user]);

  const handleDelete = async (id: string, name: string) => {
    if (confirm(`Are you sure you want to delete "${name}"? This cannot be undone.`)) {
      try {
        await deleteDoc(doc(db, "projects", id));
        setProjects(projects.filter(p => p.id !== id));
        
        // Instantly revalidate the public cache
        await fetch("/api/admin/revalidate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paths: ["/projects", "/"] }),
        });
      } catch (error) {
        console.error("Error deleting project:", error);
        alert("Failed to delete project.");
      }
    }
  };

  const handleModerateCommunityProject = async (project: UserProject, newStatus: "approved" | "rejected") => {
    try {
      await moderateUserProject(project.id, newStatus);
      setCommunityProjects(prev => prev.map(p => p.id === project.id ? { ...p, status: newStatus } : p));

      // Notify the student about the moderation decision
      if (project.userId) {
        await createNotification({
          userId: project.userId,
          type: "project",
          title: newStatus === "approved" ? "🎉 Project Approved!" : "Project Review Update",
          message: newStatus === "approved"
            ? `Your project "${project.title}" has been approved and is now live on the Connect Club showcase!`
            : `Your project "${project.title}" was reviewed and not approved for the public showcase at this time.`,
          read: false,
          actionUrl: newStatus === "approved" ? `/projects/${project.id}` : "/u/projects",
        }).catch(() => {});
      }

      // Revalidate projects page so changes reflect immediately
      await fetch("/api/admin/revalidate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paths: ["/projects", "/"] }),
      }).catch(() => {});
    } catch (error) {
      console.error("Error moderating community project:", error);
      alert("Failed to update project status.");
    }
  };

  const handleDeleteCommunityProject = async (project: UserProject) => {
    if (confirm(`Are you sure you want to delete "${project.title}"? This cannot be undone.`)) {
      try {
        await deleteUserProject(project.id, project.userId);
        setCommunityProjects(prev => prev.filter(p => p.id !== project.id));
      } catch (error) {
        console.error("Error deleting community project:", error);
        alert("Failed to delete community project.");
      }
    }
  };

  const pendingCommunityCount = communityProjects.filter(p => p.status === "pending").length;

  return (
    <div>
      <header className="px-4 sm:px-6 md:px-8 py-4 sm:py-6 border-b border-white/5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight truncate">Manage Projects</h1>
          <p className="text-xs text-white/40 mt-0.5">Oversee official club showcases and student community submissions</p>
        </div>
        <div className="flex items-center gap-3">
          <Link 
            href="/admin/projects/create" 
            className="bg-primary hover:bg-primary/90 text-white px-3 sm:px-4 py-2 rounded-lg sm:rounded-xl font-medium text-xs sm:text-sm flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 transition-colors shadow-md active:scale-95"
          >
            <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>Add Project</span>
          </Link>
        </div>
      </header>

      {/* Tabs */}
      <div className="px-4 sm:px-6 md:px-8 pt-4 border-b border-white/5 flex gap-4 bg-white/[0.01]">
        <button
          onClick={() => setActiveTab("official")}
          className={cn(
            "pb-3 text-sm font-semibold border-b-2 transition-colors flex items-center gap-2",
            activeTab === "official"
              ? "border-primary text-primary"
              : "border-transparent text-white/50 hover:text-white"
          )}
        >
          <FolderGit2 className="w-4 h-4" />
          <span>Official Showcases</span>
          <span className="text-xs px-2 py-0.5 rounded-full bg-white/5 text-white/70">
            {projects.length}
          </span>
        </button>
        <button
          onClick={() => setActiveTab("community")}
          className={cn(
            "pb-3 text-sm font-semibold border-b-2 transition-colors flex items-center gap-2",
            activeTab === "community"
              ? "border-primary text-primary"
              : "border-transparent text-white/50 hover:text-white"
          )}
        >
          <Users className="w-4 h-4" />
          <span>Community Submissions</span>
          {pendingCommunityCount > 0 ? (
            <span className="text-xs px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold border border-amber-500/30">
              {pendingCommunityCount} pending
            </span>
          ) : (
            <span className="text-xs px-2 py-0.5 rounded-full bg-white/5 text-white/70">
              {communityProjects.length}
            </span>
          )}
        </button>
      </div>

      <div className="p-4 sm:p-6 md:p-8">
        {activeTab === "official" ? (
          loading ? (
            <div className="flex flex-col items-center justify-center py-20">
              <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin mb-4"></div>
              <p className="text-white/50 font-medium">Loading projects...</p>
            </div>
          ) : projects.length === 0 ? (
            <div className="bg-[#0c0c0e] border border-white/5 rounded-3xl p-16 text-center max-w-2xl mx-auto">
              <div className="w-16 h-16 rounded-full bg-white/5 flex items-center justify-center mx-auto mb-4">
                <Plus className="w-8 h-8 text-white/20" />
              </div>
              <h3 className="text-xl font-bold text-white mb-2">No projects yet</h3>
              <p className="text-white/50 mb-6 max-w-md mx-auto">Your portfolio is empty. Add your first project to showcase what Connect Club has built.</p>
              <Link 
                href="/admin/projects/create" 
                className="bg-white/5 text-white hover:bg-white/10 border border-white/10 px-6 py-2.5 rounded-lg font-medium transition-colors inline-block"
              >
                Create First Project
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 max-w-7xl mx-auto">
              {projects.map((project) => (
                <div key={project.id} className="bg-[#0c0c0e] border border-white/5 rounded-3xl p-6 hover:border-white/10 transition-colors shadow-lg flex flex-col h-full group relative overflow-hidden">
                  <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-white/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity"></div>
                  
                  <div className="flex justify-between items-start mb-6">
                    <span className={cn(
                      "px-3 py-1 rounded-full text-[10px] font-bold border uppercase tracking-wider",
                      project.status === "Live" ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" : 
                      project.status === "Archived" ? "bg-white/5 text-white/50 border-white/5" :
                      "bg-blue-500/10 text-blue-400 border-blue-500/20"
                    )}>
                      {project.status}
                    </span>
                    
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity bg-white/5 p-1 rounded-xl border border-white/5">
                      <Link href={`/admin/projects/${project.id}/edit`} className="p-1.5 text-white/50 hover:text-white hover:bg-white/10 rounded-lg transition-colors">
                        <Edit2 className="w-4 h-4" />
                      </Link>
                      <div className="w-px h-3 bg-white/10"></div>
                      <button onClick={() => handleDelete(project.id, project.name)} className="p-1.5 text-red-400/70 hover:text-red-400 hover:bg-red-400/10 rounded-lg transition-colors">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  
                  <h3 className="text-xl font-bold text-white mb-2 group-hover:text-primary transition-colors">{project.name}</h3>
                  <p className="text-sm text-white/50 line-clamp-3 mb-8 flex-1 leading-relaxed">
                    {project.description || "No description provided."}
                  </p>
                  
                  <div className="mt-auto">
                    <div className="flex flex-wrap gap-2">
                      {project.technologies?.slice(0, 3).map(tech => (
                        <span key={tech} className="text-[11px] font-medium text-white/40 bg-white/[0.02] border border-white/5 px-2.5 py-1 rounded-md">
                          {tech}
                        </span>
                      ))}
                      {project.technologies?.length > 3 && (
                        <span className="text-[11px] font-medium text-white/40 bg-white/[0.02] border border-white/5 px-2.5 py-1 rounded-md">
                          +{project.technologies.length - 3}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : (
          /* Community Submissions Tab */
          communityLoading ? (
            <div className="flex flex-col items-center justify-center py-20">
              <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin mb-4"></div>
              <p className="text-white/50 font-medium">Loading community submissions...</p>
            </div>
          ) : communityProjects.length === 0 ? (
            <div className="bg-[#0c0c0e] border border-white/5 rounded-3xl p-16 text-center max-w-2xl mx-auto">
              <div className="w-16 h-16 rounded-full bg-white/5 flex items-center justify-center mx-auto mb-4">
                <Users className="w-8 h-8 text-white/20" />
              </div>
              <h3 className="text-xl font-bold text-white mb-2">No community submissions yet</h3>
              <p className="text-white/50 max-w-md mx-auto">When students submit projects from their dashboard, they will appear here for admin review and approval.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 max-w-7xl mx-auto">
              {communityProjects.map((project) => (
                <div key={project.id} className="bg-[#0c0c0e] border border-white/5 rounded-3xl p-6 hover:border-white/10 transition-colors shadow-lg flex flex-col h-full relative">
                  <div className="flex justify-between items-start mb-4">
                    <span className={cn(
                      "px-3 py-1 rounded-full text-[10px] font-bold border uppercase tracking-wider flex items-center gap-1",
                      project.status === "approved"
                        ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                        : project.status === "rejected"
                        ? "bg-red-500/10 text-red-400 border-red-500/20"
                        : "bg-amber-500/10 text-amber-300 border-amber-500/20 animate-pulse"
                    )}>
                      {project.status === "approved" && <CheckCircle2 className="w-3 h-3" />}
                      {project.status === "rejected" && <XCircle className="w-3 h-3" />}
                      {project.status === "pending" && <Clock className="w-3 h-3" />}
                      <span>{project.status || "pending"}</span>
                    </span>

                    <button
                      onClick={() => handleDeleteCommunityProject(project)}
                      className="p-1.5 text-red-400/70 hover:text-red-400 hover:bg-red-400/10 rounded-lg transition-colors"
                      title="Delete Submission"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <h3 className="text-lg font-bold text-white mb-1">{project.title}</h3>
                  <p className="text-xs text-primary font-medium mb-3">By {project.authorName || "Student"}</p>
                  
                  <p className="text-xs text-white/50 line-clamp-3 mb-6 flex-1 leading-relaxed">
                    {project.description || "No description provided."}
                  </p>

                  <div className="space-y-4 pt-4 border-t border-white/5 mt-auto">
                    <div className="flex flex-wrap gap-1.5">
                      {project.technologies?.slice(0, 3).map((tech) => (
                        <span key={tech} className="text-[10px] font-medium text-white/40 bg-white/[0.02] border border-white/5 px-2 py-0.5 rounded">
                          {tech}
                        </span>
                      ))}
                    </div>

                    {/* Moderation Controls */}
                    <div className="flex items-center gap-2 pt-2">
                      {project.status !== "approved" && (
                        <button
                          onClick={() => handleModerateCommunityProject(project, "approved")}
                          className="flex-1 flex items-center justify-center gap-1.5 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 text-xs font-semibold py-2 px-3 rounded-xl transition-all"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Approve</span>
                        </button>
                      )}
                      {project.status !== "rejected" && (
                        <button
                          onClick={() => handleModerateCommunityProject(project, "rejected")}
                          className="flex-1 flex items-center justify-center gap-1.5 bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-400 text-xs font-semibold py-2 px-3 rounded-xl transition-all"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )
        )}
      </div>
    </div>
  );
}
