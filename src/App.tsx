import React, { useCallback, useEffect, useState } from 'react';
import { CpaProvider } from './lib/cpaStore';
import { OfflineBanner } from './components/DesignSystem';
import { PublicLayout } from './components/PublicLayout';
import { PublicHome } from './pages/PublicHome';
import { CatalogPage, CourseDetailPage } from './pages/CatalogPages';
import {
  AboutPage,
  CertificationsPublicPage,
  ContactPage,
  HowItWorksPage,
  InstructorsPage,
  LegalPage,
} from './pages/PublicInfoPages';
import { LoginPage, RegisterPage } from './pages/AuthPages';
import { LmsPlayerPage } from './pages/LmsPlayerPage';
import { StudentPortalPage } from './pages/StudentPortalPage';
import { InstructorPortalPage } from './pages/InstructorPortalPage';
import { SuperAdminConsole } from './pages/admin/SuperAdminLayout';

const RAW_BASE = import.meta.env.BASE_URL || '/';
const BASE_PREFIX = RAW_BASE === '/' ? '' : RAW_BASE.replace(/\/+$/, '');

function getLogicalLocation(): { pathname: string; search: string } {
  const fullPath = window.location.pathname || '/';
  let stripped = fullPath;
  if (BASE_PREFIX && stripped.startsWith(BASE_PREFIX)) {
    stripped = stripped.slice(BASE_PREFIX.length) || '/';
  }
  if (stripped.length > 1 && stripped.endsWith('/')) {
    stripped = stripped.slice(0, -1);
  }
  return { pathname: stripped || '/', search: window.location.search || '' };
}

const RouterView: React.FC = () => {
  const [loc, setLoc] = useState<{ pathname: string; search: string }>(() => getLogicalLocation());

  useEffect(() => {
    const onPopState = () => setLoc(getLogicalLocation());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((target: string) => {
    const [rawPath, rawSearch] = target.split('?');
    const cleanPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
    const normalizedPath = cleanPath.length > 1 && cleanPath.endsWith('/') ? cleanPath.slice(0, -1) : cleanPath;
    const searchStr = rawSearch ? `?${rawSearch}` : '';
    const browserUrl = `${BASE_PREFIX}${normalizedPath}${searchStr}`;

    window.history.pushState(null, '', browserUrl);
    setLoc({ pathname: normalizedPath, search: searchStr });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const query = new URLSearchParams(loc.search);
  const { pathname } = loc;

  // Console privée Super Admin — totalement isolée du layout et des menus publics
  if (pathname === '/super-admin') {
    return <SuperAdminConsole onNavigate={navigate} />;
  }

  let content: React.ReactNode;

  if (pathname === '/') {
    content = <PublicHome onNavigate={navigate} />;
  } else if (pathname === '/formations') {
    content = (
      <CatalogPage
        initialCategorySlug={query.get('cat') || ''}
        onNavigate={navigate}
      />
    );
  } else if (pathname.startsWith('/formations/')) {
    const slug = decodeURIComponent(pathname.slice('/formations/'.length));
    content = <CourseDetailPage slug={slug} onNavigate={navigate} />;
  } else if (pathname === '/comment-ca-marche') {
    content = <HowItWorksPage onNavigate={navigate} />;
  } else if (pathname === '/formateurs') {
    content = <InstructorsPage onNavigate={navigate} />;
  } else if (pathname === '/certificats') {
    content = <CertificationsPublicPage />;
  } else if (pathname === '/a-propos') {
    content = <AboutPage />;
  } else if (pathname === '/contact') {
    content = <ContactPage />;
  } else if (pathname === '/mentions-legales') {
    content = <LegalPage />;
  } else if (pathname === '/connexion') {
    content = <LoginPage onNavigate={navigate} />;
  } else if (pathname === '/inscription') {
    content = (
      <RegisterPage
        initialCourseId={query.get('course') || ''}
        onNavigate={navigate}
      />
    );
  } else if (pathname === '/etudiant') {
    content = <StudentPortalPage onNavigate={navigate} />;
  } else if (pathname.startsWith('/lms/')) {
    const slug = decodeURIComponent(pathname.slice('/lms/'.length));
    content = <LmsPlayerPage slug={slug} onNavigate={navigate} />;
  } else if (pathname === '/formateur') {
    content = <InstructorPortalPage onNavigate={navigate} />;
  } else {
    content = <PublicHome onNavigate={navigate} />;
  }

  return (
    <PublicLayout currentPath={pathname} onNavigate={navigate}>
      {content}
    </PublicLayout>
  );
};

export default function App() {
  return (
    <CpaProvider>
      <OfflineBanner />
      <RouterView />
    </CpaProvider>
  );
}
