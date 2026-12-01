import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Space_Grotesk, Space_Mono } from "next/font/google";
import { ThemeScript } from "@skylab-kulubu/skylcn-ui";
import { ThemeSync } from "@/components/layout/ThemeSync";
import { themeMigrationScript } from "@/lib/theme";
import { Providers } from "./providers";
import "./globals.css";

// skylcn-ui's faces (ADR 0064: the products use Space Grotesk and Space Mono).
const sans = Space_Grotesk({
  variable: "--skylcn-font-sans",
  subsets: ["latin", "latin-ext"],
});

const mono = Space_Mono({
  variable: "--skylcn-font-mono",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "700"],
});

export const metadata: Metadata = {
  // The product name as Forms writes its own ("SKY LAB Forms", "%s | SKY LAB Forms").
  title: { default: "SKY LAB Notify", template: "%s | SKY LAB Notify" },
  description: "SKY LAB Notify: e-posta ve bildirim gönderimi, şablonlar ve listeler.",
  icons: { icon: "/favicon.ico" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // The proxy's nonce (src/proxy.ts): the policy runs only the inline scripts that carry it.
  // Reading it renders every page per request, which a nonce needs anyway.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    // The theme scripts set data-theme before React hydrates (src/lib/theme.ts).
    <html lang="tr" className={`${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: themeMigrationScript }} />
        <ThemeScript nonce={nonce} />
      </head>
      <body className="antialiased">
        <Providers>
          <ThemeSync />
          {children}
        </Providers>
      </body>
    </html>
  );
}
