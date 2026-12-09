import { useCallback, useEffect, useRef, useState } from 'react'

const GRAVITY = 9.81
const PEAK_THRESHOLD = 9 // m/s² away from resting gravity
const RESET_THRESHOLD = 4
const PEAKS_FOR_SHAKE = 3
const SHAKE_WINDOW_MS = 700
const COOLDOWN_MS = 1500
const NO_SENSOR_TIMEOUT_MS = 1000

type MotionEventWithPermission = typeof DeviceMotionEvent & {
  requestPermission?: () => Promise<'granted' | 'denied'>
}

function motionEventClass(): MotionEventWithPermission | undefined {
  return typeof window !== 'undefined' && 'DeviceMotionEvent' in window
    ? (window.DeviceMotionEvent as MotionEventWithPermission)
    : undefined
}

// Desktop Chrome also exposes requestPermission, so only touch devices (iOS) are treated as gated.
function isPermissionGated(): boolean {
  return typeof motionEventClass()?.requestPermission === 'function' && navigator.maxTouchPoints > 0
}

export function useShake(
  onShake: () => void,
  enabled: boolean,
): { supported: boolean; needsPermission: boolean; requestPermission: () => Promise<boolean> } {
  const [supported, setSupported] = useState(() => motionEventClass() !== undefined)
  const [granted, setGranted] = useState(() => !isPermissionGated())
  const onShakeRef = useRef(onShake)
  onShakeRef.current = onShake

  const requestPermission = useCallback(async () => {
    const request = motionEventClass()?.requestPermission
    if (typeof request !== 'function') return motionEventClass() !== undefined
    try {
      const ok = (await request.call(window.DeviceMotionEvent)) === 'granted'
      setGranted(ok)
      return ok
    } catch {
      return false
    }
  }, [])

  useEffect(() => {
    if (!enabled || !supported || !granted) return
    let sawMotion = false
    let aboveThreshold = false
    let peaks: number[] = []
    let lastShake = -Infinity

    const handleMotion = (e: DeviceMotionEvent) => {
      const a = e.accelerationIncludingGravity
      if (a?.x == null || a.y == null || a.z == null) return
      sawMotion = true
      const deviation = Math.abs(Math.hypot(a.x, a.y, a.z) - GRAVITY)
      if (deviation < RESET_THRESHOLD) aboveThreshold = false
      if (deviation < PEAK_THRESHOLD || aboveThreshold) return
      aboveThreshold = true
      const now = performance.now()
      peaks = peaks.filter((t) => now - t <= SHAKE_WINDOW_MS)
      peaks.push(now)
      if (peaks.length >= PEAKS_FOR_SHAKE && now - lastShake >= COOLDOWN_MS) {
        lastShake = now
        peaks = []
        onShakeRef.current()
      }
    }

    window.addEventListener('devicemotion', handleMotion)
    const sensorCheck = window.setTimeout(() => {
      if (sawMotion) return
      window.removeEventListener('devicemotion', handleMotion)
      setSupported(false)
    }, NO_SENSOR_TIMEOUT_MS)

    return () => {
      clearTimeout(sensorCheck)
      window.removeEventListener('devicemotion', handleMotion)
    }
  }, [enabled, supported, granted])

  return { supported, needsPermission: supported && !granted, requestPermission }
}
