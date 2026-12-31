import './globals.css';
import './mobile.css';
import { getThemeInitScript } from '@/lib/theme';
import { getRscNavigationGuardScript } from '@/lib/rscNavigationGuard';
import { getFrameGuardScript } from '@/lib/frameGuard';
import localFont from 'next/font/local';
import ContactEmailSignupGate from '../components/ContactEmailSignupGate';

const spaceGrotesk = localFont({
  src: './fonts/space-grotesk-latin.woff2',
  variable: '--font-body',
  weight: '300 700',
  display: 'swap',
});

export const viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', interactiveWidget: 'resizes-content' };

export const metadata = {
  title: 'Vanta Studio',
  description: 'Studio management platform for Vanta artists.',
  icons: { icon: '/favicon.ico?v=2', apple: '/app/apple-touch-icon.png?v=2' },
  // Installable from the browser (Add to Home Screen). On iPhone this is required
  // for new-booking notifications.
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Vanta Studio', statusBarStyle: 'black' },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: getFrameGuardScript() }} />
        <script dangerouslySetInnerHTML={{ __html: getRscNavigationGuardScript() }} />
      </head>
      <body className={spaceGrotesk.variable}>
        <script dangerouslySetInnerHTML={{ __html: getThemeInitScript() }} />
        {children}
        <ContactEmailSignupGate />
      </body>
    </html>
  );
}
