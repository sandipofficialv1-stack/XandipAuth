import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'XandipAuth — Multi-App Licensing & Auth Control Plane',
  description:
    'XandipAuth multi-app authentication, license key management, and hardware ID locking platform built with Next.js and PostgreSQL.',
  openGraph: {
    title: 'XandipAuth — Multi-App Licensing & Auth Control Plane',
    description:
      'XandipAuth multi-app authentication, license key management, and hardware ID locking platform built with Next.js and PostgreSQL.',
    type: 'website',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-[#06080c] font-sans text-zinc-100 antialiased">
        {children}
      </body>
    </html>
  );
}
