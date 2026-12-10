'use client';

import dynamic from 'next/dynamic';
import { chooseLang, readStoredLang, translate } from '../../../client/src/locale';

function StudioLoading() {
  const lang = typeof window === 'undefined' ? 'en' : chooseLang(readStoredLang(), window.navigator.language);
  return <div style={{ background: '#1e2228', color: '#8b949e', height: '100vh', padding: 24 }}>{translate('Cargando SynBio Studio…', lang)}</div>;
}

const StudioApp = dynamic(() => import('@/components/studio/StudioApp'), {
  ssr: false,
  loading: () => <StudioLoading />,
});

export default function HomePage() {
  return <StudioApp />;
}
