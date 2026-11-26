import type { Metadata } from "next";
import { Instrument_Sans, Newsreader } from "next/font/google";
import "./globals.css";

const newsreader = Newsreader({
  variable: "--font-heading",
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
});

const instrumentSans = Instrument_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Meridian Health, Voice Reception",
  description:
    "Clinical appointment scheduling and live voice reception desk for Meridian Health.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${newsreader.variable} ${instrumentSans.variable} h-full`}
    >
      <body className="font-sans antialiased text-[#26222E] selection:bg-[#3A86F5]/15 selection:text-[#26222E]">
        {children}
      </body>
    </html>
  );
}
