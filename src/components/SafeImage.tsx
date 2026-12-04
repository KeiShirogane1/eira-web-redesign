import { useState } from 'react';
import { Cpu } from 'lucide-react';

interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export function SafeImage({ src, alt, className = '', fallbackLabel }: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#0B192C] to-[#1E3A5F] text-white/85 p-4 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <Cpu className="w-7 h-7 mb-2 text-[#EA580C]" />
        <span className="text-xs font-medium leading-snug">{fallbackLabel || alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
