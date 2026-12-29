import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Calendar,
  CheckCircle2,
  Cloud,
  Compass,
  FolderOpen,
  Home,
  Library,
  LogOut,
  Maximize2,
  Play,
  Puzzle,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SmartImage } from './SmartImage';
import {
  extractInfoHashFromMagnet,
  isDirectVideoUrl,
  isMagnetUrl,
  searchAcrossAddons,
} from '../services/addonClient';
import { isSharedAddonsInput } from '../utils/addonShare';
import type { MetaPreview, PlayerLaunchState } from '../types/stremio';
import type { UpdateStatusPayload } from '../types/electron';

const NAV_ITEMS = [
  { to: '/', label: 'Início', ariaLabel: 'Início', icon: Home },
  { to: '/discover', label: 'Descobrir', ariaLabel: 'Descobrir', icon: Compass },
  { to: '/library', label: 'Biblioteca', ariaLabel: 'Biblioteca', icon: Library },
  { to: '/watched', label: 'Assistidos', ariaLabel: 'Assistidos', icon: CheckCircle2 },
  { to: '/recommended', label: 'Recomendados', ariaLabel: 'Recomendados', icon: Sparkles },
  { to: '/calendar', label: 'Calendário', ariaLabel: 'Calendário', icon: Calendar },
  { to: '/addons', label: 'Addons', ariaLabel: 'Addons', icon: Puzzle },
  { to: '/local', label: 'Locais', ariaLabel: 'Arquivos Locais', icon: FolderOpen },
];

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    state,
    serverHealth,
    user,
    authBusy,
    syncStatus,
    signInWithGoogle,
    cancelSignIn,
    signOutUser,
    syncNow,
  } = useApp();
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [instantResults, setInstantResults] = useState<MetaPreview[]>([]);

  const searchWrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const [indicatorStyle, setIndicatorStyle] = useState({ top: 0, height: 54, visible: false });
  const [updateStatus, setUpdateStatus] = useState<UpdateStatusPayload | null>(null);
  const isElectron = Boolean(window.electronAPI?.isElectron);

  const trimmed = query.trim();
  const isMagnet = isMagnetUrl(trimmed);
  const isDirectUrl = isDirectVideoUrl(trimmed);
  const isAddonShare = isSharedAddonsInput(trimmed);

  // Deep link stremio://
  useEffect(() => {
    if (!window.electronAPI?.onDeepLink) return;
    const unsubscribe = window.electronAPI.onDeepLink((url) => {
      if (url && typeof url === 'string') {
        navigate(`/addons?install=${encodeURIComponent(url)}`);
      }
    });
    return unsubscribe;
  }, [navigate]);

  // Atualizações automáticas via Firebase Hosting
  useEffect(() => {
    const api = window.electronAPI;
    if (!api?.onUpdateStatus) return;
    api.getUpdateStatus?.().then((status) => {
      if (status) setUpdateStatus(status);
    }).catch(() => {});
    return api.onUpdateStatus((payload) => {
      setUpdateStatus(payload);
    });
  }, []);

  useEffect(() => {
    setDropdownOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    window.scrollTo(0, 0);
    const navEl = navRef.current;
    if (!navEl) return;
    const activeEl = navEl.querySelector<HTMLElement>('.rail-item.active');
    if (activeEl) {
      setIndicatorStyle({
        top: activeEl.offsetTop,
        height: activeEl.offsetHeight,
        visible: true,
      });
    } else {
      setIndicatorStyle((prev) => ({ ...prev, visible: false }));
    }
  }, [location.pathname]);

  // Atalho Ctrl+K ou "/" para focar busca
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
        setDropdownOpen(true);
        return;
      }
      if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) {
        e.preventDefault();
        inputRef.current?.focus();
        setDropdownOpen(true);
      }
      if (e.key === 'Escape' && dropdownOpen) {
        setDropdownOpen(false);
        inputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dropdownOpen]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  // Busca instantânea (debounce 350ms)
  useEffect(() => {
    if (!dropdownOpen || trimmed.length < 2 || isMagnet || isDirectUrl || isAddonShare) {
      setInstantResults([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const groups = await searchAcrossAddons(state.addons, trimmed);
        if (cancelled) return;
        const seen = new Set<string>();
        const flat: MetaPreview[] = [];
        for (const g of groups) {
          for (const item of g.items) {
            const key = `${item.type}:${item.id}`;
            if (seen.has(key)) continue;
            seen.add(key);
            flat.push(item);
            if (flat.length >= 8) break;
          }
          if (flat.length >= 8) break;
        }
        setInstantResults(flat);
      } catch {
        if (!cancelled) setInstantResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [trimmed, dropdownOpen, isMagnet, isDirectUrl, isAddonShare, state.addons]);

  const handleAddonShareLaunch = () => {
    setDropdownOpen(false);
    setQuery('');
    navigate(`/addons?install=${encodeURIComponent(trimmed)}`);
  };

  const handleDirectLaunch = () => {
    setDropdownOpen(false);
    if (isMagnet) {
      const infoHash = extractInfoHashFromMagnet(trimmed);
      const launch: PlayerLaunchState = {
        metaName: 'Stream Magnet / Torrent',
        stream: { name: 'Magnet Link', title: trimmed, infoHash, sources: [] },
      };
      navigate(`/player?magnet=${encodeURIComponent(trimmed)}`, { state: launch });
      return;
    }
    if (isDirectUrl) {
      const launch: PlayerLaunchState = {
        metaName: 'Stream Direto (URL)',
        stream: { name: 'Link Direto', title: trimmed, url: trimmed },
      };
      navigate(`/player?url=${encodeURIComponent(trimmed)}`, { state: launch });
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmed) return;
    if (isAddonShare) {
      handleAddonShareLaunch();
      return;
    }
    if (isMagnet || isDirectUrl) {
      handleDirectLaunch();
      return;
    }
    setDropdownOpen(false);
    navigate(`/search?q=${encodeURIComponent(trimmed)}`);
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  const showDropdown = dropdownOpen && trimmed.length >= 2;

  return (
    <div className={`app-shell${isElectron ? ' is-electron' : ''}`}>
      <aside className="rail" aria-label="Navegação principal">
        <NavLink to="/" className="rail-logo" title="Skull Cine">
          <span style={{ fontWeight: 900, fontSize: 15, letterSpacing: '-0.04em', color: '#f4d8a1' }}>
            SC
          </span>
        </NavLink>

        <nav className="rail-nav" ref={navRef}>
          <span
            className={`rail-active-indicator${indicatorStyle.visible ? ' visible' : ''}`}
            style={{
              transform: `translateY(${indicatorStyle.top}px)`,
              height: indicatorStyle.height,
            }}
            aria-hidden="true"
          />
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                aria-label={item.ariaLabel}
                className={({ isActive }) => `rail-item${isActive ? ' active' : ''}`}
              >
                <span className="rail-icon">
                  <Icon size={21} strokeWidth={1.85} />
                </span>
                <span className="rail-label">{item.label}</span>
              </NavLink>
            );
          })}
          <NavLink
            to="/settings"
            aria-label="Configurações"
            className={({ isActive }) => `rail-item${isActive ? ' active' : ''}`}
          >
            <span className="rail-icon">
              <Settings size={21} strokeWidth={1.85} />
            </span>
            <span className="rail-label">Ajustes</span>
          </NavLink>
        </nav>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <div className="topbar-left" />

          <div className="stremio-search-wrap" ref={searchWrapRef}>
            <form className="stremio-search-shell" onSubmit={handleSearchSubmit}>
              <input
                ref={inputRef}
                type="text"
                className="stremio-search-input"
                placeholder="Pesquisar ou colar link"
                value={query}
                onFocus={() => setDropdownOpen(true)}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setDropdownOpen(true);
                }}
              />
              {query ? (
                <button
                  type="button"
                  className="search-clear-btn"
                  title="Limpar"
                  onClick={() => {
                    setQuery('');
                    setInstantResults([]);
                    inputRef.current?.focus();
                  }}
                >
                  <X size={15} />
                </button>
              ) : (
                <button type="submit" className="search-submit-icon" title="Pesquisar (Ctrl+K)">
                  <Search size={18} />
                </button>
              )}
            </form>

            {showDropdown && (
              <div className="search-dropdown">
                {isAddonShare ? (
                  <button type="button" className="search-dropdown-action" onClick={handleAddonShareLaunch}>
                    <Puzzle size={16} />
                    <div style={{ minWidth: 0, textAlign: 'left' }}>
                      <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                        Instalar addon(s) no Skull Cine
                      </div>
                      <div
                        className="search-result-sub"
                        style={{ maxWidth: 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      >
                        {trimmed}
                      </div>
                    </div>
                  </button>
                ) : isMagnet || isDirectUrl ? (
                  <button type="button" className="search-dropdown-action" onClick={handleDirectLaunch}>
                    <Play size={16} fill="currentColor" />
                    <div style={{ minWidth: 0, textAlign: 'left' }}>
                      <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                        Reproduzir diretamente no player interno
                      </div>
                      <div
                        className="search-result-sub"
                        style={{ maxWidth: 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      >
                        {trimmed}
                      </div>
                    </div>
                  </button>
                ) : searching ? (
                  <div className="search-dropdown-empty">Buscando nos addons...</div>
                ) : instantResults.length > 0 ? (
                  <>
                    {instantResults.map((item) => (
                      <button
                        key={`${item.type}:${item.id}`}
                        type="button"
                        className="search-result-item"
                        onClick={() => {
                          setDropdownOpen(false);
                          navigate(`/detail/${item.type}/${encodeURIComponent(item.id)}`);
                        }}
                      >
                        <div className="search-result-thumb">
                          <SmartImage
                            sources={[
                              item.poster,
                              item.id.startsWith('tt')
                                ? `https://images.metahub.space/poster/medium/${item.id}/img`
                                : undefined,
                            ]}
                            alt=""
                            fallback={<span>{item.name.slice(0, 1)}</span>}
                          />
                        </div>
                        <div className="search-result-body">
                          <div className="search-result-title">{item.name}</div>
                          <div className="search-result-sub">
                            <span>{item.type === 'series' ? 'Série' : 'Filme'}</span>
                            {item.releaseInfo && <span>• {item.releaseInfo}</span>}
                            {item.imdbRating && (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: '#f5c518' }}>
                                • <Star size={11} fill="currentColor" /> {item.imdbRating}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    ))}
                    <button
                      type="button"
                      className="search-dropdown-footer"
                      onClick={() => {
                        setDropdownOpen(false);
                        navigate(`/search?q=${encodeURIComponent(trimmed)}`);
                      }}
                    >
                      Ver todos os resultados para "{trimmed}" →
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="search-dropdown-footer"
                    onClick={() => {
                      setDropdownOpen(false);
                      navigate(`/search?q=${encodeURIComponent(trimmed)}`);
                    }}
                  >
                    Buscar "{trimmed}" em todos os catálogos →
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="topbar-right">
            {updateStatus?.status === 'downloading' && (
              <div className="update-topbar-pill">
                Baixando {updateStatus.version ? `v${updateStatus.version}` : 'update'} • {updateStatus.percent || 0}%
              </div>
            )}
            {updateStatus?.status === 'downloaded' && (
              <button
                type="button"
                className="update-topbar-btn"
                onClick={() => window.electronAPI?.installUpdate?.()}
              >
                Atualizar {updateStatus.version ? `v${updateStatus.version}` : ''}
              </button>
            )}
            <button type="button" className="nav-ghost-btn" onClick={toggleFullscreen} title="Tela cheia">
              <Maximize2 size={18} />
            </button>
            {user ? (
              <div className="topbar-user-wrap" ref={userMenuRef}>
                <button
                  type="button"
                  className="topbar-user-btn"
                  title={user.displayName || user.email || 'Conta Google'}
                  onClick={() => setUserMenuOpen((prev) => !prev)}
                >
                  {user.photoURL ? (
                    <img
                      className="topbar-user-avatar"
                      src={user.photoURL}
                      alt=""
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="topbar-user-avatar topbar-user-initial">
                      {(user.displayName || user.email || 'G').slice(0, 1).toUpperCase()}
                    </span>
                  )}
                </button>
                {userMenuOpen && (
                  <div className="topbar-user-menu">
                    <div className="topbar-user-header">
                      <div className="topbar-user-name">{user.displayName || 'Conta Google'}</div>
                      {user.email && <div className="topbar-user-email">{user.email}</div>}
                      <div className="topbar-user-sync">
                        <Cloud size={12} />
                        <span>
                          {syncStatus === 'syncing'
                            ? 'Sincronizando...'
                            : syncStatus === 'synced'
                            ? 'Sincronizado na nuvem'
                            : syncStatus === 'error'
                            ? 'Erro ao sincronizar'
                            : 'Nuvem ativa'}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="topbar-user-action"
                      onClick={() => {
                        setUserMenuOpen(false);
                        syncNow();
                      }}
                    >
                      <RefreshCw size={14} />
                      <span>Sincronizar agora</span>
                    </button>
                    <button
                      type="button"
                      className="topbar-user-action danger"
                      onClick={() => {
                        setUserMenuOpen(false);
                        signOutUser();
                      }}
                    >
                      <LogOut size={14} />
                      <span>Sair</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                className="topbar-google-btn"
                onClick={() => (authBusy ? cancelSignIn() : signInWithGoogle())}
                title={authBusy ? 'Clique para cancelar o login' : 'Entrar com Google (opcional) para salvar seus dados'}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.83z"/>
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.88-3c-1.07.72-2.45 1.15-4.05 1.15-3.12 0-5.76-2.1-6.71-4.93H1.28v3.1A12 12 0 0 0 12 24z"/>
                  <path fill="#FBBC05" d="M5.29 14.32a7.2 7.2 0 0 1 0-4.64v-3.1H1.28a12 12 0 0 0 0 10.84l4.01-3.1z"/>
                  <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.43-3.43C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.58l4.01 3.1c.95-2.83 3.59-4.93 6.71-4.93z"/>
                </svg>
                <span>{authBusy ? 'Aguardando...' : 'Entrar'}</span>
              </button>
            )}
            <div
              className={`server-avatar-ring${serverHealth.ok ? ' online' : ''}`}
              title={
                serverHealth.ok
                  ? `Servidor Online • Torrent: ${serverHealth.torrentSupport ? 'OK' : 'Off'} • Motor Interno FFmpeg: ${serverHealth.ffmpegSupport ? 'OK' : 'Off'}`
                  : 'Servidor Offline'
              }
            >
              <span className="server-dot" />
            </div>
          </div>
        </header>

        <main>
          <div key={location.pathname} className="page-transition">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
};
