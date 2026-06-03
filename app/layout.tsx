import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Read Receipt",
  description: "AI領収書読み取り・仕訳CSV生成アプリ"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
