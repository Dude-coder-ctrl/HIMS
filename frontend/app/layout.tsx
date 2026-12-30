import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "../components/AuthProvider";
import { ToastProvider } from "../src/components/ui/ToastProvider";

export const metadata: Metadata = {
  title: "Sign in | HTU IMS",
  description: "Sign in to the HO Technical University inventory management system.",
  icons: {
    icon: "/htu-logo.png",
    shortcut: "/htu-logo.png",
    apple: "/htu-logo.png",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col"><AuthProvider><ToastProvider>{children}</ToastProvider></AuthProvider></body>
    </html>
  );
}
