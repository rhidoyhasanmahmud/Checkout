import type { Metadata } from "next";
import "./globals.css";
import { DynamicProvider } from "@/components/DynamicProvider";
import { Header } from "@/components/Header";

export const metadata: Metadata = {
  title: "Checkout",
  description: "Testnet payment research prototype",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">
        <DynamicProvider>
          <Header />
          {children}
        </DynamicProvider>
      </body>
    </html>
  );
}
