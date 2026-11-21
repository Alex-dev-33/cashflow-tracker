'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

interface UseVoiceRecorderOptions {
  disabled: boolean;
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

export function useVoiceRecorder({
  disabled,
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

  // Секундомер во время записи
  useEffect(() => {
    if (!isRecording) {
      setRecordingSeconds(0);
      return;
    }
    const interval = setInterval(() => {
      setRecordingSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [isRecording]);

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
      cancelRecordingRef.current = false;
      mediaRecorderRef.current.stop();
      setIsRecording(false);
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
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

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
      setIsRecording(true);
    } catch (err) {
      console.error('Ошибка доступа к микрофону:', err);
      stopMediaTracks();
      onErrorRef.current('Разрешите доступ к микрофону в браузере');
    }
  }, [disabled, isRecording, stopMediaTracks]);

  const cancelRecording = useCallback(() => {
    if (!isRecording || !mediaRecorderRef.current) return;
    cancelRecordingRef.current = true;
    mediaRecorderRef.current.stop();
    setIsRecording(false);
    onCancelRef.current?.();
  }, [isRecording]);

  return {
    isRecording,
    recordingSeconds,
    toggleRecording,
    cancelRecording,
  };
}