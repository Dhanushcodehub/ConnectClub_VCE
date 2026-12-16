"use client";

import { usePathname } from "next/navigation";
import { Navbar } from "./Navbar";
import { Footer } from "./Footer";
import { NotificationProvider } from "@/lib/contexts/NotificationContext";
import { GlobalChatListener } from "./chat/GlobalChatListener";
import { AuthProvider } from "@/lib/contexts/AuthContext";
import dynamic from "next/dynamic";
import { Preloader } from "./Preloader";

const ConnectAIChat = dynamic(
  () => import("@/components/ai/ConnectAIChat").then((m) => m.ConnectAIChat),
  { ssr: false }
);

export function ClientLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isPortal = pathname.startsWith("/admin") || pathname.startsWith("/member") || pathname.startsWith("/connect-ai") || pathname.startsWith("/feedback");
  const isCertificatePage = pathname.startsWith("/certificates/battleground");
  const hideSiteChrome = isPortal || isCertificatePage;

  if (isCertificatePage) {
    return <main className="flex-1 flex flex-col relative z-0">{children}</main>;
  }

  return (
    <AuthProvider>
      <NotificationProvider>
        <Preloader />
        {!hideSiteChrome && <Navbar />}
        
        <main className="flex-1 flex flex-col relative z-0">
          <GlobalChatListener />
          {children}
        </main>
        
        {!hideSiteChrome && <Footer />}
        <ConnectAIChat />
      </NotificationProvider>
    </AuthProvider>
  );
}
