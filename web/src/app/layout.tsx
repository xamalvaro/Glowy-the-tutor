import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible, Fredoka } from "next/font/google";
import "./globals.css";
import "./concert.css";
import "./status.css";
import "./heard.css";
import "./a11y.css";
import "./world.css";
import { MOTION_SCRIPT } from "@/stage/motion";

const body = Atkinson_Hyperlegible({
  weight: ["400", "700"],
  subsets: ["latin"],
  variable: "--font-body",
});
const display = Fredoka({ weight: ["500", "600"], subsets: ["latin"], variable: "--font-display" });

export const metadata: Metadata = {
  title: "Glowy",
  description: "Voice lessons with Glowy",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#2a1630" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // The script below may add data-motion before React starts, so the attributes can differ.
    <html lang="en" className={`${body.variable} ${display.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: MOTION_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
