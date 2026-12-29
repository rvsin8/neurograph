import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import './globals.css';
import './studio.css';
import './evidence-console.css';
import './finder.css';

const text = localFont({ src: './fonts/manrope.woff2', variable: '--font-text', weight: '200 800', display: 'swap' });
const display = localFont({ src: './fonts/space-grotesk.woff2', variable: '--font-display', weight: '300 700', display: 'swap' });
const serif = localFont({
  src: [
    { path: './fonts/stix-two-text-latin-wght-normal.woff2', style: 'normal', weight: '400 700' },
    { path: './fonts/stix-two-text-latin-wght-italic.woff2', style: 'italic', weight: '400 700' },
  ],
  variable: '--font-serif',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'NeuroGraph',
  description: 'An interactive cortical microcircuit. Every light in the scene is the state of a running spiking simulation.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#071119',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${text.variable} ${serif.variable} ${display.variable}`}>
      <body>{children}</body>
    </html>
  );
}
