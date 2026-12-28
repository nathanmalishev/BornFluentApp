import type { ReactNode } from 'react';
import { Capacitor } from '@capacitor/core';
import { Icon } from './Icon';
import { openInPleco, plecoWordUrl } from '../lib/pleco';

export interface PlecoLinkProps {
  id?: string;
  word: string;
  pinyin?: string | null;
  className?: string;
  ariaLabel?: string;
  title?: string;
  showIcon?: boolean;
  children?: ReactNode;
}

/**
 * Link to a specific Pleco dictionary entry. On native platforms it uses the
 * BornFluentAudio `openUrl` bridge (with App Store/Play Store fallback); on web
 * it is a normal anchor using Pleco's documented `plecoapi://` scheme.
 */
export function PlecoLink({
  id,
  word,
  pinyin,
  className,
  ariaLabel,
  title,
  showIcon = true,
  children,
}: PlecoLinkProps) {
  const href = plecoWordUrl(word, pinyin);
  const label = ariaLabel || `Open ${word} in Pleco`;
  return (
    <a
      id={id}
      href={href}
      data-pleco-url={href}
      aria-label={label}
      title={title ?? label}
      onClick={(event) => {
        if (!Capacitor.isNativePlatform()) return;
        event.preventDefault();
        event.stopPropagation();
        void openInPleco(word, pinyin);
      }}
      className={className}
    >
      {children ?? word}
      {showIcon && (
        <Icon
          name="hero-arrow-top-right-on-square"
          className="inline-block size-3.5 shrink-0 opacity-60"
        />
      )}
    </a>
  );
}
