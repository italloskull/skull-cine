import React, { useRef } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface CarouselRowProps {
  title: string;
  subtitle?: string;
  moreLink?: string;
  children: React.ReactNode;
}

export const CarouselRow: React.FC<CarouselRowProps> = ({ title, subtitle, moreLink, children }) => {
  const trackRef = useRef<HTMLDivElement>(null);

  const scrollBy = (delta: number) => {
    trackRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  return (
    <section className="carousel-section">
      <div className="carousel-header">
        <div className="carousel-title-wrap">
          <h2 className="carousel-title">{title}</h2>
          {subtitle && <span className="carousel-subtitle">{subtitle}</span>}
        </div>
        {moreLink && (
          <Link to={moreLink} className="carousel-more">
            Ver tudo →
          </Link>
        )}
      </div>

      <div className="carousel-wrapper">
        <button type="button" className="carousel-arrow left" onClick={() => scrollBy(-560)} aria-label="Rolar para esquerda">
          <ChevronLeft size={20} />
        </button>

        <div className="carousel-track" ref={trackRef}>
          {children}
        </div>

        <button type="button" className="carousel-arrow right" onClick={() => scrollBy(560)} aria-label="Rolar para direita">
          <ChevronRight size={20} />
        </button>
      </div>
    </section>
  );
};
