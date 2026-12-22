import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider } from './context/AppContext';
import { Layout } from './components/Layout';
import { HomePage } from './pages/HomePage';
import { DiscoverPage } from './pages/DiscoverPage';
import { DetailPage } from './pages/DetailPage';
import { LibraryPage } from './pages/LibraryPage';
import { WatchedPage } from './pages/WatchedPage';
import { RecommendedPage } from './pages/RecommendedPage';
import { PersonPage } from './pages/PersonPage';
import { CalendarPage } from './pages/CalendarPage';
import { AddonsPage } from './pages/AddonsPage';
import { SearchPage } from './pages/SearchPage';
import { LocalMediaPage } from './pages/LocalMediaPage';
import { SettingsPage } from './pages/SettingsPage';
import { PlayerPage } from './pages/PlayerPage';

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <AppProvider>
        <Routes>
          <Route path="/player" element={<PlayerPage />} />
          <Route
            path="*"
            element={
              <Layout>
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
              </Layout>
            }
          />
        </Routes>
      </AppProvider>
    </BrowserRouter>
  );
};

export default App;
