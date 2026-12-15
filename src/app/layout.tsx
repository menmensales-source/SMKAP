import type { Metadata } from "next";
import { AppProvider } from "@/components/AppProvider";
import { TopNav } from "@/components/TopNav";
import "./globals.css";

export const metadata: Metadata = {
  title: "SMK Air Putih Koperasi · 2027 书本预打包取货系统",
  description:
    "Sistem Pra-Bungkus & Pengambilan Buku Koperasi SMK Air Putih Kuantan 2027",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-Hans">
      <body className="min-h-screen antialiased">
        <AppProvider>
          <TopNav />
          <main>{children}</main>
        </AppProvider>
      </body>
    </html>
  );
}
