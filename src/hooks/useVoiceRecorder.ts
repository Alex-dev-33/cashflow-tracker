'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export const MAX_RECORDING_SECONDS = 60;
const TARGET_AUDIO_BITRATE = 32000; // 32 кбит/с: чисто для речи и в 4 раза легче для отправки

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

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const cancelRecordingRef = useRef(false);

  // Храним актуальные колбэки в ref, чтобы onstop всегда вызывал свежую версию
  const onAudioReadyRef = useRef(onAudioReady);
  const onErrorRef = useRef(onError);
  const onCancelRef = useRef(onCancel);

  useEffect(() => {
    onAudioReadyRef.current = onAudioReady;
    onErrorRef.current = onError;
    onCancelRef.current = onCancel;
  }, [onAudioReady, onError, onCancel]);

  const stopAndSubmitRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      cancelRecordingRef.current = false;
      recorder.stop();
    }
    setIsRecording(false);
    setRecordingSeconds(0);
  }, []);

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

  const stopMediaTracks = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  // Освобождаем микрофон при размонтировании компонента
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
      setRecordingSeconds(0);
      setIsRecording(true);
    } catch (err) {
      console.error('Ошибка доступа к микрофону:', err);
      stopMediaTracks();
      onErrorRef.current('Разрешите доступ к микрофону в браузере');
    }
  }, [disabled, isRecording, stopAndSubmitRecording, stopMediaTracks]);

  const cancelRecording = useCallback(() => {
    if (!isRecording || !mediaRecorderRef.current) return;
    cancelRecordingRef.current = true;
    if (mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
    setRecordingSeconds(0);
    onCancelRef.current?.();
  }, [isRecording]);

  return {
    isRecording,
    recordingSeconds,
    maxSeconds,
    toggleRecording,
    cancelRecording,
  };
}