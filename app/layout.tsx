import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ThemeProvider } from '@/context/ThemeContext';
import { AuthProvider } from '@/context/AuthContext';
import GlobalNotificationPermissionPrompt from '@/components/notifications/GlobalNotificationPermissionPrompt';
import AnnouncementsBanner from '@/components/AnnouncementsBanner';
import OfflineIndicator from '@/components/OfflineIndicator';
import PlatformLaunchIntro from '@/components/PlatformLaunchIntro';
import DeviceBanShield from '@/components/DeviceBanShield';

export const viewport: Viewport = {
  themeColor: '#059669',
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  title: {
    default: 'Easy English مع مستر محمد رضوان | منصة اللغة الإنجليزية للثانوية العامة والأزهرية',
    template: '%s | Easy English مع مستر محمد رضوان',
  },
  description: 'المنصة التعليمية المتطورة لتدريس وتأسيس مادة اللغة الإنجليزية لطلاب المرحلة الثانوية العامة والأزهرية، شرح القواعد والكلمات والقصة وبنك الأسئلة مع مستر محمد رضوان.',
  keywords: [
    'Easy English',
    'Easy English مع مستر محمد رضوان',
    'مستر محمد رضوان',
    'محمد رضوان',
    'منصة إنجليزي ثانوية عامة',
    'اللغة الإنجليزية للثانوية العامة',
    'اللغة الإنجليزية للثانوية الأزهرية',
    'شرح جرامر إنجليزي',
    'مراجعات إنجليزي ثانوية عامة',
  ],
  authors: [{ name: 'مستر محمد رضوان' }],
  creator: 'مستر محمد رضوان',
  publisher: 'Easy English مع مستر محمد رضوان',
  formatDetection: {
    telephone: true,
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'EasyEnglish',
  },
  icons: {
    icon: [
      { url: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
      { url: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
    ],
    shortcut: '/logo.png',
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  openGraph: {
    title: 'Easy English مع مستر محمد رضوان | منصة اللغة الإنجليزية للثانوية العامة والأزهرية',
    description: 'المنصة التعليمية المتطورة لتدريس وتأسيس مادة اللغة الإنجليزية لطلاب المرحلة الثانوية العامة والأزهرية مع مستر محمد رضوان.',
    siteName: 'Easy English مع مستر محمد رضوان',
    locale: 'ar_EG',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Easy English مع مستر محمد رضوان | منصة اللغة الإنجليزية للثانوية العامة والأزهرية',
    description: 'المنصة التعليمية لتدريس وشرح مادة اللغة الإنجليزية لطلاب الثانوية العامة والأزهرية مع مستر محمد رضوان.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'EducationalOrganization',
    name: 'Easy English مع مستر محمد رضوان',
    alternateName: 'Easy English Platform',
    description: 'المنصة التعليمية المتطورة لتدريس وتأسيس مادة اللغة الإنجليزية لطلاب المرحلة الثانوية العامة والأزهرية.',
    url: 'https://easyenglish-mrradwan.com',
    logo: 'https://easyenglish-mrradwan.com/logo.png',
    founder: {
      '@type': 'Person',
      name: 'محمد رضوان (Mr. Mohamed Radwan)',
      jobTitle: 'كبير معلمي ومعدي مادة اللغة الإنجليزية',
    },
    educationalCredentialAwarded: 'شهادة إتمام كورسات اللغة الإنجليزية للثانوية العامة والأزهرية',
  };

  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <body className="antialiased bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 min-h-screen" suppressHydrationWarning>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
        />
        <ThemeProvider>
          <AuthProvider>
            <DeviceBanShield>
              <PlatformLaunchIntro />
              <AnnouncementsBanner />
              {children}
              <GlobalNotificationPermissionPrompt />
              <OfflineIndicator />
            </DeviceBanShield>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
