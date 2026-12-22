import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { fetchMeta } from '../services/addonClient';

interface CalendarEpisode {
  dateKey: string;
  seriesId: string;
  seriesName: string;
  videoId: string;
  season?: number;
  episode?: number;
  title: string;
}

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const MONTHS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const CalendarPage: React.FC = () => {
  const navigate = useNavigate();
  const { state } = useApp();
  const today = new Date();
  const [viewDate, setViewDate] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [selectedKey, setSelectedKey] = useState(toDateKey(today));
  const [episodes, setEpisodes] = useState<CalendarEpisode[]>([]);
  const [loading, setLoading] = useState(false);

  const seriesInLibrary = useMemo(
    () => state.library.filter((i) => i.type === 'series'),
    [state.library]
  );

  useEffect(() => {
    let active = true;
    const targets = seriesInLibrary.length > 0
      ? seriesInLibrary
      : [{ id: 'oc_blender_shorts', type: 'series', name: 'Blender Open Shorts' }];

    setLoading(true);
    Promise.all(targets.map((s) => fetchMeta(state.addons, 'series', s.id)))
      .then((results) => {
        if (!active) return;
        const list: CalendarEpisode[] = [];
        for (const res of results) {
          if (!res.meta?.videos) continue;
          for (const v of res.meta.videos) {
            if (!v.released) continue;
            const d = new Date(v.released);
            if (Number.isNaN(d.getTime())) continue;
            list.push({
              dateKey: toDateKey(d),
              seriesId: res.meta.id,
              seriesName: res.meta.name,
              videoId: v.id,
              season: v.season,
              episode: v.episode ?? v.number,
              title: v.title || v.name || 'Episódio',
            });
          }
        }
        setEpisodes(list);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [seriesInLibrary, state.addons]);

  const byDate = useMemo(() => {
    const map = new Map<string, CalendarEpisode[]>();
    for (const ep of episodes) {
      const arr = map.get(ep.dateKey) || [];
      arr.push(ep);
      map.set(ep.dateKey, arr);
    }
    return map;
  }, [episodes]);

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const firstDayWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const cells: Array<{ key: string; day: number | null }> = [];
  for (let i = 0; i < firstDayWeekday; i++) cells.push({ key: `empty-${i}`, day: null });
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ key: `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`, day: d });
  }

  const selectedEpisodes = byDate.get(selectedKey) || [];
  const todayKey = toDateKey(today);

  return (
    <div className="page-content">
      <div className="page-header">
        <div>
          <h1 className="page-title">Calendário de Episódios</h1>
          <p className="page-subtitle">
            {seriesInLibrary.length > 0
              ? `Acompanhando ${seriesInLibrary.length} série(s) da sua biblioteca.`
              : 'Exibindo série de demonstração. Adicione séries à Biblioteca para acompanhar novos episódios.'}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setViewDate(new Date(year, month - 1, 1))}
            title="Mês anterior"
          >
            <ChevronLeft size={18} />
          </button>
          <strong style={{ minWidth: 160, textAlign: 'center' }}>
            {MONTHS[month]} {year}
          </strong>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setViewDate(new Date(year, month + 1, 1))}
            title="Próximo mês"
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>

      <div className="calendar-grid">
        {WEEKDAYS.map((w) => (
          <div key={w} className="calendar-weekday">
            {w}
          </div>
        ))}
        {cells.map((cell) => {
          if (cell.day === null) {
            return <div key={cell.key} className="calendar-day empty" />;
          }
          const dayEps = byDate.get(cell.key) || [];
          return (
            <div
              key={cell.key}
              className={`calendar-day${cell.key === todayKey ? ' today' : ''}${cell.key === selectedKey ? ' selected' : ''}`}
              onClick={() => setSelectedKey(cell.key)}
            >
              <span className="calendar-num">{cell.day}</span>
              {dayEps.slice(0, 2).map((ep) => (
                <span key={ep.videoId} className="calendar-pill" title={`${ep.seriesName} — ${ep.title}`}>
                  {ep.seriesName}
                </span>
              ))}
              {dayEps.length > 2 && <span className="calendar-pill">+{dayEps.length - 2}</span>}
            </div>
          );
        })}
      </div>

      <div style={{ marginTop: 28 }}>
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <CalendarIcon size={18} /> Episódios em {selectedKey}
        </h3>
        {loading ? (
          <div className="skeleton" style={{ height: 70 }} />
        ) : selectedEpisodes.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', fontSize: 13.5 }}>
            Nenhum lançamento registrado nesta data.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {selectedEpisodes.map((ep) => (
              <div
                key={ep.videoId}
                className="episode-item"
                onClick={() =>
                  navigate(`/detail/series/${encodeURIComponent(ep.seriesId)}?video=${encodeURIComponent(ep.videoId)}`)
                }
              >
                <div className="episode-body">
                  <div className="episode-title">
                    {ep.seriesName} — T{ep.season}:E{ep.episode} • {ep.title}
                  </div>
                </div>
                <span className="badge badge-purple">Abrir</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
