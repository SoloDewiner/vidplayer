// Thin React wrapper (works with preact/compat too): mounts a player, re-creates it when the
// source changes, and hands the instance back through `onReady`.
import { useEffect, useRef } from 'react';
import { createPlayer, type Options, type Player, type Source } from './index.ts';

export function VidPlayer({
  source,
  options,
  onReady,
  className,
}: {
  source: Source;
  options?: Options;
  onReady?: (player: Player) => void;
  className?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const opts = useRef(options);
  opts.current = options;
  const ready = useRef(onReady);
  ready.current = onReady;
  useEffect(() => {
    if (!host.current) return;
    const p = createPlayer(host.current, source, opts.current);
    ready.current?.(p);
    return () => p.destroy();
  }, [source]);
  return <div ref={host} className={className} style={{ width: '100%', height: '100%' }} />;
}
