import React, { useEffect, useMemo, useState } from 'react';

interface SmartImageProps {
  sources: Array<string | undefined | null>;
  alt?: string;
  className?: string;
  loading?: 'lazy' | 'eager';
  style?: React.CSSProperties;
  fallback?: React.ReactNode;
  minWidth?: number;
}

export const SmartImage: React.FC<SmartImageProps> = ({
  sources,
  alt = '',
  className,
  loading,
  style,
  fallback = null,
  minWidth = 4,
}) => {
  const candidates = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of sources) {
      const clean = (raw || '').trim();
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      out.push(clean);
    }
    return out;
  }, [sources]);

  const candidatesKey = candidates.join('\n');
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    setIdx(0);
  }, [candidatesKey]);

  const activeSrc = candidates[idx];
  if (!activeSrc) {
    return <>{fallback}</>;
  }

  return (
    <img
      key={activeSrc}
      src={activeSrc}
      alt={alt}
      className={className}
      loading={loading}
      style={style}
      referrerPolicy="no-referrer"
      onError={() => setIdx((i) => i + 1)}
      onLoad={(e) => {
        if (e.currentTarget.naturalWidth < minWidth) {
          setIdx((i) => i + 1);
        }
      }}
    />
  );
};
