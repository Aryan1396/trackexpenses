import { useEffect, useRef } from 'react';
import { Accelerometer } from 'expo-sensors';

interface UseDoubleShakeOptions {
  enabled: boolean;
  onFirstShake?: () => void;
  onDoubleShake: () => void;
}

// Resting gravity is ~1.0g. Require 3 distinct peaks >= 1.68g within 1.2s so deliberate double-shake works reliably without accidental bumps.
const SHAKE_DELTA_G = 1.68;
const MIN_GAP_BETWEEN_SHAKES_MS = 240;
const DOUBLE_SHAKE_WINDOW_MS = 1200;
const REQUIRED_PEAKS = 3;
const COOLDOWN_AFTER_TRIGGER_MS = 3000;

export function useDoubleShake({
  enabled,
  onFirstShake,
  onDoubleShake,
}: UseDoubleShakeOptions) {
  const onDoubleRef = useRef(onDoubleShake);
  const onFirstRef = useRef(onFirstShake);
  onDoubleRef.current = onDoubleShake;
  onFirstRef.current = onFirstShake;

  useEffect(() => {
    if (!enabled) return;

    let mounted = true;
    let subscription: ReturnType<typeof Accelerometer.addListener> | null = null;
    let firstShakeAt = 0;
    let shakeCount = 0;
    let lastPeakAt = 0;
    let lastTriggerAt = 0;

    (async () => {
      try {
        const available = await Accelerometer.isAvailableAsync();
        if (!available || !mounted) return;

        Accelerometer.setUpdateInterval(50);
        subscription = Accelerometer.addListener(({ x, y, z }) => {
          const now = Date.now();
          if (now - lastTriggerAt < COOLDOWN_AFTER_TRIGGER_MS) return;

          const magnitude = Math.sqrt(x * x + y * y + z * z);
          const delta = Math.abs(magnitude - 1.0);
          if (delta < SHAKE_DELTA_G) return;

          if (now - lastPeakAt < MIN_GAP_BETWEEN_SHAKES_MS) return;
          lastPeakAt = now;

          if (firstShakeAt === 0 || now - firstShakeAt > DOUBLE_SHAKE_WINDOW_MS) {
            firstShakeAt = now;
            shakeCount = 1;
            onFirstRef.current?.();
          } else {
            shakeCount += 1;
            if (shakeCount >= REQUIRED_PEAKS) {
              firstShakeAt = 0;
              shakeCount = 0;
              lastTriggerAt = now;
              onDoubleRef.current();
            }
          }
        });
      } catch {
        // Sensor unavailable on device
      }
    })();

    return () => {
      mounted = false;
      subscription?.remove();
    };
  }, [enabled]);
}
