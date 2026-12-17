import { useEffect, useRef } from 'react';
import { Accelerometer } from 'expo-sensors';

interface UseDoubleShakeOptions {
  enabled: boolean;
  onFirstShake?: () => void;
  onDoubleShake: () => void;
}

// Resting gravity is ~1.0g. Require two strong intentional shakes, ignoring normal movement/rebound.
const SHAKE_DELTA_G = 1.85;
const MIN_GAP_BETWEEN_SHAKES_MS = 350;
const DOUBLE_SHAKE_WINDOW_MS = 1300;
const COOLDOWN_AFTER_TRIGGER_MS = 2500;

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

          if (firstShakeAt > 0 && now - firstShakeAt <= DOUBLE_SHAKE_WINDOW_MS) {
            firstShakeAt = 0;
            lastTriggerAt = now;
            onDoubleRef.current();
          } else {
            firstShakeAt = now;
            onFirstRef.current?.();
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
