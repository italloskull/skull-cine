import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider } from './context/AppContext';
import { Layout } from './components/Layout';
import { HomePage } from './pages/HomePage';

const DiscoverPage = lazy(() =>
  import('./pages/DiscoverPage').then((m) => ({ default: m.DiscoverPage }))
);
const DetailPage = lazy(() =>
  import('./pages/DetailPage').then((m) => ({ default: m.DetailPage }))
);
const LibraryPage = lazy(() =>
  import('./pages/LibraryPage').then((m) => ({ default: m.LibraryPage }))
);
const WatchedPage = lazy(() =>
  import('./pages/WatchedPage').then((m) => ({ default: m.WatchedPage }))
);
const RecommendedPage = lazy(() =>
  import('./pages/RecommendedPage').then((m) => ({ default: m.RecommendedPage }))
);
const PersonPage = lazy(() =>
  import('./pages/PersonPage').then((m) => ({ default: m.PersonPage }))
);
const CalendarPage = lazy(() =>
  import('./pages/CalendarPage').then((m) => ({ default: m.CalendarPage }))
);
const AddonsPage = lazy(() =>
  import('./pages/AddonsPage').then((m) => ({ default: m.AddonsPage }))
);
const SearchPage = lazy(() =>
  import('./pages/SearchPage').then((m) => ({ default: m.SearchPage }))
);
const LocalMediaPage = lazy(() =>
  import('./pages/LocalMediaPage').then((m) => ({ default: m.LocalMediaPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const PlayerPage = lazy(() =>
  import('./pages/PlayerPage').then((m) => ({ default: m.PlayerPage }))
);

const RouteFallback: React.FC = () => (
  <div className="page-content">
    <div className="skeleton" style={{ height: 300, width: '100%', borderRadius: 18 }} />
  </div>
);

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <AppProvider>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/player" element={<PlayerPage />} />
            <Route
              path="*"
              element={
                <Layout>
                  <Suspense fallback={<RouteFallback />}>
                    <Routes>
                      <Route path="/" element={<HomePage />} />
                      <Route path="/discover" element={<DiscoverPage />} />
                      <Route path="/detail/:type/:id" element={<DetailPage />} />
                      <Route path="/library" element={<LibraryPage />} />
                      <Route path="/watched" element={<WatchedPage />} />
                      <Route path="/recommended" element={<RecommendedPage />} />
                      <Route path="/person/:name" element={<PersonPage />} />
                      <Route path="/calendar" element={<CalendarPage />} />
                      <Route path="/addons" element={<AddonsPage />} />
                      <Route path="/search" element={<SearchPage />} />
                      <Route path="/local" element={<LocalMediaPage />} />
                      <Route path="/settings" element={<SettingsPage />} />
                      <Route path="*" element={<Navigate to="/" replace />} />
                    </Routes>
                  </Suspense>
                </Layout>
              }
            />
          </Routes>
        </Suspense>
      </AppProvider>
    </BrowserRouter>
  );
};

export default App;
