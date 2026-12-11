import { useEffect, useRef } from 'react';
import { Accelerometer } from 'expo-sensors';

interface UseDoubleShakeOptions {
  enabled: boolean;
  onDoubleShake: () => void;
}

const SHAKE_THRESHOLD_G = 2.15;
const MIN_GAP_BETWEEN_SHAKES_MS = 220;
const DOUBLE_SHAKE_WINDOW_MS = 1100;
const COOLDOWN_AFTER_TRIGGER_MS = 1500;

export function useDoubleShake({ enabled, onDoubleShake }: UseDoubleShakeOptions) {
  const onShakeRef = useRef(onDoubleShake);
  onShakeRef.current = onDoubleShake;

  useEffect(() => {
    if (!enabled) return;

    let firstShakeAt = 0;
    let lastPeakAt = 0;
    let lastTriggerAt = 0;

    Accelerometer.setUpdateInterval(80);
    const subscription = Accelerometer.addListener(({ x, y, z }) => {
      const now = Date.now();
      if (now - lastTriggerAt < COOLDOWN_AFTER_TRIGGER_MS) return;

      const magnitude = Math.sqrt(x * x + y * y + z * z);
      if (magnitude < SHAKE_THRESHOLD_G) return;

      if (now - lastPeakAt < MIN_GAP_BETWEEN_SHAKES_MS) return;
      lastPeakAt = now;

      if (firstShakeAt > 0 && now - firstShakeAt <= DOUBLE_SHAKE_WINDOW_MS) {
        firstShakeAt = 0;
        lastTriggerAt = now;
        onShakeRef.current();
      } else {
        firstShakeAt = now;
      }
    });

    return () => {
      subscription.remove();
    };
  }, [enabled]);
}
