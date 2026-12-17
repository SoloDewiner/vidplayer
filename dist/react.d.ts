import { type Options, type Player, type Source } from './index.ts';
export declare function VidPlayer({ source, options, onReady, className, }: {
    source: Source;
    options?: Options;
    onReady?: (player: Player) => void;
    className?: string;
}): import("react").JSX.Element;
