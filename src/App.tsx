import React, { useState, useEffect, lazy, Suspense } from 'react';
import { ViewType, Property } from './types';
import { listarPropiedades } from './lib/api';
import { FiltrosBusqueda, filtrosAQuery } from './lib/filtros';
import { idDesdeRuta, metaPropiedad, rutaPropiedad } from './lib/paginaPropiedad';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { WhatsAppFloatingButton } from './components/WhatsAppFloatingButton';
import { HomeView } from './views/HomeView';

// Code splitting: secondary views and modals loaded asynchronously on demand
const PortfolioView = lazy(() => import('./views/PortfolioView').then((m) => ({ default: m.PortfolioView })));
const ConveyancingView = lazy(() => import('./views/ConveyancingView').then((m) => ({ default: m.ConveyancingView })));
const ContactView = lazy(() => import('./views/ContactView').then((m) => ({ default: m.ContactView })));
const AdminView = lazy(() => import('./views/AdminView').then((m) => ({ default: m.AdminView })));

const PropertyView = lazy(() => import('./views/PropertyView').then((m) => ({ default: m.PropertyView })));
const AppointmentModal = lazy(() =>
  import('./components/AppointmentModal').then((m) => ({ default: m.AppointmentModal }))
);
const ValuationModal = lazy(() =>
  import('./components/ValuationModal').then((m) => ({ default: m.ValuationModal }))
);
const SeoStrategyModal = lazy(() =>
  import('./components/SeoStrategyModal').then((m) => ({ default: m.SeoStrategyModal }))
);
const SellerWelcomeModal = lazy(() =>
  import('./components/SellerWelcomeModal').then((m) => ({ default: m.SellerWelcomeModal }))
);

const VIEW_METADATA: Record<ViewType, { title: string; description: string; canonical: string; robots?: string }> = {
  inicio: {
    title: 'Inmo Astudillo | Inmobiliaria en Pastaza, Ventas de Terrenos en Puyo & Trámites Notariales Ecuador',
    description: 'Inmobiliaria en Pastaza: ventas de terrenos en Puyo, casas y fincas con estudio de títulos. Asesoría en trámites notariales en Ecuador.',
    canonical: 'https://inmo-astudillo.com/',
  },
  propiedades: {
    title: 'Propiedades y Terrenos en Venta en Puyo, Pastaza | Inmo Astudillo',
    description: 'Venta de terrenos, lotes urbanizados, casas y fincas en Puyo y la provincia de Pastaza con levantamiento planimétrico y títulos saneados.',
    canonical: 'https://inmo-astudillo.com/propiedades',
  },
  tramites: {
    title: 'Trámites Notariales e Inmobiliarios en Ecuador | Inmo Astudillo',
    description: 'Asesoría en trámites notariales en Ecuador: promesas de compraventa, minutas, levantamiento de hipotecas, estudio de títulos, cálculo de alcabalas y plusvalía.',
    canonical: 'https://inmo-astudillo.com/tramites',
  },
  contacto: {
    title: 'Contacto y Ubicación en Puyo, Pastaza | Inmo Astudillo',
    description: 'Visítanos en Calle Lucindo Ortega y 9 de Octubre, Puyo, Pastaza. Teléfono y WhatsApp directo +593 994773533. Corredor Cbr. Daniel Astudillo.',
    canonical: 'https://inmo-astudillo.com/contacto',
  },
  admin: {
    title: 'Panel de Administración | Inmo Astudillo',
    description: 'Acceso privado de administración para gestión de propiedades de Inmo Astudillo.',
    canonical: 'https://inmo-astudillo.com/admin',
    robots: 'noindex, nofollow',
  },
};

function getViewFromLocation(): ViewType {
  if (typeof window === 'undefined') return 'inicio';

  // 1. Revisar ruta limpia en pathname (ej: /propiedades, /tramites, /contacto, /admin)
  const path = window.location.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
  if (['propiedades', 'tramites', 'contacto', 'admin'].includes(path)) {
    return path as ViewType;
  }
  if (path.startsWith('propiedades/')) return 'propiedades';

  // 2. Revisar hash como respaldo compatible (ej: #propiedades, #tramites, #admin)
  if (window.location.hash) {
    if (window.location.hash === '#admin') return 'admin';
    const hash = window.location.hash.replace('#', '').toLowerCase();
    if (['inicio', 'propiedades', 'tramites', 'contacto', 'admin'].includes(hash)) {
      return hash as ViewType;
    }
  }

  return 'inicio';
}

function leerRutaDetalle(): string | null {
  const { pathname } = window.location;
  return pathname.startsWith('/propiedades/') ? pathname : null;
}

export default function App() {
  // Navigation state sincronizado con pathname y hash
  const [currentView, setCurrentView] = useState<ViewType>(getViewFromLocation);
  // Ruta /propiedades/... abierta, o null si no es la página de una propiedad
  const [rutaDetalle, setRutaDetalle] = useState<string | null>(leerRutaDetalle);

  // Real properties from Cloudflare D1 Backend (no sample data, no localStorage)
  const [properties, setProperties] = useState<Property[]>([]);
  const [propiedadesListas, setPropiedadesListas] = useState(false);
  const idDetalle = rutaDetalle ? idDesdeRuta(rutaDetalle) : null;
  const propiedadAbierta = (idDetalle && properties.find((p) => p.id.startsWith(idDetalle))) || null;

  // Sincronizar navegacion hacia adelante / atras con history API y hash
  useEffect(() => {
    const syncLocation = () => {
      setCurrentView(getViewFromLocation());
      setRutaDetalle(leerRutaDetalle());
    };

    window.addEventListener('popstate', syncLocation);
    window.addEventListener('hashchange', syncLocation);
    return () => {
      window.removeEventListener('popstate', syncLocation);
      window.removeEventListener('hashchange', syncLocation);
    };
  }, []);

  // Actualizador dinamico de metaetiquetas SEO y canónicas por vista
  useEffect(() => {
    // Mientras carga una propiedad se conservan las etiquetas que envió el servidor
    if (rutaDetalle && !propiedadAbierta) return;
    const meta: { title: string; description: string; canonical: string; robots?: string } = propiedadAbierta
      ? metaPropiedad(propiedadAbierta)
      : VIEW_METADATA[currentView] || VIEW_METADATA.inicio;
    document.title = meta.title;

    const setMeta = (selector: string, attr: string, value: string) => {
      let el = document.querySelector(selector);
      if (!el) {
        el = document.createElement(selector.startsWith('link') ? 'link' : 'meta');
        if (selector.includes('[name=')) {
          const match = selector.match(/\[name="([^"]+)"\]/);
          if (match) (el as HTMLMetaElement).name = match[1];
        } else if (selector.includes('[property=')) {
          const match = selector.match(/\[property="([^"]+)"\]/);
          if (match) (el as HTMLMetaElement).setAttribute('property', match[1]);
        } else if (selector.includes('[rel=')) {
          const match = selector.match(/\[rel="([^"]+)"\]/);
          if (match) (el as HTMLLinkElement).rel = match[1];
        }
        document.head.appendChild(el);
      }
      el.setAttribute(attr, value);
    };

    setMeta('meta[name="description"]', 'content', meta.description);
    setMeta('link[rel="canonical"]', 'href', meta.canonical);
    setMeta('meta[property="og:title"]', 'content', meta.title);
    setMeta('meta[property="og:description"]', 'content', meta.description);
    setMeta('meta[property="og:url"]', 'content', meta.canonical);
    setMeta('meta[name="twitter:title"]', 'content', meta.title);
    setMeta('meta[name="twitter:description"]', 'content', meta.description);
    setMeta(
      'meta[name="robots"]',
      'content',
      meta.robots || 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
    );
  }, [currentView, rutaDetalle, propiedadAbierta]);

  // Fetch live properties from Cloudflare D1 backend
  useEffect(() => {
    listarPropiedades()
      .then((data) => {
        if (Array.isArray(data)) setProperties(data);
      })
      .catch((e) => {
        console.warn('API /api/propiedades no disponible en previsualización local:', e);
      })
      .finally(() => setPropiedadesListas(true));
  }, [currentView]);

  // Modals state
  const [appointmentProperty, setAppointmentProperty] = useState<Property | null>(null);
  const [isAppointmentOpen, setIsAppointmentOpen] = useState(false);
  const [isValuationOpen, setIsValuationOpen] = useState(false);
  const [isSeoStrategyOpen, setIsSeoStrategyOpen] = useState(false);
  const [isSellerModalOpen, setIsSellerModalOpen] = useState(false);

  // Floating welcome card for sellers: auto-prompt after 8s
  useEffect(() => {
    const hasSeen = sessionStorage.getItem('inmo_astudillo_seller_prompt_seen');
    if (!hasSeen && window.location.hash !== '#admin') {
      const timer = setTimeout(() => {
        if (window.location.hash !== '#admin') {
          setIsSellerModalOpen(true);
        }
      }, 8000);
      return () => clearTimeout(timer);
    }
  }, []);

  const handleCloseSellerModal = () => {
    setIsSellerModalOpen(false);
    sessionStorage.setItem('inmo_astudillo_seller_prompt_seen', 'true');
  };

  const handleNavigate = (view: ViewType) => {
    setCurrentView(view);
    setRutaDetalle(null);
    const targetPath = view === 'inicio' ? '/' : `/${view}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ view }, '', targetPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSearch = (filtros: FiltrosBusqueda) => {
    window.history.pushState({ view: 'propiedades' }, '', `/propiedades${filtrosAQuery(filtros)}`);
    setCurrentView('propiedades');
    setRutaDetalle(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenProperty = (property: Property) => {
    const ruta = rutaPropiedad(property);
    window.history.pushState({ view: 'propiedades' }, '', ruta);
    setCurrentView('propiedades');
    setRutaDetalle(ruta);
    window.scrollTo({ top: 0 });
  };

  const handleScheduleVisit = (property: Property) => {
    setAppointmentProperty(property);
    setIsAppointmentOpen(true);
  };

  const handleOpenGeneralAppointment = () => {
    setAppointmentProperty(null);
    setIsAppointmentOpen(true);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#f8faf7] text-[#191c1b] selection:bg-[#caead8] selection:text-[#004215]">
      {/* Navigation Header (hidden when on admin view for focused screen) */}
      {currentView !== 'admin' && (
        <Navbar
          currentView={currentView}
          onNavigate={handleNavigate}
          onOpenValuation={() => setIsValuationOpen(true)}
          onOpenSellerModal={() => setIsSellerModalOpen(true)}
          onToggleAdmin={() => handleNavigate('admin')}
        />
      )}

      {/* Main View Area */}
      <main className="flex-1 w-full">
        {currentView === 'inicio' && (
          <HomeView
            properties={properties}
            onOpenProperty={handleOpenProperty}
            onScheduleVisit={handleScheduleVisit}
            onNavigate={handleNavigate}
            onSearch={handleSearch}
            onOpenValuation={() => setIsValuationOpen(true)}
          />
        )}

        <Suspense fallback={<div className="min-h-[50vh] flex items-center justify-center"><div className="w-8 h-8 border-3 border-emerald-800 border-t-transparent rounded-full animate-spin" /></div>}>
          {currentView === 'propiedades' && rutaDetalle && (
            <PropertyView
              key={rutaDetalle}
              property={propiedadAbierta}
              cargando={!propiedadesListas}
              onVerTodas={() => handleNavigate('propiedades')}
            />
          )}

          {currentView === 'propiedades' && !rutaDetalle && (
            <PortfolioView
              onOpenProperty={handleOpenProperty}
              onNavigate={handleNavigate}
              onOpenAppointmentModal={handleOpenGeneralAppointment}
            />
          )}

          {currentView === 'tramites' && (
            <ConveyancingView
              onOpenAppointmentModal={handleOpenGeneralAppointment}
            />
          )}

          {currentView === 'contacto' && (
            <ContactView />
          )}

          {currentView === 'admin' && (
            <AdminView onBackToHome={() => handleNavigate('inicio')} />
          )}
        </Suspense>
      </main>

      {/* Global Modals loaded on demand via Suspense */}
      <Suspense fallback={null}>
        {/* Global Visit & Valuation Schedule Modal */}
        {isAppointmentOpen && (
          <AppointmentModal
            isOpen={isAppointmentOpen}
            onClose={() => setIsAppointmentOpen(false)}
            selectedProperty={appointmentProperty}
          />
        )}

        {/* Global Online Valuation Estimator Modal */}
        {isValuationOpen && (
          <ValuationModal
            isOpen={isValuationOpen}
            onClose={() => setIsValuationOpen(false)}
          />
        )}

        {/* Global Local SEO Strategy Transparency Modal */}
        {isSeoStrategyOpen && (
          <SeoStrategyModal
            isOpen={isSeoStrategyOpen}
            onClose={() => setIsSeoStrategyOpen(false)}
          />
        )}

        {/* Floating Welcome Entry Card for Sellers */}
        {currentView !== 'admin' && isSellerModalOpen && (
          <SellerWelcomeModal
            isOpen={isSellerModalOpen}
            onClose={handleCloseSellerModal}
          />
        )}
      </Suspense>

      {/* Floating Instant WhatsApp Button */}
      {currentView !== 'admin' && <WhatsAppFloatingButton />}

      {/* Comprehensive Corporate Footer */}
      {currentView !== 'admin' && (
        <Footer
          onNavigate={handleNavigate}
          onOpenValuation={() => setIsValuationOpen(true)}
          onOpenSeoStrategy={() => setIsSeoStrategyOpen(true)}
          onToggleAdmin={() => handleNavigate('admin')}
        />
      )}
    </div>
  );
}
