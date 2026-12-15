import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Captions,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  detectVideoProvider,
  extractVimeoEmbedUrl,
  extractYouTubeEmbedUrl,
  getAssetAccessUrl,
} from '../lib/storageService';
import { evaluateVideoWatchProgress } from '../lib/domainRules';
import type { Lesson } from '../types/cpa';

interface VideoLessonPlayerProps {
  lesson: Lesson;
  initialPositionSeconds?: number;
  initialWatchPercent?: number;
  isCompleted?: boolean;
  onWatchProgress?: (payload: {
    watchedSeconds: number;
    durationSeconds: number;
    positionSeconds: number;
  }) => void;
  onManualEmbedConfirm?: () => void;
}

function formatTimecode(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return '0:00';
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export const VideoLessonPlayer: React.FC<VideoLessonPlayerProps> = ({
  lesson,
  initialPositionSeconds = 0,
  initialWatchPercent = 0,
  isCompleted = false,
  onWatchProgress,
  onManualEmbedConfirm,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [resolvedUrl, setResolvedUrl] = useState<string>(lesson.videoUrl || '');
  const [selectedSourceIdx, setSelectedSourceIdx] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [captionsEnabled, setCaptionsEnabled] = useState(true);
  const [currentTime, setCurrentTime] = useState(initialPositionSeconds || 0);
  const [duration, setDuration] = useState(Math.max(1, (lesson.durationMinutes || 1) * 60));
  const [maxWatchedSeconds, setMaxWatchedSeconds] = useState(
    Math.round(((initialWatchPercent || 0) / 100) * Math.max(1, (lesson.durationMinutes || 1) * 60))
  );
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);
  const [loadingUrl, setLoadingUrl] = useState(false);

  const lastReportedRef = useRef<number>(0);
  const sources = lesson.videoSources && lesson.videoSources.length > 0 ? lesson.videoSources : [];

  useEffect(() => {
    let active = true;
    const loadUrl = async () => {
      if (sources.length > 0 && sources[selectedSourceIdx]?.url) {
        setResolvedUrl(sources[selectedSourceIdx].url);
        return;
      }
      if (lesson.videoStoragePath) {
        setLoadingUrl(true);
        const signed = await getAssetAccessUrl({
          bucket: 'course-videos',
          storagePath: lesson.videoStoragePath,
          fallbackUrl: lesson.videoUrl,
          expiresInSeconds: 3600,
        });
        if (active) {
          setResolvedUrl(signed || lesson.videoUrl || '');
          setLoadingUrl(false);
        }
        return;
      }
      setResolvedUrl(lesson.videoUrl || '');
    };
    loadUrl();
    return () => {
      active = false;
    };
  }, [lesson.id, lesson.videoStoragePath, lesson.videoUrl, selectedSourceIdx, sources]);

  const provider = useMemo(
    () => lesson.videoProvider || detectVideoProvider(resolvedUrl),
    [lesson.videoProvider, resolvedUrl]
  );
  const youtubeEmbed = useMemo(
    () => (resolvedUrl ? extractYouTubeEmbedUrl(resolvedUrl) : null),
    [resolvedUrl]
  );
  const vimeoEmbed = useMemo(
    () => (resolvedUrl ? extractVimeoEmbedUrl(resolvedUrl) : null),
    [resolvedUrl]
  );

  const minWatchPercent = lesson.minWatchPercent ?? 80;
  const watchEval = useMemo(
    () =>
      evaluateVideoWatchProgress({
        watchedSeconds: maxWatchedSeconds,
        durationSeconds: duration,
        minWatchPercent,
      }),
    [maxWatchedSeconds, duration, minWatchPercent]
  );

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const reportProgress = (pos: number, dur: number, maxWatched: number, force = false) => {
    if (!onWatchProgress) return;
    const now = Date.now();
    if (!force && now - lastReportedRef.current < 4500) return;
    lastReportedRef.current = now;
    onWatchProgress({
      watchedSeconds: maxWatched,
      durationSeconds: dur,
      positionSeconds: Math.floor(pos),
    });
  };

  const togglePlay = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      vid.play().catch(() => undefined);
    } else {
      vid.pause();
    }
  };

  const toggleMute = () => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.muted = !vid.muted;
    setIsMuted(vid.muted);
  };

  const handleSpeedChange = (rate: number) => {
    setPlaybackRate(rate);
    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
  };

  const handleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => undefined);
    } else {
      el.requestFullscreen?.().catch(() => undefined);
    }
  };

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !vid.textTracks || vid.textTracks.length === 0) return;
    for (let i = 0; i < vid.textTracks.length; i += 1) {
      vid.textTracks[i].mode = captionsEnabled ? 'showing' : 'hidden';
    }
  }, [captionsEnabled, resolvedUrl]);

  return (
    <div ref={containerRef} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 overflow-hidden">
      {/* Zone vidéo */}
      {loadingUrl ? (
        <div className="aspect-video flex items-center justify-center bg-slate-900 text-sm text-slate-300">
          Chargement sécurisé du flux vidéo…
        </div>
      ) : youtubeEmbed || vimeoEmbed ? (
        <div className="aspect-video w-full bg-black">
          <iframe
            src={youtubeEmbed || vimeoEmbed || ''}
            title={lesson.title}
            className="h-full w-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
          />
        </div>
      ) : resolvedUrl ? (
        <div className="relative bg-black">
          <video
            ref={videoRef}
            src={resolvedUrl}
            poster={lesson.thumbnailUrl}
            playsInline
            preload="metadata"
            onLoadedMetadata={(e) => {
              const vid = e.currentTarget;
              if (Number.isFinite(vid.duration) && vid.duration > 0) {
                setDuration(vid.duration);
                if (initialPositionSeconds > 0 && initialPositionSeconds < vid.duration - 2) {
                  vid.currentTime = initialPositionSeconds;
                }
              }
            }}
            onPlay={() => setIsPlaying(true)}
            onPause={(e) => {
              setIsPlaying(false);
              const vid = e.currentTarget;
              reportProgress(vid.currentTime, vid.duration || duration, maxWatchedSeconds, true);
            }}
            onTimeUpdate={(e) => {
              const vid = e.currentTarget;
              const cur = vid.currentTime;
              const dur = vid.duration || duration;
              setCurrentTime(cur);
              setDuration(dur);
              const nextMax = Math.max(maxWatchedSeconds, cur);
              setMaxWatchedSeconds(nextMax);
              reportProgress(cur, dur, nextMax, false);
            }}
            onEnded={(e) => {
              setIsPlaying(false);
              const vid = e.currentTarget;
              const dur = vid.duration || duration;
              setMaxWatchedSeconds(dur);
              reportProgress(dur, dur, dur, true);
            }}
            onClick={togglePlay}
            className="aspect-video w-full bg-black cursor-pointer"
          >
            {lesson.captionsUrl && (
              <track
                kind="captions"
                src={lesson.captionsUrl}
                srcLang="fr"
                label="Français"
                default={captionsEnabled}
              />
            )}
          </video>

          {/* Contrôles personnalisés accessibles */}
          <div className="bg-slate-950/95 px-4 py-2.5 text-slate-100 border-t border-slate-800 space-y-2">
            <input
              type="range"
              aria-label="Progression de la vidéo"
              min={0}
              max={Math.max(1, duration)}
              step={1}
              value={Math.min(currentTime, duration)}
              onChange={(e) => {
                const target = Number(e.target.value);
                setCurrentTime(target);
                if (videoRef.current) videoRef.current.currentTime = target;
              }}
              className="w-full accent-blue-500 cursor-pointer h-1.5"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={isPlaying ? 'Mettre en pause' : 'Lire la vidéo'}
                  className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1.5 font-medium text-white hover:bg-blue-700"
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {isPlaying ? 'Pause' : 'Lire'}
                </button>
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={isMuted ? 'Activer le son' : 'Couper le son'}
                  className="rounded-md p-1.5 text-slate-300 hover:bg-slate-800"
                >
                  {isMuted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <input
                  type="range"
                  aria-label="Volume"
                  min={0}
                  max={1}
                  step={0.05}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => {
                    const nextVol = Number(e.target.value);
                    setVolume(nextVol);
                    if (videoRef.current) {
                      videoRef.current.volume = nextVol;
                      videoRef.current.muted = nextVol === 0;
                    }
                    setIsMuted(nextVol === 0);
                  }}
                  className="w-16 accent-blue-500 hidden sm:block"
                />
                <span className="font-mono tabular-nums text-slate-300 ml-1">
                  {formatTimecode(currentTime)} / {formatTimecode(duration)}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {sources.length > 1 && (
                  <select
                    aria-label="Qualité vidéo"
                    value={selectedSourceIdx}
                    onChange={(e) => setSelectedSourceIdx(Number(e.target.value))}
                    className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200"
                  >
                    {sources.map((src, idx) => (
                      <option key={`${src.label}-${idx}`} value={idx}>
                        {src.label}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  aria-label="Vitesse de lecture"
                  value={playbackRate}
                  onChange={(e) => handleSpeedChange(Number(e.target.value))}
                  className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200 tabular-nums"
                >
                  {[0.5, 0.75, 1, 1.25, 1.5, 2].map((rate) => (
                    <option key={rate} value={rate}>
                      {rate}x
                    </option>
                  ))}
                </select>

                {lesson.captionsUrl && (
                  <button
                    type="button"
                    onClick={() => setCaptionsEnabled((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs ${
                      captionsEnabled
                        ? 'border-blue-500 bg-blue-950/60 text-blue-300'
                        : 'border-slate-700 text-slate-300'
                    }`}
                  >
                    <Captions className="w-3.5 h-3.5" />
                    Sous-titres
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleFullscreen}
                  aria-label={isFullscreen ? 'Quitter le plein écran' : 'Plein écran'}
                  className="rounded-md p-1.5 text-slate-300 hover:bg-slate-800"
                >
                  {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="aspect-video flex items-center justify-center bg-slate-900 text-sm text-slate-400">
          Aucune source vidéo configurée pour cette leçon.
        </div>
      )}

      {/* Bandeau d'état de visionnage et validation */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 px-4 py-2.5 text-xs text-slate-300 border-t border-slate-800">
        <div className="flex items-center gap-3 tabular-nums">
          <span>
            {provider === 'youtube' || provider === 'vimeo'
              ? `Lecteur externe (${provider.toUpperCase()})`
              : `Visionnage : ${watchEval.watchPercent}% / Seuil requis : ${minWatchPercent}%`}
          </span>
          {(isCompleted || watchEval.meetsCompletionThreshold) && (
            <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Leçon validée
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {(youtubeEmbed || vimeoEmbed) && !isCompleted && onManualEmbedConfirm && (
            <button
              type="button"
              onClick={onManualEmbedConfirm}
              className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
            >
              Confirmer le visionnage complet
            </button>
          )}
          {lesson.transcript && (
            <button
              type="button"
              onClick={() => setShowTranscript((v) => !v)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800"
            >
              Transcription
              {showTranscript ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      </div>

      {showTranscript && lesson.transcript && (
        <div className="border-t border-slate-800 bg-slate-950 p-4 text-sm text-slate-300 leading-relaxed max-h-60 overflow-y-auto whitespace-pre-line">
          {lesson.transcript}
        </div>
      )}
    </div>
  );
};
