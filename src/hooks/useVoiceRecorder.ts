'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export const MAX_RECORDING_SECONDS = 60;
const TARGET_AUDIO_BITRATE = 32000; // 32 кбит/с: чисто для речи и в 4 раза легче для отправки
const WAVEFORM_UPDATE_INTERVAL_MS = 50; // ~20 fps + CSS-сглаживание

// 7 полосок: основные речевые частоты в центре, высокие гармоники по краям
const BAR_BIN_GROUPS: ReadonlyArray<readonly number[]> = [
  [14, 15, 16],
  [9, 10, 11],
  [4, 5, 6],
  [1, 2, 3],
  [5, 6, 7],
  [10, 11, 12],
  [15, 16, 17],
];

export const IDLE_AUDIO_LEVELS: number[] = BAR_BIN_GROUPS.map(() => 0.18);

type AudioContextWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

interface UseVoiceRecorderOptions {
  disabled: boolean;
  maxSeconds?: number;
  onAudioReady: (audioBlob: Blob) => Promise<void>;
  onError: (message: string) => void;
  onCancel?: () => void;
}

function getSupportedAudioMimeType(): string {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

function createVoiceMediaRecorder(
  stream: MediaStream,
  mimeType: string
): MediaRecorder {
  const baseOptions: MediaRecorderOptions = mimeType ? { mimeType } : {};
  try {
    return new MediaRecorder(stream, {
      ...baseOptions,
      audioBitsPerSecond: TARGET_AUDIO_BITRATE,
    });
  } catch {
    return mimeType
      ? new MediaRecorder(stream, baseOptions)
      : new MediaRecorder(stream);
  }
}

export function useVoiceRecorder({
  disabled,
  maxSeconds = MAX_RECORDING_SECONDS,
  onAudioReady,
  onError,
  onCancel,
}: UseVoiceRecorderOptions) {
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [audioLevels, setAudioLevels] = useState<number[]>(IDLE_AUDIO_LEVELS);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const cancelRecordingRef = useRef(false);

  // Ресурсы Web Audio API для живой волны
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number>(0);

  // Храним актуальные колбэки в ref, чтобы onstop всегда вызывал свежую версию
  const onAudioReadyRef = useRef(onAudioReady);
  const onErrorRef = useRef(onError);
  const onCancelRef = useRef(onCancel);

  useEffect(() => {
    onAudioReadyRef.current = onAudioReady;
    onErrorRef.current = onError;
    onCancelRef.current = onCancel;
  }, [onAudioReady, onError, onCancel]);

  const cleanupAudioVisualizer = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    if (audioSourceRef.current) {
      try {
        audioSourceRef.current.disconnect();
      } catch {
        // Игнорируем, если узел уже отключён
      }
      audioSourceRef.current = null;
    }
    analyserRef.current = null;
    if (audioContextRef.current) {
      const ctx = audioContextRef.current;
      audioContextRef.current = null;
      if (ctx.state !== 'closed') {
        void ctx.close().catch(() => {});
      }
    }
  }, []);

  const startAudioVisualizer = useCallback(
    (stream: MediaStream) => {
      cleanupAudioVisualizer();
      if (typeof window === 'undefined') return;

      const AudioContextCtor =
        window.AudioContext ??
        (window as AudioContextWindow).webkitAudioContext;

      if (!AudioContextCtor) return;

      try {
        const audioCtx = new AudioContextCtor();
        if (audioCtx.state === 'suspended') {
          void audioCtx.resume().catch(() => {});
        }

        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.72;

        const source = audioCtx.createMediaStreamSource(stream);
        source.connect(analyser);

        audioContextRef.current = audioCtx;
        audioSourceRef.current = source;
        analyserRef.current = analyser;
        lastFrameTimeRef.current = 0;

        const frequencyData = new Uint8Array(analyser.frequencyBinCount);

        const tick = (now: number) => {
          const currentAnalyser = analyserRef.current;
          if (!currentAnalyser) return;

          if (now - lastFrameTimeRef.current >= WAVEFORM_UPDATE_INTERVAL_MS) {
            lastFrameTimeRef.current = now;
            currentAnalyser.getByteFrequencyData(frequencyData);

            const nextLevels = BAR_BIN_GROUPS.map((bins) => {
              let sum = 0;
              for (const bin of bins) {
                sum += frequencyData[bin] ?? 0;
              }
              const avg = sum / (bins.length * 255);
              // Усиливаем тихую речь мягкой степенной кривой
              const boosted = Math.pow(Math.min(1, avg * 1.45), 0.75);
              return Math.max(0.18, Math.min(1, boosted));
            });

            setAudioLevels(nextLevels);
          }

          rafIdRef.current = requestAnimationFrame(tick);
        };

        rafIdRef.current = requestAnimationFrame(tick);
      } catch {
        // Если AudioContext недоступен, запись голоса продолжает работать штатно
        cleanupAudioVisualizer();
      }
    },
    [cleanupAudioVisualizer]
  );

  const stopMediaTracks = useCallback(() => {
    cleanupAudioVisualizer();
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  }, [cleanupAudioVisualizer]);

  const stopAndSubmitRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      cancelRecordingRef.current = false;
      recorder.stop();
    }
    cleanupAudioVisualizer();
    setAudioLevels(IDLE_AUDIO_LEVELS);
    setIsRecording(false);
    setRecordingSeconds(0);
  }, [cleanupAudioVisualizer]);

  // Секундомер во время записи + автостоп при достижении maxSeconds
  useEffect(() => {
    if (!isRecording) return;

    const interval = setInterval(() => {
      setRecordingSeconds((prev) => {
        const next = prev + 1;
        if (next >= maxSeconds) {
          stopAndSubmitRecording();
          return 0;
        }
        return next;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [isRecording, maxSeconds, stopAndSubmitRecording]);

  // Освобождаем микрофон и AudioContext при размонтировании компонента
  useEffect(() => {
    return () => {
      stopMediaTracks();
    };
  }, [stopMediaTracks]);

  const toggleRecording = useCallback(async () => {
    if (disabled) return;

    // Если уже пишем — останавливаем и отправляем аудио в обработку
    if (isRecording && mediaRecorderRef.current) {
      stopAndSubmitRecording();
      return;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      onErrorRef.current('Браузер не поддерживает запись с микрофона');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const mimeType = getSupportedAudioMimeType();
      const recorder = createVoiceMediaRecorder(stream, mimeType);

      audioChunksRef.current = [];
      cancelRecordingRef.current = false;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        stopMediaTracks();
        const chunks = audioChunksRef.current;
        audioChunksRef.current = [];

        if (cancelRecordingRef.current) {
          return;
        }

        const audioBlob = new Blob(chunks, {
          type: recorder.mimeType || mimeType || 'audio/webm',
        });

        if (audioBlob.size < 1000) {
          onErrorRef.current('Запись слишком короткая, попробуйте ещё раз');
          return;
        }

        await onAudioReadyRef.current(audioBlob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      startAudioVisualizer(stream);
      setRecordingSeconds(0);
      setIsRecording(true);
    } catch (err) {
      console.error('Ошибка доступа к микрофону:', err);
      stopMediaTracks();
      onErrorRef.current('Разрешите доступ к микрофону в браузере');
    }
  }, [
    disabled,
    isRecording,
    startAudioVisualizer,
    stopAndSubmitRecording,
    stopMediaTracks,
  ]);

  const cancelRecording = useCallback(() => {
    if (!isRecording || !mediaRecorderRef.current) return;
    cancelRecordingRef.current = true;
    if (mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    cleanupAudioVisualizer();
    setAudioLevels(IDLE_AUDIO_LEVELS);
    setIsRecording(false);
    setRecordingSeconds(0);
    onCancelRef.current?.();
  }, [cleanupAudioVisualizer, isRecording]);

  return {
    isRecording,
    recordingSeconds,
    audioLevels,
    maxSeconds,
    toggleRecording,
    cancelRecording,
  };
}