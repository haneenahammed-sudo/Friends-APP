import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Friends App — Connect, Events & Celebrities',
  description: 'Random Friend Audio Calls, Location Events, Celebrity Premium Calls, Support & Admin',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
