"use client";

import React, { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDuration } from "./chat-ui-utils";

interface VoiceMessagePlayerProps {
  url: string;
  durationSec?: number;
  waveform?: number[];
  isOwn: boolean;
}

const DEFAULT_BARS = [
  24, 42, 65, 38, 80, 52, 90, 44, 60, 75, 35, 68, 86, 48, 30, 58, 72, 40, 62, 34, 50, 28,
];

const SPEEDS = [1, 1.5, 2] as const;

export function VoiceMessagePlayer({
  url,
  durationSec,
  waveform,
  isOwn,
}: VoiceMessagePlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(durationSec || 0);
  const [speedIndex, setSpeedIndex] = useState(0);

  const bars = waveform && waveform.length >= 8 ? waveform : DEFAULT_BARS;
  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  useEffect(() => {
    const audio = new Audio(url);
    audioRef.current = audio;

    const onLoaded = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };
    const onTimeUpdate = () => setCurrentTime(audio.currentTime);
    const onEnded = () => {
      setIsPlaying(false);
      setCurrentTime(0);
    };

    audio.addEventListener("loadedmetadata", onLoaded);
    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("ended", onEnded);

    return () => {
      audio.pause();
      audio.removeEventListener("loadedmetadata", onLoaded);
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("ended", onEnded);
      audioRef.current = null;
    };
  }, [url]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      try {
        audio.playbackRate = SPEEDS[speedIndex];
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }
  };

  const cycleSpeed = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextIdx = (speedIndex + 1) % SPEEDS.length;
    setSpeedIndex(nextIdx);
    if (audioRef.current) {
      audioRef.current.playbackRate = SPEEDS[nextIdx];
    }
  };

  const seekToBar = (barIdx: number) => {
    const audio = audioRef.current;
    if (!audio || duration <= 0) return;
    const ratio = (barIdx + 0.5) / bars.length;
    audio.currentTime = ratio * duration;
    setCurrentTime(audio.currentTime);
  };

  return (
    <div className="flex items-center gap-2.5 min-w-[210px] max-w-[270px] py-0.5">
      <button
        type="button"
        onClick={togglePlay}
        aria-label={isPlaying ? "Пауза" : "Воспроизвести"}
        className={cn(
          "flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-transform active:scale-95",
          isOwn
            ? "bg-primary-foreground/18 text-primary-foreground hover:bg-primary-foreground/25"
            : "bg-foreground text-background hover:opacity-90"
        )}
      >
        {isPlaying ? (
          <Pause className="h-4 w-4 fill-current" />
        ) : (
          <Play className="h-4 w-4 fill-current translate-x-[1px]" />
        )}
      </button>

      <div className="flex-1 min-w-0">
        <div className="flex items-end gap-[2px] h-7 cursor-pointer">
          {bars.map((val, idx) => {
            const normalized = Math.max(18, Math.min(100, val));
            const filled = idx / bars.length <= progress;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => seekToBar(idx)}
                style={{ height: `${normalized}%` }}
                className={cn(
                  "flex-1 rounded-full transition-colors min-w-[2.5px]",
                  isOwn
                    ? filled
                      ? "bg-primary-foreground"
                      : "bg-primary-foreground/30"
                    : filled
                      ? "bg-foreground"
                      : "bg-muted-foreground/35"
                )}
              />
            );
          })}
        </div>
        <div className="mt-1 flex items-center justify-between text-[11px] tabular-nums">
          <span className={isOwn ? "text-primary-foreground/75" : "text-muted-foreground"}>
            {formatDuration(isPlaying ? currentTime : duration)}
          </span>
          <button
            type="button"
            onClick={cycleSpeed}
            className={cn(
              "rounded px-1.5 py-0.5 text-[10px] font-medium leading-none transition-colors",
              isOwn
                ? "bg-primary-foreground/15 text-primary-foreground hover:bg-primary-foreground/25"
                : "bg-muted text-muted-foreground hover:text-foreground"
            )}
          >
            {SPEEDS[speedIndex]}x
          </button>
        </div>
      </div>
    </div>
  );
}
