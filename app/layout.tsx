import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'DataGuard — Transaction Validation Platform',
  description: 'AI-powered transaction data validation and processing for e-commerce and CRM teams.',
  icons: { icon: '/favicon.svg' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
