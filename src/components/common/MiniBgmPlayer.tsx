import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  ListMusic,
  Music,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { BgmConfig } from '../../types/schema';
import { isSafeMediaUrl } from '../../utils/imageCompress';

export interface MiniBgmPlayerProps {
  bgm?: BgmConfig;
}

function isAbortError(error: unknown): boolean {
  return (
    (typeof DOMException === 'function' &&
      error instanceof DOMException &&
      error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

export function normalizeMediaUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (/^public\//i.test(trimmed)) {
    return `./${trimmed.slice('public/'.length)}`;
  }
  return trimmed;
}

export function MiniBgmPlayer({ bgm }: MiniBgmPlayerProps) {
  const safeTracks = useMemo(
    () =>
      (bgm?.tracks ?? [])
        .filter((track) => Boolean(track.title?.trim() && isSafeMediaUrl(track.url)))
        .map((track) => ({ ...track, url: normalizeMediaUrl(track.url) })),
    [bgm?.tracks],
  );

  const isActive = Boolean(bgm?.enabled && safeTracks.length > 0);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [prevTracksRef, setPrevTracksRef] = useState(bgm?.tracks);

  if (bgm?.tracks !== prevTracksRef) {
    setPrevTracksRef(bgm?.tracks);
    if (errorMsg !== null) {
      setErrorMsg(null);
    }
  }

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mountedRef = useRef(true);
  const playRequestIdRef = useRef(0);
  const pendingAutoPlayRef = useRef(false);

  const resolvedIndex = safeTracks.length === 0 ? 0 : currentIndex % safeTracks.length;
  const currentTrack = safeTracks[resolvedIndex];

  const startPlayback = useCallback((audio: HTMLAudioElement) => {
    const requestId = ++playRequestIdRef.current;
    try {
      const result = audio.play();
      if (result && typeof result.then === 'function') {
        void result
          .then(() => {
            if (!mountedRef.current || playRequestIdRef.current !== requestId) return;
            setIsPlaying(true);
          })
          .catch((error: unknown) => {
            if (!mountedRef.current || playRequestIdRef.current !== requestId) return;
            if (isAbortError(error)) return;
            setIsPlaying(false);
            setErrorMsg('音频播放失败，请检查音频地址或稍后重试');
          });
      } else if (mountedRef.current && playRequestIdRef.current === requestId) {
        setIsPlaying(true);
      }
    } catch (error: unknown) {
      if (mountedRef.current && playRequestIdRef.current === requestId) {
        if (isAbortError(error)) return;
        setIsPlaying(false);
        setErrorMsg('音频播放失败，请检查音频地址或稍后重试');
      }
    }
  }, []);

  // 组件卸载或被禁用时停止播放并清理音频状态
  useEffect(() => {
    mountedRef.current = true;
    const audio = audioRef.current;
    if (!isActive && audio) {
      playRequestIdRef.current += 1;
      pendingAutoPlayRef.current = false;
      audio.pause();
    }
    return () => {
      mountedRef.current = false;
      playRequestIdRef.current += 1;
      pendingAutoPlayRef.current = false;
      audio?.pause();
    };
  }, [isActive]);

  // 同步静音属性
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.muted = isMuted;
    }
  }, [isMuted]);

  // 在 React 提交新的受控 <audio src={currentTrack.url}> 后再触发自动播放
  useEffect(() => {
    if (!isActive || !currentTrack?.url || !pendingAutoPlayRef.current) return;
    pendingAutoPlayRef.current = false;
    const audio = audioRef.current;
    if (!audio) return;
    startPlayback(audio);
  }, [isActive, currentTrack?.url, startPlayback]);

  if (!isActive || !currentTrack) {
    return null;
  }

  const handleTogglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    setErrorMsg(null);

    if (isPlaying) {
      playRequestIdRef.current += 1;
      pendingAutoPlayRef.current = false;
      audio.pause();
      setIsPlaying(false);
      return;
    }

    startPlayback(audio);
  };

  const handleSelectTrack = (index: number, autoStart: boolean) => {
    const nextTrack = safeTracks[index];
    playRequestIdRef.current += 1;
    setErrorMsg(null);
    setCurrentIndex(index);

    const audio = audioRef.current;
    if (!nextTrack) {
      pendingAutoPlayRef.current = false;
      return;
    }

    if (!autoStart) {
      pendingAutoPlayRef.current = false;
      audio?.pause();
      setIsPlaying(false);
      return;
    }

    if (nextTrack.url !== currentTrack.url) {
      pendingAutoPlayRef.current = true;
      return;
    }

    pendingAutoPlayRef.current = false;
    if (audio) {
      startPlayback(audio);
    }
  };

  const handlePrev = () => {
    const prevIdx = (resolvedIndex - 1 + safeTracks.length) % safeTracks.length;
    handleSelectTrack(prevIdx, isPlaying);
  };

  const handleNext = () => {
    const nextIdx = (resolvedIndex + 1) % safeTracks.length;
    handleSelectTrack(nextIdx, isPlaying);
  };

  return (
    <aside
      aria-label="BGM 播放器"
      data-testid="mini-bgm-player"
      className="fixed bottom-4 left-4 z-40 flex max-w-[calc(100vw-2rem)] flex-col gap-2"
    >
      <audio
        ref={audioRef}
        src={currentTrack.url}
        preload="none"
        autoPlay={false}
        muted={isMuted}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          if (safeTracks.length > 1) {
            handleSelectTrack((resolvedIndex + 1) % safeTracks.length, true);
          } else {
            setIsPlaying(false);
          }
        }}
        onError={() => {
          setIsPlaying(false);
          setErrorMsg('音频加载失败，请确认文件存在或链接允许跨域访问');
        }}
      />

      {expanded && (
        <div
          className="w-72 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border shadow-lg backdrop-blur-md"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div
            className="flex items-center justify-between border-b px-3.5 py-2 text-xs font-semibold"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <span className="inline-flex items-center gap-1.5">
              <ListMusic className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
              <span>播放列表（{safeTracks.length}）</span>
            </span>
            <button
              type="button"
              onClick={() => setExpanded(false)}
              aria-label="收起播放列表"
              className="cursor-pointer rounded-full p-0.5 opacity-70 hover:opacity-100"
              style={{ color: 'var(--text-secondary)' }}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <ul className="max-h-48 overflow-y-auto py-1">
            {safeTracks.map((track, idx) => {
              const active = idx === resolvedIndex;
              return (
                <li key={track.id}>
                  <button
                    type="button"
                    onClick={() => handleSelectTrack(idx, true)}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 px-3.5 py-2 text-left text-xs transition-colors hover:opacity-90"
                    style={{
                      backgroundColor: active
                        ? 'color-mix(in srgb, var(--accent) 14%, transparent)'
                        : 'transparent',
                      color: active ? 'var(--accent)' : 'var(--text-primary)',
                    }}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{track.title}</div>
                      {track.artist && (
                        <div
                          className="truncate text-[10px]"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {track.artist}
                        </div>
                      )}
                    </div>
                    {active && isPlaying && (
                      <span className="shrink-0 text-[10px] font-bold">播放中</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="flex max-w-72 items-start gap-2 rounded-xl border border-amber-400/50 bg-amber-50/95 px-3 py-2 text-[11px] text-amber-900 shadow-sm dark:border-amber-400/35 dark:bg-amber-950/85 dark:text-amber-100"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <span className="flex-1 leading-snug">{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            aria-label="关闭音频错误提示"
            className="cursor-pointer opacity-70 hover:opacity-100"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      <div
        className="flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 shadow-md backdrop-blur-md"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-primary)',
        }}
      >
        <button
          type="button"
          onClick={handleTogglePlay}
          aria-label={isPlaying ? '暂停播放' : '播放音乐'}
          className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-white transition-opacity hover:opacity-90"
          style={{ backgroundColor: 'var(--accent)' }}
        >
          {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="ml-0.5 h-3.5 w-3.5" />}
        </button>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          aria-label={expanded ? '收起曲目列表' : '展开曲目列表'}
          className="flex max-w-36 min-w-0 cursor-pointer items-center gap-1.5 px-1 text-left"
        >
          <Music
            className={`h-3.5 w-3.5 shrink-0 ${isPlaying ? 'animate-pulse' : ''}`}
            style={{ color: 'var(--accent)' }}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <div className="truncate text-[11px] font-bold leading-tight">
              {currentTrack.title}
            </div>
            {currentTrack.artist && (
              <div
                className="truncate text-[10px] leading-tight"
                style={{ color: 'var(--text-secondary)' }}
              >
                {currentTrack.artist}
              </div>
            )}
          </div>
          {expanded ? (
            <ChevronDown className="h-3 w-3 shrink-0 opacity-60" />
          ) : (
            <ChevronUp className="h-3 w-3 shrink-0 opacity-60" />
          )}
        </button>

        {safeTracks.length > 1 && (
          <>
            <button
              type="button"
              onClick={handlePrev}
              aria-label="上一首"
              className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full opacity-75 transition-opacity hover:opacity-100"
            >
              <SkipBack className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={handleNext}
              aria-label="下一首"
              className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full opacity-75 transition-opacity hover:opacity-100"
            >
              <SkipForward className="h-3 w-3" />
            </button>
          </>
        )}

        <button
          type="button"
          onClick={() => setIsMuted((prev) => !prev)}
          aria-label={isMuted ? '取消静音' : '静音'}
          aria-pressed={isMuted}
          className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full opacity-75 transition-opacity hover:opacity-100"
        >
          {isMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
        </button>
      </div>
    </aside>
  );
}
