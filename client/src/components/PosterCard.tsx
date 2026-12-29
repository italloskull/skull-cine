import React from 'react';
import { Check, Play, X } from 'lucide-react';
import { SmartImage } from './SmartImage';
import type { ContentType } from '../types/stremio';

interface PosterCardProps {
  id: string;
  type: ContentType;
  name: string;
  poster?: string;
  releaseInfo?: string;
  imdbRating?: string | number;
  episodeBadge?: string;
  progressPercent?: number;
  watched?: boolean;
  selected?: boolean;
  isContinue?: boolean;
  onClick: () => void;
  onDoubleClick?: () => void;
  onRemove?: (e: React.MouseEvent) => void;
  onQuickPlay?: (e: React.MouseEvent) => void;
  quickPlayTitle?: string;
}

export const PosterCard: React.FC<PosterCardProps> = ({
  id,
  name,
  poster,
  episodeBadge,
  progressPercent,
  watched,
  selected,
  isContinue,
  onClick,
  onDoubleClick,
  onRemove,
  onQuickPlay,
  quickPlayTitle,
}) => {
  const metahubPoster =
    id && id.startsWith('tt')
      ? `https://images.metahub.space/poster/medium/${id}/img`
      : undefined;

  return (
    <article
      className={`poster-card${selected ? ' selected' : ''}${isContinue ? ' is-continue' : ''}`}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && onClick()}
    >
      <div className="poster-media">
        <SmartImage
          sources={[poster, metahubPoster]}
          alt={name}
          loading="lazy"
          fallback={
            <div className="poster-fallback">
              <span>{name}</span>
            </div>
          }
        />

        {watched && (
          <span className="poster-watched-check" title="Assistido">
            <Check size={12} strokeWidth={3} />
          </span>
        )}

        {episodeBadge && !watched && (
          <span className="poster-badge-ep">{episodeBadge}</span>
        )}

        {onRemove && (
          <button
            type="button"
            className="poster-remove-btn"
            title="Remover"
            onClick={(e) => {
              e.stopPropagation();
              onRemove(e);
            }}
          >
            <X size={13} />
          </button>
        )}

        <div className={`poster-overlay${isContinue ? ' always-subtle' : ''}`}>
          {onQuickPlay ? (
            <button
              type="button"
              className={`poster-play-circle${isContinue ? ' outline' : ''}`}
              title={quickPlayTitle || 'Retomar agora'}
              aria-label={quickPlayTitle || 'Retomar agora'}
              onClick={(e) => {
                e.stopPropagation();
                onQuickPlay(e);
              }}
            >
              <Play size={22} fill="currentColor" style={{ marginLeft: 2 }} />
            </button>
          ) : (
            <div className={`poster-play-circle${isContinue ? ' outline' : ''}`}>
              <Play size={22} fill="currentColor" style={{ marginLeft: 2 }} />
            </div>
          )}
        </div>

        {progressPercent !== undefined && progressPercent > 0 && (
          <div className="poster-progress-pill">
            <div className="poster-progress-fill" style={{ width: `${Math.min(100, progressPercent)}%` }} />
          </div>
        )}
      </div>

      <div className="poster-title" title={name}>
        {name}
      </div>
    </article>
  );
};
