import { useEffect, useRef, useState } from 'react'
import type { SyntheticEvent } from 'react'
import {
  Box,
  Download,
  Film,
  LoaderCircle,
  X,
  VideoOff,
  MapPin,
  PanelsTopLeft,
  Pause,
  Play,
  StepBack,
  StepForward,
  RotateCcw,
} from 'lucide-react'
import { Button } from '../ui'
import { initialTime, clamp } from '../geo'
import { demoSeconds, type CameraMode } from './simulation'
import { recordingNames } from './sequence'
import { CameraTabs, modes } from './controls'
import { zulu } from './hud'

type Props = {
  mode: CameraMode
  close: () => void
  open: (mode: CameraMode, time: number, map: boolean) => void
}
type Angle = CameraMode | 'compare'
// Unlike `disabled`, this keeps keyboard focus on a step button at either end.
const inactive = (off: boolean) => ({ 'aria-disabled': off || undefined })
const fps = 30
const last = demoSeconds * fps - 1
const frameAt = (seconds: number) => clamp(Math.floor(seconds * fps + 0.0001), 0, last)
// Frame timestamps are stored in whole microseconds. Asking for exactly n / 30
// can round to just before frame n and leave frame n - 1 on screen, so aim a
// little way inside the frame instead.
const seekTime = (frame: number) => frame / fps + 0.0005
export function Recordings({ mode, close, open }: Props) {
  const [angle, setAngle] = useState<Angle>(mode)
  const [frame, setFrame] = useState(0)
  const [speed, setSpeed] = useState(1)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const player = useRef<HTMLVideoElement>(null)
  // Where the next clip starts. It is the only position there is until that
  // clip's metadata arrives, so controls used in the meantime edit it.
  const target = useRef({ frame: 0, playing: true })
  const positioned = useRef(false)
  const compare = angle === 'compare'
  const primary = compare ? 'external' : angle
  const file = (compare ? 'Asteria-Matched-Views' : recordingNames[angle]) + '.mp4'
  const path = './recordings/' + file
  const change = (next: Angle) => {
    if (next === angle) return
    hold()
    setAngle(next)
    setError(false)
  }
  const currentFrame = () =>
    positioned.current && player.current ? frameAt(player.current.currentTime) : target.current.frame
  const now = () => currentFrame() / fps
  function hold() {
    const p = player.current
    if (p && positioned.current) target.current = { frame: currentFrame(), playing: !p.paused && !p.ended }
    positioned.current = false
    setFrame(target.current.frame)
    setLoaded(false)
  }
  const start = (p: HTMLVideoElement) => {
    p.play().catch(() => {
      if (p === player.current && p.paused) setPlaying(false)
    })
  }
  const play = () => {
    const p = player.current
    if (!p || error) return
    if (!positioned.current) {
      target.current.playing = !target.current.playing
      setPlaying(target.current.playing)
    } else if (p.paused) {
      if (p.ended || currentFrame() >= last) p.currentTime = 0
      start(p)
    } else p.pause()
  }
  const seek = (value: number) => {
    const p = player.current
    if (!p || error) return
    const next = clamp(Math.round(value), 0, last)
    setFrame(next)
    if (positioned.current) {
      p.pause()
      p.currentTime = seekTime(next)
    } else {
      target.current = { frame: next, playing: false }
      setPlaying(false)
    }
  }
  const step = (amount: number) => seek(currentFrame() + amount)
  // Show a clip only once it has reached the requested frame. Otherwise its
  // opening frame flashes up on every change of angle.
  const settle = (event: SyntheticEvent<HTMLVideoElement>) => {
    const p = event.currentTarget
    if (!p.seeking && p.readyState >= 2) setLoaded(true)
  }
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  // The dialog owns the keyboard while it is open. Listening on the window keeps
  // shortcuts working when nothing in the dialog has focus, and stops the same
  // keys from driving the mission clock behind it.
  useEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      e.stopPropagation()
      const el = e.target
      if (e.ctrlKey || e.metaKey || e.altKey || el instanceof HTMLSelectElement) return
      if (e.key === 'ArrowLeft') step(e.shiftKey ? -fps : -1)
      else if (e.key === 'ArrowRight') step(e.shiftKey ? fps : 1)
      else if (e.key === 'Home') seek(0)
      else if (e.key === 'End') seek(last)
      else if (e.key === ' ' && !(el instanceof HTMLButtonElement)) {
        if (!e.repeat) play()
      } else if (e.key === '4') change('compare')
      else if (e.key === '1' || e.key === '2' || e.key === '3') change(modes[Number(e.key) - 1][0])
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', keydown, true)
    return () => window.removeEventListener('keydown', keydown, true)
  })
  useEffect(() => {
    const v = player.current
    if (!v || error) return
    let id = 0
    if (v.requestVideoFrameCallback) {
      const paint = (_: number, frame: VideoFrameCallbackMetadata) => {
        if (!v.seeking) setFrame(frameAt(frame.mediaTime))
        id = v.requestVideoFrameCallback(paint)
      }
      id = v.requestVideoFrameCallback(paint)
      return () => v.cancelVideoFrameCallback(id)
    }
    const tick = () => setFrame(frameAt(v.currentTime))
    v.addEventListener('timeupdate', tick)
    return () => v.removeEventListener('timeupdate', tick)
  }, [path, error])
  return (
    <dialog
      ref={dialog}
      className={'im-archive' + (compare ? ' im-compare' : '')}
      aria-label="Exercise recordings"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onPointerDown={(e) => {
        // A scrub that is released outside the dialog must not close it.
        if (e.target === e.currentTarget) {
          const rect = e.currentTarget.getBoundingClientRect()
          if (
            e.clientX < rect.left ||
            e.clientX > rect.right ||
            e.clientY < rect.top ||
            e.clientY > rect.bottom
          )
            close()
        }
      }}
    >
      <header>
        <Film size={17} />
        <strong>Exercise recordings</strong>
        <span className="im-archive-name">MV Meridian</span>
        <span className="push" />
        <CameraTabs mode={compare ? null : angle} change={change} />
        <button
          className="btn im-compare-button"
          title="All three angles together (4)"
          aria-pressed={compare}
          onClick={() => change('compare')}
        >
          <PanelsTopLeft />
          Compare
        </button>
        <Button label="Close recordings" onClick={close}>
          <X />
        </Button>
      </header>
      <div className="im-film" aria-busy={!loaded && !error}>
        {!loaded && !error && (
          <div className="im-message im-film-wait">
            <LoaderCircle size={23} className="im-spinner" />
          </div>
        )}
        {!error ? (
          <video
            key={path}
            ref={player}
            muted
            playsInline
            preload="auto"
            aria-label={angle + ' recording'}
            src={path}
            style={{ visibility: loaded ? 'visible' : 'hidden' }}
            onClick={play}
            onLoadedMetadata={(event) => {
              const video = event.currentTarget
              video.playbackRate = speed
              video.currentTime = seekTime(target.current.frame)
              positioned.current = true
              if (target.current.playing) start(video)
            }}
            onLoadedData={settle}
            onPlay={() => setPlaying(true)}
            onPause={(event) => {
              const video = event.currentTarget
              if (!video.paused) return
              setPlaying(false)
              if (video.seeking) return
              // Rest exactly on a frame so the picture, the counter and every
              // other angle agree on the time.
              const at = frameAt(video.currentTime)
              setFrame(at)
              if (!video.ended) video.currentTime = seekTime(at)
            }}
            onSeeked={(event) => {
              setFrame(frameAt(event.currentTarget.currentTime))
              settle(event)
            }}
            onError={() => {
              hold()
              setPlaying(false)
              setError(true)
            }}
          />
        ) : (
          <div className="im-message">
            <VideoOff />
            <strong>This recording could not be loaded</strong>
            <p>Keep the recordings folder beside the HTML file and use a browser with H.264 playback.</p>
            <button className="btn" onClick={() => setError(false)}>
              Retry
            </button>
          </div>
        )}
      </div>
      <div className="im-deck">
        <Button label="Previous frame" {...inactive(error || frame === 0)} onClick={() => step(-1)}>
          <StepBack size={15} />
        </Button>
        <Button
          label={playing ? 'Pause recording' : frame === last ? 'Replay recording' : 'Play recording'}
          {...inactive(error)}
          onClick={play}
        >
          {playing ? (
            <Pause size={16} fill="currentColor" />
          ) : frame === last ? (
            <RotateCcw />
          ) : (
            <Play size={16} fill="currentColor" />
          )}
        </Button>
        <Button label="Next frame" {...inactive(error || frame === last)} onClick={() => step(1)}>
          <StepForward size={15} />
        </Button>
        <time>{(frame / fps).toFixed(2).padStart(5, '0')} / 30.00</time>
        <input
          aria-label="Recording frame"
          type="range"
          min={0}
          max={last}
          step={1}
          disabled={error}
          value={frame}
          aria-valuetext={(frame / fps).toFixed(2) + ' seconds, frame ' + (frame + 1)}
          onChange={(e) => seek(+e.target.value)}
        />
        <span className="mono">Frame {String(frame + 1).padStart(3, '0')} / 900</span>
        <select
          aria-label="Recording speed"
          value={speed}
          onChange={(evt) => {
            const v = +evt.target.value
            setSpeed(v)
            if (player.current) player.current.playbackRate = v
          }}
        >
          {[0.25, 0.5, 1, 1.5, 2].map((v) => (
            <option key={v} value={v}>
              {v}×
            </option>
          ))}
        </select>
      </div>
      <footer>
        <span className="im-flag">SIMULATION</span>
        <span className="mono">{zulu(initialTime + frame / fps)}</span>
        <span className="muted">{compare ? '2880 × 1080' : '1920 × 1080'} · 30 fps</span>
        <span className="push" />
        <a className="btn" href={path} download={file}>
          <Download />
          MP4
        </a>
        <button className="btn" onClick={() => open(primary, now(), true)}>
          <MapPin />
          Show on map
        </button>
        <button className="btn primary" onClick={() => open(primary, now(), false)}>
          <Box />
          Open moment in 3D
        </button>
      </footer>
    </dialog>
  )
}
