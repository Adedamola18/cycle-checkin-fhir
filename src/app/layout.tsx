import type { Metadata, Viewport } from "next";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/figtree";
import "@fontsource-variable/atkinson-hyperlegible-mono";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cycle check-in: one schema from form to FHIR",
  description:
    "A daily cycle check-in where the form, the API and the FHIR export share one typed schema. Synthetic data only.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#fbfbff",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
