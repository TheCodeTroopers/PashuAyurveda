import type { Metadata } from "next";
import "./globals.css";
import { ToastProvider } from "@/components/ToastContext";

export const metadata: Metadata = {
  title: "Pashu Ayurveda Prabodhana — Veterinary Clinical Reference",
  description:
    "Pashu Ayurveda Prabodhana (पशु आयुर्वेद प्रबोधन): Classical veterinary Ayurveda compendium — Siddhanta, Dravyaguna, Roga, Chikitsa, and Aushadha Yoga.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          href="https://fonts.googleapis.com/css2?family=Tiro+Devanagari+Sanskrit&family=Rozha+One&family=Amita:wght@400;700&family=Marcellus&family=Noto+Sans:wght@400;600&family=JetBrains+Mono:wght@400;500&display=swap"
          rel="stylesheet"
        />
      </head>
      <body
        suppressHydrationWarning
        className="min-h-full flex flex-col font-sans antialiased"
      >
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
