import { useRef, useState, type PointerEvent } from 'react'
import './VaultMascot.css'

export type MascotMood = 'idle' | 'password-focus' | 'password-weak' | 'password-strong' | 'success' | 'hover'

export type MascotSize = 'sm' | 'md' | 'lg' | 'xl'

interface VaultMascotProps {
  mood?: MascotMood
  size?: MascotSize
  label?: string
  className?: string
}

/**
 * "Snowy" — the MyVault snowman.
 *
 * Three stacked snowballs, long two-jointed twig arms and a scarf that follows
 * the active accent colour. The eyes track the pointer, the arms sway and wave
 * on their own, and the mood prop swaps the face / arm pose (covering the eyes
 * while a master password is typed, cheering on success, ...).
 */
export function VaultMascot({ mood = 'idle', size = 'md', label = 'MyVault mascot', className = '' }: VaultMascotProps) {
  const [isHovered, setIsHovered] = useState(false)
  const mascotRef = useRef<HTMLDivElement>(null)
  const activeMood = mood === 'idle' && isHovered ? 'hover' : mood

  function trackPointer(event: PointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect()
    const x = ((event.clientX - bounds.left) / bounds.width - 0.5) * 2
    const y = ((event.clientY - bounds.top) / bounds.height - 0.5) * 2
    mascotRef.current?.style.setProperty('--gaze-x', `${(x * 2).toFixed(2)}px`)
    mascotRef.current?.style.setProperty('--gaze-y', `${(y * 1.6).toFixed(2)}px`)
  }

  return (
    <div
      ref={mascotRef}
      className={`vault-mascot vault-mascot--${size} vault-mascot--${activeMood} ${className}`.trim()}
      role="img"
      aria-label={label}
      onPointerEnter={() => setIsHovered(true)}
      onPointerMove={trackPointer}
      onPointerLeave={() => {
        setIsHovered(false)
        mascotRef.current?.style.setProperty('--gaze-x', '0px')
        mascotRef.current?.style.setProperty('--gaze-y', '0px')
      }}
    >
      <svg viewBox="0 0 170 210" aria-hidden="true" focusable="false">
        <ellipse className="mascot-shadow" cx="85" cy="202" rx="47" ry="5.5" />

        <g className="mascot-body-group">
          {/* Bottom snowball with the vault emblem. */}
          <circle className="mascot-snow" cx="85" cy="158" r="40" />
          <path className="mascot-shine" d="M62 136c-6 8-7 19-3 28" />
          <g className="mascot-emblem">
            <circle className="mascot-emblem-disc" cx="85" cy="158" r="11" />
            <path className="mascot-emblem-key" d="M85 151.5v13M82.2 154.6h5.6" />
          </g>

          {/* Middle snowball. */}
          <circle className="mascot-snow" cx="85" cy="112" r="29" />
          <path className="mascot-shine mascot-shine--mid" d="M69 93c-5 6-6 13-4 20" />
          <circle className="mascot-coal" cx="85" cy="105" r="2.1" />
          <circle className="mascot-coal" cx="85" cy="114" r="2.1" />
          <circle className="mascot-coal" cx="85" cy="123" r="2.1" />

          {/* Long twig arms: shoulder joint + elbow joint + three fingers. */}
          <g className="mascot-arm mascot-arm--left">
            <path className="mascot-twig" d="M62 104C50 97 42 90 34 79" />
            <g className="mascot-forearm mascot-forearm--left">
              <path className="mascot-twig" d="M34 79C29 67 25 54 23 41" />
              <g className="mascot-hand mascot-hand--left">
                <path className="mascot-twig mascot-finger" d="M23 41 12 33" />
                <path className="mascot-twig mascot-finger" d="M23 41 22 28" />
                <path className="mascot-twig mascot-finger" d="M23 41 33 31" />
              </g>
            </g>
          </g>
          <g className="mascot-arm mascot-arm--right">
            <path className="mascot-twig" d="M108 104C120 97 128 90 136 79" />
            <g className="mascot-forearm mascot-forearm--right">
              <path className="mascot-twig" d="M136 79C141 67 145 54 147 41" />
              <g className="mascot-hand mascot-hand--right">
                <path className="mascot-twig mascot-finger" d="M147 41 158 33" />
                <path className="mascot-twig mascot-finger" d="M147 41 148 28" />
                <path className="mascot-twig mascot-finger" d="M147 41 137 31" />
              </g>
            </g>
          </g>

          {/* Head. */}
          <g className="mascot-head">
            <circle className="mascot-snow" cx="85" cy="66" r="23" />

            <g className="mascot-eyes">
              <ellipse className="mascot-eye" cx="77" cy="64" rx="2.9" ry="3.7" />
              <ellipse className="mascot-eye" cx="93" cy="64" rx="2.9" ry="3.7" />
              <ellipse className="mascot-lid" cx="77" cy="64" rx="3.8" ry="1.1" />
              <ellipse className="mascot-lid" cx="93" cy="64" rx="3.8" ry="1.1" />
            </g>

            <path className="mascot-brow" d="M71 56.5q6-3.5 11-.4" />
            <path className="mascot-brow" d="M88 56.1q5-3.1 11 .4" />
            <path className="mascot-worried-brow" d="M71 55.5q6 2.6 11 1" />
            <path className="mascot-worried-brow" d="M88 56.5q5-1.6 11-1" />

            <path className="mascot-carrot" d="M84 66.5c5 1.1 9 2.8 12.5 5.1-4 1.4-8.3 1.6-12.5.6z" />
            <path className="mascot-smile" d="M76.5 78.5q8.5 6.5 17 0" />
            <path className="mascot-mouth" d="M79 80.5q6 4 12 0" />
            <path className="mascot-worried-mouth" d="M79 82q6-4.5 12 0" />
            <circle className="mascot-cheek" cx="69" cy="74" r="3.4" />
            <circle className="mascot-cheek" cx="101" cy="74" r="3.4" />

            {/* Beanie + pompom. */}
            <path className="mascot-hat" d="M61 51q0-27 24-27t24 27z" />
            <rect className="mascot-hat-band" x="59" y="47" width="52" height="9.5" rx="4.75" />
            <path className="mascot-hat-ribs" d="M72 50v-16M85 49V26M98 50v-16" />
            <circle className="mascot-pompom" cx="85" cy="19.5" r="6.2" />

            {/* Mittens that hide the eyes while a password is typed. */}
            <g className="mascot-cover-hands">
              <circle className="mascot-mitten" cx="77" cy="65" r="8.2" />
              <circle className="mascot-mitten" cx="93" cy="65" r="8.2" />
              <circle className="mascot-mitten-thumb" cx="70.5" cy="70" r="3.4" />
              <circle className="mascot-mitten-thumb" cx="99.5" cy="70" r="3.4" />
            </g>
          </g>

          {/* Scarf sits above the head so the tail flutters in front. */}
          <g className="mascot-scarf">
            <path className="mascot-scarf-band" d="M63 85q22 12 44 0l-1.5 8.5q-20.5 10.5-41 0z" />
            <g className="mascot-scarf-tail">
              <path className="mascot-scarf-tail-shape" d="M66 92q-11 7-12.5 19.5Q52.5 120 60 120q6 0 7-7.5Q69 102 75 96z" />
            </g>
            <path className="mascot-scarf-knot" d="M78 94q7 4 14 0l-1 6q-6 3.5-12 0z" />
          </g>

          {/* Sparkles for the success mood. */}
          <g className="mascot-sparkles">
            <path className="mascot-sparkle" d="M24 58l2.4 5.4 5.4 2.4-5.4 2.4L24 73.6l-2.4-5.4-5.4-2.4 5.4-2.4z" />
            <path className="mascot-sparkle" d="M146 46l2 4.4 4.4 2-4.4 2-2 4.4-2-4.4-4.4-2 4.4-2z" />
            <path className="mascot-sparkle" d="M138 108l1.6 3.6 3.6 1.6-3.6 1.6-1.6 3.6-1.6-3.6-3.6-1.6 3.6-1.6z" />
          </g>
        </g>
      </svg>
    </div>
  )
}
