import { jsx as _jsx } from "react/jsx-runtime";
// Thin React wrapper (works with preact/compat too): mounts a player, re-creates it when the
// source changes, and hands the instance back through `onReady`.
import { useEffect, useRef } from 'react';
import { createPlayer } from './index.js';
export function VidPlayer({ source, options, onReady, className, }) {
    const host = useRef(null);
    const opts = useRef(options);
    opts.current = options;
    const ready = useRef(onReady);
    ready.current = onReady;
    useEffect(() => {
        if (!host.current)
            return;
        const p = createPlayer(host.current, source, opts.current);
        ready.current?.(p);
        return () => p.destroy();
    }, [source]);
    return _jsx("div", { ref: host, className: className, style: { width: '100%', height: '100%' } });
}
