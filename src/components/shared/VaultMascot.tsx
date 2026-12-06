import { useRef, useState, type PointerEvent } from 'react'
import './VaultMascot.css'

export type MascotMood = 'idle' | 'password-focus' | 'password-weak' | 'password-strong' | 'success' | 'hover'

interface VaultMascotProps {
  mood?: MascotMood
  label?: string
}

export function VaultMascot({ mood = 'idle', label = 'MyVault mascot' }: VaultMascotProps) {
  const [isHovered, setIsHovered] = useState(false)
  const mascotRef = useRef<HTMLDivElement>(null)
  const activeMood = mood === 'idle' && isHovered ? 'hover' : mood

  function trackPointer(event: PointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect()
    const x = ((event.clientX - bounds.left) / bounds.width - 0.5) * 2
    const y = ((event.clientY - bounds.top) / bounds.height - 0.5) * 2
    mascotRef.current?.style.setProperty('--gaze-x', `${x * 1.5}px`)
    mascotRef.current?.style.setProperty('--gaze-y', `${y * 1.2}px`)
  }

  return (
    <div
      ref={mascotRef}
      className={`vault-mascot vault-mascot--${activeMood}`}
      role="img"
      aria-label={label}
      onPointerEnter={() => setIsHovered(true)}
      onPointerMove={trackPointer}
      onPointerLeave={() => setIsHovered(false)}
    >
      <svg viewBox="0 0 100 120" aria-hidden="true" focusable="false">
        <ellipse className="mascot-shadow" cx="50" cy="112" rx="26" ry="4" />
        <path className="mascot-leg" d="M39 87v14c0 3-2 5-5 5h-3a4 4 0 0 0 0 8h15a4 4 0 0 0 4-4V87z" />
        <path className="mascot-leg" d="M61 87v14c0 3 2 5 5 5h3a4 4 0 0 1 0 8H54a4 4 0 0 1-4-4V87z" />
        <g className="mascot-torso">
          <rect className="mascot-body" x="25" y="46" width="50" height="48" rx="17" />
          <rect className="mascot-belly" x="34" y="59" width="32" height="26" rx="9" />
          <path className="mascot-lock" d="M46 69v-2a4 4 0 0 1 8 0v2m-9 0h10v8H45z" />
        </g>
        <g className="mascot-arms">
          <g className="mascot-arm mascot-arm--left">
            <path className="mascot-arm-shape" d="M29 56c-7 0-12 5-12 12v7c0 4 3 7 7 7s7-3 7-7v-4h5V57z" />
            <circle className="mascot-hand" cx="24" cy="75" r="6" />
          </g>
          <g className="mascot-arm mascot-arm--right">
            <path className="mascot-arm-shape" d="M71 56c7 0 12 5 12 12v7c0 4-3 7-7 7s-7-3-7-7v-4h-5V57z" />
            <circle className="mascot-hand" cx="76" cy="75" r="6" />
          </g>
        </g>
        <g className="mascot-thumb-arms">
          <path className="mascot-thumb-arm-outline" d="m35 61-12-11m42 11 12-11" />
          <path className="mascot-thumb-arm" d="m35 61-12-11m42 11 12-11" />
        </g>
        <g className="mascot-head">
          <path className="mascot-ear" d="M28 24 20 18v15h9m43-9 8-6v15h-9" />
          <rect className="mascot-face" x="23" y="11" width="54" height="43" rx="19" />
          <path className="mascot-brow mascot-brow--left" d="M34 27q5-4 10 0" />
          <path className="mascot-brow mascot-brow--right" d="M56 27q5-4 10 0" />
          <g className="mascot-eyes">
            <ellipse className="mascot-eye" cx="40" cy="33" rx="3.1" ry="4" />
            <ellipse className="mascot-eye" cx="60" cy="33" rx="3.1" ry="4" />
            <ellipse className="mascot-closed-eye" cx="40" cy="33" rx="4" ry="1.2" />
            <ellipse className="mascot-closed-eye" cx="60" cy="33" rx="4" ry="1.2" />
          </g>
          <path className="mascot-mouth" d="M43 43q7 6 14 0" />
          <path className="mascot-worried-mouth" d="M43 46q7-6 14 0" />
          <path className="mascot-smile" d="M39 41q11 13 22 0" />
          <path className="mascot-blush" d="M30 39q4 3 8 0m24 0q4 3 8 0" />
        </g>
        <g className="mascot-thumb-hands">
          <path className="mascot-thumb-hand" transform="translate(-6 -8)" d="M21 51c-4 0-6-3-5-7l2-7c.5-2 3-2 3 0l1 2 2-8c1-3 5-2 5 1v4l2-2c2-1 4 1 3 3l-1 2c2-1 4 1 3 4l-2 5c-1 2-3 3-6 3z" />
          <path className="mascot-thumb-hand" transform="translate(6 -8)" d="M79 51c4 0 6-3 5-7l-2-7c-.5-2-3-2-3 0l-1 2-2-8c-1-3-5-2-5 1v4l-2-2c-2-1-4 1-3 3l1 2c-2-1-4 1-3 4l2 5c1 2 3 3 6 3z" />
        </g>
        <g className="mascot-cover-hands">
          <path className="mascot-cover-hand" d="M29 34c-4-5-10-2-9 3l2 8c1 4 5 6 9 5l8-3-3-11z" />
          <path className="mascot-cover-hand" d="M71 34c4-5 10-2 9 3l-2 8c-1 4-5 6-9 5l-8-3 3-11z" />
        </g>
        <g className="mascot-success-hands">
          <path className="mascot-raised-arm" d="M31 59 21 48l-4-12c-1-4 5-6 7-2l5 8 9 8z" />
          <path className="mascot-raised-arm" d="m69 59 10-11 4-12c1-4-5-6-7-2l-5 8-9 8z" />
          <path className="mascot-raised-hand" d="M15 37q-5-1-5-6l1-8q0-4 4-3l1-5q1-4 5-2l2 3q4-2 5 2l1 10q0 6-6 10z" />
          <path className="mascot-raised-hand" d="M85 37q5-1 5-6l-1-8q0-4-4-3l-1-5q-1-4-5-2l-2 3q-4-2-5 2l-1 10q0 6 6 10z" />
        </g>
      </svg>
    </div>
  )
}
